import type { APIConfig, ApiPreset, CharacterProfile } from '../types';
import { normalizeApiConfig } from './apiConfigNormalize';
import { renderCharacterScheduleAgreements } from './agreementContext';
import { ContextBuilder, type ContextMessage } from './context';
import { readableContextMemories } from './contextMemories';
import { loadCharacterContextMessages } from './chatContextRange';
import { getDailyScheduleForChar } from './dailySchedule';
import { DB } from './db';
import { addLocalDays } from './localDate';
import { mealMessages, parseMealProposal } from './mealPrompt';
import { mealClock, mealLabel, type MealInput, type MealProposal } from './meals';
import { normalizeMessageContent } from './messageFormat';
import { extractContent, safeFetchJson } from './safeApi';
import { isScheduleFeatureOn } from './scheduleFeature';
import { nowInTimeZone, resolveCharTimeZone, wallClockToTimestamp } from './timezone';

function checkedApi(value: APIConfig): APIConfig {
    const config = normalizeApiConfig(value);
    const apiKey = config.apiKey.replace(/^Bearer(?:\s+|$)/i, '');
    if (!apiKey || !config.model || !config.baseUrl) throw new Error('吃咩的独立方案需要填写 API 地址、Key 和模型');
    let url: URL;
    try { url = new URL(config.baseUrl); }
    catch { throw new Error('请检查吃咩的独立 API 地址'); }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) {
        throw new Error('请检查吃咩的独立 API 地址');
    }
    const baseUrl = url.href.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
    // Never copy TTS, vision or other unrelated credentials into a background job.
    return { baseUrl, apiKey, model: config.model, stream: config.stream === true, temperature: config.temperature ?? 0.72 };
}

export function resolveMealApi(presets: ApiPreset[], id: string): APIConfig {
    const preset = id && presets.find(p => p.id === id);
    if (!preset || !preset.config) throw new Error('请在吃咩设置中选择可用的独立 API 方案');
    return checkedApi(preset.config);
}

const foodWords = /吃|喝|餐|饭|食|茶|咖啡|牛奶|面包|水果|果捞|西瓜|沙拉|蛋糕|过敏|忌口|口味|甜|辣|饿|饱|剩菜|breakfast|lunch|dinner|snack|allerg/i;

// Keep identity and dietary details when large worldbooks or diaries are mounted.
function compact(value: string, max: number): string {
    if (value.length <= max) return value;
    const head = Math.floor(max * 0.67);
    const rest = value.slice(head);
    const food = rest.split('\n').filter(line => foodWords.test(line)).join('\n');
    return value.slice(0, head) + '\n…\n' + (food || rest).slice(0, max - head - 3);
}

async function recentConversation({ char, user, date, time, prefs, historical }: MealInput) {
    const visible = await loadCharacterContextMessages(char);
    // Filter inside the permitted chat range before taking the tail. Midnight
    // messages must not crowd yesterday's conversation out of the sample.
    const zone = resolveCharTimeZone(char);
    const start = historical ? wallClockToTimestamp(date + ' 00:00:00', zone) : 0;
    const end = historical ? wallClockToTimestamp(addLocalDays(date, 1) + ' 00:00:00', zone) : 0;
    const source = historical ? visible.filter(m => m.timestamp >= start && m.timestamp < end) : visible;
    const rows = source.slice(-60)
        .filter(m => m.charId === char.id && !m.groupId && m.role !== 'system'
            && (m.type === 'text' || m.type === 'voice' || (m.type === 'meal_card' && ((!historical && prefs.visible) || m.role === 'assistant'))))
        .map(m => ({
            role: m.role, ...mealClock(char, new Date(m.timestamp)),
            text: normalizeMessageContent(m, char.name, user.name),
        }))
        .filter(m => m.text && ((!historical && m.date < date) || (m.date === date && m.time <= time)));
    return rows.filter((m, i) => i >= rows.length - 3 || foodWords.test(m.text)).slice(-8)
        .map(m => ({ role: m.role, content: '[' + m.date + ' ' + m.time + '] ' + compact(m.text, 180) }));
}

