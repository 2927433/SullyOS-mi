import {
    Body, CombineRotation, Ecliptic, GeoVector, MakeTime, Observer,
    Rotation_ECT_EQD, Rotation_EQD_HOR,
} from 'astronomy-engine';
import { signs, zodiac } from './stellarZodiac';

export { zodiac } from './stellarZodiac';

export interface Birth {
    date: string;
    time?: string;
    place?: string;
    zone?: string;
    lat?: number;
    lon?: number;
}

export interface Placement {
    body: string;
    sign: string;
    /** Degrees within the sign, and tropical longitude in [0, 360). */
    degree?: number;
    longitude?: number;
}

// Approximate city centres. IANA zone1970.tab for principal timezone locations.
// The editor can supply more precise coordinates. No remote geocoding.
const locations: [string, number, number, string?][] = [
    ['北京', 39.9, 116.41], ['上海', 31.23, 121.47], ['广州', 23.13, 113.26],
    ['深圳', 22.54, 114.06], ['杭州', 30.27, 120.15], ['成都', 30.66, 104.07],
    ['重庆', 29.56, 106.55], ['南京', 32.06, 118.8], ['武汉', 30.59, 114.3],
    ['西安', 34.26, 108.94], ['天津', 39.12, 117.2], ['长沙', 28.23, 112.94],
    ['郑州', 34.75, 113.63], ['福州', 26.07, 119.3], ['厦门', 24.48, 118.09],
    ['沈阳', 41.8, 123.43], ['哈尔滨', 45.8, 126.53], ['长春', 43.82, 125.32],
    ['石家庄', 38.04, 114.51], ['济南', 36.65, 117.12], ['青岛', 36.07, 120.38],
    ['大连', 38.91, 121.61], ['苏州', 31.3, 120.59], ['宁波', 29.87, 121.55],
    ['昆明', 25.04, 102.71], ['合肥', 31.82, 117.23], ['南昌', 28.68, 115.86],
    ['南宁', 22.82, 108.37], ['贵阳', 26.65, 106.63], ['海口', 20.04, 110.32],
    ['太原', 37.87, 112.55], ['呼和浩特', 40.84, 111.75], ['兰州', 36.06, 103.83],
    ['西宁', 36.62, 101.78], ['银川', 38.49, 106.23], ['乌鲁木齐', 43.83, 87.62],
    ['拉萨', 29.65, 91.13], ['香港', 22.28, 114.15, 'Asia/Hong_Kong'],
    ['澳门', 22.2, 113.55, 'Asia/Macau'], ['台北', 25.05, 121.5, 'Asia/Taipei'],
    ['东京', 35.65, 139.74, 'Asia/Tokyo'], ['大阪', 34.69, 135.5, 'Asia/Tokyo'],
    ['京都', 35.01, 135.77, 'Asia/Tokyo'], ['首尔', 37.55, 126.97, 'Asia/Seoul'],
    ['新加坡', 1.28, 103.85, 'Asia/Singapore'], ['曼谷', 13.75, 100.52, 'Asia/Bangkok'],
    ['纽约', 40.71, -74.01, 'America/New_York'], ['芝加哥', 41.85, -87.65, 'America/Chicago'],
    ['洛杉矶', 34.05, -118.24, 'America/Los_Angeles'], ['旧金山', 37.77, -122.42, 'America/Los_Angeles'],
    ['西雅图', 47.61, -122.33, 'America/Los_Angeles'], ['多伦多', 43.65, -79.38, 'America/Toronto'],
    ['温哥华', 49.27, -123.12, 'America/Vancouver'], ['伦敦', 51.51, -0.13, 'Europe/London'],
    ['巴黎', 48.87, 2.33, 'Europe/Paris'], ['柏林', 52.5, 13.37, 'Europe/Berlin'],
    ['罗马', 41.9, 12.48, 'Europe/Rome'], ['莫斯科', 55.76, 37.62, 'Europe/Moscow'],
    ['悉尼', -33.87, 151.22, 'Australia/Sydney'], ['墨尔本', -37.82, 144.97, 'Australia/Melbourne'],
    ['奥克兰', -36.87, 174.77, 'Pacific/Auckland'],
];
export const cities = locations.map(([place, lat, lon, zone = 'Asia/Shanghai']) => ({ place, lat, lon, zone }));

const HOUR = 3600000;
const DAY = 24 * HOUR;

type Window = { start: number; end: number };
type Resolved = { error: string } | Window;

