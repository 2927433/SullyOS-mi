import type { CharacterProfile, UserProfile } from '../types';
import { buildEnabledPresetBlock } from './promptPresetBridge';

let target: string | undefined;

export function openPenPresets(charId = '') {
    target = charId;
}

export function consumePenPresetTarget() {
    const id = target;
    target = undefined;
    return id;
}

export async function penStyle(char: CharacterProfile | undefined, user: UserProfile) {
    const preset = await buildEnabledPresetBlock('novel', char?.id, '笔友会文风（保留本次任务的叙述者和输出格式）');
    return preset.replace(/\{\{\s*(char|user)\s*\}\}/gi, (_, who: string) =>
        who.toLowerCase() === 'char' ? char?.name || '故事主角' : user.name);
}
