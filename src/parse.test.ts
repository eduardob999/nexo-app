import { describe, expect, it } from 'vitest';
import { dueOf, parseQuickAdd, tokenKey } from './parse';

// Mon 2 Nov 2026, noon
const now = new Date(2026, 10, 2, 12, 0, 0);
const p = (t: string, off: string[] = [], places: string[] = []) => parseQuickAdd(t, now, { off, places });
/** day, start, end, place, prio, title */
type Row = [text: string, date: string | null, time: string | null, end: string | null, place: string | null, title: string];
const check = (rows: Row[]) => it.each(rows)('%s', (text, date, time, end, place, title) => {
  const r = p(text);
  expect({ date: r.date, time: r.time, end: r.end, place: r.place, title: r.title }).toEqual({ date, time, end, place, title });
});

describe('what it already read', () => {
  it('leaves plain text alone', () => {
    expect(p('Buy milk')).toEqual({ title: 'Buy milk', date: null, time: null, end: null, place: null, prio: null, who: null, due: null, tokens: [] });
  });
  it('reads tomorrow as a date-only due', () => {
    expect(p('Call the office tomorrow').due).toBe('2026-11-03');
    expect(p('Call the office tomorrow').title).toBe('Call the office');
  });
  it('reads a weekday and a clock time', () => {
    const r = p('Submit report by fri 4 pm');
    expect(r.due?.startsWith('2026-11-06T16:00:00')).toBe(true);
    expect(r.title).toBe('Submit report');
    expect(r.tokens.map((t) => t.kind)).toEqual(['date', 'time']);
  });
  it('picks the next week for the same weekday', () => { expect(p('Gym monday').due).toBe('2026-11-09'); });
  it('reads in N days and 24 hour times', () => {
    expect(p('Check in 3 days').due).toBe('2026-11-05');
    expect(p('Seminar today 15:00').due?.startsWith('2026-11-02T15:00')).toBe(true);
  });
  it('does not treat a bare number as a time', () => {
    expect(p('Pay 5 euros').due).toBeNull();
    expect(p('Pay 5 euros').title).toBe('Pay 5 euros');
  });
});

describe('English', () => {
  check([
    ['Dentist 12 Jan', '2027-01-12', null, null, null, 'Dentist'],
    ['Dentist Jan 12 at 3pm', '2027-01-12', '15:00', null, null, 'Dentist'],
    ['Talk on January 12th, 2028', '2028-01-12', null, null, null, 'Talk'],
    ['Pay rent by the 25th of December', '2026-12-25', null, null, null, 'Pay rent'],
    ['Visit Fri 8 Jan 10:00', '2027-01-08', '10:00', null, null, 'Visit'],
    ['Dentist 1/12 15:00', '2027-01-12', '15:00', null, null, 'Dentist'],
    ['Dentist 2027-01-12', '2027-01-12', null, null, null, 'Dentist'],
    ['Party 25/12', '2026-12-25', null, null, null, 'Party'],
    ['Meeting tomorrow 15:00-16:30', '2026-11-03', '15:00', '16:30', null, 'Meeting'],
    ['Meeting tomorrow 3 to 4pm', '2026-11-03', '15:00', '16:00', null, 'Meeting'],
    ['Meeting from 3pm to 4:30pm on Thursday', '2026-11-05', '15:00', '16:30', null, 'Meeting'],
    ['Lunch 11 to 1pm', null, '11:00', '13:00', null, 'Lunch'],
    ['Lunch 11am to 1', null, '11:00', '13:00', null, 'Lunch'],
    ['Call between 2 and 3pm friday', '2026-11-06', '14:00', '15:00', null, 'Call'],
    ['Shift sat 22:00-01:00', '2026-11-07', '22:00', '01:00', null, 'Shift'],
    ['Nap tomorrow 3pm for 45 min', '2026-11-03', '15:00', '15:45', null, 'Nap'],
    ['Lesson 18:00 for 1.5 hours', null, '18:00', '19:30', null, 'Lesson'],
    ['Lesson 18:00 for an hour and a half', null, '18:00', '19:30', null, 'Lesson'],
    ['Lesson 18:00 for 1h30', null, '18:00', '19:30', null, 'Lesson'],
    ['Call Ana at 3 tomorrow', '2026-11-03', '15:00', null, null, 'Call Ana'],
    ['Dinner tonight at 8', '2026-11-02', '20:00', null, null, 'Dinner'],
    ['Lunch at noon with Ana', null, '12:00', null, null, 'Lunch with Ana'],
    ['Call day after tomorrow', '2026-11-04', null, null, null, 'Call'],
    ['Review next week', '2026-11-09', null, null, null, 'Review'],
    ['Check in 2 weeks', '2026-11-16', null, null, null, 'Check'],
    ['Meeting at Kyoto Station tomorrow 5pm', '2026-11-03', '17:00', null, 'Kyoto Station', 'Meeting'],
    ['Coffee @Blue Door tomorrow', '2026-11-03', null, null, 'Blue Door', 'Coffee'],
    ['Coffee @"the blue door" 3pm', null, '15:00', null, 'the blue door', 'Coffee'],
    ['Print the form at the lab tomorrow', '2026-11-03', null, null, 'lab', 'Print the form'],
    ['Lunch at Green Leaf with Ana 12:30', null, '12:30', null, 'Green Leaf', 'Lunch with Ana'],
  ]);
});

