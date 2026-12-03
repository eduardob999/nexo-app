import { describe, expect, it } from 'vitest';
import { buildAsk, check, cleanText, COPY, isActionAsk, LIMIT, newActionId, parseYen, previewActions, rowOf, say, splitItems, statusText, summary, switchedOff, TYPES, type ActionAsk, type CheckCtx } from './actions';

const NOW = Date.parse('2026-12-04T10:00:00+09:00');
const ctx: CheckCtx = { now: NOW, members: { a: 'owner', b: 'member' }, listIds: ['l1', 'l2'] };
const fail = (r: { ok: boolean }) => (r.ok ? null : (r as unknown as { code: string; field: string }));

describe('guest action forms, same limits as the applier', () => {
  it('reminder: a title and a day, nine in the morning without a time', () => {
    const r = check('reminder.forHim', { title: 'Call the agency', date: '2026-12-05', time: '' }, ctx);
    expect(r).toEqual({ ok: true, args: { title: 'Call the agency', at: Date.parse('2026-12-05T09:00:00+09:00') } });
    expect(fail(check('reminder.forHim', { title: '', date: '2026-12-05' }, ctx))?.code).toBe('empty');
    expect(fail(check('reminder.forHim', { title: 'x', date: '' }, ctx))?.code).toBe('need_day');
    expect(fail(check('reminder.forHim', { title: 'x', date: '2026-12-04', time: '08:00' }, ctx))?.code).toBe('past');
    expect(fail(check('reminder.forHim', { title: 'x', date: '2028-01-01' }, ctx))?.code).toBe('too_far');
    expect(fail(check('reminder.forHim', { title: 'x'.repeat(81), date: '2026-12-05' }, ctx))).toMatchObject({ code: 'too_long', field: 'title' });
  });
  it('calendar: a start time is required, the end defaults to one hour, the end must follow the start, place optional', () => {
    const r = check('calendar.shared.add', { title: 'Dinner', date: '2026-12-06', time: '19:00' }, ctx);
    expect(r).toEqual({ ok: true, args: { title: 'Dinner', start: Date.parse('2026-12-06T19:00:00+09:00'), end: Date.parse('2026-12-06T20:00:00+09:00') } });
    const p = check('calendar.shared.add', { title: 'Dinner', date: '2026-12-06', time: '19:00', endTime: '21:30', place: ' the station ' }, ctx);
    expect(p.ok && p.args).toMatchObject({ end: Date.parse('2026-12-06T21:30:00+09:00'), place: 'the station' });
    expect(fail(check('calendar.shared.add', { title: 'Dinner', date: '2026-12-06' }, ctx))?.code).toBe('need_time');
    expect(fail(check('calendar.shared.add', { title: 'Dinner', date: '2026-12-06', time: '19:00', endTime: '18:00' }, ctx))?.code).toBe('end_before');
    expect(fail(check('calendar.shared.add', { title: 'Dinner', date: '2026-12-06', time: '25:00' }, ctx))?.code).toBe('need_time');
    expect(fail(check('calendar.shared.add', { title: 'Dinner', date: '2026-12-06', time: '19:00', place: 'p'.repeat(81) }, ctx))?.field).toBe('place');
  });
  it('trip: a place and dates up to sixty days long, a note optional', () => {
    const r = check('plan.trip.propose', { place: 'Kanazawa', date: '2026-12-26', toDate: '2026-12-28', note: 'Por el onsen' }, ctx);
    expect(r).toEqual({ ok: true, args: { place: 'Kanazawa', from: Date.parse('2026-12-26T09:00:00+09:00'), to: Date.parse('2026-12-28T09:00:00+09:00'), note: 'Por el onsen' } });
    const one = check('plan.trip.propose', { place: 'Nara', date: '2026-12-26' }, ctx);
    expect(one.ok && one.args.to).toBe(one.ok && one.args.from);
    expect(fail(check('plan.trip.propose', { place: '', date: '2026-12-26' }, ctx))?.code).toBe('empty');
    expect(fail(check('plan.trip.propose', { place: 'Nara', date: '2026-12-26', toDate: '2026-12-20' }, ctx))?.code).toBe('end_before');
    expect(fail(check('plan.trip.propose', { place: 'Nara', date: '2026-12-26', toDate: '2027-03-01' }, ctx))?.code).toBe('span');
    expect(fail(check('plan.trip.propose', { place: 'Nara', date: '2026-12-01' }, ctx))?.code).toBe('past');
    expect(fail(check('plan.trip.propose', { place: 'Nara', date: '2026-12-26', note: 'n'.repeat(201) }, ctx))?.field).toBe('note');
  });
  it('list: an existing list and 1 to 20 items, bullets and blank lines dropped', () => {
    const r = check('list.addMany', { listId: 'l1', items: '- Leche\n\n• Huevos x10\n  tofu  ' }, ctx);
    expect(r).toEqual({ ok: true, args: { listId: 'l1', items: ['Leche', 'Huevos x10', 'tofu'] } });
    expect(fail(check('list.addMany', { listId: 'nope', items: 'a' }, ctx))?.code).toBe('no_list');
    expect(fail(check('list.addMany', { listId: 'l1', items: ' \n ' }, ctx))?.code).toBe('empty');
    expect(fail(check('list.addMany', { listId: 'l1', items: Array.from({ length: 21 }, (_, i) => `i${i}`).join('\n') }, ctx))?.code).toBe('too_many_items');
    expect(fail(check('list.addMany', { listId: 'l1', items: 'x'.repeat(81) }, ctx))?.code).toBe('too_long');
  });
  it('chore: a title and a day from today to a year ahead', () => {
    expect(check('house.task.add', { title: 'Descongelar la nevera', date: '2026-12-04' }, ctx)).toEqual({ ok: true, args: { title: 'Descongelar la nevera', day: '2026-12-04' } });
    expect(fail(check('house.task.add', { title: 'x', date: '2026-12-03' }, ctx))?.code).toBe('past');
    expect(fail(check('house.task.add', { title: 'x', date: '2026-02-30' }, ctx))?.code).toBe('need_day');
    expect(fail(check('house.task.add', { title: 'x', date: '2027-12-31' }, ctx))?.code).toBe('too_far');
  });
  it('split: whole yen 1 to 1,000,000 and two different household members', () => {
    expect(check('money.split.request', { amount: '¥6,400', what: 'Gas', payer: 'b', owes: 'a' }, ctx)).toEqual({ ok: true, args: { amountYen: 6400, what: 'Gas', payer: 'b', owes: 'a' } });
    expect(parseYen('１２００円')).toBe(1200);
    expect(parseYen('6.400')).toBe(6400);       // the Spanish thousands mark
    expect(parseYen('12.5')).toBeNaN();         // yen has no decimals
    expect(fail(check('money.split.request', { amount: '0', what: 'Gas', payer: 'b', owes: 'a' }, ctx))?.code).toBe('amount');
    expect(fail(check('money.split.request', { amount: '1000001', what: 'Gas', payer: 'b', owes: 'a' }, ctx))?.code).toBe('amount');
    expect(fail(check('money.split.request', { amount: 'abc', what: 'Gas', payer: 'b', owes: 'a' }, ctx))?.code).toBe('amount');
    expect(fail(check('money.split.request', { amount: '500', what: 'Gas', payer: 'b', owes: 'b' }, ctx))?.code).toBe('bad_member');
    expect(fail(check('money.split.request', { amount: '500', what: 'Gas', payer: 'b', owes: 'z' }, ctx))?.code).toBe('bad_member');
  });
  it('cleans text the way the applier does: control characters, markup and dashes', () => {
    expect(cleanText('Cena\u0007 [aquí](https://x) <b>ya</b> — #1')).toBe('Cena aquí (https://x) b ya /b - 1');
    expect(cleanText('a\n\tb')).toBe('a b');
    expect(splitItems('1. pan\n2) leche')).toEqual(['pan', 'leche']);
    // an emoji counts as one character, as in Python
    expect(check('house.task.add', { title: '🧹'.repeat(80), date: '2026-12-05' }, ctx).ok).toBe(true);
  });
});

