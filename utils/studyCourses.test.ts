// @vitest-environment jsdom
import {afterEach,describe,expect,it} from 'vitest';
import {DB} from './db';
import {savePlanLifePreferences} from './planLife';
import {addLesson,chapterSource,completeLesson,getTeachingStyles,lessonRequest,makeCourse,outlineRequest,pdfIndex,presetKey,writeCourse,type LessonDraft} from './studyCourses';

const base:LessonDraft={title:'日语会话',mode:'quick',charId:'a',together:true,preference:'标注假名',rawText:''};
const marker='\n[[STUDY:{"progress":43,"note":"我学会了用ください点单。","plan":{"title":"学日语","reason":"想自己在旅行时点餐"}}]]';

afterEach(()=>{localStorage.clear();});

describe('教材目录',()=>{
    it('按原文锚点切分，讲义不拿到别章，连尾页也可用',()=>{
        const first='第一课 初次见面\n'+'你好。'.repeat(5200)+'\n';
        const second='第二课 点单\n怎么点奶茶？\n';
        const third='第三课 在旅馆\n'+'行李。'.repeat(6500)+'尾页测验';
        const d={...base,mode:'pdf' as const,rawText:first+second+third};
        const index=pdfIndex(d.rawText);
        const ids=['第一课','第二课','第三课'].map(title=>({title,start:index.findIndex(s=>s.sample.startsWith(title))+1}));
        const outline=outlineRequest(d,index);
        expect(outline.data).toContain('尾页测验');
        expect(outline.data).toContain('标注假名');
        expect(outline.data.length).toBeLessThan(10000);
        const c=makeCourse(d,JSON.stringify({chapters:ids}),index);
        expect(c.chapters[0].rawContentRange).toEqual({start:0,end:first.length});
        expect(chapterSource(c,c.chapters[1])).toBe(second);
        expect(chapterSource(c,c.chapters[2])).toContain('尾页测验');
        expect(lessonRequest(c,1).data).not.toContain('行李。');
        expect(lessonRequest(c,1).data).toContain('点奶茶');
    });
    it('可根据标题定位，拒绝找不到的段落和破损目录',()=>{
        const d={...base,mode:'pdf' as const,rawText:'第一章 你好\n明天读第二章。\n第二章 晚安'};
        const c=makeCourse(d,'{"chapters":[{"title":"第一章"},{"title":"第二章","start":999}]}');
        expect(chapterSource(c,c.chapters[1])).toBe('第二章 晚安');
        expect(()=>makeCourse(d,'{"chapters":[{"title":"第一章"},{"title":"购物","start":-1}]}')).toThrow(/对不上/);
        expect(()=>makeCourse(d,'{"chapters":[]}')).toThrow(/没有读完整/);
        expect(()=>makeCourse({...d,rawText:''},'{}')).toThrow(/选择/);
    });
    it('保留旧讲课预设，过滤无效对象',()=>{
        const style={id:'1',name:'慢慢讲',prompt:'请一步步解释'};
        localStorage.setItem(presetKey,JSON.stringify([style,null,{name:'空'}]));
        expect(getTeachingStyles()).toEqual([style]);
        localStorage.setItem(presetKey,'[');
        expect(getTeachingStyles()).toEqual([]);
    });
});

