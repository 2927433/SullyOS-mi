import { describe, expect, it } from 'vitest';
import { describeSky, formatSpot, pairAspects, placements, suggestBirthday } from './stellarReading';

describe('星测 · 资料整理',()=>{
    it.each([
        ['生日：4月2日','04-02'],
        ['出生于 2004年4月22日','2004-04-22'],
        ['Date of Birth: 1994/6/2','1994-06-02'],
        ['【生日】2004.02.29\n生日 2004-02-29','2004-02-29'],
        ['自 2022-11-10 起在车站工作',''],
        ['生日：2003-02-29',''],
        ['生日：2021-03-21\n生日：2021-03-22',''],
        ['birthday: 1997-13-09',''],
    ])('日期有明确标签、有效且唯一才建议生日 %s',(text,expected)=>{
        expect(suggestBirthday(text)).toBe(expected);
    });

    it('只填月日不补年份和星位，完整日期遇换座不推断太阳',()=>{
        expect(placements({date:''})).toEqual([]);
        expect(placements({date:'02-30'})).toEqual([]);
        const simple=placements({date:'04-22'});
        expect(simple).toEqual([{body:'太阳',sign:'金牛座'}]);
        expect(describeSky(simple)).toBe('读者 太阳金牛座');
        expect(describeSky(simple,[])).toBe('读者 太阳金牛座\n角色 生日未知');
        const uncertain=placements({date:'2024-03-20'});
        expect(uncertain.some(p=>p.body==='太阳')).toBe(false);
        expect(describeSky(uncertain,simple)).not.toMatch(/°|上升|偏差|读者 ×/);
    });

    it('只把必要星位和前四个最紧密相位交给模型，地点、时区和生辰保留在本地',()=>{
        const b={date:'2004-04-22',time:'08:05',place:'自定义地点',zone:'Asia/Shanghai',lat:34.2,lon:108.93};
        const mine=placements(b);
        const theirs=placements({...b,time:'08:07'});
        expect(formatSpot({body:'太阳',sign:'白羊座',degree:0.125})).toBe('白羊座 0°07′');
        expect(pairAspects(mine,theirs)).toHaveLength(4);
        const info=describeSky(mine,theirs);
        expect(info.match(/偏差/g)).toHaveLength(4);
        expect(info).toMatch(/读者 太阳金牛座.*上升.*\n角色 太阳金牛座.*上升.*\n读者 × 角色/);
        expect(info).not.toMatch(/2004|08:05|08:07|自定义地点|Asia|Shanghai|34\.2|108\.93/);
    });
});