describe('the ask document', () => {
  it('is exactly the CONTRACT 5.2 envelope, with an id the applier accepts', () => {
    const id = newActionId(NOW, () => 0.5);
    expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    const a = buildAsk('house.task.add', { title: 'x', day: '2026-12-05' }, { uid: 'b', name: 'Mia' }, 'x · Sat 5 Dec', NOW, id);
    expect(Object.keys(a).sort()).toEqual(['action', 'at', 'by', 'byName', 'id', 'kind', 'source', 'state', 'text', 'v']);
    expect(a).toMatchObject({ id, kind: 'action', v: 1, source: 'guest-tap', state: 'new', by: 'b', at: NOW, action: { type: 'house.task.add', args: { title: 'x', day: '2026-12-05' } } });
    expect(Object.keys(a.action).sort()).toEqual(['args', 'type']);
    expect(isActionAsk(a)).toBe(true);
    expect(isActionAsk({ kind: 'question' })).toBe(false);
  });
  it('carries only the argument keys the applier allows for each type', () => {
    const allowed: Record<string, string[]> = { 'reminder.forHim': ['at', 'title'], 'calendar.shared.add': ['end', 'place', 'start', 'title'], 'plan.trip.propose': ['from', 'note', 'place', 'to'], 'list.addMany': ['items', 'listId'], 'house.task.add': ['day', 'title'], 'money.split.request': ['amountYen', 'owes', 'payer', 'what'] };
    const full = { title: 'x', date: '2026-12-06', time: '10:00', endTime: '11:00', toDate: '2026-12-07', place: 'p', note: 'n', listId: 'l1', items: 'a', amount: '5', what: 'w', payer: 'b', owes: 'a' };
    for (const ty of TYPES) {
      const r = check(ty, full, ctx);
      expect(r.ok).toBe(true);
      if (r.ok) for (const k of Object.keys(r.args)) expect(allowed[ty]).toContain(k);
      if (r.ok) for (const v of Object.values(r.args)) if (typeof v === 'number') expect(Number.isInteger(v)).toBe(true);
    }
  });
});

