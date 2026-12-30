import type {CharacterProfile, UserProfile} from '../types';
import type {SparkConfig} from './sparkTypes';
import {ContextBuilder, type ContextMessage} from './context';
import {expandWorldbookMacros} from './worldbook';

const privateDetail = /私密|保密|惊喜|秘密|住址|密码|验证码|密钥|联系方式|身份证|电话号码|门牌|病历|真实身份|隐藏身份|另一个身份|不为人知|仅.{0,12}知情|私聊记录|secret|surprise|password|true identity|alter ego|https?:\/\/|data:|blobref:|(?:\d[ -]?){8}/i;
const relations = /家人|家族|家庭|亲属|父[母亲]|母亲|兄[长弟]|哥哥|姐姐|妹妹|弟弟|姐妹|养子|养女|监护人|搭档|朋友|好友|同学|同事|同伴|同僚|队友|战友|室友|发小|导师|师[兄弟姐妹]|同门|人际|关系|挚友|friend|sibling|brother|sister|family|colleague|parent|team|partner|classmate|mentor|relationship|roommate/i;
const compact = (value:string) => value.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{Cf}]/gu,'');
const identityLink = /(?:代号|化名|真名|本名|马甲)(?:其实)?(?:是|叫|为|[：:])|本名其实|就是那个蒙面|白天是.{1,30}夜[里晚]是|code ?name (?:is|was)|unmasked as|also known as|under the mask|real name is/i;

// Compile only the active character's exclusions. Never serialize the list as
// a negative prompt: both the request and generated prose use this predicate.
export function sparkPrivacy(config:Pick<SparkConfig,'world'>) {
    const terms = (config.world?.secrets || '').slice(0,500).split(/[,，、;；\r\n]/).map(compact).filter(Boolean);
    return (value:string) => {
        if (!value) return false;
        if (privateDetail.test(value) || identityLink.test(value)) return true;
        if (!terms.length) return false;
        const normalized = compact(value);
        return terms.some(t => normalized.includes(t));
    };
}

export function sparkMaterials(char:CharacterProfile, user:UserProfile, config:SparkConfig, extracting=false) {
    const blocked = sparkPrivacy(config);
    const name = blocked(char.name) ? '本账号' : char.name;
    const clean = (raw='') => {
        if (!raw) return '';
        const safe = (s:string) => !blocked(s) && !(user.name && s.includes(user.name)) && !/\{\{\s*user\s*\}\}/i.test(s);
        // Keep an unrelated public sentence on a mixed line. Never split a
        // private sentence on commas or send the rest of its identity mapping.
        // Each line is newline-free, so a temporary newline can mark a break
        // without losing punctuation or consuming spaces after Chinese marks.
        return raw.split(/\r?\n/).map(line => safe(line) ? line :
            line.replace(/[。！？；;](?!$)|[.!?]\s+/g, mark => mark[0]+'\n')
                .split('\n').filter(safe).join(' ')).join('\n').trim();
    };
    const expand = (value:string) => expandWorldbookMacros(value, name, '机主');
    const system = expand(clean(char.systemPrompt));
    const worldview = expand(clean(char.worldview));
    const world = config.world;
    const fields = ([
        ['世界背景',world?.background?.slice(0,1600)], ['时间线',world?.timeline?.slice(0,400)],
        ['公开身份',world?.publicIdentity?.slice(0,400)], ['公开互动规则',world?.rules?.slice(0,800)],
    ] as const).map(([title,value]) => [title,expand(clean(value))] as const).filter(([,v])=>v);
    const supplement = fields.length ? '本角色的 ins 补充设定：\n' +
        fields.map(([title,v])=>title+'：'+v).join('\n') : '';
    // Only selected, confirmed text belongs in the prompt. Search snippets,
    // URLs and unconfirmed drafts never become part of the character profile.
    const adopted = (config.lore || []).map(r => clean(r.content)).filter(Boolean);
    const reference = adopted.length ? '已采纳的公开资料（只作背景参考）：\n' + adopted.join('\n') : '';
    const priority = supplement || reference || extracting
        ? '设定冲突时依次以角色个人设定、挂载世界书、ins 补充设定、公开资料为准。只补缺，不改写本地设定。' : '';
    const books = (char.mountedWorldbooks || []).filter(b=>!b.disable).map(book => {
        const title = clean(book.title), category = clean(book.category);
        let content = clean(book.content);
        // A manual directory search can find relationship entries even when
        // the simulated post doesn't mention their keyword. Never persist this
        // temporary change or force the probability/disabled flags.
        const directory = extracting && (book.constant === false || book.constant == null && book.key?.length)
            && relations.test([title,category,content].join('\n'));
        if (directory && !relations.test(title+' '+category)) {
            content = content.split(/\r?\n/).filter(line=>relations.test(line)).join('\n');
        }
        return {...book, title, category, content, ...(directory ? {constant:true} : {})};
    });
    const originals = [system,worldview,...fields.map(f=>f[1]),...books.map(b=>expand(b.content))].filter(Boolean);
    function messages(task:string, instructions:string) {
        return ContextBuilder.buildWorldbookRequest<ContextMessage>({
            books, charName:name, userName:'机主', history:[{role:'user', content:task}],
            render:({before,after},history) => [{
                role:'system',
                content:[before,name,system,worldview,after,supplement,reference,priority,instructions].filter(Boolean).join('\n'),
            },...history],
        });
    }
    return {blocked,clean,originals,messages};
}
