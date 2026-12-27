import React from 'react';
import { Heart, PaperPlaneTilt, Play, Plus, SkipForward } from '@phosphor-icons/react';
import type { DailyMusicRecommendation, DailyMusicRecommendationItem } from '../../utils/dailyMusicRecommendation';
import { C } from './MusicUI';
import TokenImg from '../../components/os/TokenImg';

interface Props {
  recommendation: DailyMusicRecommendation;
  charName: string;
  currentId?: number | null;
  playing?: boolean;
  likedIds?: Set<number>;
  skippedIds?: Set<number>;
  onPlay: (item: DailyMusicRecommendationItem, index: number) => void;
  onLike?: (item: DailyMusicRecommendationItem) => void;
  onSkip?: (item: DailyMusicRecommendationItem) => void;
  onAddToPlaylist?: (item: DailyMusicRecommendationItem) => void;
  onSendToChat?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}

const DailyMusicCard: React.FC<Props> = ({
  recommendation, charName, currentId = null, playing = false, likedIds, skippedIds,
  onPlay, onLike, onSkip, onAddToPlaylist, onSendToChat, onRefresh, refreshing = false,
}) => (
  <section className="mx-3 mb-4 rounded-3xl overflow-hidden relative" style={{ background: `linear-gradient(145deg, ${C.primary}16, ${C.sakura}18 48%, ${C.lavender}16)`, border: `1px solid ${C.sakura}55`, boxShadow: `0 6px 24px ${C.glow}22` }} aria-label={`${charName}的今日音乐推荐`}>
    <div className="px-4 pt-4 pb-3 flex items-start gap-3">
      <div className="flex-1 min-w-0"><div className="text-[9px] tracking-[0.24em] uppercase" style={{ color: C.muted }}>CHAR DAILY PICK</div><h2 className="text-base font-semibold mt-1 truncate" style={{ color: C.text }}>{charName}的今日推荐</h2><p className="text-[10px] mt-1" style={{ color: C.muted }}>{recommendation.dateKey} · {recommendation.items.length} 首</p></div>
      {onRefresh && <button type="button" onClick={onRefresh} disabled={refreshing} className="rounded-full px-2.5 py-1 text-[10px] disabled:opacity-50" style={{ color: C.primary, background: `${C.primary}12`, border: `1px solid ${C.primary}25` }}>{refreshing ? '生成中…' : '换一组'}</button>}
    </div>
    <div className="px-3 pb-2 space-y-1.5">
      {recommendation.items.map((item, index) => { const song = item.song; const active = currentId === song.id; const liked = likedIds?.has(song.id); const skipped = skippedIds?.has(song.id); return (
        <div key={`${song.id}-${index}`} className={`rounded-2xl px-2.5 py-2 flex items-center gap-2 ${skipped ? 'opacity-45' : ''}`} style={{ background: active ? `${C.glow}22` : 'rgba(255,255,255,0.52)', border: `1px solid ${active ? C.glow + '55' : C.faint + '20'}` }}>
          <button type="button" onClick={() => onPlay(item, index)} className="shrink-0 w-10 h-10 rounded-xl overflow-hidden relative" aria-label={`播放${song.name}`}>{song.albumPic ? <TokenImg value={song.albumPic} className="w-full h-full object-cover" alt="" /> : <div className="w-full h-full flex items-center justify-center" style={{ background: `linear-gradient(135deg, ${C.primary}, ${C.accent})`, color: 'white' }}><Play size={15} weight="fill" /></div>}{active && playing && <span className="absolute inset-0 flex items-center justify-center bg-black/20 text-white"><Play size={13} weight="fill" /></span>}</button>
          <button type="button" onClick={() => onPlay(item, index)} className="flex-1 min-w-0 text-left"><div className="text-[12px] truncate" style={{ color: active ? C.primary : C.text, fontWeight: active ? 600 : 500 }}>{song.name}</div><div className="text-[9.5px] truncate mt-0.5" style={{ color: C.muted }}>{song.artists || '未知歌手'}{song.source === 'shared' ? ' · 你分享过' : ''}</div>{item.reason && <div className="text-[9px] truncate mt-1 italic" style={{ color: C.faint }}>{item.reason}</div>}</button>
          {onLike && <button type="button" onClick={() => onLike(item)} className="p-1.5" aria-label={liked ? '取消喜欢' : '喜欢'} style={{ color: liked ? C.sakura : C.faint }}><Heart size={15} weight={liked ? 'fill' : 'regular'} /></button>}
          {onSkip && <button type="button" onClick={() => onSkip(item)} className="p-1.5" aria-label="跳过" style={{ color: skipped ? C.primary : C.faint }}><SkipForward size={15} /></button>}
          {onAddToPlaylist && <button type="button" onClick={() => onAddToPlaylist(item)} className="p-1.5" aria-label="加入角色歌单" style={{ color: C.faint }}><Plus size={16} /></button>}
        </div>); })}
    </div>
    <div className="px-4 py-3 flex items-center justify-between gap-2" style={{ borderTop: `1px solid ${C.sakura}22` }}><span className="text-[10px] truncate" style={{ color: C.muted }}>喜欢或跳过会影响之后的选曲</span>{onSendToChat && <button type="button" onClick={onSendToChat} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] text-white" style={{ background: `linear-gradient(135deg, ${C.primary}, ${C.accent})`, boxShadow: `0 2px 9px ${C.glow}35` }}><PaperPlaneTilt size={13} weight="fill" />发到聊天</button>}</div>
  </section>
);

export default DailyMusicCard;
