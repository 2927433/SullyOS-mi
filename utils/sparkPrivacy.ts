import type {SparkConfig} from './sparkTypes';

const privateDetail = /私密|保密|惊喜|秘密|住址|密码|验证码|密钥|联系方式|身份证|电话号码|门牌|病历|真实身份|隐藏身份|另一个身份|不为人知|仅.{0,12}知情|私聊记录|secret|surprise|password|true identity|alter ego|https?:\/\/|data:|blobref:|(?:\d[ -]?){8}/i;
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
