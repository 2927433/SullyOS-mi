import React, { useState, useEffect, useRef } from 'react';
import { useOS } from '../context/OSContext';
import { DB } from '../utils/db';
import { AppID, BankFullState, BankTransaction, SavingsGoal, ShopStaff, DollhouseState } from '../types';
import BankAssetIcon, { DEFAULT_MANAGER } from '../components/bank/BankAssetIcon';
import BankDollhouse from '../components/bank/BankDollhouse';
import BankGameMenu from '../components/bank/BankGameMenu';
import { SHOP_RECIPES, INITIAL_DOLLHOUSE } from '../components/bank/BankGameConstants';
import { processImage } from '../utils/file';
import { Coffee, BookOpen, Coins, Storefront, GearSix, Cat, Notebook, Heart, CaretLeft } from '@phosphor-icons/react';
import { addLocalDays, getLocalDateKey } from '../utils/localDate';
import { useLocalDateKey } from '../hooks/useLocalDateKey';
import { useLocalBackHandler } from '../hooks/useLocalBackHandler';
import { markAmsgStateDirtyForAll } from '../utils/amsgStateSync';
import { trackEvent } from '../utils/analytics';
import { useAppShortcut } from '../utils/appShortcutLaunch';
import { attachReview, changeBankEntry, savedPoints, spentOn, wantsReview } from '../utils/bankLedger';
import { requestBankGoal, requestBankReview, requestBankMonth, requestBankAnalysis, requestBankVisit, openBankPresets } from '../utils/bankAi';
import { PigChat, EntrySheet } from '../components/bank/PigEntries';
import { PigSettings, GuestSheet } from '../components/bank/PigSettings';
import { PigBook } from '../components/bank/PigBook';
import { PigWishes } from '../components/bank/PigWishes';
import { PigSheet } from '../components/bank/PigKit';
import './BankApp.css';

const tabs = [
    {key:'chat',label:'喵喵',Icon:Cat}, {key:'report',label:'账本',Icon:Notebook},
    {key:'wishes',label:'心愿',Icon:Heart}, {key:'game',label:'小店',Icon:Storefront},
] as const;
type Tab = typeof tabs[number]['key'] | 'manage';

const INITIAL_STATE: BankFullState = {
    config: {
        dailyBudget: 100,
        currencySymbol: '¥',
    },
    shop: {
        actionPoints: 100,
        shopName: '咖啡馆',
        shopLevel: 1,
        appeal: 100,
        background: 'https://sharkpan.xyz/f/5n1gSj/bg.png',
        staff: [
            {
                id: 'staff-001',
                name: '桃桃',
                avatar: DEFAULT_MANAGER,
                role: 'manager',
                fatigue: 0,
                maxFatigue: 100,
                hireDate: Date.now(),
                x: 50,
                y: 57,
                personality: 'Sully的专属宠物，负责看店',
                isPet: true,
            }
        ],
        unlockedRecipes: ['recipe-coffee-001'],
        activeVisitor: undefined,
        guestbook: [] // New
    },
    goals: [],
    todaySpent: 0,
    lastLoginDate: getLocalDateKey(),
};

