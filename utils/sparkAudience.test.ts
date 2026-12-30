import { expect, it } from 'vitest';
import type { SocialPost } from '../types';
import type { SparkAccount } from './sparkTypes';
import { selectSparkFriends } from './sparkAudience';

const hour = 3_600_000;
const friend = (id:string, group='', note='', knowledge:SparkAccount['knowledge']='public'):SparkAccount => ({
    id, handle:id, group, note, knowledge, kind:'friend', avatar:'', bio:'', anonymous:false, allowReveal:false,
});
const post = (content:string, extra:Partial<SocialPost>={}):SocialPost => ({
    id:'p', accountId:'main', sparkScopeCharId:'here', content, title:'', tags:[], timestamp:0,
    authorName:'main', authorType:'character', authorAvatar:'', images:[], comments:[], likes:0,
    isCollected:false, isLiked:false, ...extra,
});
const people = [
    friend('friend','朋友'), friend('sister','家庭','','trusted'), friend('teammate','队友'),
    friend('office','同事'), friend('custom','摄影社'), friend('music','','一起学钢琴，喜欢爵士乐和 blues'),
];
const top = (p:SocialPost, n=1) => selectSparkFriends(people,[p],new Set(),[],0,n).map(a=>a.id);

it('uses bilingual cues, individual interests, custom groups and public hashtags', () => {
    expect(top(post('Workplace deadlines.'))).toEqual(['office']);
    expect(top(post('今天开会'))).toEqual(['office']);
    expect(top(post('集合！',{tags:['Training']}))).toEqual(['teammate']);
    expect(top(post('摄影社招新'))).toEqual(['custom']);
    expect(top(post('这首爵士乐'))).toEqual(['music']);
    expect(top(post('Playing the blues'))).toEqual(['music']);
    expect(top(post('Working late again.'),3).slice(0,2)).toEqual(['office','sister']);
});

it('prefers current topics, related authors and public participants, but respects the existing set', () => {
    const group = friend('host','摄影社');
    const roster = [...people,group];
    const recent = post('今天好热',{accountId:group.id,authorType:'friend'});
    const known = new Set([group.id]);
    expect(selectSparkFriends(roster,[recent],known,[],0,1)[0].id).toBe('custom');
    expect(selectSparkFriends(people,[post('Team practice'),post('Office')],new Set(),[],0,1)[0].id).toBe('teammate');
    expect(top(post('随手拍',{likedBy:['office']}))).toEqual(['office']);
    expect(top(post('',{comments:[{id:'c',content:'嗯',likes:0,authorName:'name',accountId:'music'}]}))).toEqual(['music']);
    expect(selectSparkFriends(people,[],new Set(),['custom'],0,1)[0].id).toBe('custom');
    expect([...known]).toEqual(['host']);
});

it('never infers closeness or a shared group from anonymous identity, or matches blocked details', () => {
    const host = friend('host','摄影社');
    const anon = post('熬夜',{accountId:host.id,anonymous:true});
    expect(selectSparkFriends([...people,host],[anon],new Set(),[],0,1)[0].id).toBe('friend');
    expect(top(post('秘密训练'))).toEqual(['friend']);
    expect(selectSparkFriends(people,[post('摄影社')],new Set(),[],0,1,s=>s.includes('摄影')).at(0)?.id).toBe('friend');
    expect(top(post('外出',{translation:'队伍',prompts:['office'],authorName:'blues'}))).toEqual(['friend']);
});

it('ignores unrelated worlds and future hints and skips duplicate ids, strangers and existing participants', () => {
    const out=selectSparkFriends(people,[
        post(''),post('摄影社',{sparkScopeCharId:'other'}),post('工作',{timestamp:hour}),
        post('团队',{authorCharId:'other'}),
    ],new Set(),[],0,1);
    expect(out[0].id).toBe('friend');
    const roster = [...people,people[2],{...people[1],kind:'stranger' as const, id:'outside'}];
    expect(selectSparkFriends(roster,[],new Set(['friend','music']),[],0,5)).toEqual(people.slice(1,5));
    expect(selectSparkFriends(roster,[],new Set(),[],0,0)).toEqual([]);
});

it('always reserves room for encounters even with strong matches, deterministic for a given hour', () => {
    const roster = Array.from({length:60},(_,n) => friend(String(n),n < 8 ? '同事' : '其他'));
    const all = new Set<string>();
    for(let i=0; i<60; i++) {
        const select=()=>selectSparkFriends(roster,[post('办公室加班')],new Set(),[],i*hour,3);
        const picked=select();
        expect(picked).toEqual(select());
        expect(picked).toHaveLength(3);
        expect(picked.slice(0,2).every(p=>p.group==='同事')).toBe(true);
        for(const a of picked) all.add(a.id);
    }
    expect(all.size).toEqual(60);
    expect(roster[0].id).toBe('0');
});
