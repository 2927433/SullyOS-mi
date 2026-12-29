export const DEFAULT_SOLO_DIARY_GUIDE = `用自己的语气写给自己。今天真正挂心的是什么？可以只记一个动作、一句没说出口的话，或者写几行就停。不必交代完整的一天，也不必总结感悟。
先从自己的生活里取材。日程只作线索，区分打算与实际进展。允许普通小事、矛盾、走神和没做完的事。没有依据时不要虚构重要经历、关系或共同回忆。
想到对方就自然写下来，用你平时的称呼。可以整篇都没有提到对方，也不要为了“独立”而刻意完全排除用户。别把每件事都写成思念，不套用固定的开头、转折和结尾。`;
export function getSoloDiaryGuide(settings: {writingGuide?: string}) {
  return settings.writingGuide?.trim() || DEFAULT_SOLO_DIARY_GUIDE;
}