const BankApp: React.FC = () => {
    const { closeApp, characters, addToast, activeCharacterId, userProfile, apiPresets, openApp, groups, realtimeConfig } = useOS();
    const notifyLedgerChange = () => markAmsgStateDirtyForAll({characters,userProfile,groups,realtimeConfig});
    const localDateKey = useLocalDateKey();
    const [state, setState] = useState<BankFullState>(INITIAL_STATE);
    const [transactions, setTransactions] = useState<BankTransaction[]>([]);
    const [dollhouseState, setDollhouseState] = useState<DollhouseState>(INITIAL_DOLLHOUSE);
    const [isBankDataLoaded, setIsBankDataLoaded] = useState(false);

    // Refs to track latest state synchronously (React 18 batches setState,
    // so we can't rely on setState's updater callback running before DB.save)
    const stateRef = useRef<BankFullState>(INITIAL_STATE);
    const dollhouseRef = useRef<DollhouseState>(INITIAL_DOLLHOUSE);

    const [activeTab, setActiveTab] = useState<Tab>('chat');
    const [loadError,setLoadError] = useState('');
    const [showStaffEdit, setShowStaffEdit] = useState(false);
    const [showGuestbook, setShowGuestbook] = useState(false);
    // Staff Edit Form
    const [editingStaff, setEditingStaff] = useState<ShopStaff | null>(null);
    const staffImageInputRef = useRef<HTMLInputElement>(null);

    // Load Data
    useEffect(() => {
        void loadData().catch(()=>setLoadError('暂时没能打开账本，请重新进入。'));
    }, [localDateKey]);

    // Calculate Appeal dynamically
    const calculateAppeal = (staffCount: number, unlockedIds: string[]) => {
        const staffAppeal = staffCount * 50;
        const recipeAppeal = unlockedIds.reduce((sum, id) => {
            const r = SHOP_RECIPES.find(r => r.id === id);
            return sum + (r ? r.appeal : 0);
        }, 0);
        return 100 + staffAppeal + recipeAppeal;
    };

    // Compute new state from ref (synchronous), update ref + React state + DB.
    // This avoids React 18's batched setState where the updater callback may not
    // run before DB.save, causing data to never be persisted (root cause of data loss).
    const persistStateUpdate = async (updater: (prev: BankFullState) => BankFullState): Promise<BankFullState> => {
        const before = stateRef.current;
        const nextState = updater(before);
        stateRef.current = nextState;
        setState(nextState);
        try { await DB.saveBankState(nextState); }
        catch (error) {
            if (stateRef.current === nextState) {
                stateRef.current = before;
                setState(before);
            }
            throw error;
        }
        return nextState;
    };

    const persistDollhouseUpdate = async (updater: DollhouseState | ((prev: DollhouseState) => DollhouseState)): Promise<DollhouseState> => {
        const nextDollhouse = typeof updater === 'function'
            ? (updater as (prev: DollhouseState) => DollhouseState)(dollhouseRef.current)
            : updater;
        dollhouseRef.current = nextDollhouse;
        setDollhouseState(nextDollhouse);
        await DB.saveBankDollhouse(nextDollhouse);
        return nextDollhouse;
    };

    const loadData = async () => {
        setIsBankDataLoaded(false);
        const savedState = await DB.getBankState();
        const txs = await DB.getAllTransactions();

        let currentState = savedState || INITIAL_STATE;

        // Migration: Ensure Shop structure exists
        if (!currentState.shop) {
            currentState = { ...currentState, shop: INITIAL_STATE.shop };
            if ((currentState as any).pet?.actionPoints) {
                currentState.shop.actionPoints = (currentState as any).pet.actionPoints;
            }
        }
        if (!currentState.shop.guestbook) {
            currentState.shop.guestbook = [];
        }

        // --- Dollhouse: Load separately (same pattern as RoomApp's roomConfig) ---
        let loadedDollhouse = await DB.getBankDollhouse();

        // Migration: If dollhouse was embedded in shop state, extract and save separately
        if (!loadedDollhouse && currentState.shop.dollhouse) {
            loadedDollhouse = currentState.shop.dollhouse;
            await DB.saveBankDollhouse(loadedDollhouse);
        }

        // Use loaded dollhouse or initialize fresh
        const dh = loadedDollhouse || INITIAL_DOLLHOUSE;
        dollhouseRef.current = dh;
        setDollhouseState(dh);

        // If this is a fresh install with no saved dollhouse, persist the initial state
        if (!loadedDollhouse) {
            await DB.saveBankDollhouse(dh);
        }

        // Strip dollhouse from shop state (it's now managed separately)
        if (currentState.shop.dollhouse) {
            currentState = {
                ...currentState,
                shop: { ...currentState.shop, dollhouse: undefined }
            };
        }

        // Migration: Link "系统" staff to its owner via pet-owner matching
        if (characters.length > 0) {
            const systemStaff = currentState.shop.staff.find(s => s.id === 'staff-001');
            if (systemStaff && systemStaff.isPet && (!systemStaff.ownerCharId || systemStaff.ownerCharId === '')) {
                // Find Sully by name match, fallback to first character
                const sully = characters.find(c => c.name.toLowerCase().includes('sully')) || characters[0];
                currentState = {
                    ...currentState,
                    shop: {
                        ...currentState.shop,
                        staff: currentState.shop.staff.map(s =>
                            s.id === 'staff-001' ? { ...s, ownerCharId: sully.id } : s
                        )
                    }
                };
            }
        }

        // Keep custom avatars, shop decor and room textures intact on older saves.
        currentState = { ...currentState, dataVersion: Math.max(2, currentState.dataVersion || 0),
            config: {...INITIAL_STATE.config,...currentState.config}, goals: currentState.goals || [] };

        // DAILY RESET LOGIC
        const today = getLocalDateKey();

        if (currentState.lastLoginDate !== today) {
            // Find yesterday's expenses to calculate AP
            const yesterdayStr = addLocalDays(today, -1);

            const gainedAP = savedPoints(txs,yesterdayStr,currentState.config.dailyBudget);
            // Daily Login Bonus
            const dailyBonus = 10;
            const totalNewAP = gainedAP + dailyBonus;

            // Recover Fatigue
            const updatedStaff = currentState.shop.staff.map(s => ({
                ...s,
                fatigue: Math.max(0, s.fatigue - 30)
            }));

            currentState = {
                ...currentState,
                todaySpent: 0,
                lastLoginDate: today,
                shop: {
                    ...currentState.shop,
                    actionPoints: (currentState.shop.actionPoints || 0) + totalNewAP,
                    staff: updatedStaff,
                    activeVisitor: undefined
                }
            };

            await DB.saveBankState(currentState);
            addToast(`新的一天！获得 ${totalNewAP} AP (预算结余: ${gainedAP})`, 'success');
        }

        const spent = spentOn(txs,today);
        const appeal = calculateAppeal(currentState.shop.staff.length, currentState.shop.unlockedRecipes);

        const finalState = { ...currentState, todaySpent: spent, shop: { ...currentState.shop, appeal } };
        stateRef.current = finalState;
        setState(finalState);
        setTransactions(txs.sort((a,b) => b.timestamp - a.timestamp));

        // Always persist after load to ensure migrations are saved
        await DB.saveBankState(finalState);

        setIsBankDataLoaded(true);
    };

    const [editor, setEditor] = useState<{tx?:BankTransaction;draft?:string}>();
    const [settings, setSettings] = useState(false);
    const inFlight = useRef(new Set<string>());
    const dailyRequests = useRef(new Set<string>());
    const [pending, setPending] = useState<string[]>([]);
    const busy = pending.length > 0;
    const live = useRef(true);
    useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
    const buddy = characters.find(c => c.id === (state.config.buddyId ?? activeCharacterId ?? characters[0]?.id));
    const selectedId = buddy?.id || '';
    const options = { apiPresetId: state.config.apiPresetId || '', apiPresets, user: userProfile };
    const setup = () => { setShowGuestbook(false); setSettings(true); };
    const switchTab = (tab: Tab) => {
        setActiveTab(tab);
        setEditor(undefined);
        setShowGuestbook(false);
        setSettings(false);
        setShowStaffEdit(false);
    };
    useAppShortcut(AppID.Bank, intent => {
        const id = intent.entryId as Tab;
        switchTab(id === 'manage' || tabs.some(t => t.key === id) ? id : 'chat');
    });
    useLocalBackHandler(() => { switchTab('game'); return true; }, 15, activeTab === 'manage');

    async function withRequest<T>(key: string, job: () => Promise<T>):Promise<T> {
        if (inFlight.current.has(key)) throw new Error('等上一条回音送到再试吧。');
        if (!apiPresets.some(p => p.id === options.apiPresetId)) throw new Error('请先在存钱罐设置里选择独立 API。');
        inFlight.current.add(key);
        setPending([...inFlight.current]);
        try { return await job(); }
        finally { inFlight.current.delete(key); if (live.current) setPending([...inFlight.current]); }
    }

    const reloadRows = async () => {
        const next = (await DB.getAllTransactions()).sort((a,b) => b.timestamp-a.timestamp);
        setTransactions(next);
        const total = spentOn(next,getLocalDateKey());
        if (total !== stateRef.current.todaySpent) {
            await persistStateUpdate(prev => ({...prev, todaySpent: total}));
        }
        return next;
    };

    const review = async (entry: BankTransaction, rows:BankTransaction[], automatic = false) => {
        if (!buddy || entry.review || entry.hiddenFrom?.includes(buddy.id)) return;
        try {
            const daily = 'daily:' + buddy.id + ':' + entry.dateStr;
            const occasional = automatic && stateRef.current.config.modes?.[buddy.id] === 'sometimes';
            if (occasional && dailyRequests.current.has(daily)) return;
            if (occasional) dailyRequests.current.add(daily);
            await withRequest(entry.id, async () => {
                const response = await requestBankReview(options, buddy, entry, rows);
                if (response.charId === buddy.id) {
                    await attachReview(entry, response);
                    if (live.current) await reloadRows();
                }
            }).finally(() => { if (occasional) dailyRequests.current.delete(daily); });
        } catch (e) {
            addToast((automatic ? '账已记好。' : '') + (e instanceof Error ? e.message : '这次没收到回音。'), 'info');
        }
    };
    const saveEntry = async (draft:BankTransaction) => {
        const old = editor?.tx;
        if (old) {
            const updated = await changeBankEntry(old.id, current => {
                if (current.source !== old.source || current.sourceId !== old.sourceId) return null;
                const next = current.source ? current : {...current,...draft,id:current.id};
                const keep = current.review && !draft.hiddenFrom?.includes(current.review.charId)
                    && current.amount === next.amount && current.note === next.note && current.dateStr === next.dateStr
                    && (current.kind || 'expense') === (next.kind || 'expense');
                return {...next,hiddenFrom:draft.hiddenFrom,review:keep ? current.review : undefined};
            });
            if (!updated) throw new Error('原记录已变动，请重新打开这笔账。');
        } else {
            await DB.saveTransaction(draft);
            trackEvent('记一笔账');
        }
        setEditor(undefined);
        notifyLedgerChange();
        const rows = await reloadRows();
        if (old || !buddy) return;
        const { modes, dailyBudget } = stateRef.current.config;
        if (wantsReview(modes?.[buddy.id] || 'quiet',buddy.id,draft,rows,dailyBudget)) {
            void review(draft,rows,true);
        }
    };
    const removeEntry = async (tx:BankTransaction) => {
        await DB.deleteTransaction(tx.id);
        setEditor(undefined);
        trackEvent('删除一笔账');
        notifyLedgerChange();
        await reloadRows();
    };
    const monthNote = (month:string, charId:string) => withRequest('month', async () => {
        const char = characters.find(c => c.id === charId);
        const key = month + ':' + charId;
        if (!char || stateRef.current.monthNotes?.[key]) return;
        const rows = (await DB.getAllTransactions()).filter(t => !t.hiddenFrom?.includes(char.id) && t.dateStr.startsWith(month + '-'));
        if (!rows.some(t=>t.kind!=='income')) throw new Error('这个月还没有 TA 能看到的支出。');
        const note = await requestBankMonth(options, char, month, rows);
        if (!live.current) return;
        await persistStateUpdate(prev => ({...prev,monthNotes:{...prev.monthNotes,[key]:note}}));
    });
    const goalNote = (goal:SavingsGoal, milestone:number) => withRequest('goal', async () => {
        const char = characters.find(c => c.id === goal.buddyId);
        const key = milestone + ':' + goal.buddyId;
        if (!char || goal.notes?.[key]) return;
        const note = await requestBankGoal(options, char, {...goal,notes:undefined});
        if (!live.current) return;
        await persistStateUpdate(prev => ({...prev,goals:prev.goals.map(g =>
            g.id===goal.id && g.buddyId===char.id && g.currentAmount===goal.currentAmount && g.targetAmount===goal.targetAmount
            ? {...g,notes:{...g.notes,[key]:note}} : g)}));
    });
    const invite = (id:string, share:boolean) => withRequest('visit', async () => {
        const {shop} = stateRef.current;
        if (shop.actionPoints < 40) throw new Error('还没有攒够 40 AP。');
        const others = characters.filter(c => c.id !== shop.activeVisitor?.charId);
        const pool = others.length ? others : characters;
        const char = id ? characters.find(c=>c.id===id) : pool[Math.floor(Math.random()*pool.length)];
        if (!char) throw new Error('请选择来客。');
        const entries = await requestBankVisit(options, char, shop);
        if (!live.current) return;
        const message = entries.find(g=>g.charId===char.id && g.isChar);
        if (!message) throw new Error('今天还没有收到 TA 的留言。');
        const rooms = dollhouseRef.current.rooms.filter(r=>r.isUnlocked);
        const room = rooms[Math.floor(Math.random()*rooms.length)];
        if(stateRef.current.shop.actionPoints < 40) throw new Error('行动点不足，来访已取消。');
        await persistStateUpdate(prev=>({...prev,shop:{
            ...prev.shop,actionPoints:prev.shop.actionPoints-40,
            guestbook:[...entries,...(prev.shop.guestbook||[])],
            activeVisitor:{charId:char.id,message:message.content,timestamp:Date.now(),roomId:room?.id,x:18+Math.random()*64,y:64+Math.random()*24}
        }}));
        if (share) {
            const systemMessageId = await DB.saveMessage({
                charId:char.id, role:'system',type:'text',
                content:'[系统: '+char.name+' 拜访了'+userProfile.name+'的咖啡馆，留言写着「'+message.content+'」]',
            });
            await persistStateUpdate(prev=>({...prev,shop:{...prev.shop,guestbook:prev.shop.guestbook?.map(g =>
                g.id===message.id ? {...g,systemMessageId} : g)}}));
        }
    });

    // --- Game Logic ---

    const consumeAP = async (cost: number): Promise<boolean> => {
        const cur = stateRef.current;
        if (cur.shop.actionPoints < cost) {
            addToast(`AP 不足 (需 ${cost})。去省钱吧！`, 'error');
            return false;
        }
        const newAP = cur.shop.actionPoints - cost;
        const newState = { ...cur, shop: { ...cur.shop, actionPoints: newAP } };
        stateRef.current = newState;
        setState(newState);
        await DB.saveBankState(newState);
        return true;
    };

    const handleStaffRest = async (staffId: string) => {
        const COST = 20;
        if (!(await consumeAP(COST))) return;

        const cur = stateRef.current;
        const updatedStaff = cur.shop.staff.map(s =>
            s.id === staffId ? { ...s, fatigue: Math.max(0, s.fatigue - 50) } : s
        );

        const newState = { ...cur, shop: { ...cur.shop, staff: updatedStaff } };
        stateRef.current = newState;
        setState(newState);
        await DB.saveBankState(newState);
        trackEvent('让店员休息');
        addToast('店员休息好了！', 'success');
    };

    const handleUnlockRecipe = async (recipeId: string, cost: number) => {
        if (stateRef.current.shop.unlockedRecipes.includes(recipeId) || !(await consumeAP(cost))) return;

        const cur = stateRef.current;
        const newUnlocked = [...cur.shop.unlockedRecipes, recipeId];
        const newAppeal = calculateAppeal(cur.shop.staff.length, newUnlocked);

        const newState = {
            ...cur,
            shop: {
                ...cur.shop,
                unlockedRecipes: newUnlocked,
                appeal: newAppeal
            }
        };
        stateRef.current = newState;
        setState(newState);
        await DB.saveBankState(newState);
        trackEvent('解锁新甜品配方');
        addToast('新甜品解锁！店铺人气上升', 'success');
    };

    // --- Fire / Rehire / Delete Staff ---

    const handleFireStaff = async (staffId: string) => {
        const cur = stateRef.current;
        const staff = cur.shop.staff.find(s => s.id === staffId);
        if (!staff) return;

        const updatedActive = cur.shop.staff.filter(s => s.id !== staffId);
        const firedPool = [...(cur.firedStaff || []), { ...staff, fatigue: 0 }];
        const newAppeal = calculateAppeal(updatedActive.length, cur.shop.unlockedRecipes);

        const newState = {
            ...cur,
            shop: { ...cur.shop, staff: updatedActive, appeal: newAppeal },
            firedStaff: firedPool
        };
        stateRef.current = newState;
        setState(newState);
        await DB.saveBankState(newState);
        trackEvent('解雇店员');
        addToast(`${staff.name} 已被解雇`, 'info');
    };

    const handleRehireStaff = async (staffId: string) => {
        const cur = stateRef.current;
        const staff = (cur.firedStaff || []).find(s => s.id === staffId);
        if (!staff) return;

        const randomX = 20 + Math.random() * 60;
        const rehired = { ...staff, fatigue: 0, x: randomX, y: 50 };
        const updatedActive = [...cur.shop.staff, rehired];
        const updatedFired = (cur.firedStaff || []).filter(s => s.id !== staffId);
        const newAppeal = calculateAppeal(updatedActive.length, cur.shop.unlockedRecipes);

        const newState = {
            ...cur,
            shop: { ...cur.shop, staff: updatedActive, appeal: newAppeal },
            firedStaff: updatedFired
        };
        stateRef.current = newState;
        setState(newState);
        await DB.saveBankState(newState);
        addToast(`${staff.name} 已重新入职！`, 'success');
    };

    const handleDeleteFiredStaff = async (staffId: string) => {
        const cur = stateRef.current;
        const staff = (cur.firedStaff || []).find(s => s.id === staffId);
        const updatedFired = (cur.firedStaff || []).filter(s => s.id !== staffId);

        const newState = { ...cur, firedStaff: updatedFired };
        stateRef.current = newState;
        setState(newState);
        await DB.saveBankState(newState);
        addToast(`${staff?.name || '员工'} 已彻底删除`, 'success');
    };

    const handleHireStaff = async (newStaff: ShopStaff, cost: number) => {
        if (!(await consumeAP(cost))) return;

        const cur = stateRef.current;
        const randomX = 20 + Math.random() * 60;
        const staffWithPos = { ...newStaff, x: randomX, y: 50 };

        const updatedStaff = [...cur.shop.staff, staffWithPos];
        const newAppeal = calculateAppeal(updatedStaff.length, cur.shop.unlockedRecipes);

        const newState = {
            ...cur,
            shop: {
                ...cur.shop,
                staff: updatedStaff,
                appeal: newAppeal
            }
        };
        stateRef.current = newState;
        setState(newState);
        await DB.saveBankState(newState);
        trackEvent('雇一个新店员');
        addToast('新店员入职！', 'success');
    };

    // --- Guestbook Deletion ---
    const handleDeleteGuestbookEntry = async (entryId: string) => {
        const entry = (state.shop.guestbook || []).find(g => g.id === entryId);
        if (!entry) return;

        // Delete linked system message from chat history
        if (entry.systemMessageId) {
            try {
                await DB.deleteMessage(entry.systemMessageId);
            } catch (e) {
                console.error('Failed to delete linked system message', e);
            }
        }

        await persistStateUpdate(prev => ({
            ...prev,
            shop: {
                ...prev.shop,
                guestbook: (prev.shop.guestbook || []).filter(g => g.id !== entryId),
            }
        }));
        addToast('留言已删除', 'success');
    };

    // --- Staff Editing & Movement ---

    const handleOpenStaffEdit = (staff: ShopStaff) => {
        setEditingStaff(staff);
        setShowStaffEdit(true);
    };

    const handleSaveStaff = async () => {
        if (!editingStaff) return;
        const cur = stateRef.current;
        const updatedStaffList = cur.shop.staff.map(s => s.id === editingStaff.id ? editingStaff : s);
        const newState = { ...cur, shop: { ...cur.shop, staff: updatedStaffList } };
        stateRef.current = newState;
        setState(newState);
        await DB.saveBankState(newState);
        setShowStaffEdit(false);
        setEditingStaff(null);
        addToast('员工信息已更新', 'success');
    };

    const handleStaffImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file && editingStaff) {
            try {
                const base64 = await processImage(file);
                setEditingStaff({ ...editingStaff, avatar: base64 });
            } catch (err: any) {
                addToast('图片上传失败', 'error');
            }
        }
    };

    const handleConfigUpdate = async (updates: Partial<BankFullState['config']>) => {
        await persistStateUpdate(prev=>({...prev,config:{...prev.config,...updates}}));
    };

    return <div className="pig-app">
        <header className="pig-head">
            <button aria-label="返回" onClick={()=>activeTab==='manage'?switchTab('game'):closeApp()}><CaretLeft weight="bold" size={23}/></button>
            <h1>{activeTab==='manage'?'店铺经营':'存钱罐'}</h1>
            <button aria-label="存钱罐设置" onClick={setup}><GearSix size={23}/></button>
        </header>
        {!isBankDataLoaded ? <div className="pig-intro">{loadError || '正在翻开账本…'}</div> :
        <>
        {activeTab==='chat' && <PigChat buddy={buddy} characters={characters} config={state.config} today={localDateKey}
            rows={transactions} pending={pending} setup={setup} ask={tx=>void review(tx,transactions)}
            edit={(tx,draft)=>setEditor({tx,draft})} pick={buddyId=>void handleConfigUpdate({buddyId})}/>}
        {activeTab==='report' && <div className="pig-scroll"><div className="pig-inset">
            <PigBook transactions={transactions} state={state} characters={characters} charId={selectedId}
                onEdit={tx=>setEditor({tx})} busy={busy} onMonthNote={monthNote}
                onAnalyze={rows=>withRequest('analysis',()=>requestBankAnalysis(options,rows))}/>
        </div></div>}
        {activeTab==='wishes' && <div className="pig-scroll"><div className="pig-inset">
            <PigWishes goals={state.goals} characters={characters} busy={busy} currency={state.config.currencySymbol}
                onSave={async goals=>{
                    const added=goals.length>stateRef.current.goals.length;
                    await persistStateUpdate(prev=>({...prev,goals}));
                    if(added) trackEvent('新增一个存钱心愿');
                }} onNote={goalNote}/>
        </div></div>}
        {activeTab==='game' && <div className="pig-shop">
            <div className="pig-store-tools">
                <b><Coins size={19} weight="duotone"/>{state.shop.actionPoints} AP</b>
                <button onClick={()=>switchTab('manage')}><Storefront size={17}/>经营</button>
                <button onClick={()=>setShowGuestbook(true)}><BookOpen size={17}/>来访簿</button>
            </div>
            <div className="pig-room">
                <BankDollhouse shopState={state.shop} dollhouseState={dollhouseState}
                    onDollhouseChange={async updater=>{await persistDollhouseUpdate(updater)}}
                    characters={characters} userProfile={userProfile}
                    updateState={async update=>{await persistStateUpdate(prev=>({...prev,shop:update(prev.shop)}))}}
                    onStaffClick={handleOpenStaffEdit}
                    onOpenGuestbook={()=>{setShowGuestbook(true);trackEvent('打开店铺情报志')}}/>
            </div>
        </div>}
        {activeTab==='manage' && <div className="pig-scroll"><div className="pig-inset">
            <div className="pig-store-tools">
                <b><Coins size={18} weight="duotone"/>{state.shop.actionPoints} AP</b>
                <button onClick={setup}>每日预算 ¥{state.config.dailyBudget}</button>
            </div>
            <details className="pig-help pig-recipes"><summary>小店菜单 · 已收集 {state.shop.unlockedRecipes.length} / {SHOP_RECIPES.length}</summary>
                {SHOP_RECIPES.map(r=>{
                    const known=state.shop.unlockedRecipes.includes(r.id);
                    return <button className="pig-flex" key={r.id} disabled={known || state.shop.actionPoints < r.cost}
                        onClick={()=>handleUnlockRecipe(r.id,r.cost)}><span><Coffee size={17}/>{r.name}</span>{known?'已解锁':r.cost+' AP'}</button>;
                })}
            </details>
            <BankGameMenu state={state} characters={characters} onHireStaff={handleHireStaff}
                onStaffRest={handleStaffRest} onFireStaff={handleFireStaff} onRehireStaff={handleRehireStaff}
                onDeleteFiredStaff={handleDeleteFiredStaff} onEditStaff={handleOpenStaffEdit}/>
        </div></div>}
        <nav className="pig-nav" aria-label="存钱罐分区">
            {tabs.map(({key,label,Icon})=><button key={key} aria-pressed={activeTab===key||(key==='game'&&activeTab==='manage')} onClick={()=>switchTab(key)}>
                <span><Icon weight="duotone" size={24}/></span>{label}
            </button>)}
        </nav>
        {editor && <EntrySheet tx={editor.tx} draft={editor.draft} characters={characters} rows={transactions}
            onSave={saveEntry} onDelete={removeEntry} close={()=>setEditor(undefined)}/>}
        {settings && <PigSettings config={{...state.config,buddyId:selectedId}} close={()=>setSettings(false)}
            save={handleConfigUpdate} presets={id=>{openBankPresets(id);openApp(AppID.Preset)}}/>}
        {showGuestbook && <GuestSheet entries={state.shop.guestbook||[]} points={state.shop.actionPoints}
            erase={handleDeleteGuestbookEntry} invite={invite} close={()=>setShowGuestbook(false)} busy={busy} setup={setup}/>}
        {showStaffEdit && <PigSheet title="员工档案" onClose={()=>{setShowStaffEdit(false);setEditingStaff(null)}} footer={
            <button className="pig-primary" onClick={handleSaveStaff}>保存修改</button>
        }>
                {editingStaff && (
                    <div className="space-y-5">
                        <div className="flex items-center gap-4">
                            <div
                                className="w-24 h-24 rounded-2xl bg-gradient-to-br from-[#FFF8E1] to-[#FFE0B2] border-2 border-[#E8DCC8] flex items-center justify-center text-5xl relative overflow-hidden group cursor-pointer shadow-inner"
                                onClick={() => staffImageInputRef.current?.click()}
                            >
                                {/* 店员头像可能是图床直链 / base64 / blobref 令牌，三种都算图；其余当 emoji 显示。 */}
                                <BankAssetIcon value={editingStaff.avatar} imgClassName="w-full h-full object-cover" textClassName="text-3xl"/>
                                <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                    <span className="text-white text-xs font-bold bg-black/40 px-2 py-1 rounded-lg">更换</span>
                                </div>
                                <input type="file" ref={staffImageInputRef} className="hidden" accept="image/*" onChange={handleStaffImageUpload} />
                            </div>
                            <div className="flex-1 space-y-3">
                                <input
                                    value={editingStaff.name}
                                    onChange={e => setEditingStaff({...editingStaff, name: e.target.value})}
                                    className="w-full font-bold text-xl bg-transparent border-b-2 border-[#E8DCC8] focus:border-[#42A5F5] outline-none text-[#5D4037] pb-1"
                                    placeholder="姓名"
                                />
                                <div className="inline-flex items-center gap-1.5 text-xs text-white bg-gradient-to-r from-[#8D6E63] to-[#6D4C41] px-3 py-1 rounded-full font-bold">
                                    {editingStaff.role === 'manager' ? '经理' : editingStaff.role === 'chef' ? '主厨' : '服务员'}
                                </div>
                            </div>
                        </div>
                        <div>
                            <label className="text-xs font-bold text-[#A1887F] uppercase tracking-wider mb-2 block">性格 / 备注</label>
                            <input
                                value={editingStaff.personality || ''}
                                onChange={e => setEditingStaff({...editingStaff, personality: e.target.value})}
                                className="w-full bg-[#FDF6E3] border-2 border-[#E8DCC8] rounded-2xl px-4 py-3 text-sm text-[#5D4037] focus:border-[#42A5F5] outline-none transition-colors"
                                placeholder="懒洋洋的，喜欢晒太阳"
                            />
                        </div>
                    </div>
                )}
        </PigSheet>}
        </>}
    </div>;
};

export default BankApp;
