import type { GameActionOption, GameAtmosphere, GameLog, GameSession } from '../types';

// The slot, not a translated display label, is the stable key for this adventure.
const ATTRIBUTES: Record<GameAtmosphere, readonly string[]> = {
    ink:     ['内力', '洞察', '轻功'],
    case:    ['体质', '感知', '敏捷'],
    shade:   ['意志', '感知', '敏捷'],
    love:    ['魅力', '共情', '勇气'],
    daily:   ['体力', '观察', '巧手'],
    cyber:   ['耐力', '分析', '反应'],
    fantasy: ['力量', '魔力', '敏捷'],
};

export function attributeNames(atmosphere?: GameAtmosphere): readonly string[] {
    return atmosphere && Array.isArray(ATTRIBUTES[atmosphere]) ? ATTRIBUTES[atmosphere] : ATTRIBUTES.case;
}

export function attributePoints(points?: number[]): number[] {
    if (Array.isArray(points) && points.length === 3 && [1, 2, 3].every(n => points.includes(n))) {
        return [...points];
    }
    return [2, 3, 1];
}

type Roll = NonNullable<GameLog['diceRoll']>;
const validSlot = (index: unknown): index is number => index === 0 || index === 1 || index === 2;

// Natural 1/20 always win. A 17 with +3 reaches 20 but is not a natural 20.
function outcome(face: number, total: number) {
    if (face === 1) return '大失败';
    if (face === 20) return '大成功';
    return total >= 15 ? '成功' : total >= 8 ? '勉强成功' : '失败';
}

export function rollFlavor(face: number) {
    return outcome(face, face);
}

export function rollAction(
    game: Pick<GameSession, 'attributes' | 'atmosphere' | 'diceDisabled'>,
    index?: number, random = Math.random,
): Roll | undefined {
    if (game.diceDisabled) return undefined;
    const result = Math.floor(random() * 20) + 1;
    const check = validSlot(index) ? attributeNames(game.atmosphere)[index] : undefined;
    const bonus = validSlot(index) ? attributePoints(game.attributes)[index] : 0;
    const total = result + bonus;
    return {result, max: 20, check, bonus, total, success: result !== 1 && total >= 8};
}

export function formatRoll({ result, check, bonus = 0 }: Roll): string {
    const total = result + bonus;
    const math = bonus ? ' + ' + (check ? check + ' ' : '') + bonus + ' = ' + total : '';
    return 'D20 ' + result + math + ' · ' + outcome(result, total);
}

const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';

// Old models embedded the action header in the label, e.g. 【敏捷/陷阱】布下绊索.
function parseAction(opt: Record<string, unknown>, label: string, atmosphere?: GameAtmosphere) {
    const legacy = label.match(/^[【\[]\s*(\p{Script=Han}{1,4})\s*[／/·]\s*(\p{Script=Han}{1,4})\s*[】\]]\s*(.+)$/u);
    const attr = clean(opt.attribute) || legacy?.[1] || '';
    const names = attributeNames(atmosphere);
    let slot = validSlot(opt.attribute) ? opt.attribute : names.indexOf(attr);
    if (slot < 0 && legacy) slot = ATTRIBUTES.case.indexOf(attr);
    const skill = clean(opt.skill) || legacy?.[2] || '';
    return {
        label: legacy ? legacy[3].trim() : label,
        ...(validSlot(slot) ? { attribute: slot } : {}),
        ...(/^\p{Script=Han}{1,4}$/u.test(skill) ? { skill } : {}),
    };
}

export function readAction(input: unknown, atmosphere?: GameAtmosphere): GameActionOption | undefined {
    const opt = input && typeof input === 'object' ? input as Record<string, unknown> : {};
    const label = clean(opt.label ?? input);
    if (!label) return;
    const type = opt.type === 'chaotic' || opt.type === 'evil' ? opt.type : 'neutral';
    return {type, ...parseAction(opt, label, atmosphere)};
}

export function actionDetails(option: GameActionOption, index: number, atmosphere?: GameAtmosphere) {
    const action = readAction(option, atmosphere) ?? option;
    return {
        label: action.label,
        attribute: action.attribute ?? (validSlot(index) ? index : 0),
        skill: action.skill ?? (action.type === 'chaotic' ? '出奇' : action.type === 'evil' ? '冒险' : '稳妥'),
    };
}