describe('Spanish', () => {
  check([
    ['Llamar al banco mañana', '2026-11-03', null, null, null, 'Llamar al banco'],
    ['Pagar la luz hoy', '2026-11-02', null, null, null, 'Pagar la luz'],
    ['Dentista el viernes a las 3', '2026-11-06', '15:00', null, null, 'Dentista'],
    ['Dentista viernes 15:30', '2026-11-06', '15:30', null, null, 'Dentista'],
    ['Entregar para el miércoles', '2026-11-04', null, null, null, 'Entregar'],
    ['Entregar antes del miercoles', '2026-11-04', null, null, null, 'Entregar'],
    ['Cena pasado mañana a las 8 de la noche', '2026-11-04', '20:00', null, null, 'Cena'],
    ['Reunión de 3 a 4 de la tarde mañana', '2026-11-03', '15:00', '16:00', null, 'Reunión'],
    ['Reunión de 15:00 a 16:30 el 12 de enero', '2027-01-12', '15:00', '16:30', null, 'Reunión'],
    ['Reunión a las 3 y media por 45 minutos', null, '15:30', '16:15', null, 'Reunión'],
    ['Clase a las 10 menos cuarto', '2026-11-03', '09:45', null, null, 'Clase'].slice(0, 6) as Row,
    ['Revisar en 3 días', '2026-11-05', null, null, null, 'Revisar'],
    ['Revisar la próxima semana', '2026-11-09', null, null, null, 'Revisar'],
    ['Comprar pan el sábado que viene', '2026-11-07', null, null, null, 'Comprar pan'],
    ['Estudiar en la biblioteca mañana', '2026-11-03', null, null, 'biblioteca', 'Estudiar'],
    ['Cena en Kioto el sábado', '2026-11-07', null, null, 'Kioto', 'Cena'],
    ['Almuerzo al mediodía', null, '12:00', null, null, 'Almuerzo'],
  ].map((r) => (r[0] === 'Clase a las 10 menos cuarto' ? ['Clase a las 10 menos cuarto', null, '09:45', null, null, 'Clase'] : r)) as Row[]);
});

describe('Japanese', () => {
  check([
    ['明日銀行に電話', '2026-11-03', null, null, null, '銀行に電話'],
    ['今日中にレポート', '2026-11-02', null, null, null, 'レポート'],
    ['明日中国語の授業', '2026-11-03', null, null, null, '中国語の授業'],
    ['今日の15時に会議', '2026-11-02', '15:00', null, null, '会議'],
    ['明後日 15時半 歯医者', '2026-11-04', '15:30', null, null, '歯医者'],
    ['12月3日に発表', '2026-12-03', null, null, null, '発表'],
    ['12月3日(木)10:00 発表', '2026-12-03', '10:00', null, null, '発表'],
    ['2027年1月5日 発表', '2027-01-05', null, null, null, '発表'],
    ['レポート 金曜まで', '2026-11-06', null, null, null, 'レポート'],
    ['レポートを金曜日までに出す', '2026-11-06', null, null, null, 'レポートを出す'],
    ['来週 美容院', '2026-11-09', null, null, null, '美容院'],
    ['来週の金曜日に会議', '2026-11-13', null, null, null, '会議'],
    ['会議 明日午後3時から4時', '2026-11-03', '15:00', '16:00', null, '会議'],
    ['会議 15時〜16時半', null, '15:00', '16:30', null, '会議'],
    ['会議 明日10時から2時間', '2026-11-03', '10:00', '12:00', null, '会議'],
    ['明日京都駅で待ち合わせ', '2026-11-03', null, null, '京都駅', '待ち合わせ'],
    ['1/12 15:00 歯医者', '2027-01-12', '15:00', null, null, '歯医者'],
    ['3日後に確認', '2026-11-05', null, null, null, '確認'],
    ['今夜8時に電話', '2026-11-02', '20:00', null, null, '電話'],
  ]);
});