describe('同学和我分别学习',()=>{
    it('同学可先掌握一部分，我学完后不会带着同学跳到 100%',()=>{
        const c=makeCourse(base);
        expect(completeLesson(c,0)).toBe(c);
        const start=addLesson(c,0,'讲义'+marker);
        expect(start.partnerProgress).toBe(43);
        expect(start.chapters[0].content).toBe('讲义');
        expect(start.totalProgress).toBe(0);
        expect(start.chapters[0].plan).toBeUndefined();
        expect(lessonRequest(c,0).prompt).not.toContain('plan=');
        const finish=completeLesson(start,0);
        expect(finish.totalProgress).toBe(100);
        expect(finish.partnerProgress).toBe(43);
        expect(completeLesson(finish,0)).toBe(finish);
        expect(addLesson(finish,0,'再读一次'+marker.replace('43','98'),'怎么读？').partnerProgress).toBe(43);
        expect(addLesson(start,0,'重讲'+marker.replace('43','98')).partnerProgress).toBe(43);
    });
    it('按角色开关允许真实计划，问答保留前文和各自进度',()=>{
        savePlanLifePreferences('a',{mode:'auto',presetId:'local',allowCreate:true});
        const c=makeCourse({...base,mode:'scene'});
        expect(lessonRequest(c,0).prompt).toContain('plan=');
        const start=addLesson(c,0,'いらっしゃいませ'+marker);
        expect(start.chapters[0].plan?.title).toBe('学日语');
        const duplicate=addLesson(start,0,'好的'+marker.replace('43','58'),'昨天也是这样点单的吗？');
        expect(duplicate.partnerProgress).toBe(43);
        const next=addLesson(start,0,'好的'+marker.replace('43','58').replace('ください','お願いします'),'一杯奶茶');
        expect(next.partnerProgress).toBe(58);
        expect(next.chapters[0].content).toBe('いらっしゃいませ');
        const req=lessonRequest(next,0,'多少钱？');
        expect(req.prompt).toContain('不代我答');
        expect(req.data).toContain('一杯奶茶');
        expect(req.data).toContain('多少钱？');
        expect(lessonRequest(makeCourse({...base,charId:'b'}),0).prompt).not.toContain('plan=');
    });
    it('没有可靠进度、普通教学或重讲都不可推进同学',()=>{
        for(const suffix of ['',marker.replace('43','143'),marker.replace('43','"80"'),
            marker.replace('我学会了用ください点单。','没有进展'),marker.slice(0,-2),marker+'\n后续正文']){
            const next=addLesson(makeCourse(base),0,'先来读'+suffix);
            expect(next.partnerProgress).toBe(0);
            expect(next.chapters[0].content).not.toContain('STUDY');
        }
        expect(addLesson(makeCourse({...base,together:false}),0,'先来读'+marker).partnerProgress).toBeUndefined();
        expect(()=>addLesson(makeCourse(base),0,marker)).toThrow(/正文/);
    });
    it('系统课允许跳章，学完一课只跳到未完成的课',()=>{
        const c=makeCourse({...base,mode:'system'},'{"chapters":[{"title":"一"},{"title":"二"},{"title":"三"}]}');
        const next=completeLesson(addLesson(c,2,'第三课'),2);
        expect(next.currentChapterIndex).toBe(0);
        expect(next.totalProgress).toBe(33);
        expect(next.chapters[0].content).toBeUndefined();
    });
    it('没有新收获的课不会沿用其他课的随记',()=>{
        const c=makeCourse({...base,mode:'system'},'{"chapters":[{"title":"一"},{"title":"二"}]}');
        const first=completeLesson(addLesson(c,0,'你好'+marker),0);
        const second=completeLesson(addLesson(first,1,'有点难，再想想'),1);
        expect(second.chapters[0].partnerNote).toContain('点单');
        expect(second.chapters[1].partnerNote).toBeUndefined();
        expect(second.partnerProgress).toBe(43);
    });
    it('旧课只能移入一位角色书架，过期回复不能覆盖新进度或复活已删除课程',async()=>{
        const old={...makeCourse(base),charId:undefined};
        const a={...old,charId:'a'};
        await DB.saveCourse(old);
        await writeCourse(old,a,'a');
        await expect(writeCourse(old,{...old,charId:'b'},'b')).rejects.toThrow(/变动/);
        await expect(writeCourse(a,{...old,charId:'b'},'b')).rejects.toThrow(/原角色/);
        await writeCourse(a,null,'a');
        await expect(writeCourse(a,addLesson(a,0,'迟来的讲义'),'a')).rejects.toThrow(/变动/);
        expect((await DB.getAllCourses()).some(item=>item.id===old.id)).toBe(false);
    });
});
