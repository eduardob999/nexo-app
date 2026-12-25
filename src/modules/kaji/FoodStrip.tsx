import { counted, coverage, dishesOf, gapsNow, reserveOf, totals, type Slot } from './food';
import { t } from './i18n';
import type { Lang } from './model';
import { weekday } from './time';
import type { KajiData } from './ui';
import './food.css';

const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function dayName(lang: Lang, s: Slot): string {
  return s.day === 0 ? t(lang, 'today') : s.day === 1 ? t(lang, 'tomorrow') : (WD[weekday(s.date + 43_200_000)] ?? '');
}

/** The next three days of lunches and dinners, and, above them, what has nothing ready. */
export function FoodStrip({ data, lang, onOpen, onNone }: { data: KajiData; lang: Lang; onOpen?: () => void; /** Nothing cooked is a count too: without a way to say it, an empty fridge read as never counted and no warning came. */ onNone?: (dishId: string) => void }) {
  if (!data.food) return null;
  const dishes = dishesOf(data.food);
  const slots = coverage({ now: data.now, members: data.members, busy: data.busy, presence: data.presence, settings: data.settings, plan: data.plan, log: data.log, dishes });
  const known = counted(data.food);
  const gaps = known ? gapsNow(slots, data.now) : [];
  const have = totals(dishes);
  const reserve = reserveOf(data.food);
  const shelf = dishes.filter((x) => x.pantry && x.shelf > 0);
  const name = (uid: string) => data.members.find((m) => m.uid === uid)?.name ?? '';
  const who = (s: Slot) => [...s.home.map(name), ...s.bento.map((u) => `${name(u)} (${t(lang, 'bentoBox')})`)].join(', ');
  const state = (s: Slot) => (s.need === 0 ? t(lang, 'eatOut') : s.missing && !known ? t(lang, 'foodUnknown') : s.missing ? `${s.missing} ${t(lang, 'foodMissing')}` : s.cooking === s.need ? t(lang, 'foodCooking') : t(lang, 'foodReady'));
  const days = [...new Set(slots.map((s) => s.day))];
  return (
    <>
      {gaps.length ? (
        <div className="panel food-gap" role="alert">
          <b>{t(lang, 'foodGap')}</b>
          <ul>{gaps.map((s) => <li key={`${s.day}-${s.meal}`}>{dayName(lang, s)}, {t(lang, s.meal).toLowerCase()}: {s.missing} {t(lang, s.missing === 1 ? 'foodPortion' : 'foodPortions')} · {who(s)}</li>)}</ul>
          <p>{shelf.length ? `${t(lang, 'foodShelfFix')}: ${shelf.map((x) => `${x.names.en} (${x.shelf})`).join(', ')}.` : t(lang, 'foodBuyFix')}</p>
        </div>
      ) : null}
      <div className="panel food-strip" aria-label={t(lang, 'foodNext')}>
        {days.map((day) => {
          const row = slots.filter((s) => s.day === day);
          return (
            <div className="food-day" key={day}>
              <b>{row[0] ? dayName(lang, row[0]) : ''}</b>
              {(['lunch', 'dinner'] as const).map((meal) => {
                const s = row.find((x) => x.meal === meal);
                return s
                  ? <span key={meal} className={`food-cell ${s.need === 0 || (s.missing && !known) ? 'off' : s.missing ? 'bad' : 'ok'}`}><small>{t(lang, meal)}</small>{state(s)}</span>
                  : <span key={meal} className="food-cell off"><small>{t(lang, meal)}</small>{t(lang, 'foodPast')}</span>;
              })}
            </div>
          );
        })}
        {!known ? <p className="food-reserve">{t(lang, 'foodNever')}</p> : <p className={`food-reserve ${have.freezer < reserve ? 'bad' : ''}`}>{t(lang, 'foodFridge')} {have.fridge} · {t(lang, 'foodFreezer')} {have.freezer} ({t(lang, 'foodKeep')} {reserve}) · {t(lang, 'foodShelf')} {have.shelf}</p>}
        {onOpen || (!known && onNone && dishes[0]) ? (
          <p className="food-open">
            {onOpen ? <button type="button" className="chip-btn" onClick={onOpen}>{t(lang, 'foodOpen')}</button> : null}
            {!known && onNone && dishes[0] ? <button type="button" className="chip-btn" onClick={() => onNone(dishes[0]!.id)}>{t(lang, 'foodZero')}</button> : null}
          </p>
        ) : null}
      </div>
    </>
  );
}