describe('what an action is now', () => {
  const ask = (patch: Partial<ActionAsk>): ActionAsk => ({ ...buildAsk('reminder.forHim', { title: 't', at: NOW + 3_600_000 }, { uid: 'b', name: 'C' }, 't', NOW, 'gax'), ...patch });
  it('queued, then sending only on this phone, both cancellable once the server has it', () => {
    expect(rowOf(ask({}), NOW)).toEqual({ state: 'queued', code: 'queued', canUndo: false, canCancel: true });
    expect(rowOf(ask({}), NOW, true).state).toBe('sending');
    expect(rowOf(ask({}), NOW, true).canCancel).toBe(false);
  });
  it('waiting while the switch is off, and cancelled once an undo is asked on it', () => {
    const w = ask({ result: { ok: false, at: NOW, code: 'disabled', message: '', undoable: false, waiting: true } });
    expect(rowOf(w, NOW)).toMatchObject({ state: 'waiting', canCancel: true });
    expect(rowOf({ ...w, undo: { requestedAt: NOW } }, NOW).state).toBe('cancelled');
    expect(rowOf({ ...w, undo: { requestedAt: NOW }, result: { ok: false, at: NOW, code: 'nothing_to_undo', message: '', undoable: false } }, NOW).state).toBe('cancelled');
    expect(switchedOff([w])).toBe(true);
    expect(switchedOff([ask({ result: { ok: true, at: NOW + 1, code: 'ok.reminder.forHim', message: '', undoable: true } }), w])).toBe(false);
  });
  it('done with Undo for seven days, then undoing, then undone', () => {
    const d = ask({ state: 'done', result: { ok: true, at: NOW, code: 'ok.reminder.forHim', message: '', undoable: true } });
    expect(rowOf(d, NOW + 60_000)).toMatchObject({ state: 'done', canUndo: true });
    expect(rowOf(d, NOW + 8 * 86_400_000).canUndo).toBe(false);
    expect(rowOf({ ...d, undo: { requestedAt: NOW } }, NOW).state).toBe('undoing');
    expect(rowOf({ ...d, undo: { requestedAt: NOW }, result: { ok: true, at: NOW, code: 'undone', message: '', undoable: false, undoneAt: NOW } }, NOW).state).toBe('undone');
    expect(rowOf({ ...d, result: { ok: true, at: NOW, code: 'undo_expired', message: '', undoable: false } }, NOW)).toMatchObject({ state: 'done', canUndo: false, code: 'undo_expired' });
  });
  it('refused with the reason in the app language, falling back to the server message for an unknown code', () => {
    const r = ask({ state: 'done', result: { ok: false, at: NOW, code: 'too_many', message: 'Demasiadas', undoable: false } });
    expect(statusText('en', r, rowOf(r, NOW), 'Eduardo')).toBe('Too many at once. Try again later.');
    const u = ask({ state: 'done', result: { ok: false, at: NOW, code: 'brand_new', message: 'From the server.', undoable: false } });
    expect(statusText('ja', u, rowOf(u, NOW), 'Eduardo')).toBe('From the server.');
  });
});

