import { describe, expect, it } from 'vitest';
import { factsFromLast, messageFacts } from './messagefacts';
import type { Card } from './types';

const read = (t: string) => Object.fromEntries(messageFacts(t).map((f) => [f.label, f.value]));

describe('messageFacts', () => {
  it('reads an online meeting', () => {
    expect(read('Join by Zoom: https://example.zoom.us/j/99999999999?pwd=1\nMeeting ID: 812 0000 1234, passcode: 004512.')).toEqual({ 'Meeting ID': '812 0000 1234', Passcode: '004512' });
    expect(read('ミーティングID：812 000 1234\nパスコード：ab12cd')).toEqual({ 'Meeting ID': '812 000 1234', Passcode: 'ab12cd' });
    expect(read('The meeting ID is 81200001234 and the passcode is 4512x')).toEqual({ 'Meeting ID': '81200001234', Passcode: '4512x' });
  });
  it('reads an amount however it is written', () => {
    expect(read('Pay ¥18,104 at the counter by Friday.')).toEqual({ Amount: '¥18,104' });
    expect(read('The amount is ¥18,104, in cash.')).toEqual({ Amount: '¥18,104' });
    expect(read('Pay **¥980**.')).toEqual({ Amount: '¥980' });
    expect(read('入会金は12,000円です。')).toEqual({ Amount: '¥12,000' });
    expect(read('¥500 now. The receipt will say 500円.')).toEqual({ Amount: '¥500' });
  });
  it('leaves out an amount that could be the wrong one', () => {
    for (const t of ['Rent ¥40,000 and deposit ¥80,000.', 'About ¥5,000.', '¥500 per person.', 'It was ¥3,000.', '¥1.5 million', '3万5000円です', '¥3,000 to ¥3,000', '約5,000円']) expect(read(t)).toEqual({});
  });
  it('reads one phone number, not a fax and not a choice of two', () => {
    expect(read('Call 075-000-1234 before 17:00.')).toEqual({ Phone: '075-000-1234' });
    expect(read('Call 075-000-1234 or 075-000-5678.')).toEqual({});
    expect(read('Tel 075-000-1234, fax 075-000-1235')).toEqual({});
  });
  it('reads an address only when it is given as one', () => {
    expect(read('Go tomorrow.\nAddress: 1-2-3 Sample Street, Hillside.')).toEqual({ Address: '1-2-3 Sample Street, Hillside' });
    expect(read('〒000-0000 見本市中央区1-2 見本ビル3階')).toEqual({ Address: '〒000-0000 見本市中央区1-2 見本ビル3階' });
    expect(read('Change the address: it is wrong')).toEqual({});
    expect(read('Building 3, room 204')).toEqual({});
  });
  it('reads a time only when it is labelled', () => {
    expect(read('Time: Fri 6 Nov 14:00-15:30\nBring a pen.')).toEqual({ Time: 'Fri 6 Nov 14:00-15:30' });
    expect(read('It closes at 17:00. I will check again at 21:00.')).toEqual({});
  });
  it('gives nothing for ordinary talk, dates and codes in links', () => {
    for (const t of ['', 'Done. Nothing needed from you.', 'Due 2026-11-05 12:00.', 'The passcode comes by mail.', 'The meeting ID will follow.', 'See https://example.org/a?amount=¥5000&id=12345678901', 'Order 123456789012 shipped, 25 items.']) expect(read(t)).toEqual({});
  });
});

describe('factsFromLast', () => {
  const card: Card = { id: 'x', status: 'open', for: 'you', title: 'T' };
  const e = (by: string, text: string) => ({ id: text, by, ts: '2026-11-01T10:00:00+09:00', text });
  it('reads only Nexo\'s newest message', () => {
    expect(factsFromLast(card, [e('nexo', 'Pay ¥900.'), e('nexo', 'Paid.')])).toEqual([]);
    expect(factsFromLast(card, [e('nexo', 'Pay ¥900.'), e('eduardo', 'It said ¥800')])).toEqual([{ label: 'Amount', value: '¥900', copy: true }]);
    expect(factsFromLast(card, [e('eduardo', 'Pay ¥900.')])).toEqual([]);
  });
  it('shows four at most and does not repeat the card\'s own time and place', () => {
    const t = 'Meeting ID: 812 0000 1234\nPasscode: 1234\n¥900\nTel 075-000-1234\nAddress: 1-2 Sample Street\nTime: 14:00';
    expect(factsFromLast(card, [e('nexo', t)]).map((f) => f.label)).toEqual(['Meeting ID', 'Passcode', 'Amount', 'Phone']);
    expect(factsFromLast({ ...card, due: '2026-11-05T14:00:00+09:00', place: '1-2 Sample Street' }, [e('nexo', 'Address: 1-2 Sample Street\nTime: 14:00')])).toEqual([]);
  });
});
