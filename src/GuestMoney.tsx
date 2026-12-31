import { useCallback, useEffect, useMemo, useState } from 'react';
import { watchAllocations, watchMarket, watchReceiptFiles, watchReceipts } from './cards';
import { Money } from './Money';
import { queueFiles } from './pending';
import { PendingUploads } from './PendingUploads';
import { guestMarket, guestMoney, watchShare } from './moneystore';
import { watchMyHousehold } from './modules/kaji/store';
import { told } from './refused';
import { flash } from './toast';
import type { Alloc, Market, Receipt } from './types';

/**
 * The Money screen for a household member, with every feature his has, on her own data (his request, 2026-11-25): set-aside
 * list, market, receipts with photos and charts, all under users/{her uid} and private to her. His market and household
 * receipts, read from the household copy, sit in their own fold to read only. `ownerName` names whose they are.
 */
export function GuestMoney({ uid, ownerName = 'The owner', embedded }: { uid: string; ownerName?: string; embedded?: boolean }) {
  // null until the first read, so no figure is shown from an empty list
  const [allocsRead, setAllocs] = useState<Alloc[] | null>(null);
  const [market, setMarket] = useState<Market | null>(null);
  const [receiptsRead, setReceipts] = useState<Receipt[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [hid, setHid] = useState<string | null>(null);
  const [share, setShare] = useState<{ market: Market | null; receipts: Receipt[] }>({ market: null, receipts: [] });
  useEffect(() => {
    const warn = (e: Error) => { console.warn('[money]', e); setFailed(true); };
    const stops = [watchAllocations(uid, setAllocs, warn), watchMarket(uid, setMarket), watchReceipts(uid, setReceipts, warn)];
    return () => stops.forEach((x) => x());
  }, [uid]);
  useEffect(() => watchMyHousehold(uid, (h) => setHid(h ?? null)), [uid]);
  useEffect(() => (hid ? watchShare(hid, setShare) : undefined), [hid]);
  const allocs = useMemo(() => allocsRead ?? [], [allocsRead]);
  const receipts = receiptsRead ?? [];
  const onSeed = useCallback((m: string) => guestMoney.seed(uid, m), [uid]);
  // No document yet means an empty list of her own, not a missing section.
  const mine: Market = { items: market?.items ?? [], log: market?.log ?? [] };
  return (
    <>
    <PendingUploads />
    <Money embedded={embedded} uid={uid} ready={!!allocsRead && !!receiptsRead} failed={failed} allocations={allocs} onAdd={(a) => { void told(guestMoney.add(uid, a)); }} onToggle={(a) => { void told(guestMoney.toggle(uid, a)); }}
      onEdit={(a, c) => { void told(guestMoney.edit(uid, a, c)); }} onRepeat={(a) => { void told(guestMoney.repeat(uid, a)); }} onSeed={onSeed}
      onDismiss={(a, sc) => { void told(guestMoney.dismiss(uid, a, sc)); }} onRestore={(a) => { void told(guestMoney.restore(uid, a)); }}
      market={mine} receipts={receipts} onLog={(i) => { void told(guestMarket.log(uid, i)); }} onAddItem={(n) => { void told(guestMarket.addItem(uid, n)); }}
      onUndo={(id) => { void told(guestMarket.undo(uid, mine, id)); }} onReceipt={(r) => { void told(guestMarket.addReceipt(uid, r)); }}
      onDeleteReceipt={(r) => { void told(guestMarket.deleteReceipt(uid, r.id)); flash('Receipt deleted'); }}
      watchPhotos={(id, on) => watchReceiptFiles(uid, id, on)}
      onAttachReceipt={async (r, files) => { const q = await queueFiles(uid, files, { target: { receiptId: r.id, guest: true } }); flash(q.waiting > 0 ? 'Saved on this phone, sending' : 'Photo attached'); }}
      shared={{ title: `${ownerName}'s market and receipts`, market: share.market, receipts: share.receipts }} />
    </>
  );
}
