import type { GuestActionArgs, GuestActionAsk, GuestActionType } from '../../eco/contract';
import { whenFrom } from './asks';
import type { Lang } from './model';
import { atHm, dayKey, dayStart, DAY } from './time';

/**
 * Guest actions (CONTRACT 5): the typed things the other person in the household can have done at once, without waiting for
 * the owner. She picks one in a form; this file checks it with the same limits the backend applier uses
 * (PM/relaunch/guest_actions.py), builds the ask document, and says what state it is in. No model reads any of it, and
 * the `text` field is only a summary for people: the applier never reads it.
 */

export type ActionType = GuestActionType;
/** The result the applier writes back. CONTRACT 5.2 plus the fields B1 adds: `code`, `waiting` (switched off), `undoneAt`. */
export interface ActionResult { ok: boolean; at: number; message: string; undoable: boolean; code?: string; cardId?: string; eventId?: string; waiting?: boolean; undoneAt?: number }
export type ActionAsk = Omit<GuestActionAsk, 'result'> & { result?: ActionResult };

export const TYPES: readonly ActionType[] = ['reminder.forHim', 'calendar.shared.add', 'plan.trip.propose', 'list.addMany', 'house.task.add', 'money.split.request'];
export const ICON: Record<ActionType, string> = {
  'reminder.forHim': '🔔', 'calendar.shared.add': '📅', 'plan.trip.propose': '🧳', 'list.addMany': '🛒', 'house.task.add': '🧹', 'money.split.request': '💴',
};

// The applier's limits. Kept equal to guest_actions.py; the client is never looser than the server.
export const LIMIT = { title: 80, place: 80, note: 200, item: 80, items: 20, raw: 1000, amountMin: 1, amountMax: 1_000_000, calDays: 14, tripDays: 60, aheadDays: 365 } as const;
export const UNDO_WINDOW = 7 * DAY;
const ID_OK = /^[A-Za-z0-9_-]{1,64}$/;

export function isActionAsk(x: unknown): x is ActionAsk {
  return !!x && typeof x === 'object' && (x as { kind?: unknown }).kind === 'action';
}

/** Length the way Python counts it (code points), so an emoji is one character on both sides. */
const len = (s: string) => [...s].length;