describe('words that only look like a day, an hour or a place', () => {
  it.each([
    'Buy sun cream', 'Read chapter 3/10', 'Add 1/2 cup of sugar', 'Open 24/7', 'Score was 3-4', 'Buy 2 to 3 lemons', 'Look at Firefox',
    'Escribir el informe en LaTeX', 'Hablar en español', 'Trabajar por la mañana', 'Write to ana@example.org', 'Wait for 45 min', '日曜大工の本を買う',
    '2時間かかる', 'Book urgent care visit', 'Ask Nexo about the plan', 'Good at Maths', 'Cambiar de 3 a 4 sillas', 'Work at height rules', 'March with Ana', 'You may 3D print it',
    'Meet at 3 different shops', 'Fix version 1.12.3', 'Send 100 copies', '3日間の旅行', 'Read a note for Nexo users', 'Set at Google Drive settings', 'Cut 3/4 inch board',
  ])('%s', (text) => { const r = p(text); expect(r.tokens).toEqual([]); expect(r.title).toBe(text); });
});

describe('how soon and for whom', () => {
  it.each([
    ['Call the bank urgent', 'high', 'Call the bank'], ['Urgent: call the bank', 'high', 'call the bank'], ['Call the bank !1', 'high', 'Call the bank'],
    ['Call the bank !3', 'low', 'Call the bank'], ['!2 Call the bank', 'normal', 'Call the bank'], ['Llamar al banco urgente', 'high', 'Llamar al banco'],
    ['Llamar al banco sin prisa', 'low', 'Llamar al banco'], ['至急 銀行に電話', 'high', '銀行に電話'], ['Tidy the desk, not urgent', 'low', 'Tidy the desk'],
  ])('%s', (text, prio, title) => { const r = p(text); expect(r.prio).toBe(prio); expect(r.title).toBe(title); });
  it('hands a card to Nexo when it says so at either end', () => {
    expect(p('Find a hotel in Nara for Nexo')).toMatchObject({ who: 'nexo', title: 'Find a hotel in Nara' });
    expect(p('Para Nexo: buscar un hotel')).toMatchObject({ who: 'nexo', title: 'buscar un hotel' });
    expect(p('Make a slide for Nexo in the talk')).toMatchObject({ who: null, title: 'Make a slide for Nexo in the talk' });
  });
});

describe('two that could be the day', () => {
  it('takes the one a word like "by" announces', () => {
    expect(p('Prepare Monday slides by Friday')).toMatchObject({ date: '2026-11-06', title: 'Prepare Monday slides' });
  });
});

describe('a name is read whole or not at all', () => {
  it('never stops inside a word', () => {
    expect(p('Friday slides at Blue Door monday 3pm')).toMatchObject({ place: 'Blue Door', time: '15:00' });
    expect(p('Coffee at Blue Doorway things').place).toBeNull();
    expect(p('Poster at South campus tomorrow')).toMatchObject({ place: 'South campus', title: 'Poster' });
    expect(p('Visit at Museum of Glass and Ceramics on 12 Jan')).toMatchObject({ place: null, date: '2027-01-12' });
    expect(p('Lunch at Green Leaf and call Ana')).toMatchObject({ place: 'Green Leaf', title: 'Lunch and call Ana' });
  });
});