// Birthplaces are historical wall times. The ordinary chat clock picks one
// instant in repeated hours. Here we must detect both and reject clock gaps.
// Use Intl's IANA database independently of the phone's own clock and DST.
function resolve(b: Birth): Resolved {
    if (b.date?.length !== 10 || !zodiac(b.date)) return { error: '请检查出生年月日' };
    if (b.time && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(b.time))
        return { error: '请检查出生时间' };
    if (b.lat != null && (!Number.isFinite(b.lat) || Math.abs(b.lat) > 90))
        return { error: '纬度应在 -90 到 90 之间' };
    if (b.lon != null && (!Number.isFinite(b.lon) || Math.abs(b.lon) > 180))
        return { error: '经度应在 -180 到 180 之间' };
    const wall = Date.parse(b.date + 'T' + (b.time || '00:00') + 'Z');
    const zone = b.zone || cities.find(city => city.place === b.place)?.zone;
    if (!zone) {
        // Anywhere from UTC+14 to UTC-12. Time of day may also be unknown.
        return {start:wall - 14 * HOUR, end:wall + 12 * HOUR + (b.time ? 0 : DAY)};
    }
    let clock: Intl.DateTimeFormat;
    try {
        clock = new Intl.DateTimeFormat('en-GB', {
            timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit',
            hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23',
        });
    } catch { return { error: '请填写有效时区，例如 Asia/Shanghai' }; }
    function local(ts: number) {
        const parts = Object.fromEntries(clock.formatToParts(ts).map(p => [p.type,p.value]));
        const date = new Date(0);
        date.setUTCFullYear(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
        date.setUTCHours(Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
        return date.getTime();
    }
    const offsets = new Set([wall - DAY, wall, wall + DAY, wall + 2 * DAY].map(t => local(t) - t));
    if (!b.time) {
        // Use the widest possible span over a clock change. Never invent an
        // exact noon, a Moon sign on an ingress day, or a rising sign.
        if (![...offsets].some(delta => {
            const noon = local(wall + 12 * HOUR - delta);
            return wall <= noon && noon < wall + DAY;
        }))
            return {error:'请确认当地出生日期'};
        return {start:wall - Math.max(...offsets), end:wall + DAY - Math.min(...offsets)};
    }
    const candidates = [...offsets].map(delta => wall - delta).filter(t => local(t) === wall);
    if (!candidates.length) return { error: '当地调钟跳过了这个时间，请核对或留空' };
    if (candidates.length > 1) return { error: '当地调钟使这个时间出现两次，请留空时间' };
    return {start:candidates[0], end:candidates[0]};
}

export function birthIssue(b: Birth): string {
    const resolved = resolve(b);
    return 'error' in resolved ? resolved.error : '';
}

// Rotate the ecliptic x,y basis vectors to the local north, west, zenith
// frame. An ecliptic direction (x,y,0) on the horizon has zero zenith
// component. Of the two solutions pick the eastern one (negative west).
function rising(t: Date, b: Birth): number | undefined {
    const city = cities.find(c => c.place === b.place);
    const lat = b.lat ?? city?.lat;
    const lon = b.lon ?? city?.lon;
    if (lat == null || lon == null || Math.abs(lat) >= 90) return;
    const [u,v] = CombineRotation(Rotation_ECT_EQD(t),Rotation_EQD_HOR(t,new Observer(lat,lon,0))).rot;
    const x = v[2], y = -u[2];
    const west = x * u[1] + y * v[1];
    if (Math.abs(west) < 1e-10) return;
    return (Math.atan2(y,x) * 180 / Math.PI + (west > 0 ? 540 : 360)) % 360;
}

function exact(body: string, longitude: number): Placement {
    return {body, sign: signs[Math.floor(longitude / 30)], longitude, degree:longitude % 30};
}

export function chart(b: Birth): Placement[] {
    const window = resolve(b);
    if ('error' in window) return [];
    const { start, end } = window;
    const samples = [MakeTime(new Date(start))];
    for (let t = start; t < end;) {
        t = Math.min(t + 6 * HOUR, end);
        samples.push(MakeTime(new Date(t)));
    }
    const result: Placement[] = [];
    for (const [body, planet] of [
        ['太阳', Body.Sun], ['月亮', Body.Moon], ['金星', Body.Venus], ['火星', Body.Mars],
    ] as const) {
        const longitudes = samples.map(t => Ecliptic(GeoVector(planet,t,true)).elon);
        const first = exact(body,longitudes[0]);
        if (start === end) {
            result.push(first);
            continue;
        }
        // Leave room at a cusp for small reversals near a planetary station.
        if (longitudes.every(lon => lon % 30 > 0.02 && lon % 30 < 29.98 &&
            signs[Math.floor(lon / 30)] === first.sign)) result.push({body,sign:first.sign});
    }
    if (start === end) {
        const asc = rising(new Date(start), b);
        if (asc !== undefined) result.splice(2, 0, exact('上升',asc));
    }
    return result;
}

// Conventional major aspects. Report actual angular deviation, tightest first.
// A missing degree must not silently turn into 0°.
const major = [[0,'合相'],[60,'六合'],[90,'刑相'],[120,'拱相'],[180,'对冲']] as const;
export function aspects(a: Placement[], b: Placement[]): string[] {
    const matches: {delta:number; label:string}[] = [];
    for (const [i,left] of a.entries()) {
        if (left.longitude === undefined) continue;
        for (const [j,right] of b.entries()) {
            if (right.longitude === undefined || (a === b && i >= j)) continue;
            const arc = Math.abs(left.longitude - right.longitude);
            const gap = Math.min(arc,360 - arc);
            for (const [angle,name] of major) {
                const delta = Math.abs(gap - angle);
                if (delta <= 6) matches.push({
                    delta, label:left.body + ' × ' + right.body + ' · ' + name + '（偏差 ' + delta.toFixed(1) + '°）',
                });
            }
        }
    }
    return matches.sort((x,y) => x.delta - y.delta).map(m => m.label);
}
