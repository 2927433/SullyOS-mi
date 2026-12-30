import React, { useState } from 'react';
import { DotsThree, Heart, LockSimple, MapPin, ImageSquare } from '@phosphor-icons/react';
import { MINE, type MomentActor, type MomentComment, type MomentPost } from '../../utils/moments';
import { isImageValue } from '../../utils/blobRef';
import TokenImg from '../os/TokenImg';
import { MomentImage } from './MomentsComposer';
import { hasSocialTranslation } from '../../utils/sparkTranslations';

export function momentTime(at:number, now:number) {
  const date = new Date(at), today = new Date(now);
  const mins = Math.floor((now - at) / 60000);
  const hm = date.getHours().toString().padStart(2,'0') + ':' + date.getMinutes().toString().padStart(2,'0');
  if (mins < 1) return '刚刚';
  if (mins < 60) return mins + ' 分钟前';
  if (today.toDateString() === date.toDateString()) return hm;
  const year = date.getFullYear() !== today.getFullYear() ? date.getFullYear() + '年' : '';
  today.setDate(today.getDate() - 1);
  if (today.toDateString() === date.toDateString()) return '昨天 ' + hm;
  return year + (date.getMonth() + 1) + '月' + date.getDate() + '日 ' + hm;
}

export function Avatar({actor}:{actor:MomentActor}) {
  const [bad,setBad] = useState('');
  const color = ['#537568','#537085','#826d61','#756689','#865e67'][actor.name.charCodeAt(0) % 5];
  if (actor.avatar && isImageValue(actor.avatar) && actor.avatar !== bad)
    return <TokenImg className="mc-avatar" value={actor.avatar} alt="" onError={() => setBad(actor.avatar)}/>;
  return <span className="mc-avatar" style={{background:color}}>{Array.from(actor.name)[0]}</span>;
}

type Props = {
  post: MomentPost; now: number;
  person: (a:MomentActor)=>MomentActor;
  profile: (a:MomentActor)=>void;
  preview: (index:number)=>void;
  more: ()=>void;
  comment: (c?:MomentComment)=>void;
  audience: ()=>void;
  draw?: ()=>void;
  drawing?: boolean;
};
export default function TimelinePost({post:p,now,person,profile,preview,more,comment,audience,draw,drawing}:Props) {
  const [expand,setExpand] = useState(false);
  const author = person(p.author);
  const long = [p.text,p.translation].some(s => s && (s.length > 165 || s.split('\n').length > 6));
  const byId = new Map(p.comments.map(c => [c.id,c]));
  const name = (a:MomentActor) => <button className="mc-name" onClick={() => profile(person(a))}>{person(a).name}</button>;
  return <article className="mc-post">
    <button aria-label={author.name + '的主页'} onClick={() => profile(author)}><Avatar actor={author}/></button>
    <div className="mc-content">
      <div className="mc-by">{name(author)}</div>
      {p.text && <p className={'mc-copy' + (long && !expand ? ' mc-clamp' : '')}>{p.text}</p>}
      {hasSocialTranslation(p.text,p.translation) && <p lang="zh-Hans" className={'mc-translation' + (long && !expand ? ' mc-clamp' : '')}>{p.translation}</p>}
      {long && <button className="mc-name mc-expand" onClick={() => setExpand(!expand)}>{expand?'收起':'全文'}</button>}
      {!!p.images.length && <div className="mc-photos" data-count={p.images.length}>
        {p.images.map((img,i) => <button key={img} aria-label={'照片 ' + (i+1)} onClick={() => preview(i)}>
          <MomentImage value={img} alt="" loading="lazy"/>
        </button>)}
      </div>}
      {p.location && <div className="mc-location"><MapPin size={14}/>{p.location}</div>}
      <div className="mc-meta">
        <time dateTime={new Date(p.at).toISOString()}>{momentTime(p.at,now)}</time>
        {draw && <button disabled={drawing} onClick={draw}>
          <ImageSquare size={15}/>{drawing ? '配图中…' : p.generatedPhoto ? '重画' : '配图'}
        </button>}
        {author.id === MINE && <button aria-label="查看可见范围" onClick={audience}>
          {p.audience.length ? '可见范围' : <><LockSimple size={12}/>仅自己</>}
        </button>}
        <button className="mc-more" aria-label="动态操作" onClick={more}><DotsThree size={23} weight="bold"/></button>
      </div>
      {(p.likedBy.length > 0 || p.comments.length > 0) && <div className="mc-thread">
        {!!p.likedBy.length && <div className="mc-likes"><Heart size={15}/>
          {p.likedBy.map((a,i) => <React.Fragment key={a.id}>{i > 0 ? '、' : ''}{name(a)}</React.Fragment>)}
        </div>}
        {p.comments.map(c => {
          const target = c.replyTo && byId.get(c.replyTo)?.author;
          return <div key={c.id} className="mc-comment">
            {name(c.author)}{target && <> 回复 {name(target)}</>}<button className="mc-reply" onClick={() => comment(c)}>{'：'+c.text}</button>
            {hasSocialTranslation(c.text,c.translation) && <p lang="zh-Hans" className="mc-translation">{c.translation}</p>}
          </div>;
        })}
      </div>}
    </div>
  </article>;
}
