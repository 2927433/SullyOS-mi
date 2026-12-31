import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Camera, CaretRight, Check, CheckCircle, GlobeHemisphereWest, ImageSquare, Plus,
  SlidersHorizontal, Sparkle, Tag, Trash, UserCircle, Users, X
} from '@phosphor-icons/react';
import type { ApiPreset, CharacterProfile, Worldbook } from '../../types';
import { sparkExtractionMode, type SparkAccount, type SparkConfig, type SparkExtraction, type SparkSearchForm } from '../../utils/sparkTypes';
import { getSparkSearchKey, sparkSearchQuery, suggestSparkSearch } from '../../utils/sparkSearch';
import { sparkPrivacy } from '../../utils/sparkWorld';
import { parseSparkFriends, type SparkFriend } from '../../utils/sparkSpaces';
import { kinBranchCandidates, projectKinBranchFriends, saveKinBranchSelection, type KinBranchCandidate } from '../../utils/kinBranches';
import { isImageValue, putImageBlob } from '../../utils/blobRef';
import { processImageToBlob } from '../../utils/file';
import { useLocalBackHandler } from '../../hooks/useLocalBackHandler';
import TokenImg from '../os/TokenImg';
import { CircleDraft, CircleReview, type CandidateRow } from './SparkCircleEditor';
import { LoreReview, SavedLore, SearchFields, type LoreRow } from './SparkResearchEditor';
import SocialArtPresets from './SocialArtPresets';
import './settings.css';

type SettingsProps = {
  char: CharacterProfile;
  config: SparkConfig;
  people: SparkAccount[];
  presets: ApiPreset[];
  onSave: (config: SparkConfig) => Promise<void>;
  onBack: () => void;
  onClear: () => Promise<void>;
  onExtract: (presetId: string, signal: AbortSignal, web?: {form:SparkSearchForm;key:string}) => Promise<SparkExtraction>;
  onImport: (book:Worldbook) => void;
  onFriends: (friends: SparkFriend[]) => void;
  initial?: 'accounts';
};

const titles = {
  home: '设置', accounts: '账号管理', account: '编辑账号', friends: '社交圈', world: '世界观',
  api: '独立 API 与更新', pictures: '配图方式', interests: '兴趣偏好'
};
type Page = keyof typeof titles;
const confirmations = {
  savePeople: ['把选中的人加入社交圈？', '只追加新朋友，保留原名单。世界观草稿仍需单独确认。', '确认加入'],
  saveLore: ['采纳选中的资料？', '只补充当前角色的 ins 世界观。原设定、世界书和社交圈保持原样。', '确认采纳'],
  dropReview: ['结束核对？', '已保存的内容会保留，未保存的候选会被丢弃。', '结束核对'],
  importLore: ['新建一条世界书？', '将这条已采纳的资料新增到世界书库，不会自动挂载到任何角色。', '确认导入'],
  clear: ['清空这个空间？', '本空间的帖子、限时动态、精选、互动、收藏和浏览记录都会清空。保留账号、设置、关注关系和已分享的卡片。', '清空'],
  remove: ['移除这个账号？', '移除后将无法继续使用这个身份。', '移除'],
  friends: ['清空社交圈？', '朋友圈中也将无法选择这些朋友。', '确认清空'],
  discard: ['放弃本次修改？', '还没有保存的内容会丢失。', '放弃修改']
};
const modes = [
  ['manual', '手动更新', '想看看新动态时，手动刷新。'],
  ['chat', '聊天联动', '私聊结束后更新，每小时最多一次。'],
  ['auto', '自主冲浪', '小手机解锁并在前台时，按 TA 当地时间 08:00 至 23:00 更新，每四小时最多一次。']
] as const;
const pictures = [
  ['text', '只看文字', '不额外生成配图。'],
  ['tap', '按需配图', '点开想看的画面时再生成。'],
  ['auto', '自动配图', '更新动态时自动使用生图方案。']
] as const;
const tags = ['日常', '摄影', '音乐', '穿搭', '电影', '美食', '旅行', '宠物', '运动', '游戏', '绘画', '科技'];
const keyOf = (value: string) => value.normalize('NFKC').trim().replace(/^@+/, '').trim().toLowerCase();
const worldFields = [
  ['background', '世界背景', '故事发生在哪里？这里有哪些与现实不同的地方？', 1600, 4],
  ['timeline', '时间线', '例如，故事发生在毕业后的第二年', 400, 2],
  ['publicIdentity', '公开身份', '例如，公众只知道 TA 是一名摄影师', 400, 2],
  ['rules', '公开互动规则', '例如，同事之间只聊工作，家人不在评论里提住址', 800, 3],
  ['secrets', '本机屏蔽词', '每行一个词，也可以用逗号隔开', 500, 3],
] as const;

