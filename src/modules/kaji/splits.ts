import type { LedgerEntry } from './ledger';

/**
 * A money split she asked for with Do it now (money.split.request). relaunch/guest_actions.py writes it to
 * households/{hid}/requests/ga-<id> as { id, kind: 'moneySplit', state: 'pending', amount, text, paidBy, owes, by, at,
 * guestAction }. It is not a ledger line, because balances() counts every line at once. Confirming writes the line
 * (kind 'expense', the whole amount on `owes`, the same shape the Add expense sheet writes) and marks the request
 * 'confirmed', which also keeps her Undo from deleting it (the applier's inverse deletes only while it is pending).
 */
export interface SplitRequest {
  id: string;
  kind: 'moneySplit';
  state: 'pending' | 'confirmed' | 'declined';
  amount: number;
  text: string;
  paidBy: string;
  owes: string;
  by: string;
  at: number;
  guestAction?: string;
  ledgerId?: string;
  decidedBy?: string;
  decidedAt?: number;
}

/** The applier's limits (guest_actions.py AMOUNT_MIN, AMOUNT_MAX), checked again before money moves. */
export const SPLIT_MIN = 1;
export const SPLIT_MAX = 1_000_000;

/** A pending request that can be turned into a ledger line as it stands: whole yen in range, two different members. */
export function confirmable(r: SplitRequest, memberUids: string[]): boolean {
  return r.kind === 'moneySplit' && r.state === 'pending' && Number.isInteger(r.amount) && r.amount >= SPLIT_MIN && r.amount <= SPLIT_MAX
    && typeof r.paidBy === 'string' && typeof r.owes === 'string' && r.paidBy !== r.owes
    && memberUids.includes(r.paidBy) && memberUids.includes(r.owes);
}

/** The ledger line a confirmed split becomes. Dated when she asked, so it lands in the month the cost was. */
export function splitLedgerLine(r: SplitRequest, me: string): Omit<LedgerEntry, 'id'> {
  return { at: r.at, by: me, paidBy: r.paidBy, amount: r.amount, text: r.text.trim() || 'Split', kind: 'expense', split: { [r.owes]: 1 } };
}

/** Pending first-come order, only the ones that are still pending. */
export function pendingSplits(rs: SplitRequest[]): SplitRequest[] {
  return rs.filter((r) => r.kind === 'moneySplit' && r.state === 'pending').sort((a, b) => a.at - b.at);
}

type L = 'en' | 'es' | 'ja';
const COPY: Record<L, { title: string; line: (owes: string, payer: string, amt: string, what: string) => string; asked: (who: string, day: string) => string; confirm: string; decline: string; declineArmed: string; broken: string }> = {
  en: { title: 'Splits to confirm', line: (o, p, a, w) => `${o} owes ${p} ${a} for ${w}`, asked: (w, d) => `Asked by ${w}, ${d}. The balance changes only when you confirm.`, confirm: 'Confirm', decline: 'Decline', declineArmed: 'Tap again to decline', broken: 'This one cannot be added as it is; decline it and add the expense by hand.' },
  es: { title: 'Gastos por confirmar', line: (o, p, a, w) => `${o} le debe ${a} a ${p} por ${w}`, asked: (w, d) => `Lo pidió ${w}, ${d}. El saldo cambia solo al confirmarlo.`, confirm: 'Confirmar', decline: 'Rechazar', declineArmed: 'Toca otra vez para rechazar', broken: 'No se puede añadir tal cual; recházalo y añade el gasto a mano.' },
  ja: { title: '確認待ちの割り勘', line: (o, p, a, w) => `${o}が${p}に${a}（${w}）`, asked: (w, d) => `${w}の依頼、${d}。確認するまで残高は変わりません。`, confirm: '確認', decline: '断る', declineArmed: 'もう一度タップで断る', broken: 'このままでは追加できません。断って手で追加してください。' },
};
export function splitCopy(lang: string) { return COPY[(lang in COPY ? lang : 'en') as L]; }
