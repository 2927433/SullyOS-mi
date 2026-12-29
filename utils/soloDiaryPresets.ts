import type { CharacterProfile, UserProfile } from '../types';
import { buildEnabledPresetBlock } from './promptPresetBridge';

/** Only expand names for this entry. The stored preset remains unchanged. */
export async function diaryPresetText(char: CharacterProfile, user: UserProfile): Promise<string> {
    const block = await buildEnabledPresetBlock('diary', char.id, '日记文风（保持下文要求的输出格式）');
    return block.replace(/\{\{\s*(char|user)\s*\}\}/gi, (_, key: string) =>
        key.toLowerCase() === 'char' ? char.name : user.name);
}

// The journal can be open for a different character than the active chat.
// Pass the requested scope once, without changing the chat or persisting navigation state.
let pendingCharacter: string | undefined;

export function openDiaryPresets(characterId: string) {
    pendingCharacter = characterId;
}

export function consumeDiaryPresetTarget(): string | undefined {
    const target = pendingCharacter;
    pendingCharacter = undefined;
    return target;
}