describe('turning a piece off', () => {
  it('puts the words back and leaves the rest', () => {
    const r = p('Report friday 3pm', [tokenKey('date', 'friday')]);
    expect(r).toMatchObject({ date: null, time: '15:00', title: 'Report friday' });
  });
  it('lets the next candidate have its turn', () => {
    expect(p('friday notes monday').date).toBe('2026-11-06');
    expect(p('friday notes monday', [tokenKey('date', 'friday')])).toMatchObject({ date: '2026-11-09', title: 'friday notes' });
  });
  it('keeps a place off while its name grows', () => {
    const off = [tokenKey('place', 'at Green')];
    expect(p('Lunch at Green', off).place).toBeNull();
    expect(p('Lunch at Green Leaf', off)).toMatchObject({ place: null, title: 'Lunch at Green Leaf' });
  });
  it('knows a piece whatever its case and spacing', () => { expect(tokenKey('date', 'Next  Friday')).toBe(tokenKey('date', 'next friday')); });
});

describe('places his cards already carry', () => {
  it('are recognised without a capital', () => {
    expect(p('Pick up keys at blue door studio tomorrow', [], ['Blue Door Studio'])).toMatchObject({ place: 'blue door studio', date: '2026-11-03', title: 'Pick up keys' });
    expect(p('Cena en la casa azul', [], ['Casa Azul']).place).toBe('casa azul');
  });
  it('may hold any character', () => { expect(() => p('at x', [], ['Room (3) [b] + c/d', '*', 'https://example.org'])).not.toThrow(); });
});

describe('the day an hour falls on', () => {
  it('is tomorrow once the hour is well past, and today when it is just gone', () => {
    expect(p('Call at 9:00').due?.slice(0, 16)).toBe('2026-11-03T09:00');
    expect(p('Call at 11:30').due?.slice(0, 16)).toBe('2026-11-02T11:30');
    expect(dueOf('2026-11-02', '09:00', now)?.slice(0, 16)).toBe('2026-11-02T09:00');
  });
  it('is next year for a date long gone, this year for today, and none for one just gone', () => {
    expect(p('Trip 1 Sep').date).toBe('2027-09-01');
    expect(p('Trip 1 Nov').date).toBeNull();
    expect(p('Trip 1 Nov 2027').date).toBe('2027-11-01');
    expect(p('Trip 2 Nov').date).toBe('2026-11-02');
    expect(p('Trip 30 Feb').date).toBeNull();
  });
});

describe('what always holds', () => {
  const words = ['today', 'mañana', '金曜', '12 Jan', '15:00-16:30', '3pm', 'for 45 min', 'at Kyoto Station', '!1', 'for nexo', 'milk', '会議', 'en casa', '1/12', '(', '"', '@', '\n', '😀', '3', 'at', 'a las 3'];
  it('is that every word is either in the title or marked', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let i = 0; i < 3000; i += 1) {
      const text = Array.from({ length: 1 + rnd(7) }, () => words[rnd(words.length)]).join(rnd(4) ? ' ' : '');
      const r = p(text);
      let left = ''; let at = 0;
      for (const k of r.tokens) { expect(k.start).toBeGreaterThanOrEqual(at); expect(k.end).toBeGreaterThan(k.start); left += text.slice(at, k.start); at = k.end; }
      left += text.slice(at);
      const bare = (s: string) => s.replace(/[\s,、;:()（）–—-]+/g, '');
      expect(bare(r.title)).toBe(bare(/[\p{L}\p{N}\p{S}]/u.test(left) ? left : text));
      expect(r.time === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)).toBe(true);
      expect(r.end === null || (r.time !== null && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.end))).toBe(true);
    }
  });
  it('is that all turned off gives the text back', () => {
    const text = 'Lunch at Green Leaf friday 3 to 4pm !1 for nexo';
    let off: string[] = [];
    for (let i = 0; i < 12; i += 1) { const r = p(text, off); if (!r.tokens.length) break; off = [...off, ...r.tokens.map((k) => tokenKey(k.kind, text.slice(k.start, k.end)))]; }
    expect(p(text, off).title).toBe(text);
  });
  it('is quick on a long shared text', () => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i += 1) p('Meeting at Kyoto Station on friday 3 to 4pm with notes '.repeat(200));
    expect((performance.now() - t0) / 20).toBeLessThan(30);
  });
});

