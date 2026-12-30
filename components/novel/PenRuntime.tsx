import {useEffect,useRef} from 'react';
import {useOS} from '../../context/OSContext';
import {PEN_AUTO_CHANGE,readPenAuto,tryPenAuto} from '../../utils/penAuto';
import {getScheduleWallClock} from '../../utils/scheduleTime';
import {getLocalDateKey} from '../../utils/localDate';

// While the phone is unlocked, check the selected local hour even outside the writing room.
// This scheduler does not post to chat, run a worker, or generate anything for missed days.
export default function PenRuntime(){
    const os=useOS();
    const latest=useRef(os);
    latest.current=os;
    const active=useRef<{id:string;controller:AbortController}>();
    const wake=useRef<()=>void>(()=>{});
    useEffect(()=>{
        let disposed=false,running=false,pending=false;
        const checked=new Map<string,string>();
        const ready=()=>!disposed&&!document.hidden&&navigator.onLine!==false&&latest.current.isDataLoaded&&!latest.current.isLocked;
        async function tick(){
            if(!ready())return;
            if(running){pending=true;return;}
            running=true;
            try{
                for(const char of latest.current.characters){
                    if(!ready())break;
                    const {id}=char;
                    const rule=readPenAuto(id);
                    if(!rule.enabled)continue;
                    const wall=getScheduleWallClock(char);
                    if(wall.getHours()!==rule.hour||checked.get(id)===getLocalDateKey(wall))continue;
                    const controller=new AbortController();
                    active.current={id,controller};
                    try{
                        const charged=await tryPenAuto(id,()=>latest.current,controller.signal);
                        if(charged)checked.set(id,charged);
                    }catch{ /* A failed local read never authorizes an API call. */ }
                    finally{active.current=undefined;}
                }
            }finally{
                running=false;
                if(pending){pending=false;void tick();}
            }
        }
        const resume=()=>{void tick();};
        const changed=(e:Event)=>{
            const id=(e as CustomEvent<{charId?:string}>).detail?.charId;
            if(!id||active.current?.id===id)active.current?.controller.abort();
            resume();
        };
        const storage=(e:StorageEvent)=>{
            if(!e.key||e.key==='sully:novel:apiId'||e.key==='os_api_presets'){
                if(e.key==='os_api_presets')resume();
                else changed(e);
            }else if(e.key.startsWith('sully:novel:auto:')){
                if(e.key==='sully:novel:auto:'+active.current?.id)active.current?.controller.abort();
                resume();
            }
        };
        wake.current=resume;
        const timer=window.setInterval(resume,60_000);
        window.addEventListener('online',resume);
        window.addEventListener('pageshow',resume);
        window.addEventListener('focus',resume);
        document.addEventListener('visibilitychange',resume);
        window.addEventListener(PEN_AUTO_CHANGE,changed);
        window.addEventListener('sully:novel:api',changed);
        window.addEventListener('storage',storage);
        return ()=>{
            disposed=true;
            active.current?.controller.abort();
            window.clearInterval(timer);
            window.removeEventListener('online',resume);
            window.removeEventListener('pageshow',resume);
            window.removeEventListener('focus',resume);
            document.removeEventListener('visibilitychange',resume);
            window.removeEventListener(PEN_AUTO_CHANGE,changed);
            window.removeEventListener('sully:novel:api',changed);
            window.removeEventListener('storage',storage);
        };
    },[]);
    useEffect(()=>{
        if(os.isLocked||!os.isDataLoaded)active.current?.controller.abort();
        else wake.current();
    },[os.isLocked,os.isDataLoaded,os.apiPresets]);
    return null;
}
