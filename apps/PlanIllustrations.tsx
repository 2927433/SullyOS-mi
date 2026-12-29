import React from 'react';
import type { Agreement } from '../types';

const ink = '#784930';

export function JournalBear() {
  return <svg aria-hidden="true" viewBox="0 0 180 150" fill="none" stroke={ink} strokeWidth="2.85" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="91" cy="132" rx="78" ry="8" fill="#ae653b" opacity=".15" stroke="none" />
    <path d="M14 56V44m-6 6h12m143 34V72m-6 6h12M81 5v5m-2.5-2.5h5" stroke="#e0a447" />
    <path d="M157 44c-13-7-10-17-2-13 1-9 16-6 2 13Z" fill="#ec8d74" stroke="none" />
    <path d="M121 81c21 3 32 22 29 36-2 10-12 14-26 10H51c-21 7-29-13-17-32 3-4 9-9 16-12" fill="#d9985e" />
    <path d="M65 106q16-25 49-5" fill="#f8dfb8" />
    <g transform="rotate(-4 90 65)">
      <path d="M35 60c4-28 25-43 55-43 33 0 51 18 54 44 4 25-19 36-54 36S31 88 35 60Z" fill="#edb477" />
      <path d="M42 40C25 20 52-1 66 21m47 0c17-22 43 1 25 20" fill="#edb477" />
      <path d="M47 33c-7-9 6-18 12-9m62 0c7-10 20 0 12 9" stroke="#b9734b" strokeWidth="2.1" fill="#e39772" />
      <path d="M49 46q5-10 15-13" stroke="#ffdaa8" strokeWidth="4" />
      <path d="M82 28l2 4m5-5 1 4m6-3-1 3" stroke="#cf8a52" strokeWidth="2.4" />
      <ellipse cx="89" cy="74" rx="19" ry="14" fill="#fff1d6" stroke="none" />
      <path d="M65 60v3m48-3v3" stroke="#532e20" strokeWidth="6.8" />
      <path d="M53 72h8m55 0h8" stroke="#ef8e79" strokeWidth="7.5" />
      <path d="M84 68c0-3 10-3 10 0s-3 5-5 5-5-2-5-5Z" fill="#613322" stroke="none" />
      <path d="M89 72v3m-7 1q3 5 7-1 4 6 7 1" stroke="#613322" strokeWidth="2.4" />
      <g transform="translate(132 38)">
        <path d="M-5-2q-15 3-12-9 11-2 12 9Z" fill="#92b28d" strokeWidth="1.9" />
        <path d="M-5-4c-1-8 9-8 10 0 8-2 9 8 2 9 2 7-7 9-9 2-6 5-12-4-6-7-4-4-1-7 3-4Z" fill="#fff6e4" strokeWidth="2.1" />
        <circle r="3.2" fill="#ecae4d" stroke="none" />
      </g>
    </g>

    {/* Spread, bookmark and handwritten lines */}
    <path d="M44 99l-14 29q-1 3 3 3l52 5q7 5 14 0l53-6q3 0 2-4l-13-28Z" fill="#9ebfa7" />
    <path d="M91 106c-8-7-27-9-45-10l-11 29q41 0 56 8 18-9 57-9l-12-29c-18 0-34 3-45 11Z" fill="#fff9e7" />
    <path d="M91 107v23" stroke="#d5b088" strokeWidth="2" />
    <path d="M77 125l-16 9-1 8-7-4-10 2 16-15" fill="#e38e78" strokeWidth="2" />
    <path d="M49 112q21 1 33 5m-36 1q20 0 35 5m19-13 14-3m-13 10 9-2m-9 7 24-4" stroke="#dfbe95" strokeWidth="2.1" />
    <path d="M71 109q3-3 5 0l5 1" strokeWidth="1.9" />
    <path d="M147 110c-3 10-16 11-20 4-5-6 1-17 12-15" fill="#edb477" />
    <path d="M136 112l1 2m4-3 1 1" stroke="#bf794b" strokeWidth="1.8" />

    {/* Pencil behind the writing paw */}
    <g transform="rotate(-38 69 109)">
      <path d="M63 96V52q0-5 5-5h2q5 0 5 5v44l-6 13Z" fill="#ffd16d" />
      <path d="M63 56v-4q0-5 5-5h2q5 0 5 5v4Z" fill="#f79989" strokeWidth="2.1" />
      <path d="M63 56h12v6H63Z" fill="#fff7de" strokeWidth="2" />
      <path d="M67 66v26" stroke="#fff4b9" strokeWidth="2.6" />
      <path d="M63 96l6 13 6-13q-3 2-6-1-3 3-6 1Z" fill="#ffebc8" strokeWidth="2" />
      <path d="M67 105h4l-2 4Z" fill={ink} strokeWidth="1.5" />
    </g>
    <path d="M35 117c7 4 24 1 24-11 0-8-8-14-17-9l-5 3" fill="#edb477" />
    <path d="M51 101l1-2m3 7 2-1" stroke="#bf794b" strokeWidth="1.8" />
    <path d="M153 129q9-6 11-18m-5 10q-11-10-1-17 5 5 1 17Zm5-8q-3-14 10-14-1 12-10 14Zm-6 13q6-11 15-5-4 8-15 5Z" fill="#99b78c" strokeWidth="2.15" />
  </svg>;
}

