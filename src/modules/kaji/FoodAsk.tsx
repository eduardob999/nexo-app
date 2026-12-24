import { useState } from 'react';
import { flash } from '../../toast';
import { dishesOf, foodQuestion, offerDishes, type Dish, type Place } from './food';
import { t } from './i18n';
import type { Lang } from './model';
import type { KajiActions, KajiData } from './ui';
import { taskName } from './view';
import './food.css';

const SHOWN = 6;
const COUNTS = [1, 2, 3, 4, 5, 6];
const read = (key: string): string[] => { try { const x: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(x) ? x.filter((k): k is string => typeof k === 'string') : []; } catch { return []; } };
/** The list says how a dish is kept in brackets; a button only needs its name. */
const short = (d: Dish) => d.names.en.replace(/\s*\([^)]*\)\s*$/, '') || d.names.en;
const keep = (key: string, xs: string[]) => { try { localStorage.setItem(key, JSON.stringify(xs)); } catch { /* storage blocked: asked again next time */ } };

/** One question about food, after cooking or at a meal, answered in one or two taps. It writes the same counts as the Food screen. */
export function FoodAsk({ data, actions, lang }: { data: KajiData; actions: KajiActions; lang: Lang }) {
  const answeredKey = `nexo-kaji-foodask:${data.hid}`, recentKey = `nexo-kaji-fooddish:${data.hid}`;
  const [answered, setAnswered] = useState(() => read(answeredKey));
  const [count, setCount] = useState<{ key: string; n: number } | null>(null);
  const [place, setPlace] = useState<{ key: string; to: Place } | null>(null);
  const [all, setAll] = useState(false);
  if (!data.food) return null;
  const dishes = dishesOf(data.food);
  const q = foodQuestion({ now: data.now, me: data.me, tasks: data.tasks, members: data.members, busy: data.busy, presence: data.presence, settings: data.settings, plan: data.plan, log: data.log, dishes, answered });
  if (!q) return null;
  const close = () => { const next = [q.key, ...answered].slice(0, 40); setAnswered(next); keep(answeredKey, next); setCount(null); setPlace(null); setAll(false); };
  const raw = (id: string, p: Place) => data.food?.find((x) => x.dishId === id)?.[p] ?? 0;
  const change = (d: Dish, p: Place, by: number, said: string) => {
    void actions.foodAdjust(d.id, p, by, raw(d.id, p)).catch((e: unknown) => console.error('[food] Could not save.', e));
    flash(said, 'ok', { label: t(lang, 'undo'), run: () => { void actions.foodAdjust(d.id, p, -by, Math.max(0, raw(d.id, p)) + by).catch((e: unknown) => console.error('[food] Could not save.', e)); } });
    close();
  };
  const where = (p: Place) => t(lang, p === 'fridge' ? 'foodFridge' : 'foodFreezer');

  if (q.kind === 'ate') {
    return (
      <section className="panel food-ask" aria-label={t(lang, 'foodAte')}>
        <b>{t(lang, 'foodAte')}</b>
        <div className="kaji-chips">
          {q.dishes.slice(0, SHOWN).map((d) => {
            const p: Place = d.fridge > 0 ? 'fridge' : 'freezer';
            return <button key={d.id} type="button" className="chip-btn" onClick={() => change(d, p, -1, `${short(d)}: ${d[p] - 1} ${t(lang, 'foodLeftIn')} ${where(p).toLowerCase()}`)}>{short(d)} <small className="mut">{d.fridge + d.freezer}</small></button>;
          })}
          <button type="button" className="chip-btn mut" onClick={close}>{t(lang, 'foodAteOther')}</button>
        </div>
      </section>
    );
  }
  const n = count?.key === q.key ? count.n : 0;
  const to = place?.key === q.key ? place.to : q.place;
  const offer = offerDishes(dishes, read(recentKey));
  const task = data.tasks.find((k) => k.id === q.taskId);
  return (
    <section className="panel food-ask" aria-label={t(lang, 'foodLeft')}>
      <b>{t(lang, 'foodLeft')}</b>
      <small className="mut">{task ? `${taskName(task, lang)}. ` : ''}{t(lang, 'foodLeftAbout')}</small>
      <div className="kaji-chips food-nums" role="group" aria-label={t(lang, 'foodLeft')}>
        <button type="button" className="chip-btn" onClick={close}>{t(lang, 'foodNone')}</button>
        {COUNTS.map((k) => <button key={k} type="button" className="chip-btn" aria-pressed={n === k} onClick={() => setCount({ key: q.key, n: k })}>{k}</button>)}
      </div>
      {n ? (
        <>
          <div className="kaji-chips" role="group" aria-label={t(lang, 'foodWhere')}>
            {(['fridge', 'freezer'] as const).map((p) => <button key={p} type="button" className="chip-btn" aria-pressed={to === p} onClick={() => setPlace({ key: q.key, to: p })}>{where(p)}</button>)}
          </div>
          <small>{t(lang, 'foodWhich')}</small>
          <div className="kaji-chips">
            {(all ? offer : offer.slice(0, SHOWN)).map((d) => <button key={d.id} type="button" className="chip-btn" onClick={() => { keep(recentKey, [d.id, ...read(recentKey).filter((x) => x !== d.id)].slice(0, 12)); change(d, to, n, `${short(d)}: +${n} ${t(lang, 'foodIn')} ${where(to).toLowerCase()}`); }}>{short(d)}</button>)}
            {!all && offer.length > SHOWN ? <button type="button" className="chip-btn mut" onClick={() => setAll(true)}>{t(lang, 'more')}</button> : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
