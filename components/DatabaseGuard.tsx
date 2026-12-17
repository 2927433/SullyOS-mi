import React, { useEffect, useState } from 'react';
import { openDB } from '../utils/db';
import {
  acknowledgeDatabaseLoss,
  checkDatabaseReadable,
  databaseFailure,
  pendingDatabaseLoss,
  subscribeDatabaseFailure,
  subscribeDatabaseLoss,
  type DatabaseFailure,
  type DatabaseLossSource,
} from '../utils/databaseHealth';
import DatabaseDiagnosticDetails from './DatabaseDiagnosticDetails';
import './DatabaseGuard.css';

export default function DatabaseGuard({ children, readiness }: { children: React.ReactNode; readiness?: Promise<void> }) {
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState<DatabaseFailure | null>(null);
  const [loss, setLoss] = useState<DatabaseLossSource | null>(pendingDatabaseLoss);
  useEffect(() => {
    let active = true, failed = false;
    const fail = (error: unknown) => {
      if (!active) return;
      failed = true;
      setFailure(databaseFailure(error));
      setReady(false);
    };
    const unsubscribe = subscribeDatabaseFailure(fail);
    const unsubscribeLoss = subscribeDatabaseLoss(() => { if (active) setLoss(pendingDatabaseLoss()); });
    setLoss(pendingDatabaseLoss());
    void (readiness || checkDatabaseReadable(openDB)).then(() => {
      if (active && !failed) setReady(true);
    }, fail);
    return () => { active = false; unsubscribe(); unsubscribeLoss(); };
  }, [readiness]);

  if (loss) return <main className="database-guard">
    <section aria-labelledby="database-loss-title">
      <span className="database-guard-label">SULLYOS · 本地存档</span>
      <h1 id="database-loss-title">本机数据已被清空</h1>
      <p role="alert">{loss === 'reported' ? '浏览器检测到本地数据库文件损坏并清空了它' : '这台设备上的本地数据库被浏览器清空了'}，聊天、角色和记忆已不在本机。应用没有执行过重置。</p>
      <ul>
        <li>有云端备份或备份文件：继续后在「设置 → 备份与恢复」恢复。</li>
        <li>恢复之前不要上传新的云备份，空白存档会覆盖较早的备份。</li>
        <li>设备存储空间不足时容易再次发生，恢复前先腾出空间。</li>
      </ul>
      <div className="database-guard-actions">
        <button type="button" onClick={() => { acknowledgeDatabaseLoss(); location.reload(); }}>继续</button>
      </div>
      <DatabaseDiagnosticDetails initiallyOpen />
    </section>
  </main>;

  if (ready && !failure) return <>{children}</>;
  const duplicateIndex = failure?.message.includes('Index with the same ID already exists');
  return <main className="database-guard" aria-busy={!failure}>
    <section aria-labelledby="database-guard-title">
      <span className="database-guard-label">SULLYOS · 本地存档</span>
      <h1 id="database-guard-title">{failure ? '暂时无法读取本地数据' : '正在读取本地数据…'}</h1>
      {failure ? <>
        <p role="alert">读取失败不代表数据已被清空。主界面已暂停加载，请先保留当前浏览器和原访问网址。</p>
        {duplicateIndex && <p>浏览器报告数据库内部索引冲突。目前无法确认存档是否完整；清理网站数据无法保留原存档。</p>}
        <ul>
          <li>不要清除网站数据、卸载浏览器或用空备份覆盖已有备份。</li>
          <li>可关闭同站点的其他标签页与桌面入口，再重试；持续失败请保留现场并反馈诊断。</li>
        </ul>
        <div className="database-guard-actions">
          <button type="button" onClick={() => location.reload()}>重新读取</button>
          <a href={`${import.meta.env.BASE_URL}recover.html`}>检查网页更新</a>
        </div>
        <DatabaseDiagnosticDetails failure={failure} initiallyOpen />
      </> : <p>确认存档可读取后再打开桌面，请稍候。</p>}
    </section>
  </main>;
}
