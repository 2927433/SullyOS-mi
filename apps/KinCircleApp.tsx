import React, { useMemo, useState } from 'react';
import { AddressBook, CaretRight, EnvelopeSimple, MagnifyingGlass, UsersThree, X } from '@phosphor-icons/react';
import { useOS } from '../context/OSContext';
import { AppID, type CharacterProfile } from '../types';
import KinCirclePanel from '../components/kin/KinCirclePanel';
import TokenImg from '../components/os/TokenImg';
import '../components/kin/kin.css';

/** Standalone home for the cross-world address book. A circle is always opened
 * under an explicit owner character. The owner is a namespace boundary, so no
 * profile, memory, or social link is selected before the user chooses one. */
export default function KinCircleApp() {
  const { characters, activeCharacterId, closeApp } = useOS();
  const [ownerId, setOwnerId] = useState('');
  const [query, setQuery] = useState('');
  const owner = characters.find(c => c.id === ownerId);
  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return q ? characters.filter(c => c.name.toLocaleLowerCase().includes(q)) : characters;
  }, [characters, query]);

  if (owner) return <KinCirclePanel owner={owner} onClose={() => setOwnerId('')} />;

  return <main className="kin-app" aria-label="亲友圈跨世界通讯录">
    <header className="kin-head">
      <button aria-label="返回" onClick={closeApp}><X /></button>
      <strong>亲友圈</strong>
      <span aria-hidden="true"><EnvelopeSimple /></span>
    </header>
    <section className="kin-scroll" style={{ paddingTop: 8 }}>
      <div className="kin-cover" style={{ minHeight: 180 }}>
        <div>
          <small>CROSS-WORLD ADDRESS BOOK</small>
          <h2>把每个故事里的朋友，收进同一本名册</h2>
          <p>先选择一位角色，再打开属于 TA 的亲友圈。不同世界观、记忆和知情范围彼此隔离。</p>
        </div>
        <div className="kin-letter" aria-hidden="true"><EnvelopeSimple size={92} weight="duotone" /></div>
      </div>
      <div className="kin-heading" style={{ marginTop: 28 }}>
        <h3>选择故事主人</h3><span><UsersThree /> {characters.length} 位角色</span>
      </div>
      <div className="kin-search"><MagnifyingGlass size={18}/><input aria-label="搜索角色" type="search" placeholder="搜索角色" value={query} onChange={e => setQuery(e.target.value)} /></div>
      <div className="kin-list">
        {visible.map((char: CharacterProfile) => <button className="kin-row" key={char.id} onClick={() => setOwnerId(char.id)}>
          <span className="kin-person"><span className="kin-avatar">{char.avatar ? <TokenImg value={char.avatar} alt="" /> : char.name.slice(0, 1)}</span><span><b>{char.name}</b><small>打开 TA 的亲友名册</small></span></span>
          <CaretRight size={18} />
        </button>)}
        {!visible.length && <div className="kin-empty">没有找到这位角色</div>}
      </div>
      <p className="kin-note"><AddressBook /> 亲友圈是每位角色独立的主枝。ins 和朋友圈只作为已确认关联的分枝，不会自动合并。</p>
    </section>
  </main>;
}
