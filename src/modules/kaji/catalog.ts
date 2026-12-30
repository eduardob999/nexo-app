import type { TaskType } from './model';

const t = (id: string, es: string, en: string, ja: string, icon: string, category: TaskType['category'], times: number, perDays: number,
  mode: TaskType['mode'], priorMinutes: number, extra: Partial<TaskType> = {}): TaskType => ({
  id, names: { es, en, ja }, icon, category, freq: { times, perDays }, mode, priorMinutes, active: true, ...extra,
});

/**
 * Sorting the clothes and hanging the air-dry ones belong to the household's second person alone (2026-11-21). Who that is comes from the
 * household document, never from here: this word stands in for the uid in the seed, and `secondOf` finds it.
 */
export const SECOND = 'second-person';
export const secondOf = (members: readonly { uid: string; role?: string }[]): string | undefined => {
  const others = members.filter((m) => m.role !== 'owner');
  return others.length === 1 && members.length === 2 ? others[0]!.uid : undefined;
};
export const SECOND_ONLY = ['ropa', 'guindar'];

/** Dishes are washed three times a day: after breakfast, after lunch (the lunch hour itself is blocked) and after dinner. */
export const DISH_WINDOWS = [{ from: '08:00', to: '11:30' }, { from: '13:00', to: '16:00' }, { from: '19:30', to: '22:00' }];
/** The wash after meal k follows meal k: no wash is planned for a meal both of them eat out (his request, 2026-11-21). */
export const DISH_MEALS = [0, 1, 2];
/** Clearing the rack is a morning chore, the day after the wash: "so nothing left for me" at night (2026-11-21). Assumed window. */
export const RACK_WINDOW = { from: '07:30', to: '11:00' };

/**
 * The split of 2026-12-20, his words (nmxvvsfzn2d8): "the wash off the dishes should be split in 3 the breakfast, lunch and dinner dishes
 * separately, the same for the bathroom cleaning, bathtub sink and toilet separately". The old chores stay in the catalog switched off,
 * so their history keeps its name; each new chore counts the old one's doings as its own (TaskType.legacyOf), the dishes by time of day.
 */
export const DISH_SPLIT = [
  { id: 'platos-desayuno', es: 'Lavar los platos del desayuno', en: 'Wash the breakfast dishes', ja: '朝食の皿洗い', from: '05:00', to: '12:00' },
  { id: 'platos-almuerzo', es: 'Lavar los platos del almuerzo', en: 'Wash the lunch dishes', ja: '昼食の皿洗い', from: '12:00', to: '17:30' },
  { id: 'platos-cena', es: 'Lavar los platos de la cena', en: 'Wash the dinner dishes', ja: '夕食の皿洗い', from: '17:30', to: '05:00' },
] as const;
function dishSplit(minutes = 10): TaskType[] {
  return DISH_SPLIT.map((d, k) => t(d.id, d.es, d.en, d.ja, '🍽️', 'kitchen', 1, 1, 'measured', minutes,
    { window: DISH_WINDOWS[k] as { from: string; to: string }, meals: [DISH_MEALS[k] as number], legacyOf: { taskId: 'platos', from: d.from, to: d.to } }));
}
export const BATH_SPLIT = ['banera', 'lavamanos'] as const;
function bathSplit(): TaskType[] {
  return [
    t('banera', 'Limpiar la bañera, la ducha y el piso del baño', 'Clean the bathtub, shower and bathroom floor', '浴槽・シャワー・床の掃除', '🛁', 'bathroom', 1, 7, 'measured', 30, { legacyOf: { taskId: 'bano-profundo' } }),
    t('lavamanos', 'Limpiar el lavamanos', 'Clean the bathroom sink', '洗面台の掃除', '🚰', 'bathroom', 1, 7, 'measured', 10, { legacyOf: { taskId: 'bano-profundo' } }),
  ];
}

/** Applies the split to a stored catalog: the old chores switched off, the new ones added once. Nothing is deleted. */
export function splitChores(stored: TaskType[]): TaskType[] {
  const has = (id: string) => stored.some((x) => x.id === id);
  const out = stored.map((x) => {
    if (x.id === 'platos' && x.active && !has('platos-cena')) return { ...x, active: false };
    if (x.id === 'bano-profundo' && x.active && !has('banera')) return { ...x, active: false };
    if (x.id === 'poceta' && x.legacyOf === undefined && has('bano-profundo') && !has('banera')) return { ...x, legacyOf: { taskId: 'bano-profundo' } };
    // the sink rode on the after-dinner wash of the old chore; it rides on the dinner dishes now
    if (x.bundle && x.bundle.taskId === 'platos') return { ...x, bundle: { ...DINNER_DISHES } };
    return x;
  });
  const platos = stored.find((x) => x.id === 'platos');
  if (platos && !has('platos-cena')) {
    out.push(...dishSplit(platos.mode === 'measured' ? platos.priorMinutes : 10).map((d) => ({ ...d, ...(platos.who ? { who: platos.who } : {}) })));
  }
  if (stored.some((x) => x.id === 'bano-profundo') && !has('banera')) out.push(...bathSplit());
  return out;
}