const subjects = [
  ['savings', /攒钱|攒够|存钱|存款|理财|储蓄|预算|存下|基金|省钱|储金|\bsaving(s)?\b|\bbudget/i],
  ['gift', /生日|送礼|贺卡|礼物|纪念日|礼品|求婚|惊喜|\bgift|\bbirthday/i],
  ['workout', /锻炼|健身|跑步|晨跑|夜跑|散步|运动|骑行|徒步|游泳|瑜伽|减脂|球赛|球技|训练|体能|网球|足球|篮球|\bworkout|\bfitness|\bgym\b/i],
  ['travel', /旅行|旅游|出游|旅程|旅途|攻略|行李|度假|出行|行程|露营|机票|出差|\btravel|\btrip\b/i],
  ['study', /学习|备考|读书|温习|复习|阅读|练习|外语|中文|英语|单词|课程|发音|笔记|考试|\bstudy|\bread/i],
  ['work', /工作|加班|开会|会议|研究|项目|电脑|编程|设计|代码|开发|报告|文档|论文|简历|面试|\bwork\b|\bproject/i],
] as const;

const subjectFor = (text: string) => subjects.find(([, pattern]) => pattern.test(text))?.[0];

function Drawing({ subject }: { subject?: typeof subjects[number][0] }) {
  switch (subject) {
    case 'study':
      return <>
        <path d="M71 60H23c-14 0-14 19 0 19h49v-4c-5-1-5-10 0-11Z" fill="#a6c8be" />
        <path d="M68 64H23a5.5 5.5 0 0 0 0 11h45" fill="#fff7db" strokeWidth="1.8" />
        <path d="M47 70h13" stroke="#d8ab84" strokeWidth="2" />
        <path d="M27 65v17l5-4 5 4V65" fill="#f6b57c" />
        <g transform="rotate(-8 24 59)">
          <path d="M25 44h42c12 0 12 18 0 18H25v-4c4 0 4-10 0-10Z" fill="#ed9581" />
          <path d="M29 48h37c7 0 7 10 0 10H29" fill="#fffbe9" strokeWidth="1.8" />
          <path d="M47 53h14" stroke="#dbbda3" strokeWidth="1.8" />
        </g>
        <g transform="rotate(40 55 28)">
          <path d="M50 10h10v39l-5 9-5-9Z" fill="#ffca61" />
          <rect x="50" y="4" width="10" height="12" rx="4" fill="#ee9882" />
          <path d="M50 14h10v6H50Zm0 35 5-2 5 2-5 9Z" fill="#fff4db" strokeWidth="2" />
          <path d="M54 25v16" stroke="#fff0ba" strokeWidth="2" />
        </g>
      </>;
    case 'workout':
      return <>
        <g transform="rotate(8 67 48)">
          <path d="M60 24v6c-6 3-8 6-8 13v24q0 7 7 7h17q6 0 6-7V43q0-10-8-13v-6" fill="#c4dfe2" />
          <rect x="57" y="17" width="20" height="10" rx="3" fill="#85b5be" />
          <path d="M59 18q-9-11-12 2-1 10 10 4" />
          <path d="M56 43h22v16H56Z" stroke="none" fill="#fff8e6" />
          <path d="M67 46c-12 13 12 13 0 0Z" fill="#84b6b6" stroke="none" />
        </g>
        <path d="M14 71q-2-9 2-26c3-8 8 2 17 1l7-8q6-3 8 5c2 7 10 12 17 13q12 2 11 15Z" fill="#eea17e" />
        <path d="M16 47q13 16 20-1l4-4m-25 16q9 2 9 11m35-1q1-10 9-11" strokeWidth="2" />
        <path d="M42 52l6-4m-2 10 8-5" stroke="#fff7e5" strokeWidth="4.4" />
        <path d="M13 68q24 3 62-1c3 0 3 8-2 9q-34 4-60 0-3-3 0-8Z" fill="#fff6dd" />
        <path d="M30 56l7 5-6 3Z" fill="#fff4d8" stroke="none" />
      </>;
    case 'travel':
      return <>
        <path d="M24 71v6q0 5 6 5t6-5v-5m25 0v5q0 5 6 5t6-5v-6" fill="#a97c60" />
        <path d="M34 32V21q0-6 6-6h15q6 0 6 6v11h-6V21H40v11Z" fill="#c68c62" />
        <rect x="12" y="28" width="72" height="47" rx="10" fill="#f2b663" />
        <path d="M18 44v-6q0-4 4-4h9" stroke="#ffe0a5" strokeWidth="3" />
        <path d="M25 28h7v47h-7Zm39 0h7v47h-7Z" fill="#cd8760" strokeWidth="2" />
        <path d="M25 45h7v8h-7Zm39 0h7v8h-7Z" fill="#ffe5ab" strokeWidth="1.8" />
        <g transform="rotate(-14 47 52)">
          <path d="M35 42l9-3 10 3 8-3v22l-8 3-10-3-9 3Z" fill="#fff9df" strokeWidth="2" />
          <path d="M36 62l7-13 6 5 10-7 2 12-7 4-10-3Z" fill="#8eb797" stroke="none" />
          <path d="M44 41v18m10-16v19" stroke="#c7a57c" strokeWidth="1.5" />
          <circle cx="55" cy="47" r="3.2" fill="#ea8967" stroke="none" />
        </g>
      </>;
    case 'work':
      return <>
        <rect x="14" y="21" width="61" height="47" rx="6" fill="#95b6c5" />
        <rect x="20" y="27" width="49" height="35" rx="2" fill="#fff9e8" strokeWidth="1.8" />
        <path d="M14 68h60l6 5q2 5-5 5H14q-6 0-6-5Z" fill="#c6d5d3" />
        <path d="M37 72h14" strokeWidth="2" />
        <path d="M42 53c-21-10-8-23 0-14 8-10 19 4 0 14Z" fill="#f29e83" stroke="none" />
        <path d="M78 61c14-6 14 11 0 10" strokeWidth="3" />
        <path d="M54 57q-1 25 13 25t13-25" fill="#f4c18b" />
        <ellipse cx="67" cy="57" rx="13" ry="4.5" fill="#fff9e4" />
        <ellipse cx="67" cy="58" rx="9" ry="2.7" fill="#995e44" stroke="none" />
        <path d="M64 46c4-6-4-5 0-11m8 12c4-5-4-6 1-11" stroke="#b37a52" strokeWidth="2.3" />
      </>;
    case 'gift':
      return <>
        <path d="M49 37c-8-29-35-25-27-9 4 7 17 9 27 9 5-21 24-28 26-15q2 13-26 15Z" fill="#ed8f7b" />
        <path d="M31 26q4-2 12 9m22-10q-4-2-12 10" strokeWidth="2" />
        <rect x="42" y="28" width="13" height="13" rx="5" fill="#ffac94" />
        <rect x="20" y="41" width="56" height="38" rx="5" fill="#fff4c9" />
        <path d="M22 48h52v7H22Z" fill="#f4d697" stroke="none" />
        <path d="M29 60h.5m5 9h.5m26 0h.5m6-10h.5" stroke="#f0bd6c" strokeWidth="5" />
        <rect x="15" y="36" width="66" height="14" rx="3" fill="#ffdc8c" />
        <path d="M42 50h12v29H42Zm-2-14h16v14H40Z" fill="#ed8f7b" strokeWidth="2.25" />
        <path d="M57 50l9 5-2 9-10-5Z" fill="#a3c2a5" strokeWidth="2" />
      </>;
    case 'savings':
      return <>
        <path d="M74 53c13 2 10-10 7-6s4 10 7 3" />
        <path d="M19 52C22 33 48 29 64 36c16 7 19 23 7 34l-1 9q-5 4-12 0l-1-3q-12 3-20-1l-1 4q-7 3-11-1l-1-9Z" fill="#f6b4a2" />
        <path d="M23 44l-1-14q0-4 5-1l10 7" fill="#f6b4a2" />
        <path d="M26 57c-6-6-14-6-14 3 0 10 9 11 14 7" fill="#ee8c7c" />
        <path d="M18 59v3m15-11v2" />
        <path d="M37 60h5" stroke="#ed887e" strokeWidth="5" />
        <path d="M41 41q9-3 19 0" />
        <circle cx="51" cy="20" r="11" fill="#ffcf62" />
        <path d="M47 15l4 5 4-5m-4 5v6m-4-5h8" strokeWidth="2" />
        <path d="M66 45q4 2 4 6" stroke="#ffe2c5" strokeWidth="3" />
      </>;
    default:
      return <g transform="rotate(-11 48 48)">
        <rect x="20" y="16" width="52" height="63" rx="6" fill="#fff5d9" />
        <rect x="20" y="12" width="52" height="61" rx="6" fill="#abc8ad" />
        <path d="M16 25h10m-10 13h10M16 51h10M16 64h10" />
        <rect x="33" y="24" width="28" height="21" rx="4" strokeWidth="2.2" fill="#fff8e3" />
        <path d="M40 32h14m-14 6h9" strokeWidth="2" />
        <path d="M46 74v11l6-4 6 4V74Z" fill="#ed9979" strokeWidth="2" />
        <path d="M60 64l16-31q3-5 8 1 1 1-1 5L67 68l-8 5Z" fill="#f3bf61" strokeWidth="2.5" />
        <path d="M74 39l7 4M61 64l6 4" strokeWidth="2" />
      </g>;
  }
}

export function PlanIllustration({ item }: { item: Pick<Agreement, 'title' | 'description'> }) {
  const subject = subjectFor(item.title) ?? subjectFor(item.description || '');
  return <svg aria-hidden="true" viewBox="0 0 96 96" fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="49" cy="79" rx="35" ry="4" fill="#a36b47" opacity=".15" stroke="none" />
    <path d="M11 18V8m-5 5h10m69 1V7m-3.5 3.5h7" stroke="#dca03b" strokeWidth="2.5" />
    <Drawing subject={subject} />
  </svg>;
}
