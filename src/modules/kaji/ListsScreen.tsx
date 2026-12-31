import { usePersisted } from '../../persist';
import { unescaped } from '../../useHash';
import { useEffect, useState } from 'react';
import { ConfirmButton } from '../../ConfirmButton';
import { t } from './i18n';
import { counts, itemExpense, meantFor, openTotal, ordered, parseItem, splitLines, SUGGESTED } from './lists';
import { parseYen, yen } from './ledger';
import type { Lang } from './model';
import { addItem, addLedger, addList, editItem, putBackList, removeItem, removeList, renameList, setItemMoney, tickItem, watchItems, watchLists, type KItem, type KList } from './store';
import { Sheet } from '../../ui/Sheet';
import { flash } from '../../toast';
import { memberColor } from './view';
import type { KajiData } from './ui';
import './lists.css';

const askedList = (): string | null => { const m = /^#\/kaji\/lists\/([^/?]+)/.exec(window.location.hash); return m ? unescaped(m[1] as string) : null; };
/** The list he had open last, on this phone. */
function lastList(hid: string): string | null { try { return localStorage.getItem(`nexo-kaji-list:${hid}`); } catch { return null; } }

/** Shared lists: shopping, trips, anything the two keep together. Live for both, one document per item. */
export function ListsScreen({ data, lang, preview }: { data: KajiData; lang: Lang; preview?: { lists: KList[]; items: KItem[] } }) {
  const [lists, setLists] = useState<KList[]>(preview?.lists ?? []);
  const [items, setItems] = useState<KItem[]>(preview?.items ?? []);
  const [pick, setPick] = useState<string | null>(() => lastList(data.hid));
  // The search names the list it found something on. Taken once, so his own choice after it stands.
  useEffect(() => { const on = () => { const id = askedList(); if (id) { setPick(id); window.history.replaceState(window.history.state, '', '#/kaji/lists'); } }; on(); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  useEffect(() => { if (pick && !preview) try { localStorage.setItem(`nexo-kaji-list:${data.hid}`, pick); } catch { /* storage blocked */ } }, [pick, preview, data.hid]);
  const [text, setText] = usePersisted('kaji-list-item');
  /** A new list's name, only while one is being made: a box always open under the items was taken for the box to add one. */
  const [title, setTitle] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [fixing, setFixing] = useState<{ id: string; text: string; price: string; listId: string } | null>(null);
  const [bought, setBought] = useState<{ id: string; amount: string } | null>(null);
  useEffect(() => { if (preview) return undefined; const a = watchLists(data.hid, setLists), b = watchItems(data.hid, setItems); return () => { a(); b(); }; }, [data.hid]);
  const current = lists.find((l) => l.id === pick) ?? lists[0];
  const mine = current ? ordered(items.filter((i) => i.listId === current.id)) : [];
  const c = counts(mine);
  const colorOf = (uid: string) => memberColor(Math.max(0, data.members.findIndex((m) => m.uid === uid)));
  const tot = openTotal(mine);
  const add = () => {
    if (!current) return;
    const lines = splitLines(text);
    setText('');
    // All at once, a millisecond apart so they keep their order: waiting for each one lost the rest of the lines with no signal.
    const at = Date.now();
    lines.forEach((l, i) => { const p = parseItem(l); void addItem(data.hid, data.me, current.id, p.text, p.price, at + i); });
  };
  const startList = (s: (typeof SUGGESTED)[number]) => {
    const id = addList(data.hid, data.me, s[lang]);
    for (const it of s.items ?? []) void addItem(data.hid, data.me, id, it);
    setPick(id);
  };
  const tick = (i: KItem) => {
    if (preview) setItems((xs) => xs.map((x) => (x.id === i.id ? { ...x, done: !x.done, doneAt: Date.now() } : x)));
    else void tickItem(data.hid, data.me, i.id, !i.done);
    setBought(!i.done && !i.ledgerId ? { id: i.id, amount: i.price ? String(i.price) : '' } : null);
  };
  const toMoney = () => {
    const i = items.find((x) => x.id === bought?.id);
    const amount = parseYen(bought?.amount ?? '');
    if (!i || !current || !amount) return;
    setBought(null);
    const ledgerId = addLedger(data.hid, itemExpense(i, current.title, data.me, amount));
    void setItemMoney(data.hid, i.id, amount, ledgerId);
  };
  const lost = (e: unknown) => { console.error('[lists] Could not save.', e); };
  const undo = (list: KList | null, was: KItem[]) => ({ label: t(lang, 'undo'), run: () => { void putBackList(data.hid, list, was).catch(lost); if (list) setPick(list.id); } });
  const dropList = () => {
    if (!current) return;
    setNaming(null); setPick(null);
    void removeList(data.hid, current.id, mine).catch(lost);
    flash(t(lang, 'listGone'), 'ok', undo(current, mine));
  };
  const dropItem = () => {
    const i = items.find((x) => x.id === fixing?.id);
    setFixing(null);
    if (!i) return;
    void removeItem(data.hid, i.id).catch(lost);
    flash(t(lang, 'itemGone'), 'ok', undo(null, [i]));
  };
  const saveItem = () => {
    if (!fixing?.text.trim()) return;
    void editItem(data.hid, fixing.id, { text: fixing.text, price: parseYen(fixing.price) || 0, listId: fixing.listId }).catch(lost);
    setFixing(null);
  };
  /** The list was meant as an item of another: put it there and take the empty list away. */
  const asItem = (to: KList) => {
    if (!current) return;
    const p = parseItem(current.title);
    void addItem(data.hid, data.me, to.id, p.text, p.price).catch(lost);
    void removeList(data.hid, current.id, []).catch(lost);
    setPick(to.id);
    flash(t(lang, 'nowOn').replace('{n}', to.title));
  };
  const others = current ? meantFor(current, lists, items) : [];
  const pending = bought ? items.find((x) => x.id === bought.id) : undefined;
  const unused = SUGGESTED.filter((s) => !lists.some((l) => l.title.toLowerCase() === s[lang].toLowerCase()));
  return (
    <>
      <p className="notice">{t(lang, 'listsAbout')}</p>
      {lists.length === 0 ? (
        <div className="panel kaji-empty">
          <b>{t(lang, 'noLists')}</b>
          <div className="kaji-chips" style={{ marginTop: 10 }}>{SUGGESTED.map((s) => <button key={s.en} className="chip-btn" onClick={() => startList(s)}>{s[lang]}</button>)}</div>
        </div>
      ) : (
        <div className="kaji-chips kaji-listtabs" role="tablist">
          {lists.map((l) => <button key={l.id} role="tab" className="chip-btn" aria-pressed={current?.id === l.id} onClick={() => setPick(l.id)}>{l.title}</button>)}
          {unused.filter((s) => s.items).map((s) => <button key={s.en} className="chip-btn mut" aria-label={`${t(lang, 'suggestedLists')}: ${s[lang]}`} onClick={() => startList(s)}>+ {s[lang]}</button>)}
          {title === null ? <button className="chip-btn mut" onClick={() => setTitle('')}>+ {t(lang, 'newList')}</button> : null}
        </div>
      )}
      {title !== null || lists.length === 0 ? (
        <form className="panel kaji-addrow" onSubmit={(e) => { e.preventDefault(); if (title?.trim()) { setPick(addList(data.hid, data.me, title)); setTitle(null); } }}>
          <input value={title ?? ''} autoFocus={title !== null} onChange={(e) => setTitle(e.target.value)} placeholder={t(lang, 'listName')} aria-label={t(lang, 'listName')} maxLength={60} />
          <button className="copy-main" type="submit" disabled={!title?.trim()}>{t(lang, 'add')}</button>
          {lists.length ? <button className="chip-btn" type="button" onClick={() => setTitle(null)}>{t(lang, 'notNow')}</button> : null}
        </form>
      ) : null}
      {current ? (
        <>
          <form className="panel kaji-addrow" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <textarea rows={text.includes('\n') ? 4 : 1} value={text} onChange={(e) => setText(e.target.value)} placeholder={t(lang, 'addItem')} aria-label={t(lang, 'addItem')} />
            <button className="copy-main kaji-plus" type="submit" aria-label={t(lang, 'add')} disabled={!splitLines(text).length}>+</button>
          </form>
          {pending ? (
            <form className="panel" style={{ padding: 14 }} onSubmit={(e) => { e.preventDefault(); toMoney(); }}>
              <b>{t(lang, 'boughtTitle')}</b>
              <p className="mut" style={{ margin: '4px 0 8px' }}>{pending.text} · {t(lang, 'boughtAbout')}</p>
              <div className="kaji-addrow">
                <input inputMode="numeric" value={bought?.amount ?? ''} onChange={(e) => setBought((b) => (b ? { ...b, amount: e.target.value } : b))} placeholder={t(lang, 'amount')} aria-label={t(lang, 'amount')} />
                <button className="copy-main" type="submit" disabled={!parseYen(bought?.amount ?? '')}>{t(lang, 'addToMoney')}</button>
                <button className="chip-btn" type="button" onClick={() => setBought(null)}>{t(lang, 'notNow')}</button>
              </div>
            </form>
          ) : null}
          {c.open > 0 ? <p className="mut kaji-line kaji-tobuy">{t(lang, 'toBuy')}: {c.open}{tot.total ? ` · ${yen(tot.total)}` : ''}{tot.unpriced && tot.total ? ` (${tot.unpriced} ${t(lang, 'unpriced')})` : ''}</p> : null}
          <ul className="kaji-list panel">
            {mine.map((i) => (
              <li key={i.id} className={`kaji-item kaji-listitem ${i.done ? 'kaji-dim' : ''}`}>
                <button className={`kaji-check-ring ${i.done ? 'on' : ''}`} role="checkbox" aria-checked={i.done} aria-label={i.text} onClick={() => tick(i)}>{i.done ? '✓' : ''}</button>
                <button type="button" className="kaji-main kaji-itemtext" aria-label={`${t(lang, 'editItem')}: ${i.text}`} onClick={() => setFixing({ id: i.id, text: i.text, price: i.price ? String(i.price) : '', listId: i.listId })}><b style={i.done ? { textDecoration: 'line-through', fontWeight: 400 } : undefined}>{i.text}</b>{i.ledgerId ? <small className="mut">{t(lang, 'inMoney')}</small> : null}</button>
                {i.price ? <small className="mut">{yen(i.price)}</small> : null}
                <i className="kaji-dot" style={{ background: colorOf(i.by) }} />
              </li>
            ))}
            {mine.length === 0 ? <li className="kaji-item mut">{t(lang, 'emptyList')}</li> : null}
          </ul>
          {others.length ? (
            <div className="panel kaji-meant"><b>{t(lang, 'meantItem')}</b>
              <div className="kaji-chips">{others.map((l) => <button key={l.id} className="chip-btn" onClick={() => asItem(l)}>{t(lang, 'putOn').replace('{n}', l.title)}</button>)}</div>
            </div>
          ) : null}
          {c.done > 0 ? <div className="kaji-cleardone"><ConfirmButton label={`${t(lang, 'clearDone')} (${c.done})`} armedLabel={t(lang, 'clearSure')} className="chip-btn" onConfirm={() => mine.filter((i) => i.done).forEach((i) => void removeItem(data.hid, i.id))} /></div> : null}
        </>
      ) : null}
      {current ? <button type="button" className="chip-btn small kaji-editlist" onClick={() => setNaming(current.title)}>{t(lang, 'editList')}</button> : null}
      {naming !== null && current ? (
        <Sheet label={t(lang, 'editList')} onClose={() => setNaming(null)}>
          <form className="kaji-fix" onSubmit={(e) => { e.preventDefault(); if (!naming.trim()) return; if (naming.trim() !== current.title) void renameList(data.hid, current.id, naming).catch(lost); setNaming(null); }}>
            <h2>{t(lang, 'editList')}</h2>
            <label>{t(lang, 'listName')}<input value={naming} maxLength={60} onChange={(e) => setNaming(e.target.value)} /></label>
            <button className="send-wide" type="submit" disabled={!naming.trim()}>{t(lang, 'save')}</button>
            <ConfirmButton label={mine.length ? `${t(lang, 'removeList')} (${mine.length})` : t(lang, 'removeList')} armedLabel={t(lang, 'clearSure')} className="chip-btn" onConfirm={dropList} />
          </form>
        </Sheet>
      ) : null}
      {fixing ? (
        <Sheet label={t(lang, 'editItem')} onClose={() => setFixing(null)}>
          <form className="kaji-fix" onSubmit={(e) => { e.preventDefault(); saveItem(); }}>
            <h2>{t(lang, 'editItem')}</h2>
            <label>{t(lang, 'itemName')}<input value={fixing.text} maxLength={200} onChange={(e) => setFixing({ ...fixing, text: e.target.value })} /></label>
            <label>{t(lang, 'price')}<input inputMode="numeric" value={fixing.price} onChange={(e) => setFixing({ ...fixing, price: e.target.value })} /></label>
            {lists.length > 1 ? <div role="group" aria-label={t(lang, 'onList')}><small>{t(lang, 'onList')}</small><div className="kaji-chips">{lists.map((l) => <button key={l.id} type="button" className="chip-btn" aria-pressed={fixing.listId === l.id} onClick={() => setFixing({ ...fixing, listId: l.id })}>{l.title}</button>)}</div></div> : null}
            <button className="send-wide" type="submit" disabled={!fixing.text.trim()}>{t(lang, 'save')}</button>
            <button className="chip-btn" type="button" onClick={dropItem}>{t(lang, 'removeItem')}</button>
          </form>
        </Sheet>
      ) : null}
    </>
  );
}