describe('the way people say it', () => {
  const at = new Date('2026-12-25T10:00:00+09:00');
  const read = (t: string) => { const p = parseQuickAdd(t, at); return [p.title, p.date, p.time, p.end]; };
  it.each([
    ['Call the bank at half past two', 'Call the bank', null, '14:30', null],
    ['shuttle at quarter to 9 tomorrow', 'shuttle', '2026-12-26', '08:45', null],
    ['take the bread out in 20 minutes', 'take the bread out', null, '10:20', null],
    ['sacar el pan en media hora', 'sacar el pan', null, '10:30', null],
    ['2時間後に洗濯物', '洗濯物', null, '12:00', null],
    ['meeting next Friday from 3 to 5', 'meeting', '2027-01-01', '15:00', '17:00'],
    ['dinner tomorrow evening at 8', 'dinner', '2026-12-26', '20:00', null],
    ['mañana por la mañana a las 9 banco', 'banco', '2026-12-26', '09:00', null],
    ['call at 5:30 tomorrow', 'call', '2026-12-26', '17:30', null],
    ['wake up at 05:50', 'wake up', null, '05:50', null],
    ['exam on the 5th', 'exam', '2027-01-05', null, null],
    ['el día 28 pagar', 'pagar', '2026-12-28', null, null],
    ['send the form by the end of the month', 'send the form', '2026-12-31', null, null],
    ['pagar la luz a fin de mes', 'pagar la luz', '2026-12-31', null, null],
    ['月末までに家賃', '家賃', '2026-12-31', null, null],
  ])('%s', (t, title, date, time, end) => { expect(read(t)).toEqual([title, date, time, end]); });
  it.each(['from 3 to 5 people', 'a scale from 1 to 10', 'on the 5th floor', 'half of the past papers', 'score was 3 to 5', 'end of the month report'])('%s stays as it is', (t) => {
    expect(read(t)).toEqual([t, null, null, null]);
  });
  it('counts "in 2 hours" from now only when no day is named', () => {
    expect(read('tomorrow run 10k in 2 hours')[2]).toBeNull();
  });
});

describe('days that were read wrongly', () => {
  // A Sunday.
  const at = new Date(2026, 11, 20, 9, 0, 0);
  const date = (t: string) => { const q = parseQuickAdd(t, at); return [q.date, q.time]; };
  it.each([
    ['the card expires on March 3rd of 2029', '2029-03-03', null],
    ['swim on Friday instead of Saturday', '2026-12-25', null],
    ['the talk is dec 27 not dec 28', '2026-12-27', null],
    ['11/28の写真', null, null],
    ['Dec 11 mail about the pump', null, null],
    ['renew it by Dec 11', '2027-12-11', null],
    ['party 10 Jan', '2027-01-10', null],
    ['swim Tuesday morning next week', '2026-12-22', null],
    ['next week Friday class is upstairs', '2026-12-25', null],
    ['práctica el domingo 27 a las 9 de la mañana', '2026-12-27', '09:00'],
    ['28日14:30でお願いします', '2026-12-28', '14:30'],
    ['28日に電話', '2026-12-28', null],
    ['27日 28日 29日 に予約', null, null],
    ['3日で終わる', null, null],
    ['clase el sábado 2 de enero a las 5 de la tarde, el domingo 3 a las 9 de la mañana', '2027-01-02', '17:00'],
    ['every friday and the 2nd of the month at 10 am not at 3pm on wednesday', '2026-12-23', '10:00'],
    ['why not tomorrow', '2026-12-21', null],
  ])('%s', (t, d, h) => { expect(date(t)).toEqual([d, h]); });
});