/** kaji_asks.sanitize plus guest_actions.clean: one line, no control characters, none of the characters his board turns into structure. */
export function cleanText(s: string): string {
  return s.replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/[«»]/g, '"').replace(/`/g, "'")
    .replace(/[[\]<>{}|*_#~\\]/g, ' ').replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim();
}

export type Problem = { code: string; field: string; max?: number };
type Checked<T extends ActionType> = { ok: true; args: GuestActionArgs[T] } | ({ ok: false } & Problem);

/** Everything a form can hold, as typed. Each type reads only its own fields. */
export interface ActionForm {
  title?: string; date?: string; time?: string; endTime?: string; toDate?: string; place?: string; note?: string;
  listId?: string; items?: string; amount?: string; what?: string; payer?: string; owes?: string;
}
export interface CheckCtx { now: number; members: Record<string, string>; listIds: string[] }

function text(raw: string | undefined, max: number, field: string, optional = false): { v?: string; p?: Problem } {
  const r = raw ?? '';
  if (len(r) > LIMIT.raw) return { p: { code: 'too_long', field, max } };
  const v = cleanText(r);
  if (!v) return optional ? {} : { p: { code: 'empty', field } };
  if (len(v) > max) return { p: { code: 'too_long', field, max } };
  return { v };
}
const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const isTime = (s: string | undefined): s is string => !!s && /^\d{1,2}:\d{2}$/.test(s) && Number(s.split(':')[0]) < 24 && Number(s.split(':')[1]) < 60;

/** Lines of a textarea as list items: blank lines dropped, a leading bullet or dash removed. */
export function splitItems(raw: string): string[] {
  return raw.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-•・*]|\d+[.)])\s+/, '')).map(cleanText).filter(Boolean);
}
/** "¥1,200", "1200円", "1 200" -> 1200. Anything else -> NaN. */
export function parseYen(raw: string): number {
  const s = raw.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[¥￥円\s]/g, '').replace(/，/g, ',');
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ''));   // 6,400 and the Spanish 6.400
  return /^\d{1,9}$/.test(s) ? Number(s) : NaN;
}

export function check<T extends ActionType>(type: T, f: ActionForm, ctx: CheckCtx): Checked<T>;
export function check(type: ActionType, f: ActionForm, ctx: CheckCtx): Checked<ActionType> {
  const fail = (p: Problem) => ({ ok: false as const, ...p });
  const year = ctx.now + LIMIT.aheadDays * DAY;
  if (type === 'reminder.forHim' || type === 'calendar.shared.add' || type === 'house.task.add') {
    const t = text(f.title, LIMIT.title, 'title');
    if (t.p) return fail(t.p);
    const title = t.v as string;
    if (type === 'house.task.add') {
      if (!isDay(f.date)) return fail({ code: 'need_day', field: 'date' });
      const today = dayKey(ctx.now);
      if (f.date < today) return fail({ code: 'past', field: 'date' });
      if (f.date > dayKey(year)) return fail({ code: 'too_far', field: 'date' });
      return { ok: true, args: { title, day: f.date } };
    }
    if (!isDay(f.date)) return fail({ code: 'need_day', field: 'date' });
    if (type === 'reminder.forHim') {
      const at = whenFrom(f.date, isTime(f.time) ? f.time : '');
      if (at === null) return fail({ code: 'need_day', field: 'date' });
      if (at < ctx.now - 60_000) return fail({ code: 'past', field: 'time' });
      if (at > year) return fail({ code: 'too_far', field: 'date' });
      return { ok: true, args: { title, at } };
    }
    if (!isTime(f.time)) return fail({ code: 'need_time', field: 'time' });
    const start = whenFrom(f.date, f.time) as number;
    const end = isTime(f.endTime) ? (whenFrom(f.date, f.endTime) as number) : start + 3_600_000;
    if (start < ctx.now - 60_000) return fail({ code: 'past', field: 'time' });
    if (start > year) return fail({ code: 'too_far', field: 'date' });
    if (end <= start) return fail({ code: 'end_before', field: 'endTime' });
    const place = text(f.place, LIMIT.place, 'place', true);
    if (place.p) return fail(place.p);
    return { ok: true, args: { title, start, end, ...(place.v ? { place: place.v } : {}) } };
  }
  if (type === 'plan.trip.propose') {
    const place = text(f.place, LIMIT.place, 'place');
    if (place.p) return fail(place.p);
    if (!isDay(f.date)) return fail({ code: 'need_day', field: 'date' });
    const to = isDay(f.toDate) ? f.toDate : f.date;
    const from = whenFrom(f.date, '') as number;
    const until = whenFrom(to, '') as number;
    if (f.date < dayKey(ctx.now)) return fail({ code: 'past', field: 'date' });
    if (from > year) return fail({ code: 'too_far', field: 'date' });
    if (until < from) return fail({ code: 'end_before', field: 'toDate' });
    if (until > from + LIMIT.tripDays * DAY) return fail({ code: 'span', field: 'toDate', max: LIMIT.tripDays });
    const note = text(f.note, LIMIT.note, 'note', true);
    if (note.p) return fail(note.p);
    return { ok: true, args: { place: place.v as string, from, to: until, ...(note.v ? { note: note.v } : {}) } };
  }
  if (type === 'list.addMany') {
    if (!f.listId || !ID_OK.test(f.listId) || !ctx.listIds.includes(f.listId)) return fail({ code: 'no_list', field: 'listId' });
    const raw = f.items ?? '';
    if (len(raw) > LIMIT.raw * 2) return fail({ code: 'too_long', field: 'items', max: LIMIT.item });
    const items = splitItems(raw);
    if (!items.length) return fail({ code: 'empty', field: 'items' });
    if (items.length > LIMIT.items) return fail({ code: 'too_many_items', field: 'items', max: LIMIT.items });
    if (items.some((i) => len(i) > LIMIT.item)) return fail({ code: 'too_long', field: 'items', max: LIMIT.item });
    return { ok: true, args: { listId: f.listId, items } };
  }
  // money.split.request
  const amountYen = parseYen(f.amount ?? '');
  if (!Number.isInteger(amountYen) || amountYen < LIMIT.amountMin || amountYen > LIMIT.amountMax) return fail({ code: 'amount', field: 'amount' });
  const what = text(f.what, LIMIT.title, 'what');
  if (what.p) return fail(what.p);
  const { payer, owes } = f;
  if (!payer || !owes || payer === owes || !(payer in ctx.members) || !(owes in ctx.members)) return fail({ code: 'bad_member', field: 'owes' });
  return { ok: true, args: { amountYen, what: what.v as string, payer, owes } };
}

export function newActionId(now = Date.now(), rand = Math.random): string {
  return `ga${now.toString(36)}${Math.floor(rand() * 36 ** 6).toString(36).padStart(6, '0')}`;
}

/** The document the guest client writes: exactly the CONTRACT 5.2 envelope, nothing else (no result, no undo). */
export function buildAsk<T extends ActionType>(type: T, args: GuestActionArgs[T], who: { uid: string; name: string }, summary: string, now = Date.now(), id = newActionId(now)): ActionAsk {
  return { id, kind: 'action', v: 1, action: { type, args }, text: summary.slice(0, 300), by: who.uid, byName: who.name, at: now, source: 'guest-tap', state: 'new' };
}

// ---------------------------------------------------------------------------------------------------- state of one action

export type RowState = 'sending' | 'queued' | 'waiting' | 'cancelled' | 'done' | 'undoing' | 'undone' | 'refused';
export interface Row { state: RowState; code: string; canUndo: boolean; canCancel: boolean }

/** What an action ask is now, from its own fields. `local` marks one this phone has written but the server has not confirmed. */
export function rowOf(a: ActionAsk, now: number, local = false): Row {
  const r = a.result;
  const undoAsked = !!a.undo?.requestedAt;
  if (r && !r.waiting && r.code === 'undone') return { state: 'undone', code: 'undone', canUndo: false, canCancel: false };
  if (r && !r.waiting && r.ok) {
    if (undoAsked) return { state: 'undoing', code: 'undoing', canUndo: false, canCancel: false };
    return { state: 'done', code: r.code ?? `ok.${a.action.type}`, canUndo: r.undoable && now - r.at < UNDO_WINDOW, canCancel: false };
  }
  if (r && !r.waiting) {
    // An undo asked on something never applied comes back as nothing_to_undo: for her, that is a cancelled action.
    if (r.code === 'nothing_to_undo') return { state: 'cancelled', code: 'cancelled', canUndo: false, canCancel: false };
    if (r.code === 'undo_expired') return { state: 'done', code: 'undo_expired', canUndo: false, canCancel: false };
    return { state: 'refused', code: r.code ?? 'failed', canUndo: false, canCancel: false };
  }
  // Not applied yet: waiting for the switch, or for the service to pick it up. An undo here means it will never be applied.
  if (undoAsked) return { state: 'cancelled', code: 'cancelled', canUndo: false, canCancel: false };
  if (r?.waiting) return { state: 'waiting', code: 'waiting', canUndo: false, canCancel: true };
  return { state: local ? 'sending' : 'queued', code: local ? 'sending' : 'queued', canUndo: false, canCancel: !local };
}

/** True when the newest answer from the service says the switch is off. */
export function switchedOff(asks: ActionAsk[]): boolean {
  const answered = asks.filter((a) => a.result).sort((x, y) => (y.result?.at ?? 0) - (x.result?.at ?? 0))[0];
  return !!answered?.result?.waiting;
}

// ---------------------------------------------------------------------------------------------------- words

type Copy = Record<string, string>;
const en: Copy = {
  section: 'Do it now',
  about: 'These happen at once, without waiting for {owner}. He sees each one in his daily summary, and you can undo it here.',
  off: 'Switched off for now. What you send here waits until {owner} switches it on, and nothing is done before that. For anything that cannot wait, use the buttons above.',
  yours: 'Done from here', more: 'Show {n} more', less: 'Show fewer',
  'label.reminder.forHim': 'Remind {owner}', 'does.reminder.forHim': 'Puts a task on his board for the day and time you pick.',
  'label.calendar.shared.add': 'Add to our calendar', 'does.calendar.shared.add': 'Adds it to the shared calendar, at least one hour long, and tells {owner}.',
  'label.plan.trip.propose': 'Propose a trip', 'does.plan.trip.propose': 'Sends {owner} the idea. His own calendar changes only when he says yes.',
  'label.list.addMany': 'Add to a list', 'does.list.addMany': 'Adds several items to a shared list in one go. {owner} sees them there.',
  'label.house.task.add': 'Add a one-off chore', 'does.house.task.add': 'Adds it to the Kaji chores, marked for that day. It is not put in the plan: log it when it is done.',
  'label.money.split.request': 'Propose a split', 'does.money.split.request': 'Records who owes what, as a proposal only. The balance does not change until it is added in Money.',
  'f.title': 'What', 'f.date': 'Day', 'f.time': 'Time', 'f.timeOpt': 'Time (optional, 9:00 if empty)', 'f.start': 'From', 'f.endTime': 'Until', 'f.place': 'Place (optional)',
  'f.where': 'Where', 'f.toDate': 'Back on', 'f.note': 'Note for him (optional)', 'f.listId': 'List', 'f.items': 'Items, one per line', 'f.chore': 'Chore',
  'f.amount': 'Amount (yen)', 'f.what': 'What for', 'f.payer': 'Paid by', 'f.owes': 'Owes it',
  hourNote: 'Calendar entries last at least one hour.', itemsCount: '{n} of {max} items', noLists: 'There is no shared list yet. Make one in Lists first.', loadingLists: 'Loading the lists…',
  splitLine: '{owes} owes {payer} ¥{n}',
  doIt: 'Do it', cancel: 'Cancel', close: 'Close', undo: 'Undo', cancelIt: 'Cancel it', again: 'Do another',
  'e.empty': 'Write what it is.', 'e.too_long': 'Too long: up to {max} characters.', 'e.too_many_items': 'Up to {max} items at once.', 'e.need_day': 'Pick a day.',
  'e.need_time': 'Pick a time.', 'e.past': 'That time has already passed.', 'e.too_far': 'Up to one year ahead.', 'e.end_before': 'The end must be after the start.',
  'e.span': 'Up to {max} days.', 'e.no_list': 'Pick a list.', 'e.amount': 'Between ¥1 and ¥1,000,000, whole yen.', 'e.bad_member': 'Pick two different people.', 'e.send': 'It did not go through. Check the connection and try again.',
  'p.sending': 'Sending', 'p.queued': 'Sent', 'p.waiting': 'Waiting', 'p.cancelled': 'Cancelled', 'p.done': 'Done', 'p.undoing': 'Undoing', 'p.undone': 'Undone', 'p.refused': 'Not done',
  's.sending': 'Sending…', 's.queued': 'Sent. It is usually done within a minute.', 's.waiting': 'Waiting for {owner} to switch this on. Nothing has been done yet.',
  's.cancelled': 'Cancelled. It will not be done.', 's.undoing': 'Undoing…', 's.undone': 'Undone. Nothing of it is left.', 's.undo_expired': 'Too late to undo this here. Ask {owner}.',
  's.ok.reminder.forHim': '{owner} has the reminder on his board.', 's.ok.calendar.shared.add': 'It is on the shared calendar, and {owner} knows.',
  's.ok.plan.trip.propose': '{owner} has the trip idea.', 's.ok.list.addMany': 'Added to the list.', 's.ok.house.task.add': 'The chore is in Kaji.',
  's.ok.money.split.request': 'Saved as a proposal. The balance has not changed.',
  'r.too_many': 'Too many at once. Try again later.', 'r.unknown_type': 'This action is not available.', 'r.not_allowed': 'This cannot be done from here.',
  'r.bad_args': 'Something in the form was missing or wrong.', 'r.too_long': 'A text was too long.', 'r.empty': 'A text was empty.', 'r.bad_time': 'The date or time was not possible.',
  'r.no_list': 'That list no longer exists.', 'r.bad_member': 'The people chosen were not right.', 'r.amount': 'The amount must be between ¥1 and ¥1,000,000.',
  'r.failed': 'It could not be done now. Nothing was changed.',
};
const es: Copy = {
  section: 'Hazlo ya',
  about: 'Se hacen al momento, sin esperar a {owner}. Él ve cada una en su resumen del día, y puedes deshacerla aquí.',
  off: 'Por ahora está desactivado. Lo que envíes aquí espera a que {owner} lo active, y no se hace nada antes. Para lo que no pueda esperar, usa los botones de arriba.',
  yours: 'Hecho desde aquí', more: 'Ver {n} más', less: 'Ver menos',
  'label.reminder.forHim': 'Recordarle algo a {owner}', 'does.reminder.forHim': 'Pone una tarea en su tablero para el día y la hora que elijas.',
  'label.calendar.shared.add': 'Añadir a nuestro calendario', 'does.calendar.shared.add': 'Lo añade al calendario compartido, con al menos una hora, y avisa a {owner}.',
  'label.plan.trip.propose': 'Proponer un viaje', 'does.plan.trip.propose': 'Le envía la idea a {owner}. Su propio calendario solo cambia si dice que sí.',
  'label.list.addMany': 'Añadir a una lista', 'does.list.addMany': 'Añade varias cosas a una lista compartida de una vez. {owner} las ve allí.',
  'label.house.task.add': 'Añadir una tarea puntual', 'does.house.task.add': 'La añade a las tareas de Kaji, marcada para ese día. No entra en el plan: regístrala cuando esté hecha.',
  'label.money.split.request': 'Proponer un reparto', 'does.money.split.request': 'Anota quién debe qué, solo como propuesta. El saldo no cambia hasta que se añada en Dinero.',
  'f.title': 'Qué', 'f.date': 'Día', 'f.time': 'Hora', 'f.timeOpt': 'Hora (opcional, 9:00 si se deja vacía)', 'f.start': 'Desde', 'f.endTime': 'Hasta', 'f.place': 'Lugar (opcional)',
  'f.where': 'Dónde', 'f.toDate': 'Vuelta el', 'f.note': 'Nota para él (opcional)', 'f.listId': 'Lista', 'f.items': 'Cosas, una por línea', 'f.chore': 'Tarea',
  'f.amount': 'Importe (yenes)', 'f.what': 'Concepto', 'f.payer': 'Pagó', 'f.owes': 'Lo debe',
  hourNote: 'Las entradas del calendario duran al menos una hora.', itemsCount: '{n} de {max} cosas', noLists: 'Todavía no hay listas compartidas. Crea una en Listas primero.', loadingLists: 'Cargando las listas…',
  splitLine: '{owes} le debe ¥{n} a {payer}',
  doIt: 'Hacerlo', cancel: 'Cancelar', close: 'Cerrar', undo: 'Deshacer', cancelIt: 'Anular', again: 'Hacer otra',
  'e.empty': 'Escribe qué es.', 'e.too_long': 'Demasiado largo: hasta {max} caracteres.', 'e.too_many_items': 'Hasta {max} cosas a la vez.', 'e.need_day': 'Elige un día.',
  'e.need_time': 'Elige una hora.', 'e.past': 'Esa hora ya pasó.', 'e.too_far': 'Como mucho un año adelante.', 'e.end_before': 'El final debe ser después del inicio.',
  'e.span': 'Hasta {max} días.', 'e.no_list': 'Elige una lista.', 'e.amount': 'Entre ¥1 y ¥1.000.000, en yenes enteros.', 'e.bad_member': 'Elige dos personas distintas.', 'e.send': 'No se envió. Revisa la conexión y vuelve a intentarlo.',
  'p.sending': 'Enviando', 'p.queued': 'Enviado', 'p.waiting': 'En espera', 'p.cancelled': 'Anulado', 'p.done': 'Hecho', 'p.undoing': 'Deshaciendo', 'p.undone': 'Deshecho', 'p.refused': 'No hecho',
  's.sending': 'Enviando…', 's.queued': 'Enviado. Suele hacerse en un minuto.', 's.waiting': 'Esperando a que {owner} lo active. Todavía no se ha hecho nada.',
  's.cancelled': 'Anulado. No se hará.', 's.undoing': 'Deshaciendo…', 's.undone': 'Deshecho. No queda nada de ello.', 's.undo_expired': 'Ya no se puede deshacer aquí. Pídeselo a {owner}.',
  's.ok.reminder.forHim': '{owner} tiene el recordatorio en su tablero.', 's.ok.calendar.shared.add': 'Está en el calendario compartido, y {owner} lo sabe.',
  's.ok.plan.trip.propose': '{owner} tiene la idea del viaje.', 's.ok.list.addMany': 'Añadido a la lista.', 's.ok.house.task.add': 'La tarea está en Kaji.',
  's.ok.money.split.request': 'Guardado como propuesta. El saldo no ha cambiado.',
  'r.too_many': 'Demasiadas a la vez. Inténtalo más tarde.', 'r.unknown_type': 'Esta acción no está disponible.', 'r.not_allowed': 'Esto no se puede hacer desde aquí.',
  'r.bad_args': 'Faltaba algo en el formulario o no era válido.', 'r.too_long': 'Un texto era demasiado largo.', 'r.empty': 'Faltaba un texto.', 'r.bad_time': 'La fecha u hora no era posible.',
  'r.no_list': 'Esa lista ya no existe.', 'r.bad_member': 'Las personas elegidas no eran válidas.', 'r.amount': 'El importe debe estar entre ¥1 y ¥1.000.000.',
  'r.failed': 'No se pudo hacer ahora. No se cambió nada.',
};
const ja: Copy = {
  section: 'すぐできること',
  about: '{owner}の返事を待たずに、すぐ実行されます。彼には毎日のまとめで伝わり、ここから取り消せます。',
  off: '今は停止中です。ここから送った内容は{owner}が有効にするまで待機し、それまで何も実行されません。急ぎのことは上のボタンを使ってください。',
  yours: 'ここから実行したこと', more: 'あと{n}件を表示', less: '表示を減らす',
  'label.reminder.forHim': '{owner}にリマインド', 'does.reminder.forHim': '選んだ日時のタスクを彼のボードに追加します。',
  'label.calendar.shared.add': '共有カレンダーに追加', 'does.calendar.shared.add': '共有カレンダーに1時間以上の予定として追加し、{owner}に知らせます。',
  'label.plan.trip.propose': '旅行を提案', 'does.plan.trip.propose': '{owner}に案を送ります。彼が了承するまで、彼のカレンダーは変わりません。',
  'label.list.addMany': 'リストに追加', 'does.list.addMany': '共有リストに複数の項目を一度に追加します。{owner}もそこで見られます。',
  'label.house.task.add': '一回だけの家事を追加', 'does.house.task.add': 'その日の家事としてKajiに追加します。予定には入らないので、終わったら記録してください。',
  'label.money.split.request': '割り勘を提案', 'does.money.split.request': '誰が誰にいくら払うかを提案として記録します。「お金」に追加されるまで残高は変わりません。',
  'f.title': '内容', 'f.date': '日付', 'f.time': '時刻', 'f.timeOpt': '時刻（任意、空欄なら9:00）', 'f.start': '開始', 'f.endTime': '終了', 'f.place': '場所（任意）',
  'f.where': '行き先', 'f.toDate': '帰る日', 'f.note': '彼へのメモ（任意）', 'f.listId': 'リスト', 'f.items': '項目（1行に1つ）', 'f.chore': '家事',
  'f.amount': '金額（円）', 'f.what': '内容', 'f.payer': '支払った人', 'f.owes': '払う人',
  hourNote: 'カレンダーの予定は1時間以上になります。', itemsCount: '{n} / {max} 項目', noLists: '共有リストがまだありません。先に「リスト」で作ってください。', loadingLists: 'リストを読み込み中…',
  splitLine: '{owes}が{payer}に¥{n}',
  doIt: '実行', cancel: 'キャンセル', close: '閉じる', undo: '取り消す', cancelIt: '取りやめる', again: 'もう一つ',
  'e.empty': '内容を書いてください。', 'e.too_long': '長すぎます（{max}文字まで）。', 'e.too_many_items': '一度に{max}項目までです。', 'e.need_day': '日付を選んでください。',
  'e.need_time': '時刻を選んでください。', 'e.past': 'その日時は過ぎています。', 'e.too_far': '1年先までです。', 'e.end_before': '終了は開始より後にしてください。',
  'e.span': '{max}日までです。', 'e.no_list': 'リストを選んでください。', 'e.amount': '¥1から¥1,000,000までの整数です。', 'e.bad_member': '別々の人を選んでください。', 'e.send': '送信できませんでした。接続を確認して、もう一度どうぞ。',
  'p.sending': '送信中', 'p.queued': '送信済み', 'p.waiting': '待機中', 'p.cancelled': '取りやめ', 'p.done': '完了', 'p.undoing': '取り消し中', 'p.undone': '取り消し済み', 'p.refused': '未実行',
  's.sending': '送信中…', 's.queued': '送信済み。通常1分以内に実行されます。', 's.waiting': '{owner}が有効にするのを待っています。まだ何も実行されていません。',
  's.cancelled': '取りやめました。実行されません。', 's.undoing': '取り消し中…', 's.undone': '取り消しました。何も残っていません。', 's.undo_expired': 'ここでは取り消せません。{owner}に頼んでください。',
  's.ok.reminder.forHim': '{owner}のボードにリマインダーが入りました。', 's.ok.calendar.shared.add': '共有カレンダーに入り、{owner}にも伝わりました。',
  's.ok.plan.trip.propose': '{owner}に旅行の案が届きました。', 's.ok.list.addMany': 'リストに追加しました。', 's.ok.house.task.add': 'Kajiに家事を追加しました。',
  's.ok.money.split.request': '提案として保存しました。残高は変わっていません。',
  'r.too_many': '一度に多すぎます。後でもう一度どうぞ。', 'r.unknown_type': 'この操作は使えません。', 'r.not_allowed': 'ここからはできません。',
  'r.bad_args': 'フォームに不足か誤りがありました。', 'r.too_long': '文字が長すぎました。', 'r.empty': '文字が空でした。', 'r.bad_time': '日時が正しくありませんでした。',
  'r.no_list': 'そのリストはもうありません。', 'r.bad_member': '選んだ人が正しくありませんでした。', 'r.amount': '金額は¥1から¥1,000,000までです。',
  'r.failed': '今はできませんでした。何も変更していません。',
};
export const COPY: Record<Lang, Copy> = { en, es, ja };

/** One phrase in the language, with {placeholders} filled. Falls back to English, then to the key. */
export function say(lang: Lang, key: string, vars: Record<string, string | number> = {}): string {
  const s = COPY[lang]?.[key] ?? en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** The status sentence for a row: our own copy per code, so it is always in the app's language (the server writes in the person's stored one). */
export function statusText(lang: Lang, a: ActionAsk, row: Row, owner: string): string {
  if (row.state === 'refused') return say(lang, `r.${row.code}`) === `r.${row.code}` ? (a.result?.message || say(lang, 'r.failed')) : say(lang, `r.${row.code}`);
  if (row.state === 'done') return say(lang, row.code === 'undo_expired' ? 's.undo_expired' : `s.ok.${a.action.type}`, { owner });
  return say(lang, `s.${row.code}`, { owner });
}

const LOCALE: Record<Lang, string> = { en: 'en-GB', es: 'es-ES', ja: 'ja-JP' };
export function when(lang: Lang, ms: number, withTime = true): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone: 'Asia/Tokyo', weekday: 'short', day: 'numeric', month: 'short', ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}) }).format(ms);
}
export function yen(n: number): string {
  return `¥${n.toLocaleString('en-US')}`;
}

/** One line saying what the action is, built from its typed args (never from the stored text). */
export function summary(lang: Lang, type: ActionType, args: GuestActionArgs[ActionType], names: Record<string, string> = {}): string {
  const a = args as Partial<GuestActionArgs['calendar.shared.add'] & GuestActionArgs['plan.trip.propose'] & GuestActionArgs['list.addMany'] & GuestActionArgs['house.task.add'] & GuestActionArgs['money.split.request'] & GuestActionArgs['reminder.forHim']>;
  switch (type) {
    case 'reminder.forHim': return `${a.title} · ${when(lang, a.at ?? 0)}`;
    case 'calendar.shared.add': return `${a.title} · ${when(lang, a.start ?? 0)}${a.place ? ` · ${a.place}` : ''}`;
    case 'plan.trip.propose': return `${a.place} · ${when(lang, a.from ?? 0, false)} – ${when(lang, a.to ?? 0, false)}`;
    case 'list.addMany': { const it = a.items ?? []; return `${it.slice(0, 3).join(', ')}${it.length > 3 ? ` +${it.length - 3}` : ''}`; }
    case 'house.task.add': return `${a.title} · ${when(lang, whenFrom(a.day ?? '', '12:00') ?? 0, false)}`;
    case 'money.split.request': return `${say(lang, 'splitLine', { owes: names[a.owes ?? ''] ?? '?', payer: names[a.payer ?? ''] ?? '?', n: (a.amountYen ?? 0).toLocaleString('en-US') })} · ${a.what}`;
  }
}

// ---------------------------------------------------------------------------------------------------- preview fixtures

/** Invented asks for the preview harness, relative to `now`. 'off' is tonight's truth (the switch is off); 'on' shows every result state. */
export function previewActions(variant: 'off' | 'on', now: number, me = 'b', name = 'Mia'): ActionAsk[] {
  const H = 3_600_000;
  const day = (n: number, hm: string) => atHm(dayStart(now) + n * DAY, hm);
  const base = (id: string, at: number, type: ActionType, args: GuestActionArgs[ActionType]): ActionAsk =>
    ({ id, kind: 'action', v: 1, action: { type, args }, text: '', by: me, byName: name, at, source: 'guest-tap', state: 'new' });
  if (variant === 'off') {
    const a = base('gapv1', now - 20 * 60_000, 'calendar.shared.add', { title: 'Cena con Aya y Ken', start: day(2, '19:30'), end: day(2, '21:30'), place: 'the station' });
    return [{ ...a, result: { ok: false, at: now - 19 * 60_000, code: 'disabled', message: 'Waiting for Eduardo to switch this on.', undoable: false, waiting: true } }];
  }
  const ok = (code: string, at: number) => ({ ok: true, at, code, message: '', undoable: true });
  return [
    { ...base('gapv2', now - 2 * 60_000, 'reminder.forHim', { title: 'Llamar a la inmobiliaria', at: day(1, '10:00') }), state: 'new' },
    { ...base('gapv3', now - 40 * 60_000, 'calendar.shared.add', { title: 'Cena con Aya y Ken', start: day(2, '19:30'), end: day(2, '21:30'), place: 'the station' }), state: 'done', result: { ...ok('ok.calendar.shared.add', now - 39 * 60_000), cardId: 'n-ga-gapv3', eventId: 'ga0' } },
    { ...base('gapv4', now - 3 * H, 'money.split.request', { amountYen: 6400, what: 'Gas de noviembre', payer: me, owes: 'a' }), state: 'done', result: ok('ok.money.split.request', now - 3 * H + 60_000) },
    { ...base('gapv5', now - 5 * H, 'list.addMany', { listId: 'l1', items: ['Leche', 'Huevos', 'Tofu', 'Cebollas'] }), state: 'done', undo: { requestedAt: now - 4 * H }, result: { ok: true, at: now - 4 * H + 60_000, code: 'undone', message: '', undoable: false, undoneAt: now - 4 * H + 60_000 } },
    { ...base('gapv6', now - 26 * H, 'plan.trip.propose', { place: 'Kanazawa', from: day(-2, '09:00'), to: day(-1, '09:00') }), state: 'done', result: { ok: false, at: now - 26 * H + 60_000, code: 'bad_time', message: '', undoable: false } },
  ];
}
