import { describe, expect, it, vi } from 'vitest';
import { aspects, birthIssue, chart, cities, zodiac, type Placement } from './stellarChart';

describe('星测 · 出生地本地排盘', () => {
    const noon = {date:'2000-01-01', time:'12:00', zone:'UTC'};

    it('keeps the legacy month-day labels for profiles including leap days',()=>{
        expect(zodiac('2004-04-22')).toBe('金牛座');
        expect(zodiac('04-19')).toBe('白羊座');
        expect(zodiac('04-20')).toBe('金牛座');
        expect(zodiac('02-29')).toBe('双鱼座');
        expect(zodiac('12-31')).toBe('摩羯座');
        expect(zodiac('01-19')).toBe('摩羯座');
        expect(zodiac('01-20')).toBe('水瓶座');
        expect(chart({date:'04-22'})).toEqual([]);
        for (const date of ['2001-02-29','00-08','12-32','2010-13-01','']) {
            expect(zodiac(date)).toBe('');
            expect(chart({date})).toEqual([]);
            expect(birthIssue({date})).toBeTruthy();
        }
    });

    it('returns apparent tropical geocentric longitudes and the eastern horizon at Greenwich',()=>{
        const spy = vi.spyOn(globalThis,'fetch').mockRejectedValue(new Error('network forbidden'));
        try {
            const result = chart({...noon,lat:51.4779,lon:0});
            expect(result.map(p=>p.sign)).toEqual(['摩羯座','天蝎座','白羊座','射手座','水瓶座']);
            expect(result.map(p=>p.body)).toEqual(['太阳','月亮','上升','金星','火星']);
            const fixture = [280.37,223.32,24.27,241.57,327.96];
            result.forEach(({longitude,degree},i)=>{
                expect(Math.abs(longitude! - fixture[i])).toBeLessThan(.05);
                expect(degree).toBeCloseTo(longitude! % 30);
            });
            expect(spy).not.toHaveBeenCalled();
        } finally { spy.mockRestore(); }
    });

    it('uses the historical local time and accounts for summer time and date rollovers',()=>{
        const summer={...noon,date:'2024-06-01'};
        const planets = (b: typeof noon) => chart(b).filter(p=>p.body!=='上升');
        expect(planets({...summer,time:'08:00',zone:'America/New_York'})).toEqual(planets(summer));
        expect(planets({...noon,time:'07:00',zone:'America/New_York'})).toEqual(planets(noon));
        expect(planets({...noon,time:'00:00',date:'2000-01-02',zone:'Asia/Tokyo'}))
            .toEqual(planets({...noon,time:'15:00'}));
        expect(chart({date:noon.date,time:'20:00',place:'北京'})).toEqual(chart({...noon,lat:39.9,lon:116.41}));
        expect(cities.every(c=>birthIssue({date:noon.date,...c})==='')).toBe(true);
    });

    it('does not silently normalize an impossible or ambiguous local time',()=>{
        const ny={zone:'America/New_York',lat:40.71,lon:-74};
        for (const b of [
            {...ny,date:'2024-03-10',time:'02:30'},
            {...ny,date:'2024-11-03',time:'01:30'},
            {...noon,zone:'Not/Here'}, {...noon,time:'25:09'}, {...noon,lon:-182}, {...noon,lat:NaN},
            {date:'2011-12-30',zone:'Pacific/Apia'},
        ]) {
            expect(birthIssue(b)).toBeTruthy();
            expect(chart(b)).toEqual([]);
        }
        expect(birthIssue({...ny,date:'2024-11-03',time:'02:30'})).toBe('');
        expect(birthIssue({...noon,date:'9999-12-31'})).toBe('');
    });

    it('hides uncertain signs, degrees and ascendant for incomplete data',()=>{
        for (const b of [{date:'2024-03-20'}, {date:'2024-03-20',zone:'UTC'}, {date:'2024-03-20',time:'08:30'}]) {
            const result = chart(b);
            expect(result.length).toBeGreaterThan(0);
            expect(result.some(p=>p.body==='太阳'||p.body==='上升')).toBe(false);
            result.forEach(p=>{
                expect(p.degree).toBeUndefined();
                expect(p.longitude).toBeUndefined();
            });
        }
        expect(chart(noon).map(p=>p.body)).toEqual(['太阳','月亮','金星','火星']);
        expect(chart({date:'2004-04-22'})).toContainEqual({body:'太阳',sign:'金牛座'});
        expect(chart({...noon,lat:0,lon:0}).find(p=>p.body==='上升')?.sign).toBe('白羊座');
    });

    it('uses circular separation, reports deviation, and omits uncertain or duplicate aspects',()=>{
        const p = (longitude?:number):Placement => ({body:'太阳',sign:'白羊座',longitude});
        expect(aspects([p(359)],[p(2),p(58),p(89),p(120.5),p(180.1),p(169),p()]))
            .toEqual(['太阳 × 太阳 · 刑相（偏差 0.0°）','太阳 × 太阳 · 六合（偏差 1.0°）',
                '太阳 × 太阳 · 对冲（偏差 1.1°）','太阳 × 太阳 · 拱相（偏差 1.5°）','太阳 × 太阳 · 合相（偏差 3.0°）']);
        const same = [p(0),p(6),p()];
        expect(aspects(same,same)).toHaveLength(1);
    });
});