async function mealSchedule({ char, date, historical }: MealInput): Promise<string> {
    if (!isScheduleFeatureOn(char)) return '';
    const now = historical ? new Date(wallClockToTimestamp(date + ' 12:00:00', resolveCharTimeZone(char))) : new Date();
    if (mealClock(char, now).date !== date) return '';
    const [schedule, plans] = await Promise.all([
        getDailyScheduleForChar(char, now),
        historical ? [] : DB.getAgreementsByCharId(char.id),
    ]);
    // Date-stamped slots remain usable for later ticks. Don't freeze a "right now"
    // label at sync time or interpret the last slot as the current one at dawn.
    const rows = (schedule?.slots || []).map(s =>
        [s.startTime, s.activity, s.location, s.description].filter(Boolean).join(' ').slice(0, 110));
    const appointments = historical ? '' : renderCharacterScheduleAgreements(plans, char.id, nowInTimeZone(resolveCharTimeZone(char), now));
    return compact([date + ' 的安排，仅当日期一致时参考', ...rows, appointments].filter(Boolean).join('\n'), 1450);
}

function mealRules({ prefs }: MealInput): string {
    const rules = [];
    if (prefs.share && prefs.shareLimit > 0) {
        rules.push('很想把刚吃到的东西分享给对方时，才在最近一餐加 shareText，写一句私聊原话。');
        if (prefs.images && prefs.imageLimit > 0) {
            const style = prefs.provider === 'nai' ? '英文逗号分隔的标签' : '简短的画面描述';
            rules.push('仅在这次分享适合配图时，同一条加 imagePrompt，用' + style + '写相符的食物、餐具、环境和光线，食物特写，不含人或文字。');
        }
    }
    if (prefs.care && prefs.visible && prefs.careLimit > 0) {
        rules.push('仅当关系、近况和对方的饮食让你确实惦记并想开口时，才在 JSON 最外层加 careText，写一句私聊原话。没话可说或刚关心过就省略，不催促、不说教。');
    }
    return rules.length ? rules.join('\n') : '只记自己的饮食，不发消息。';
}

// The normal character context also reads live tasks, plans and volatile memory.
// A past table can only use static settings and material available on that date.
async function historicalBackground(input: MealInput) {
    const { char, user, previous, date } = input;
    const [conversation, schedule] = await Promise.all([recentConversation(input), mealSchedule(input)]);
    const memories = readableContextMemories(char);
    const notes = [
        ...memories.monthly.filter(m => /^\d{4}-\d{2}$/.test(m.date) && m.date < date.slice(0, 7)).slice(-2),
        ...memories.daily.flatMap(m => m.entries).filter(m => /^\d{4}-\d{2}-\d{2}$/.test(m.date) && m.date <= date).slice(-8),
    ].map(m => m.date + ' ' + compact(m.summary, 160));
    const messages = ContextBuilder.buildWorldbookRequest<ContextMessage>({
        books: char.mountedWorldbooks || [], charName: char.name, userName: user.name, history: conversation,
        render: ({ before, after }, history) => [{
            role: 'system', content: [
                before, '你是' + char.name, compact(char.systemPrompt || '', 2400), compact(char.worldview || '', 800),
                after, '对话对象是' + user.name, ...notes,
            ].filter(Boolean).join('\n'),
        }, ...history],
    });
    const eaten = previous.filter(m => m.charId === char.id && m.date === date && m.time <= input.time)
        .slice(0, 16).map(m => mealLabel(m).slice(0, 80)).join('\n');
    return packBackground(messages, [
        schedule, date + ' 自己已记录的餐点，保留原样，只补缺漏\n' + (eaten || '暂无'),
        '本轮只回顾 ' + date + '，所有“今天”均指该日。只记自己的饮食，不发私聊、不问候、不配图。',
    ].filter(Boolean).join('\n'));
}