function parseFriends(text: string) {
  const lines = text.split('\n').filter(s => s.trim());
  if (lines.length > 60) throw new Error('最多保留 60 位朋友');
  if (lines.some(line => {
    const [name, ...description] = line.split('|');
    return name.trim().length > 80 || description.join('|').trim().length > 2000;
  })) throw new Error('每行姓名限 80 字，描述限 2000 字');
  return parseSparkFriends(text);
}

function Avatar({ value, name }: { value: string; name: string }) {
  return <span className="spset-avatar">{isImageValue(value)
    ? <TokenImg value={value} alt="" />
    : Array.from(name.trim())[0] || <UserCircle size={26} />}</span>;
}

function Toggle({ label, value, change }: { label: string; value: boolean; change: (on: boolean) => void }) {
  return <label className="spset-row">{label}
    <input type="checkbox" role="switch" checked={value} onChange={e => change(e.target.checked)} />
  </label>;
}

// Remount the entire editor on a space change, including any pending confirmation.
export default function SparkSettings(props: SettingsProps) {
  return <SettingsPanel key={props.char.id} {...props} />;
}

function SettingsPanel({ char, config, people, presets, initial, onBack, onSave, onClear, onExtract, onFriends, onImport }: SettingsProps) {
  const [page, setPage] = useState<Page>(initial || 'home');
  const [draft, setDraft] = useState(config);
  const [account, setAccount] = useState<SparkAccount>();
  const [friends, setFriends] = useState<SparkFriend[]>([]);
  const [manual, setManual] = useState('');
  const [review, setReview] = useState<CandidateRow[]>();
  const [research,setResearch] = useState<{tab:'friends'|'lore'; lore:LoreRow[]; friendsSaved:boolean; loreSaved:boolean}>();
  const [form,setForm] = useState(()=>suggestSparkSearch(char,config));
  const [token,setToken] = useState('');
  const [bookIndex,setBookIndex] = useState(-1);
  const mode = sparkExtractionMode(config);
  const accepted = config.lore || [];
  const web = mode === 'web';
  const suggestedForm = React.useMemo(()=>suggestSparkSearch(char,config),[char,config]);
  const changedForm = web && JSON.stringify(form) !== JSON.stringify(suggestedForm);
  const rosterBase = useRef(char.sparkFriends);
  const [tag, setTag] = useState('');
  const [confirm, setConfirm] = useState<keyof typeof confirmations>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [kinRoster, setKinRoster] = useState<KinBranchCandidate[]>([]);
  const [kinSelected, setKinSelected] = useState<string[]>([]);
  const lock = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const extracting = useRef<AbortController>();
  const picker = useRef<HTMLInputElement>(null);
  const coverPicker = useRef<HTMLInputElement>(null);
  const existing = config.accounts.find(a => a.id === account?.id);
  const active = config.accounts.find(a => a.id === config.activeId);
  const charAccounts = config.accounts.filter(a => a.kind === 'character');
  const canRemove = existing && existing.id !== 'me' && (existing.kind === 'user' || charAccounts.length > 1);
  const savedFriends = char.sparkFriends || [];
  useEffect(() => {
    let live = true;
    kinBranchCandidates(char.id, 'ins').then(rows => {
      if (live) { setKinRoster(rows); setKinSelected(rows.filter(r => r.selected).map(r => r.id)); }
    }).catch(() => { if (live) setKinRoster([]); });
    return () => { live = false; };
  }, [char.id]);
  const preset = presets.find(p => p.id === config.presetId);
  const editing = page !== 'home' && page !== 'accounts';
  const changedRoster = !!manual.trim() || JSON.stringify(friends) !== JSON.stringify(savedFriends);
  const dirty = page === 'friends' ? changedForm || changedRoster
    : page === 'world' ? JSON.stringify(draft.world) !== JSON.stringify(config.world) || JSON.stringify(draft.lore) !== JSON.stringify(config.lore)
    : page === 'account' ? JSON.stringify(account) !== JSON.stringify(existing)
    : editing && (draft.presetId !== config.presetId || draft.prompt !== config.prompt || draft.mode !== config.mode
      || draft.onlyChar !== config.onlyChar || draft.pictures !== config.pictures
      || draft.picturePresetId !== config.picturePresetId || draft.selfiePresetId !== config.selfiePresetId
      || tag.trim() || JSON.stringify(draft.interests) !== JSON.stringify(config.interests));

  function open(next: Page, edit?: SparkAccount) {
    setPage(next);
    setAccount(edit);
    setDraft(config);
    setFriends(savedFriends);
    rosterBase.current=char.sparkFriends;
    setManual('');
    setReview(undefined);
    setResearch(undefined);
    setForm(suggestSparkSearch(char,config));
    setToken('');
    setTag('');
    setNotice('');
    setError('');
    setConfirm(undefined);
  }
  function leave() {
    if (page === (initial || 'home')) onBack();
    else open(page === 'account' ? 'accounts' : 'home');
  }
  function back() {
    if (extracting.current) return extracting.current.abort();
    if (lock.current) return;
    if (confirm) setConfirm(undefined);
    else if (research && ((review?.length && !research.friendsSaved) || (research.lore.length && !research.loreSaved))) setConfirm('dropReview');
    else if (review) { setReview(undefined); setResearch(undefined); setError(''); setNotice(''); }
    else if (dirty) setConfirm('discard');
    else leave();
  }
  useLocalBackHandler(() => {
    const el = document.activeElement;
    if (el instanceof HTMLElement && panel.current?.contains(el) && el.matches('input[type=text],input[type=password],textarea')) el.blur();
    else back();
    return true;
  }, 80);

  useEffect(() => {
    return () => extracting.current?.abort();
  }, []);
  useEffect(() => {
    const viewport = window.visualViewport;
    const frame = scroll.current;
    const reveal = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && frame?.contains(el) && el.matches('input[type=text],input[type=password],textarea')) {
        const rect = el.getBoundingClientRect(), bounds = frame.getBoundingClientRect();
        if (rect.bottom > bounds.bottom - 10) frame.scrollTop += rect.bottom - bounds.bottom + 10;
        else if (rect.top < bounds.top + 10) frame.scrollTop -= bounds.top - rect.top + 10;
      }
    };
    const resize = () => {
      if (!frame) return;
      // A long friends list must stay editable above the keyboard, including its last line.
      frame.style.setProperty('--spset-input-height', Math.max(60, frame.clientHeight - 24) + 'px');
      reveal();
    };
    resize();
    const observer = typeof ResizeObserver !== 'undefined' && new ResizeObserver(resize);
    if (frame && observer) observer.observe(frame);
    frame?.addEventListener('focusin', reveal);
    viewport?.addEventListener('resize', resize);
    return () => {
      if (observer) observer.disconnect();
      frame?.removeEventListener('focusin', reveal);
      viewport?.removeEventListener('resize', resize);
    };
  }, [page, !!review, research?.tab]);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    setConfirm(undefined);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败，请稍后再试');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function newAccount(kind: 'user' | 'character') {
    const id = (kind === 'user' ? 'alt:' : 'char:') + crypto.randomUUID();
    open('account', { kind, id, handle: '', avatar: '', bio: '', note: '', anonymous: true, allowReveal: false });
  }
  async function upload(file: File, field: 'avatar' | 'cover') {
    if (!account) return;
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw new Error('请选择照片');
    const blob = await processImageToBlob(file, field === 'cover' ? { skipCompression: true } : { maxWidth: 480, quality: .86 });
    const token = await putImageBlob(blob);
    setAccount({ ...account, [field]: token });
  }
  function pick(field: 'avatar' | 'cover', element: HTMLInputElement) {
    const file = element.files?.[0];
    element.value = '';
    if (file) run(() => upload(file, field));
  }
  function switchAnonymous(anonymous: boolean) {
    if (!account) return;
    const primaryAvatar = account.kind === 'character' ? char.avatar : config.accounts.find(a => a.id === 'me')?.avatar;
    const avatar = anonymous && account.avatar === primaryAvatar ? '' : account.avatar;
    setAccount({ ...account, anonymous, allowReveal: false, avatar });
  }
  // Resolve the complete draft only at the action boundary. Filtering, reviewing
  // and typing in the batch field must never replace the original character data.
  function roster(extra: SparkFriend[] = []) {
    const list = [...friends, ...parseFriends(manual), ...extra];
    if (list.length > 60) throw new Error('最多保留 60 位朋友，请减少勾选或移除一些朋友');
    const taken = new Set([keyOf(char.name), ...people.filter(p => p.kind !== 'friend').map(p => keyOf(p.handle))]);
    const original = new Set(savedFriends.map(f => keyOf(f.name)));
    const seen = new Set<string>();
    return list.map(f => {
      const key = keyOf(f.name);
      if (!key || /[|\r\n]/.test(f.name)) throw new Error('请填写有效的朋友姓名');
      if (seen.has(key) || (taken.has(key) && !original.has(key))) throw new Error('名单里有重名或已占用的昵称，请修改后再试');
      seen.add(key);
      return { ...f, name: f.name.trim(), description: f.description.trim(), ...(f.group && { group: f.group.trim() }) };
    });
  }
  function checkRoster() {
    if (JSON.stringify(rosterBase.current || []) !== JSON.stringify(savedFriends)) {
      throw new Error('好友名单已变动，请重新打开社交圈核对');
    }
  }
  async function extract() {
    if (!preset) throw new Error('请先在「独立 API 与更新」里选择方案');
    checkRoster();
    if (web && changedRoster) throw new Error('请先保存正在编辑的好友名单，再联网提取');
    const old = roster();
    if (!web && old.length >= 60) throw new Error('名单已满，最多保留 60 位朋友');
    const request = new AbortController();
    extracting.current = request;
    try {
      const key = web ? token.trim() || getSparkSearchKey() : '';
      if (web) {
        const query = sparkSearchQuery(form);
        if (!query || sparkPrivacy(config)(query)) throw new Error('请检查公开检索词，补全作品、角色原名和检索范围，避开屏蔽词');
        if (!key) throw new Error('先填写 Brave Search Key，或在系统设置中配置');
        if (changedForm) await onSave({...config,searchForm:form});
        if (request.signal.aborted) return;
        setToken('');
      }
      const result = web ? await onExtract(preset.id, request.signal, {form,key}) : await onExtract(preset.id,request.signal);
      if (request.signal.aborted) return;
      const names = new Set([keyOf(char.name), ...old.map(o => keyOf(o.name)), ...people.map(a => keyOf(a.handle))]);
      const added: CandidateRow[] = [];
      let room = 60 - old.length;
      for (const { name, description, group, source, evidence, citations, knowledge } of result.friends) {
        const key = keyOf(name);
        if (!key || names.has(key) || (source !== 'profile' && mode !== source)) continue;
        names.add(key);
        const selected = source === 'profile' && room > 0;
        if (selected) room--;
        added.push({ friend: { name, description, ...(group && { group }), ...(knowledge && {knowledge}) }, source, evidence, citations, selected });
      }
      if (!added.length && !(web && result.lore.length)) return setNotice(web?'没有找到新的公开资料，请试试其他检索范围。':'没找到新的朋友，可以手动补充。');
      if (web) setResearch({tab:added.length?'friends':'lore', friendsSaved:false,loreSaved:false,
        lore:result.lore.map(item=>({...item,selected:false}))});
      setReview(added);
    } catch (e) {
      if (!request.signal.aborted) throw e;
    } finally {
      extracting.current = undefined;
    }
  }
  function addInterest(value: string) {
    const label = value.trim().replace(/^[#＃]+/, '').trim();
    if (!label || label.length > 20) throw new Error('请填写 1 至 20 字的兴趣');
    if (draft.interests.some(t => keyOf(t) === keyOf(label))) return draft.interests;
    if (draft.interests.length >= 12) throw new Error('最多选 12 个兴趣');
    return [...draft.interests, label];
  }

  async function save() {
    let patch: Partial<SparkConfig>;
    switch (page) {
      case 'account': {
        if (!account) return;
        const handle = account.handle.trim().replace(/^[@＠]+/, '').trim();
        if (!keyOf(handle) || handle.length > 40) throw new Error('请填写 1 至 40 字的昵称');
        if (existing?.handle !== handle && [...config.accounts, ...people].some(a =>
          a.id !== account.id && keyOf(handle) === keyOf(a.handle))) throw new Error('这个昵称已被占用，换一个试试');
        const value = { ...account, handle, allowReveal: account.anonymous && account.allowReveal };
        if (value.profileCode) value.profileCode = value.profileCode.trim().replace(/^[@＠]+/, '').trim();
        patch = { accounts: existing ? config.accounts.map(a => a.id === account.id ? value : a) : [...config.accounts, value] };
        break;
      }
      case 'friends': {
        checkRoster();
        if (review) {
          const selected = review.filter(r => r.selected);
          if (!selected.length) throw new Error('请先选择要加入的人');
          if (selected.some(r=>r.source!=='profile' && r.source!==mode)) throw new Error('提取方式有变化，请重新核对');
          setFriends(roster(selected.map(r => r.friend)));
          setManual('');
          setReview(undefined);
          setNotice('已加入草稿 ' + selected.length + ' 人，点「保存」后生效。');
          return;
        }
        const list = roster();
        if (changedForm) await onSave({...config,searchForm:form});
        if (!list.length && savedFriends.length) return setConfirm('friends');
        if (kinRoster.length) {
          const linked = await saveKinBranchSelection(char.id, 'ins', kinSelected);
          await onFriends(projectKinBranchFriends(list, linked.contacts, 'ins'));
        } else if (changedRoster || kinSelected.length) await onFriends(list);
        return leave();
      }
      case 'api': {
        const { presetId, mode, prompt } = draft;
        if ((mode !== 'manual' || presetId) && !presets.some(p => p.id === presetId)) throw new Error('请先选择可用的独立 API 方案');
        patch = { presetId, mode, prompt };
        break;
      }
      case 'world': patch = { world: draft.world, lore:draft.lore }; break;
      case 'pictures': patch = { pictures: draft.pictures, onlyChar: draft.onlyChar,
        selfiePresetId:draft.selfiePresetId,picturePresetId:draft.picturePresetId }; break;
      case 'interests': patch = { interests: tag.trim() ? addInterest(tag) : draft.interests }; break;
      default: return;
    }
    await onSave({ ...config, ...patch });
    leave();
  }
  async function confirmed() {
    if (confirm === 'discard') return leave();
    if (confirm === 'dropReview') {
      setResearch(undefined);setReview(undefined);setNotice('');return;
    }
    if (confirm === 'importLore') {
      const entry = draft.lore?.[bookIndex];
      if (!entry || !accepted.some(a=>a.category===entry.category&&a.content===entry.content)
          || sparkPrivacy(config)(entry.content) || sparkPrivacy(draft)(entry.content)) throw new Error('资料已变动或含屏蔽词，请先核对');
      const now = Date.now();
      await onImport({id:'wb-ins-'+crypto.randomUUID(), title:char.name+' · '+entry.category,
        category:char.name+' · ins',content:entry.content,constant:true,createdAt:now,updatedAt:now});
      setNotice('已新增到世界书库，尚未挂载。');
      return;
    }
    if (confirm === 'savePeople' && review && research && !research.friendsSaved && web) {
      checkRoster();
      const selected = review.filter(r=>r.selected).map(r=>r.friend);
      if (!selected.length) throw new Error('请先勾选要加入的朋友');
      const next = roster(selected);
      await onFriends(next);
      rosterBase.current=next;
      setFriends(next);
      setResearch({...research,friendsSaved:true,tab:research.lore.length && !research.loreSaved?'lore':'friends'});
      setNotice('已加入 '+selected.length+' 位朋友');
      return;
    }
    if (confirm === 'saveLore' && research && !research.loreSaved && web) {
      const picked=research.lore.filter(r=>r.selected);
      if (!picked.length) throw new Error('请先勾选要采纳的资料');
      const seen=new Set(accepted.map(r=>keyOf(r.content)));
      const blocked=sparkPrivacy(config);
      const additions=picked.map(({category,content,citations})=>{
        const key=keyOf(content);
        if (!key || blocked(content) || /\{\{/.test(content)) throw new Error('请检查空白资料、屏蔽词或未处理的标记');
        if (seen.has(key)) throw new Error('资料有重复，请重新核对');
        seen.add(key);
        return {category,content:content.trim(),citations:citations.map(({title,url})=>({title,url,description:''}))};
      });
      const lore=[...accepted,...additions];
      if (lore.reduce((n,r)=>n+r.content.length,0)>2400) throw new Error('补充资料总长超过 2400 字，请精简或减少勾选');
      await onSave({...config,lore});
      setResearch({...research,loreSaved:true,tab:review?.length&&!research.friendsSaved?'friends':'lore'});
      setNotice('已采纳 '+additions.length+' 条，在「世界观」里可查看或导入世界书。');
      return;
    }
    if (confirm === 'remove' && existing && canRemove) {
      await onSave({ ...config, accounts: config.accounts.filter(a => a.id !== existing.id),
        activeId: config.activeId === existing.id ? 'me' : config.activeId });
      return leave();
    }
    if (confirm === 'friends') {
      await onFriends([]);
      return leave();
    }
    if (confirm === 'clear') {
      await onClear();
      setNotice('已清空本空间的内容');
    }
  }

  function menu(next: Page, icon: React.ReactNode, detail: string) {
    return <button className="spset-row" onClick={() => open(next)}>
      {icon}<strong>{titles[next]}</strong><small>{detail}</small><CaretRight size={16} />
    </button>;
  }
  function accountList(kind: 'user' | 'character') {
    const mine = kind === 'user';
    return <section>
      <h3>{mine ? '我的账号' : char.name + ' 的账号'}</h3>
      {config.accounts.filter(a => a.kind === kind).map(a =>
        <div key={a.id} className="spset-row">
          <button className="spset-person" onClick={() => open('account', a)} aria-label={'编辑 ' + a.handle}>
            <Avatar name={a.handle} value={a.avatar} />
            <span><b>{a.handle}</b><small>{a.anonymous ? (a.allowReveal ? '匿名 · 允许掉马' : '匿名') : '公开身份'}</small></span>
            <CaretRight size={15} />
          </button>
          {mine && (active?.id === a.id
            ? <span className="spset-current"><CheckCircle weight="fill" size={17} />使用中</span>
            : <button className="spset-mini" aria-label={'切换至 ' + a.handle} onClick={() => run(() => onSave({ ...config, activeId: a.id }))}>切换</button>)}
        </div>)}
      <button className="spset-row spset-link" onClick={() => newAccount(kind)}><Plus size={20} />{mine ? '添加我的小号' : '添加 TA 的小号'}</button>
    </section>;
  }

  const options = page === 'api' ? modes : pictures;
  const title = research ? '核对检索结果' : review ? '核对名单' : page === 'account' && !existing ? '添加小号' : titles[page];
  const reviewingPeople = research?.tab === 'friends';
  const finished = research && (!review?.length || research.friendsSaved) && (!research.lore.length || research.loreSaved);
  const canSave = reviewingPeople ? review?.some(r=>r.selected) && !research?.friendsSaved
    : research?.lore.some(r=>r.selected) && !research?.loreSaved;
  return <div className="spset-root" ref={panel} onKeyDown={e => {
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.stopPropagation(); back(); }
  }}>
    <div className={'spset-header' + (review ? ' spset-review-header' : '')}>
      <button aria-label="返回" onClick={back} disabled={!!confirm || (busy && !extracting.current)}><ArrowLeft size={23} /></button>
      <h2>{title}</h2>
      {extracting.current ? <button className="spset-link" onClick={back}>停止</button>
        : research ? <button className="spset-link" disabled={busy||!!confirm||(!finished&&!canSave)}
          onClick={()=>finished?back():setConfirm(reviewingPeople?'savePeople':'saveLore')}>
          {finished?'完成':reviewingPeople?'保存名单':'保存资料'}</button>
        : editing && <button className="spset-link" disabled={busy || !!confirm} onClick={() => run(save)}>{busy ? '稍等' : review ? '确认加入' : '保存'}</button>}
    </div>
    {error && <div role="alert" className="spset-alert">{error}</div>}
    {notice && <div role="status" className="spset-notice">{notice}</div>}
    <div className="spset-scroll" ref={scroll} key={research?.tab ? 'results-'+research.tab : review ? 'review' : page}>
      <fieldset disabled={busy || !!confirm}>
        {page === 'home' && <>
          <div className="spset-profile">
            <Avatar name={char.name} value={char.avatar} />
            <span><b>{char.name}</b><small>仅应用于当前空间</small></span>
          </div>
          <section>
            <h3>账号与朋友</h3>
            {menu('accounts', <UserCircle size={23} />, active?.handle || '')}
            {menu('world', <GlobeHemisphereWest size={23} />, accepted.length ? '已采纳 '+accepted.length+' 条' : Object.values(config.world || {}).some(v => v?.trim()) ? '已补充' : '沿用角色设定')}
            {menu('friends', <Users size={23} />, (char.sparkFriends?.length || 0) + ' 位朋友')}
          </section>
          <section>
            <h3>我的广场</h3>
            {menu('api', <SlidersHorizontal size={23} />, preset ? modes.find(m => m[0] === config.mode)?.[1] || '' : '未选择方案')}
            {menu('interests', <Tag size={23} />, config.interests.length ? config.interests.length + ' 个兴趣' : '随心发现')}
            {menu('pictures', <ImageSquare size={23} />, pictures.find(p => p[0] === config.pictures)?.[1] || '')}
          </section>
          <section>
            <Toggle label="私聊时想起 ins" value={config.chatRecall !== false}
              change={chatRecall => run(() => onSave({ ...config, chatRecall }))} />
            <p>聊到相关话题时，TA 和已关联的亲友可以各自想起在本空间参与过的公开互动。匿名账号不参与回想。</p>
          </section>
          <button className="spset-row spset-danger" onClick={() => setConfirm('clear')}><Trash size={21} />清空本空间内容</button>
        </>}

        {page === 'accounts' && <>
          {accountList('user')}
          <p>切换后，用当前账号发帖、点赞和评论。轻点头像或昵称编辑资料。</p>
          {accountList('character')}
          <p>匿名账号默认隐藏身份。想让熟人猜到是谁，可以在编辑账号时开启「允许掉马」。</p>
          <section>
            <Toggle label="允许 TA 悄悄开小号" value={config.allowSecret === true}
              change={allowSecret => run(() => onSave({ ...config, allowSecret }))} />
            <p>开不开由 TA 决定，这里不会透露。遇到眼熟的账号，可以去对方主页猜一猜，确认猜测后再揭晓。</p>
            <p>关闭后，TA 不再开设或使用秘密小号，旧动态会保留。</p>
          </section>
        </>}

        {page === 'account' && account && <>
          {account.kind === 'user' && <>
            <button className="spset-cover" onClick={() => coverPicker.current?.click()}>
              {isImageValue(account.cover) && <TokenImg value={account.cover} alt="" />}
              <span><ImageSquare size={18} />{account.cover ? '更换主页背景' : '添加主页背景'}</span>
            </button>
            <input ref={coverPicker} hidden type="file" aria-label="上传主页背景" accept="image/*" onChange={e => pick('cover', e.target)} />
            {account.cover && <button className="spset-remove-cover" onClick={() => setAccount({ ...account, cover: '' })}>移除背景</button>}
          </>}
          <div className="spset-portrait">
            <button onClick={() => picker.current?.click()} aria-label="更换头像"><Avatar name={account.handle} value={account.avatar} /><Camera size={23} weight="fill" /></button>
            <input ref={picker} hidden type="file" aria-label="上传头像" accept="image/*" onChange={e => pick('avatar', e.target)} />
            {account.avatar && <button onClick={() => setAccount({ ...account, avatar: '' })}>移除头像</button>}
          </div>
          <label className="spset-field">昵称
            <input type="text" placeholder="给这个账号起个名字" value={account.handle} maxLength={40}
              onChange={e => setAccount({ ...account, handle: e.target.value })} />
          </label>
          {account.kind === 'user' && <label className="spset-field">ins ID
            <input type="text" aria-label="ins ID" placeholder="显示在个人主页" value={account.profileCode || ''} maxLength={40}
              onChange={e => setAccount({ ...account, profileCode: e.target.value })} />
          </label>}
          <label className="spset-field">简介
            <textarea placeholder="写一句个人签名" value={account.bio} maxLength={160} rows={2}
              onChange={e => setAccount({ ...account, bio: e.target.value })} />
          </label>
          <label className="spset-field">{account.kind === 'user' ? '私密备注' : '发帖偏好'}
            <textarea value={account.note} maxLength={240} rows={3} placeholder={account.kind === 'user' ? '仅自己可见' : '比如只发深夜随想，偶尔晒晒猫'}
              onChange={e => setAccount({ ...account, note: e.target.value })} />
          </label>
          <Toggle label="匿名身份" value={account.anonymous} change={switchAnonymous} />
          {account.anonymous && <>
            <Toggle label="允许掉马" value={account.allowReveal} change={allowReveal => setAccount({ ...account, allowReveal })} />
            <p>开启后，熟人可能从照片、措辞和日常细节里猜到身份，不会直接点破。账号资料仍会展示。</p>
          </>}
          {canRemove && <button className="spset-row spset-danger" onClick={() => setConfirm('remove')}><Trash size={20} />移除账号</button>}
        </>}

        {page === 'world' && <>
          {!!draft.lore?.length && <SavedLore items={draft.lore} remove={n=>setDraft({...draft,lore:draft.lore?.filter((_,i)=>i!==n)})}
            copy={n=>{setBookIndex(n);setConfirm('importLore');}}/>}
          <section>
            <h3>{char.name} 的世界</h3>
            <p>沿用神经链接里的设定和已挂载的世界书。只填想为 ins 补充的内容，留空即可沿用原设定。</p>
            {worldFields.map(([key, label, placeholder, max, rows]) =>
              <label className="spset-field" key={key}>{label}
                {key === 'secrets' && <small>只填不可公开的代号或词语。屏蔽词表仅在本机使用，不发送给模型。</small>}
                <textarea aria-label={label} rows={rows} maxLength={max} placeholder={placeholder}
                  value={draft.world?.[key] || ''}
                  onChange={e => setDraft({ ...draft, world: { ...draft.world, [key]: e.target.value } })}/>
              </label>)}
          </section>
        </>}

        {page === 'friends' && (research && review ? <>
          <div className="spset-tabs">
            <button aria-pressed={reviewingPeople} onClick={()=>setResearch({...research,tab:'friends'})}>社交圈 {research.friendsSaved?'✓':review.length}</button>
            <button aria-pressed={!reviewingPeople} onClick={()=>setResearch({...research,tab:'lore'})}>世界观 {research.loreSaved?'✓':research.lore.length}</button>
          </div>
          {reviewingPeople
            ? research.friendsSaved ? <p>选中的朋友已加入社交圈。</p> : !review.length ? <p>本次没有新的朋友。</p>
              : <CircleReview rows={review} change={setReview} friends={friends}/>
            : research.loreSaved ? <p>选中的资料已追加，原有设定保持原样。</p> : !research.lore.length ? <p>本次没有新的世界观资料。</p>
              : <LoreReview rows={research.lore} change={lore=>setResearch({...research,lore})}/>}
        </> : review
          ? <CircleReview rows={review} change={setReview} friends={friends} cancel={back}/>
          : <>
          <section>
            <h3>亲友圈主枝</h3>
            <p>只显示已经在亲友圈确认过的档案。勾选后会作为 ins 的分枝使用，姓名相同也不会自动合并。</p>
            {kinRoster.map(person => <label className="spset-row" key={person.id}>
              <input type="checkbox" checked={kinSelected.includes(person.id)} onChange={e => setKinSelected(prev => e.target.checked ? [...prev, person.id] : prev.filter(id => id !== person.id))}/>
              <strong>{person.name}</strong><small>{person.relation || '亲友圈档案'}</small>
            </label>)}
            {!kinRoster.length && <p>还没有可关联的亲友，请先在亲友圈建立并确认档案。</p>}
          </section>
          <section>
            <h3>{char.name} · 提取方式</h3>
            <div className="spset-tabs">
              {([['local','仅本地设定'],['canon','原作补全'],['web','联网补全']] as const).map(([id,label])=>
                <button key={id} aria-pressed={mode===id} onClick={()=>mode!==id && run(async()=>{
                  await onSave({...config,extractionMode:id,allowCanon:id==='canon'});
                  if (id!=='web') setToken('');
                })}>{label}</button>)}
            </div>
            {web ? <SearchFields form={form} change={setForm} token={token} setToken={setToken} hasKey={!!getSparkSearchKey()}/>
              : <p>{mode==='canon'?'结合角色设定、世界书与模型了解的原作，列出可能认识的人。':'只从角色设定和已启用的世界书中找人。'} 使用一次独立文字请求，候选可逐一核对。</p>}
            <button className="spset-research" onClick={()=>run(extract)}><Sparkle size={17}/>{busy ? '请稍等…' : web ? '搜索并提取' : '从角色设定和世界书提取'}</button>
          </section>
          <CircleDraft friends={friends} change={setFriends} manual={manual} setManual={setManual} />
        </>)}

        {page === 'api' && <>
          <label className="spset-field">独立 API 方案
            <select value={draft.presetId} onChange={e => setDraft({ ...draft, presetId: e.target.value })}>
              <option value="">暂不使用</option>
              {draft.presetId && !presets.some(p => p.id === draft.presetId) &&
                <option value={draft.presetId} disabled>原方案已失效，请重新选择</option>}
              {presets.map(p => <option value={p.id} key={p.id}>{p.group && p.group + ' / '}{p.name} · {p.config.model}</option>)}
            </select>
          </label>
          <p>{presets.length ? '仅供当前空间使用，未选择时不会调用聊天方案。' : '请先在系统设置里保存一套 API 方案。'}</p>
        </>}

        {(page === 'api' || page === 'pictures') && <section>
          <h3>{page === 'api' ? '更新方式' : '动态配图'}</h3>
          {options.map(([id, name, note]) => <label className="spset-row spset-choice" key={id}>
            <span><b>{name}</b><small>{note}</small></span>
            <input type="radio" name="spset-choice" aria-label={name} checked={id === (page === 'api' ? draft.mode : draft.pictures)}
              onChange={() => setDraft(id === 'manual' || id === 'chat' || id === 'auto' && page === 'api'
                ? { ...draft, mode: id } : { ...draft, pictures: id })} />
          </label>)}
          {page === 'pictures' && draft.pictures === 'auto' &&
            <Toggle label="仅自动生成 TA 的配图" value={draft.onlyChar} change={onlyChar => setDraft({ ...draft, onlyChar })} />}
          {page === 'pictures' && <SocialArtPresets picturePresetId={draft.picturePresetId} selfiePresetId={draft.selfiePresetId}
            onChange={patch=>setDraft({...draft,...patch})}/>}
        </section>}
        {page === 'api' && <label className="spset-field">附加提示词
          <textarea rows={5} value={draft.prompt} maxLength={2000} placeholder="例如，用短句写日常，不必每条都加话题。"
            onChange={e => setDraft({ ...draft, prompt: e.target.value })} />
        </label>}

        {page === 'interests' && <>
          <section>
            <h3>想刷到什么 · {draft.interests.length}/12</h3>
            <p>选几个喜欢的话题，或者留空，看看会偶遇谁。</p>
            <div className="spset-tags">
              {[...draft.interests, ...tags.filter(t => !draft.interests.includes(t))].map(t => {
                const picked = draft.interests.includes(t);
                return <button key={t} className="spset-pill" aria-pressed={picked} onClick={() => run(async () =>
                  setDraft({ ...draft, interests: picked ? draft.interests.filter(i => i !== t) : addInterest(t) }))}>
                  {t}{picked && <X size={13} />}</button>;
              })}
            </div>
          </section>
          <div className="spset-add">
            <input type="text" aria-label="自定义兴趣" placeholder="添加新话题" value={tag} maxLength={20} onChange={e => setTag(e.target.value)} />
            <button aria-label="添加兴趣" className="spset-mini" disabled={!tag.trim()} onClick={() => run(async () => {
              setDraft({ ...draft, interests: addInterest(tag) }); setTag('');
            })}><Check size={19} /></button>
          </div>
        </>}
      </fieldset>
    </div>
    {confirm && <div className="spset-overlay">
      <div role="alertdialog" aria-modal="true" aria-labelledby="spset-confirm">
        <h2 id="spset-confirm">{confirmations[confirm][0]}</h2>
        <p>{confirmations[confirm][1]}</p>
        <button className="spset-danger" onClick={() => run(confirmed)}>{confirmations[confirm][2]}</button>
        <button autoFocus onClick={() => setConfirm(undefined)}>取消</button>
      </div>
    </div>}
  </div>;
}
