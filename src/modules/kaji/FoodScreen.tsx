import { useState } from 'react';
import { ConfirmButton } from '../../ConfirmButton';
import { dishesOf, reserveOf, type Dish, type Place } from './food';
import { FoodStrip } from './FoodStrip';
import { t } from './i18n';
import type { Lang } from './model';
import type { KajiActions, KajiData } from './ui';
import './food.css';

type Kind = 'cooked' | 'frozen' | 'pantry';
const kindOf = (d: Dish): Kind => (d.pantry ? 'pantry' : d.frozen ? 'frozen' : 'cooked');

/** Cooked portions per dish, in the fridge and the freezer. One portion is one person for one meal. */
export function FoodScreen({ data, actions, lang }: { data: KajiData; actions: KajiActions; lang: Lang }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Kind>('cooked');
  const dishes = dishesOf(data.food ?? []);
  const reserve = reserveOf(data.food ?? []);
  const flags = (k: Kind) => ({ frozen: k === 'frozen', pantry: k === 'pantry' });
  const raw = (d: Dish, place: Place) => data.food?.find((x) => x.dishId === d.id)?.[place] ?? 0;

  const add = () => {
    const n = name.trim().slice(0, 60);
    if (!n) return;
    setName('');
    void actions.foodSave(`x${Date.now().toString(36)}`, { names: { es: n, en: n, ja: n }, ...flags(kind) });
  };
  const counter = (d: Dish, place: Place) => (
    <span className="food-count" key={place}>
      <small>{t(lang, place === 'fridge' ? 'foodFridge' : place === 'freezer' ? 'foodFreezer' : 'foodShelf')}</small>
      <span className="food-step">
        <button type="button" className="chip-btn" disabled={d[place] === 0} aria-label={`${d.names.en}: ${t(lang, 'foodLess')} ${place}`} onClick={() => void actions.foodAdjust(d.id, place, -1, raw(d, place))}>−</button>
        <b>{d[place]}</b>
        <button type="button" className="chip-btn" aria-label={`${d.names.en}: ${t(lang, 'foodMore')} ${place}`} onClick={() => void actions.foodAdjust(d.id, place, 1, raw(d, place))}>+</button>
      </span>
    </span>
  );
  const kinds = (value: Kind, on: (k: Kind) => void, label: string) => (
    <select value={value} aria-label={label} onChange={(e) => on(e.target.value as Kind)}>
      <option value="cooked">{t(lang, 'foodKindCooked')}</option>
      <option value="frozen">{t(lang, 'foodKindFrozen')}</option>
      <option value="pantry">{t(lang, 'foodKindPantry')}</option>
    </select>
  );

  return (
    <>
      <p className="notice">{t(lang, 'foodAbout')}</p>
      <FoodStrip data={data} lang={lang} onNone={(id) => void actions.foodAdjust(id, 'fridge', 0, 0)} />
      <div className="food-head">
        <h2 className="group-title">{t(lang, 'foodDishes')}</h2>
        <button type="button" className="chip-btn" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? t(lang, 'done') : t(lang, 'edit')}</button>
      </div>
      <ul className="kaji-list panel">
        {dishes.map((d) => (
          <li key={d.id} className="food-dish">
            {edit ? (
              <>
                <input className="food-input" defaultValue={d.names.en} aria-label={t(lang, 'name')}
                  onBlur={(e) => { const n = e.target.value.trim().slice(0, 60); if (n && n !== d.names.en) void actions.foodSave(d.id, { names: { es: n, en: n, ja: n } }); }} />
                <span className="food-edit">
                  {kinds(kindOf(d), (k) => void actions.foodSave(d.id, flags(k)), `${d.names.en}: ${t(lang, 'category')}`)}
                  <ConfirmButton className="chip-btn" label={t(lang, 'foodRemove')} ariaLabel={`${t(lang, 'foodRemove')} ${d.names.en}`} onConfirm={() => void actions.foodSave(d.id, { removed: true })} />
                </span>
              </>
            ) : (
              <>
                <b>{d.frozen && !d.pantry ? '❄ ' : ''}{d.names.en}</b>
                <span className="food-counts">{d.pantry ? counter(d, 'shelf') : <>{counter(d, 'fridge')}{counter(d, 'freezer')}</>}</span>
              </>
            )}
          </li>
        ))}
      </ul>
      <form className="panel food-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="food-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t(lang, 'foodNewDish')} aria-label={t(lang, 'foodNewDish')} />
        <span className="food-edit">
          {kinds(kind, setKind, t(lang, 'category'))}
          <button className="chip-btn" type="submit" disabled={!name.trim()}>{t(lang, 'add')}</button>
        </span>
      </form>
      <div className="panel food-add food-reserve-set">
        <span>{t(lang, 'foodReserveLabel')}</span>
        <span className="food-step">
          <button type="button" className="chip-btn" disabled={reserve === 0} aria-label={t(lang, 'foodReserveLess')} onClick={() => void actions.foodReserve(reserve - 1)}>−</button>
          <b>{reserve}</b>
          <button type="button" className="chip-btn" aria-label={t(lang, 'foodReserveMore')} onClick={() => void actions.foodReserve(reserve + 1)}>+</button>
        </span>
      </div>
    </>
  );
}
