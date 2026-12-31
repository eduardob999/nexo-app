import { useEffect, useState } from 'react';
import { addAlloc, addMarketItem, addReceipt, deleteReceipt, editAlloc, logPurchase, repeatAlloc, seedAllocMonth, toggleAlloc, undoPurchase, watchAllocations, watchMarket, watchReceiptFiles, watchReceipts } from './cards';
import { queueFiles } from './pending';
import { Money } from './Money';
import { PAYDAYS } from './money';
import { dismissAlloc, restoreAlloc } from './moneystore';
import { told } from './refused';
import { flash } from './toast';
import type { Alloc, Market, Receipt } from './types';

/** His Money screen, shown in Kaji's money tab. Every write goes through the sync outbox (cards.ts). */
export function OwnerMoney({ uid }: { uid: string }) {
  // null until the first read, so no figure is shown from an empty list
  const [allocsRead, setAllocs] = useState<Alloc[] | null>(null);
  const [market, setMarket] = useState<Market | null>(null);
  const [receiptsRead, setReceipts] = useState<Receipt[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const warn = (e: Error) => { console.warn('[money]', e); setFailed(true); };
    const stops = [watchAllocations(uid, setAllocs, warn), watchMarket(uid, setMarket), watchReceipts(uid, setReceipts, warn)];
    return () => stops.forEach((x) => x());
  }, [uid]);
  const allocs = allocsRead ?? [], receipts = receiptsRead ?? [];
  return (
    <Money embedded uid={uid} ready={!!allocsRead && !!receiptsRead} failed={failed} paydays={PAYDAYS} allocations={allocs} onAdd={(a) => { void told(addAlloc(uid, a)); }} onToggle={(a) => { void told(toggleAlloc(uid, a)); }}
      onEdit={(a, c) => { void told(editAlloc(uid, a, c)); }} onRepeat={(a) => { void told(repeatAlloc(uid, a)); }} onSeed={(m) => { void seedAllocMonth(uid, m); }}
      market={market} receipts={receipts} onLog={(i) => { void told(logPurchase(uid, i)); }} onAddItem={(n) => { void told(addMarketItem(uid, n)); }} onReceipt={(r) => { void told(addReceipt(uid, r)); }}
      onUndo={(id) => { if (market) void told(undoPurchase(uid, market, id)); }} onDeleteReceipt={(r) => { void told(deleteReceipt(uid, r.id)); flash('Receipt deleted'); }}
      watchPhotos={(id, on) => watchReceiptFiles(uid, id, on)}
      onDismiss={(a, sc) => { void told(dismissAlloc(uid, a, sc)); flash(sc === 'month' ? `${a.label} dismissed for this month` : `${a.label} dismissed for good`); }}
      onRestore={(a) => { void told(restoreAlloc(uid, a)); flash(`${a.label} restored`); }}
      onAttachReceipt={async (r, files) => { const q = await queueFiles(uid, files, { target: { receiptId: r.id } }); flash(q.waiting > 0 ? 'Saved on this phone, sending' : 'Photo attached'); }} />
  );
}
