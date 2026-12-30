const addressKey = (id: string) => 'sully:guidebook:address:' + id;
export const GUIDE_ADDRESS_LIMIT = 24;

// Keep private forms of address with the other per-character guidebook settings.
const valid = (value: string) => value.length <= GUIDE_ADDRESS_LIMIT && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value);

export function readGuideAddress(id: string): { value: string; warning?: string } {
    if (!id) return { value: '' };
    try {
        const value = localStorage.getItem(addressKey(id));
        if (value === null) return { value: '' };
        if (!valid(value)) return { value: '', warning: '原称呼格式有误，请重新填写。' };
        return { value: value.trim() };
    } catch {
        return { value: '', warning: '暂时无法读取称呼，请重新打开设置再试。' };
    }
}

export function getGuideAddress(id: string): string {
    return readGuideAddress(id).value;
}

export function setGuideAddress(id: string, value: string): void {
    if (!id) throw new Error('请先选择角色');
    if (!valid(value)) throw new Error('请填写简短的单行称呼');
    const text = value.trim();
    if (text) localStorage.setItem(addressKey(id), text);
    else localStorage.removeItem(addressKey(id));
}