/** First assumptions, 2026-11-20. Every number is a prior to be corrected in the app or by the data. */
export const SEED: TaskType[] = [
  t('platos', 'Lavar platos', 'Wash the dishes', '皿洗い', '🍽️', 'kitchen', 3, 1, 'measured', 10, { windows: DISH_WINDOWS, meals: DISH_MEALS }),
  t('recoger', 'Recoger los platos', 'Clear the dishes', '食器を下げる', '🥣', 'kitchen', 1, 1, 'measured', 5, { window: RACK_WINDOW, morningAfter: 'platos' }),
  t('desayuno', 'Preparar el desayuno', 'Make breakfast', '朝食づくり', '🍳', 'kitchen', 1, 1, 'fixed', 25, { window: { from: '07:00', to: '08:30' }, meals: [0] }),
  t('bento', 'Preparar los bento boxes', 'Pack the bento boxes', 'お弁当づくり', '🍱', 'kitchen', 1, 1, 'fixed', 30, { window: { from: '21:00', to: '22:30' }, freq: { times: 1, perDays: 1, weekdaysOnly: true } }),
  t('cena', 'Preparar la cena', 'Make dinner', '夕食づくり', '🍲', 'kitchen', 1, 1, 'fixed', 45, { window: { from: '18:00', to: '20:00' }, meals: [2] }),
  t('congelar', 'Preparar la comida que se congela', 'Freezer meal prep', '冷凍用の作り置き', '🧊', 'kitchen', 1, 7, 'measured', 90, { freq: { times: 1, perDays: 7, days: [6, 0] } }),
  t('aspirar', 'Aspirar el piso', 'Vacuum the floor', '掃除機がけ', '🌀', 'floors', 2, 7, 'measured', 20),
  t('polvo', 'Limpiar el polvo de los muebles y la cama', 'Dust the furniture and the bed', '家具とベッドのほこり取り', '🪶', 'rooms', 1, 7, 'measured', 25),
  t('piso-sala', 'Limpiar el piso de la sala a profundidad', 'Deep-clean the living-room floor', 'リビングの床の念入り掃除', '🧽', 'floors', 1, 14, 'measured', 40),
  t('bano-profundo', 'Limpiar la ducha, el piso del baño, el lavamanos y el tanque de la poceta', 'Deep-clean the shower, bathroom floor, sink and cistern', '浴室・洗面・トイレタンクの念入り掃除', '🛁', 'bathroom', 1, 7, 'measured', 45),
  t('poceta', 'Limpiar la poceta', 'Clean the toilet', 'トイレ掃除', '🚽', 'bathroom', 2, 7, 'measured', 10),
  t('ropa', 'Lavar la ropa (separar la que se guinda y la que seca en lavadora)', 'Do the laundry (sort hang-dry from machine-dry)', '洗濯（干す物と乾燥機の物を分ける）', '🧺', 'laundry', 2, 7, 'measured', 15, { who: [SECOND] }),
  t('guindar', 'Guindar la ropa que se guinda', 'Hang the air-dry clothes', '洗濯物を干す', '👕', 'laundry', 2, 7, 'measured', 10, { after: { taskId: 'ropa', delayMin: 60 }, who: [SECOND] }),
  t('doblar', 'Doblar la ropa', 'Fold the clothes', '洗濯物をたたむ', '🧦', 'laundry', 2, 7, 'measured', 15, { after: { taskId: 'ropa', delayMin: 1440 } }),
  t('sabanas', 'Lavar las sábanas', 'Wash the sheets', 'シーツを洗う', '🛏️', 'bed', 1, 14, 'measured', 10),
  t('poner-sabanas', 'Poner las sábanas luego de lavarlas', 'Put the sheets back on', 'シーツを敷く', '🛌', 'bed', 1, 14, 'measured', 10, { after: { taskId: 'sabanas', delayMin: 120 } }),
  t('panos', 'Lavar los paños', 'Wash the cloths and towels', 'ふきん・タオルを洗う', '🧻', 'laundry', 1, 7, 'measured', 10),
  t('basura', 'Botar la basura', 'Take out the rubbish', 'ゴミ出し', '🗑️', 'trash', 1, 1, 'fixed', 5, { window: { from: '20:00', to: '22:30' }, closing: 2 }),
  t('mercado', 'Ir al mercado, a Daiso o a Sugi', 'Shopping run (market, Daiso, Sugi)', '買い物（市場・ダイソー・スギ薬局）', '🛒', 'shopping', 1, 7, 'measured', 90),
  t('ordenar', 'Ordenar', 'Tidy up', '片付け', '✨', 'tidy', 1, 1, 'measured', 15, { freq: { times: 0, perDays: 1, adhoc: true } }),
];

