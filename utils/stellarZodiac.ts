/** Month/day labels for chat and profiles. Precise natal positions live in the lazy chart module. */
export const signs = ['白羊座', '金牛座', '双子座', '巨蟹座', '狮子座', '处女座',
    '天秤座', '天蝎座', '射手座', '摩羯座', '水瓶座', '双鱼座'];
const boundaries = [20, 19, 21, 20, 21, 22, 23, 23, 23, 24, 23, 22];

export function zodiac(date: string): string {
    const match = /^(?:(\d{4})-)?(\d{2})-(\d{2})$/.exec(date);
    if (!match) return '';
    // Use a leap year for profiles where only the month and day are known.
    const year = Number(match[1] ?? 2000);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    if (!year || month < 1 || month > 12 || day < 1 ||
        day > [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]) return '';
    return signs[(month + (day < boundaries[month - 1] ? 8 : 9)) % 12];
}
