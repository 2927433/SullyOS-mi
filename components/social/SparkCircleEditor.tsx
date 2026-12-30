import React, { useState } from 'react';
import { CaretDown, CaretUp, Plus, Trash } from '@phosphor-icons/react';
import type { SparkFriend } from '../../utils/sparkSpaces';
import type { SparkCandidate, SparkCitation } from '../../utils/sparkTypes';

export type CandidateRow = Pick<SparkCandidate, 'source' | 'evidence' | 'citations'> & { friend: SparkFriend; selected: boolean };

export function Sources({pages}: {pages?:SparkCitation[]}) {
  return <>{pages?.map(page => /^https?:\/\//i.test(page.url) &&
    <a key={page.url} className="spset-source" href={page.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
      ↗ {page.title}
    </a>)}</>;
}
const groups = ['家庭', '朋友', '同事', '队友', '其他'];
const knowledge = { public: '仅公开', close: '熟知日常', trusted: '核心知情' } as const;
const groupOf = (friend: SparkFriend) => friend.group?.trim() || '其他';

function FriendRow({ friend, change, options, candidate, select, remove, initiallyOpen }: {
  friend: SparkFriend;
  change: (value: SparkFriend) => void;
  options: string[];
  candidate?: CandidateRow;
  select?: (selected: boolean) => void;
  remove?: () => void;
  initiallyOpen?: boolean;
}) {
  const [open, expand] = useState(!!initiallyOpen);
  const name = friend.name || '新朋友';
  return <div className="spset-friend">
    <div className="spset-friend-line">
      {candidate && <input type="checkbox" aria-label={'选中 ' + name} checked={candidate.selected}
        onChange={e => select?.(e.target.checked)} />}
      <button className="spset-person" aria-label={'编辑朋友 ' + name} aria-expanded={open} onClick={() => expand(!open)}>
        {!candidate && <span className="spset-avatar">{Array.from(name)[0]}</span>}
        <span className="spset-summary">
          <b>{name}</b>
          <small>{groupOf(friend)} · {knowledge[friend.knowledge || 'public']}</small>
          {candidate && <small>{friend.description}</small>}
        </span>
        {open ? <CaretUp size={16}/> : <CaretDown size={16}/>}
      </button>
    </div>
    {open && <div className="spset-friend-edit">
      {candidate?.evidence && <p>设定原文　{candidate.evidence}</p>}
      <Sources pages={candidate?.citations}/>
      <label className="spset-field">姓名
        <input type="text" aria-label="朋友姓名" value={friend.name} maxLength={80}
          onChange={e => change({ ...friend, name: e.target.value })}/>
      </label>
      <label className="spset-field">公开印象
        <textarea aria-label="公开印象" rows={3} maxLength={2000} value={friend.description}
          placeholder="公开的称呼、关系和说话方式，别填秘密"
          onChange={e => change({ ...friend, description: e.target.value })}/>
      </label>
      <label className="spset-field">分组
        <input type="text" aria-label="分组" maxLength={24} value={friend.group || ''} placeholder="选择或输入自定义分组"
          onChange={e => change({ ...friend, group: e.target.value })}/>
      </label>
      <div className="spset-tags">
        {options.map(g => <button key={g} className="spset-pill" aria-pressed={g === groupOf(friend)}
          onClick={() => change({ ...friend, group: g })}>{g}</button>)}
      </div>
      <label className="spset-field">知情范围
        <select aria-label="知情范围" value={friend.knowledge || 'public'}
          onChange={e => change({ ...friend, knowledge: e.target.value as SparkFriend['knowledge'] })}>
          {Object.entries(knowledge).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <small>熟悉程度会影响互动。即使知情，也不能公开秘密身份。</small>
      <div className="spset-friend-actions">
        {remove && <button className="spset-danger" onClick={remove}><Trash size={16}/>移除</button>}
        <button className="spset-mini" onClick={() => expand(false)}>收起</button>
      </div>
    </div>}
  </div>;
}

export function CircleReview({ rows, change, friends, cancel }: {
  rows: CandidateRow[];
  change: (rows: CandidateRow[]) => void;
  friends: SparkFriend[];
  cancel?: () => void;
}) {
  const options = [...new Set([...groups, ...friends.map(groupOf), ...rows.map(r => groupOf(r.friend))])];
  const update = (index: number, patch: Partial<CandidateRow>) =>
    change(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  return <>
    <div className="spset-review-head">
      <b>已选 {rows.filter(r => r.selected).length} / {rows.length}</b>
      {cancel && <button onClick={cancel}>取消提取</button>}
    </div>
    <p>{cancel ? '点名字可以修改。确认加入只更新草稿，回到社交圈后点「保存」才会写入。'
      : '点名字查看来源，修改公开印象、分组和知情范围。只把勾选的人追加到原名单。'}</p>
    {(['profile', 'canon','web'] as const).map(source => rows.some(r => r.source === source) &&
      <section key={source}>
        <h3>{source === 'profile' ? '来自设定' : source === 'web' ? '来自网页 · 请核对版本和关系' : '原作建议 · 请核对版本和关系'}</h3>
        {rows.map((row, i) => row.source === source && <FriendRow key={i} options={options}
          friend={row.friend} candidate={row} change={friend => update(i, { friend })}
          select={selected => update(i, { selected })}/>)}
      </section>)}
  </>;
}

export function CircleDraft({ friends, change, manual, setManual }: {
  friends: SparkFriend[];
  change: (friends: SparkFriend[]) => void;
  manual: string;
  setManual: (text: string) => void;
}) {
  const [filter, setFilter] = useState('');
  const memberGroups = [...new Set(friends.map(groupOf))];
  const options = [...new Set([...groups, ...memberGroups])];
  const current = memberGroups.includes(filter) ? filter : '';
  const total = friends.length + manual.split('\n').filter(s => s.trim()).length;
  return <section>
    <div className="spset-review-head">
      <b>我的名单 · {total}/60</b>
      <button disabled={total >= 60} onClick={() => {
        change([{ name: '', description: '', ...(current && { group: current }) }, ...friends]);
      }}><Plus size={17}/>添加朋友</button>
    </div>
    <p>点名字设置分组与知情范围。保存后可以在朋友圈中选择这些朋友。</p>
    {!!memberGroups.length && <div className="spset-filters">
      {['', ...memberGroups].map(group => <button className="spset-pill" key={group} aria-pressed={current === group}
        onClick={() => setFilter(group)}>{group || '全部'}</button>)}
    </div>}
    {friends.map((friend, i) => (!current || current === groupOf(friend)) &&
      <FriendRow key={friends.length + ':' + i} options={options} friend={friend} initiallyOpen={!friend.name}
        change={value => {
          if (current && groupOf(value) !== current) setFilter('');
          change(friends.map((old, index) => index === i ? value : old));
        }}
        remove={() => change(friends.filter((_, index) => index !== i))}/>)}
    <label className="spset-field">批量添加
      <small>每行一人，用 | 隔开姓名和描述。直接粘贴，点「保存」追加到名单。</small>
      <textarea aria-label="角色社交网" rows={4} value={manual} onChange={e => setManual(e.target.value)}
        placeholder="姓名 | 公开关系、性格和说话方式"/>
    </label>
  </section>;
}