describe('year end, ranges and an hour right after its day', () => {
  // Thu 31 Dec 2026, nine in the morning, unless a row says otherwise
  const eve = new Date(2026, 11, 31, 9);
  const jan = (n: number) => new Date(2027, 0, n, 9);
  const rows: [string, string | null, string | null, string, Date?][] = [
    ['tomorrow at 9 dentist', '2027-01-01', '09:00', 'dentist'],
    ['monday at 10 call the bank', '2027-01-04', '10:00', 'call the bank'],
    ['jan 5 at 10 interview', '2027-01-05', '10:00', 'interview'],
    ['tomorrow morning at 9 dentist', '2027-01-01', '09:00', 'dentist'],
    ['tomorrow at 3 different shops', '2027-01-01', null, 'at 3 different shops'],
    ['3月末までに申請', '2027-03-31', null, '申請'],
    ['3月末までに申請', '2027-03-31', null, '申請', jan(15)],
    ['2月末に提出', '2027-02-28', null, '提出'],
    ['三月末に提出', '2027-03-31', null, '提出'],
    ['十二月末に提出', '2026-12-31', null, '提出'],
    ['2028年2月末に提出', '2028-02-29', null, '提出'],
    ['月末までに提出', '2026-12-31', null, '提出'],
    ['今月末までに提出', '2026-12-31', null, '提出'],
    ['来月末までに提出', '2027-01-31', null, '提出'],
    ['再来月末に提出', '2027-02-28', null, '提出'],
    ['先月末の件', null, null, '先月末の件'],
    ['11月末の件', null, null, '11月末の件'],
    ['来月の5日に歯医者', '2027-02-05', null, '歯医者', jan(1)],
    ['来月の20日に会議', '2027-02-20', null, '会議', jan(15)],
    ['来月5日 10:00 歯医者', '2027-01-05', '10:00', '歯医者'],
    ['再来月の5日に歯医者', '2027-02-05', null, '歯医者'],
    ['先月の5日に払った', null, null, '先月の5日に払った'],
    ['5日に歯医者', '2027-01-05', null, '歯医者'],
    ['trip jan 5-7', '2027-01-05', null, 'trip jan 5-7'],
    ['trip jan 5 to 7', '2027-01-05', null, 'trip jan 5 to 7'],
    ['from jan 3 to jan 5 trip', '2027-01-03', null, 'from jan 3 to jan 5 trip'],
    ['5-7 jan trip', '2027-01-05', null, '5-7 jan trip'],
    ['trip 30 dec - 2 jan', '2026-12-31', null, 'trip 30 dec - 2 jan'],
    ['viaje del 5 al 7 de enero', '2027-01-05', null, 'viaje del 5 al 7 de enero'],
    ['1/5-1/7 trip', '2027-01-05', null, '1/5-1/7 trip'],
    ['1月5日〜7日 旅行', '2027-01-05', null, '1月5日〜7日 旅行'],
    ['1月30日から2月2日まで旅行', '2027-01-30', null, '1月30日から2月2日まで旅行'],
    ['2026年12月30日〜1月2日 旅行', '2026-12-31', null, '2026年12月30日〜1月2日 旅行'],
    ['trip jan 5-7', '2027-01-06', null, 'trip jan 5-7', jan(6)],
    ['call jan 5 3-4pm', '2027-01-05', '15:00', 'call'],
    ['call jan 5 10:00-11:00', '2027-01-05', '10:00', 'call'],
    ['1月5日 10時〜12時 会議', '2027-01-05', '10:00', '会議'],
    ['1月5日から7日間の旅行', '2027-01-05', null, 'から7日間の旅行'],
  ];
  it.each(rows)('%s', (text, date, time, title, at = eve) => {
    const r = parseQuickAdd(text, at);
    expect({ date: r.date, time: r.time, title: r.title }).toEqual({ date, time, title });
  });
  it('leaves no half of a stretch he turned off', () => {
    const r = parseQuickAdd('trip jan 5-7', eve, { off: [tokenKey('date', 'jan 5-7')] });
    expect({ date: r.date, title: r.title }).toEqual({ date: null, title: 'trip jan 5-7' });
  });
});

describe('tonight, past midnight', () => {
  const late = (t: string, at = new Date(2026, 11, 31, 23, 50)) => parseQuickAdd(t, at).due?.slice(0, 16);
  it('is the next day', () => {
    for (const t of ['Fireworks tonight 00:30', 'Fireworks tonight 12:30am', 'cohetes esta noche 0:30', '今夜0時半に花火']) expect(late(t), t).toBe('2027-01-01T00:30');
    expect(late('Taxi tonight at 1')).toBe('2027-01-01T01:00');
    expect(late('Taxi tonight 1am')).toBe('2027-01-01T01:00');
  });
  it('stays today once it is past midnight, and for an evening hour', () => {
    expect(late('Taxi tonight 1am', new Date(2027, 0, 1, 0, 10))).toBe('2027-01-01T01:00');
    expect(late('Taxi tonight 23:55')).toBe('2026-12-31T23:55');
    expect(late('Taxi tonight at 8', new Date(2026, 11, 31, 12, 0))).toBe('2026-12-31T20:00');
    expect(late('Show tonight 13:30', new Date(2026, 11, 31, 12, 0))).toBe('2026-12-31T13:30');
  });
});