export const CATEGORY_COLOR: Record<TaskType['category'], string> = {
  kitchen: '#e8a33d', floors: '#4f8fd6', rooms: '#8e6cc4', bathroom: '#2fa7a0', laundry: '#d9618a', bed: '#7a7fd0', shopping: '#5aa05a', trash: '#8a8f98', tidy: '#c98b5a', errands: '#b0689c',
};

/**
 * Stored chores that predate a change in the seed. Only a chore still exactly as the old seed made it is updated, so nothing he edited is
 * overwritten. 2026-11-21: the dishes went from once after dinner to three times a day.
 */
/** The after-dinner wash: the occurrence of the dishes that follows meal 2. */
export const DINNER_WASH = { taskId: 'platos', meal: 2 };
/** The after-dinner wash once the dishes are split (splitChores). */
export const DINNER_DISHES = { taskId: 'platos-cena', meal: 2 };
const SINK = /kitchen[ -]sink|fregadero|lavaplatos|lavaplato|流し|シンク/i;

/** What the app and the service plan with: the stored chores brought up to date, then split (2026-12-20). */
export function currentTasks(stored: TaskType[], second?: string): TaskType[] {
  return splitChores(migrateTasks(stored, second));
}

export function migrateTasks(stored: TaskType[], second?: string): TaskType[] {
  return stored.map((x) => {
    // 2026-11-22, his words: the kitchen sink then the rubbish, "in sequence at the very end once everything else is done". The sink chore
    // was added in the app (live id clean-kitchen-sink-7d1), so it is found by name. Only a chore whose `closing` was never set.
    if (x.closing === undefined && x.id === 'basura') x = { ...x, closing: 2 };
    if (x.closing === undefined && SINK.test(`${x.names?.en ?? ''} ${x.names?.es ?? ''} ${x.id}`)) x = { ...x, closing: 1 };
    // 2026-11-22 23:06, his words: "The kitchen cleaning should be included in the night time dish washing by default." Only a sink chore
    // still as the closing migration left it and never given a bundle (null is his switch-off on the edit screen, and stays).
    if (x.bundle === undefined && x.closing === 1 && SINK.test(`${x.names?.en ?? ''} ${x.names?.es ?? ''} ${x.id}`)) x = { ...x, bundle: DINNER_WASH };
    // 2026-11-21: sorting and hanging the laundry are the second person's. Only a chore whose `who` was never set is changed, so a choice made in the app stands.
    if (second && SECOND_ONLY.includes(x.id) && x.who === undefined) return { ...x, who: [second] };
    // 2026-11-22: the rack is cleared the next morning, once; washing and cooking follow the meals eaten at home. Same rule: only a chore
    // still exactly as the seed made it, and only fields that were never set.
    if (x.id === 'recoger' && x.morningAfter === undefined && !x.window && !x.after && x.freq.times === 2 && x.freq.perDays === 1) return { ...x, freq: { times: 1, perDays: 1 }, window: RACK_WINDOW, morningAfter: 'platos' };
    if (x.id === 'platos' && x.meals === undefined && x.windows && JSON.stringify(x.windows) === JSON.stringify(DISH_WINDOWS)) return { ...x, meals: DISH_MEALS };
    if (x.id === 'desayuno' && x.meals === undefined && x.window?.from === '07:00' && x.window.to === '08:30') return { ...x, meals: [0] };
    if (x.id === 'cena' && x.meals === undefined && x.window?.from === '18:00' && x.window.to === '20:00') return { ...x, meals: [2] };
    const old = x.freq.times === 1 && x.freq.perDays === 1 && !x.freq.adhoc && !x.windows && x.window?.from === '19:30' && x.window.to === '22:00';
    if (x.id !== 'platos' || !old) return x;
    const { window: _drop, ...rest } = x;
    void _drop;
    return { ...rest, freq: { times: 3, perDays: 1 }, windows: DISH_WINDOWS, meals: DISH_MEALS, priorMinutes: x.priorMinutes === 15 ? 10 : x.priorMinutes };
  });
}
