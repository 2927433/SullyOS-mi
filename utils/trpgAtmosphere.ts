import type { GameAtmosphere, GameSession, GameTheme } from '../types';
import type { PlayKind } from './trpgStories';

const styles = {
    ink: ['古风山水', 'Chinese ink wash painting, mountains, ancient Chinese architecture, rice paper, vermilion lanterns'],
    case: ['悬疑卷宗', 'muted steel blue, detective mystery, cinematic chiaroscuro, deep shadows'],
    shade: ['灵异夜色', 'eerie moonlit night, dark blue forest, mist, lone red lantern, atmospheric horror'],
    love: ['恋爱胶片', 'rose gold sunset, soft film grain, romantic slice of life, warm light'],
    daily: ['日常随笔', 'watercolor, quiet street corner, morning sunlight, pale sage green'],
    cyber: ['未来都市', 'futuristic city, neon cyan and violet, rainy night, reflective glass'],
    fantasy: ['西幻绘卷', 'storybook landscape, fantasy castle, parchment, gold leaf, painterly sky'],
} satisfies Record<GameAtmosphere, string[]>;

export const atmospheres=Object.keys(styles) as GameAtmosphere[];
export function sceneName(key: GameAtmosphere) { return styles[key][0]; }
export function legacyTheme(key: GameAtmosphere):GameTheme {
    if(key==='ink'||key==='fantasy')return 'fantasy';
    if(key==='shade')return 'horror';
    if(key==='cyber')return 'cyber';
    return 'modern';
}
interface Input {title:string; worldSetting?:string; playKind?:PlayKind; theme?:GameTheme; atmosphere?:GameAtmosphere}
export function sceneFor({title,worldSetting,playKind,theme,atmosphere}:Input):GameAtmosphere {
    if(atmosphere && atmospheres.includes(atmosphere))return atmosphere;
    const text=title+' '+(worldSetting||'').slice(0,600);
    if(/武侠|水墨|古风|古时|江湖|古代|修仙|宫廷|掌门|客栈|剑客|江南|山庄|侠客|衙门|长安|镖局|门派|皇城|wuxia/i.test(text))return 'ink';
    if(/诡异|灵异|鬼魂|怨灵|克苏鲁|恐怖|惊悚|闹鬼|怪谈|阴宅|妖怪|亡灵|haunted|horror/i.test(text)||theme==='horror')return 'shade';
    if(/赛博|机甲|末世|废土|霓虹都市|太空|星舰|仿生人|宇宙飞船|cyberpunk/i.test(text)||theme==='cyber')return 'cyber';
    if(playKind==='romance')return 'love';
    if(/高奇幻|魔法|西幻|魔龙|精灵|蒸汽朋克|西部拓荒|骑士团|fantasy/i.test(text)||theme==='fantasy')return 'fantasy';
    if(playKind==='mystery'||playKind==='murder'||/侦探|悬疑|凶案|推理|密室|罪案|刑警|谋杀|谜案|detective/i.test(text))return 'case';
    if(/恋爱|初恋|告白|约会|浪漫|romance/i.test(text))return 'love';
    return playKind==='infinite'?'cyber':'daily';
}

export function coverIdea(scene:GameAtmosphere,title:string,lore:string) {
    const hints=[
        [/下雪|风雪|大雪|雪地|雪夜|雪山/,'snowfall, snow-covered landscape'],
        [/电梯|酒店/,'hotel elevator, illuminated doorway'],
        [/地铁|列车|车站|末班车/,'train platform'],
        [/海边|海风|海岸|沙滩/,'seaside'],
        [/面包/,'bakery storefront'],
        [/山路|山道|山中/,'mountain trail'],
        [/剧院|舞台/,'old theater, curtains'],
        [/校园|教室/,'school building'],
        [/电话|手机/,'telephone'],
        [/暴雨|雨夜|下雨/,'rain'],
        [/书店|图书馆/,'bookshelves'],
    ] as const;
    const description=[title,lore].join(' ').trim().slice(0,240);
    return ['scenery, no humans, wide shot, panoramic landscape, main subject on the right',styles[scene][1],
        ...hints.filter(([re])=>re.test(description)).map(([,hint])=>hint),description].filter(Boolean).join(', ');
}

export const loadScene=(game:GameSession):GameSession=>({...game,atmosphere:sceneFor(game)});
