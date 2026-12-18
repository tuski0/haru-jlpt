'use client';

import { useEffect, useState } from 'react';
import { readSyncReceipt, receiptEvent, receiptKey } from '../lib/sync-receipt';
import styles from './sync-status.module.css';

const format = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

export function SyncInfo({ account }: { account: string }) {
  const [last, setLast] = useState<ReturnType<typeof readSyncReceipt>>();
  useEffect(() => {
    const refresh = () => {
      try { setLast(readSyncReceipt(window.localStorage, account)); }
      catch { setLast(undefined); }
    };
    const storage = (event: StorageEvent) => { if (event.key === null || event.key === receiptKey(account)) refresh(); };
    refresh();
    window.addEventListener('storage', storage);
    window.addEventListener(receiptEvent, refresh);
    return () => {
      window.removeEventListener('storage', storage);
      window.removeEventListener(receiptEvent, refresh);
    };
  }, [account]);

  return <details className={styles.info}>
    <summary>동기화 정보</summary>
    {last
      ? <p>이 기기의 마지막 서버 저장: <time dateTime={new Date(last.at).toISOString()}>{format.format(last.at)}</time>{' '}
        <span>({last.area === 'words' ? '단어 진도' : '한자 진도'})</span></p>
      : <p>이 기기에서 확인된 서버 저장이 아직 없어요.</p>}
  </details>;
}
