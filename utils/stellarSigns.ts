import type { Birth } from './stellarChart';
import { signs, zodiac } from './stellarZodiac';

const birthKey = (id?:string) => id ? 'stellar:birth:char:'+id : 'stellar:birth:self';
type Profile = Birth & { sun?: string };

// A missing key means the old profile has never been edited. An empty date
// is an intentional reset and must not resurrect a legacy birthday.
export function readBirth(id?:string):Profile {
    try {
        const raw = localStorage.getItem(birthKey(id));
        if (raw !== null) {
            const data = JSON.parse(raw);
            return typeof data?.date === 'string' ? data : {date:''};
        }
        const date = id ? JSON.parse(localStorage.getItem('sullyos_mi_nuomi_char_birthdates') || '{}')?.[id]
            : localStorage.getItem('sullyos_mi_nuomi_star_birthdate');
        if (typeof date === 'string' && zodiac(date)) return { date };
    } catch { /* No usable local profile */ }
    return {date:''};
}

export function writeBirth(id:string|undefined, birth:Birth, sun?:string) {
    localStorage.setItem(birthKey(id), JSON.stringify({...birth, sun: sun ?? ''}));
}

export function getStellarSigns(charId:string):string {
    if (!charId) return '';
    const label = (b:Profile) => b.sun === undefined ? zodiac(b.date) : signs.includes(b.sun) ? b.sun : '';
    const me = label(readBirth()), them = label(readBirth(charId));
    return me && them ? '你是'+them+'，对方是'+me : '';
}
