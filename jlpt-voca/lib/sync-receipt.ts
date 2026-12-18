export type SyncArea = 'words' | 'kanji';
type SyncReceipt = { at: number; area: SyncArea };
export const receiptEvent = 'haru-server-save';
export const receiptKey = (account: string) => 'haru-jlpt-server-save-v1:' + encodeURIComponent(account);
type ReceiptStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function readSyncReceipt(storage: ReceiptStorage, account: string): SyncReceipt | undefined {
  try {
    const receipt = JSON.parse(storage.getItem(receiptKey(account)) ?? 'null');
    return receipt && Number.isSafeInteger(receipt.at) && receipt.at > 0 && receipt.at <= 8.64e15
      && (receipt.area === 'words' || receipt.area === 'kanji') ? receipt : undefined;
  } catch { /* Learning works without optional sync information. */ }
}

// Only call after a successful server write, not after a read, login or queue.
export function recordServerSave(account: string, area: SyncArea) {
  try {
    window.localStorage.setItem(receiptKey(account), JSON.stringify({ at: Date.now(), area }));
    window.dispatchEvent(new Event(receiptEvent));
  }
  catch { /* Failure to store this hint doesn't change the confirmed save. */ }
}