describe('words', () => {
  it('every phrase exists in English, Spanish and Japanese with the same placeholders', () => {
    const keys = Object.keys(COPY.en);
    for (const l of ['es', 'ja'] as const) {
      expect(Object.keys(COPY[l]).sort()).toEqual([...keys].sort());
      for (const k of keys) expect((COPY[l][k]!.match(/\{\w+\}/g) ?? []).sort()).toEqual((COPY.en[k]!.match(/\{\w+\}/g) ?? []).sort());
    }
  });
  it('has a label, a plain consequence and a done sentence for every type, and no em dashes', () => {
    for (const l of ['en', 'es', 'ja'] as const) for (const ty of TYPES) for (const p of ['label', 'does', 's.ok']) expect(say(l, `${p}.${ty}`, { owner: 'E' }).length).toBeGreaterThan(3);
    for (const l of ['en', 'es', 'ja'] as const) for (const v of Object.values(COPY[l])) expect(v).not.toMatch(/—/);
  });
  it('a summary from the typed args, in the language', () => {
    expect(summary('en', 'money.split.request', { amountYen: 6400, what: 'Gas', payer: 'b', owes: 'a' }, { a: 'Eduardo', b: 'Mia' })).toBe('Eduardo owes Mia ¥6,400 · Gas');
    expect(summary('es', 'list.addMany', { listId: 'l', items: ['a', 'b', 'c', 'd', 'e'] })).toBe('a, b, c +2');
    expect(summary('en', 'house.task.add', { title: 'Fridge', day: '2026-12-05' })).toBe('Fridge · Sat 5 Dec');
  });
  it('limits match the applier', () => {
    expect(LIMIT).toMatchObject({ title: 80, place: 80, note: 200, item: 80, items: 20, amountMin: 1, amountMax: 1_000_000, calDays: 14, tripDays: 60 });
  });
  it('preview fixtures cover every state for the renders', () => {
    const states = new Set(previewActions('on', NOW).map((a) => rowOf(a, NOW).state));
    for (const s of ['queued', 'done', 'undone', 'refused']) expect(states.has(s as never)).toBe(true);
    expect(rowOf(previewActions('off', NOW)[0]!, NOW).state).toBe('waiting');
  });
});