export async function buildMealBackground(input: MealInput): Promise<string> {
    if (input.historical) return historicalBackground(input);
    const { char, user, previous, prefs, userSummary, date, time } = input;
    const [conversation, schedule, plates] = await Promise.all([
        recentConversation(input),
        mealSchedule(input),
        char.memoryPalaceEnabled
            ? import('./memoryPalace/roomPlates').then(m => m.buildRoomPlatesInjection(char.id, user.name))
            : '',
    ]);
    const profile: CharacterProfile = {
        ...char,
        systemPrompt: compact(char.systemPrompt || '', 2400),
        worldview: compact(char.worldview || '', 800),
        memories: (char.memories || []).slice(-8).map(m => ({ ...m, summary: compact(m.summary, 160) })),
        refinedMemories: Object.fromEntries(Object.entries(char.refinedMemories || {}).sort().slice(-2)
            .map(([month, text]) => [month, compact(text, 240)])),
        roomPlatesInjection: compact(plates || char.roomPlatesInjection || '', 700),
        memoryPalaceInjection: compact(char.memoryPalaceInjection || '', 600),
    };
    const messages = await ContextBuilder.buildCharacterRequest({
        char: profile, user, layout: { deferVolatile: true }, timeOptions: { skipTimeAwareness: true },
    }, conversation);
    const recalled = await ContextBuilder.buildVolatileCoreState(profile, {
        scheduleDelivery: 'worker', timeOptions: { skipTimeAwareness: true },
    });

    const eaten = previous.filter(m => m.charId === char.id && (m.date < date || (m.date === date && m.time <= time)))
        .slice(0, 16).map(m => m.date + ' ' + mealLabel(m).slice(0, 70)).join('\n');
    const records = [
        recalled, schedule, '自己最近已记过的饮食\n' + (eaten || '暂无'),
        // Exclude the clock from the synced snapshot, so a new minute alone
        // doesn't cause a re-upload. Individual meal times stay intact.
        prefs.visible && userSummary.replace(/^(对方当地 \d{4}-\d{2}-\d{2}) \d{2}:\d{2}/, '$1').slice(0, 1000),
        mealRules(input),
    ].filter(Boolean).join('\n');

    return packBackground(messages, records);
}

function packBackground(messages: ContextMessage[], records: string) {
    // Keep each role and all worldbook depth placements. Truncate content, never
    // the serialized JSON, to fit the same bounded payload locally and on Worker.
    const history = messages.map(({ role, content }) => ({ role, content: String(content) }));
    const budget = 12000 - records.length - 1;
    let json = JSON.stringify(history);
    while (json.length > budget) {
        const longest = history.reduce((a, b) => a.content.length > b.content.length ? a : b);
        if (longest.content.length <= 40) throw new Error('吃咩的角色资料过长，请精简挂载的世界书');
        longest.content = compact(longest.content, Math.max(40, longest.content.length - Math.max(100, json.length - budget)));
        json = JSON.stringify(history);
    }
    return json + '\n' + records;
}

export async function generateMeals(input: MealInput, api: APIConfig): Promise<MealProposal> {
    const config = checkedApi(api);
    const background = await buildMealBackground(input);
    const messages = mealMessages(background, input.date, input.time);
    if (input.historical) {
        messages[messages.length - 1].content = '补记你当地 ' + input.date + ' 00:00 至 ' + input.time
            + ' 的饮食。该日已结束，结合当天的聊天和安排补齐漏掉的餐点。只输出 meals，条目只含 time、kind、food 和可选 note。';
    }
    const result = await safeFetchJson(config.baseUrl + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + config.apiKey },
        body: JSON.stringify({ model: config.model, messages, temperature: config.temperature, stream: config.stream }),
    }, 0, 60000, {
        appName: '吃咩', charId: input.char.id, charName: input.char.name, purpose: input.historical ? '补记往日饮食' : '记录饮食与惦记',
    });
    const proposal = parseMealProposal(extractContent(result), input.time, input.date);
    if (!input.historical) return proposal;
    return { meals: proposal.meals.map(({ time, kind, food, note }) => ({ time, kind, food, note })) };
}

export async function generateMealImage(char: CharacterProfile, prompt: string, provider: 'nai' | 'gpt'): Promise<string> {
    if (!prompt.trim()) throw new Error('缺少食物画面描述');
    const { buildNaiRequest } = await import('./nai');
    const { generateNaiImages, loadNaiState } = await import('./naiService');
    const saved = await loadNaiState();
    const parameters: Record<string, unknown> = { ...saved.parameters, n_samples: 1 };
    // A prior imported request can already contain another subject's references.
    for (const key of Object.keys(parameters)) {
        if (/^(director_reference_|reference_|characterPrompts)/.test(key)) delete parameters[key];
    }
    const state = { ...saved, provider, parameters, presets: provider === 'gpt' ? [] : saved.presets };
    const request = buildNaiRequest(state, char.id, 'food focus, no humans, ' + prompt,
        'people, hands, text, watermark', undefined, { photoType: 'food' });
    const [image] = await generateNaiImages(state, request, undefined,
        { useSavedReferences: true, charId: char.id, omitPeople: true });
    if (!image?.token) throw new Error('没有收到食物照片');
    return image.token;
}
