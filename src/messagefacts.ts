import { contactsIn } from './contacts';
import type { KeyFact } from './cardmeta';
import type { Card, Entry } from './types';

/**
 * What to copy out of Nexo's last message when a card has no key facts of its own: meeting ID, passcode, amount, phone,
 * address and time. A wrong number to copy is worse than none, so a kind is left out when the message has two different
 * values of it, when a value is approximate, or when nothing says what it is.
 */
const one = (values: (string | undefined)[]): string | null => {
  const set = new Set(values.map((v) => (v ?? '').trim()).filter(Boolean));
  return set.size === 1 ? [...set][0]! : null;
};
const all = (t: string, re: RegExp) => [...t.matchAll(re)];

const IS = '(?:\\s+is\\b)?\\s*[:：は]?\\s*';
const MEETING = new RegExp(`(?:meeting|webinar|zoom|ミーティング)\\s*ID${IS}(\\d{3}[ -]?\\d{3,4}[ -]?\\d{3,5})(?![\\d-])`, 'gi');
const PASS = new RegExp(`(?:pass\\s?code|パスコード)${IS}["“「]?([A-Za-z0-9!@#$%*_-]{4,20})`, 'gi');
const AMOUNT = /[¥￥]\s?\d{1,3}(?:,\d{3})+(?!,?\d|\.\d)|[¥￥]\s?\d+(?!,?\d|\.\d)|(?<![\d,.万千億])(?:\d{1,3}(?:,\d{3})+|\d+)\s?円/g;
const VAGUE_BEFORE = /(?:about|around|roughly|approx\.?|up to|under|over|at least|between|from|not|was|save|saves|saved|約|およそ|最大)\s*$/i;
const VAGUE_AFTER = /^\s*(?:\/|per\b|each\b|or (?:more|less|so)\b|to\b|[-–~〜]|million\b|k\b|万|以上|以下|ほど|くらい)/i;
const ADDRESS = /(?:^|[\n.。]\s*|[-•]\s*)(?:address|住所|所在地)\s*[:：]\s*([^\n]+)|(〒\s?\d{3}-\d{4}[^\n。]+)/gi;
const CLOCK = '([01]?\\d|2[0-3]):[0-5]\\d';
const TIME = new RegExp(`(?:^|[\\n.。]\\s*|[-•]\\s*)(?:time|時間|日時|開始)\\s*[:：]\\s*([^\\n.。]*?${CLOCK}(?:\\s*[-–~〜]\\s*${CLOCK})?)`, 'gi');

export const MOST = 4;

export function messageFacts(text: string): KeyFact[] {
  // An address of the web is full of digits, and it has its own chip. The words of a link stay.
  const t = (text ?? '').replace(/\*\*/g, '').replace(/\[([^\]\n]*)\]\([^)\s]+\)/g, '$1').replace(/https?:\/\/\S+/g, ' ');
  const out: KeyFact[] = [];
  const add = (label: string, value: string | null) => { if (value) out.push({ label, value, copy: true }); };

  add('Meeting ID', one(all(t, MEETING).map((m) => m[1])));
  const pass = one(all(t, PASS).map((m) => m[1]!.replace(/[-_.]+$/, '')));
  // "The passcode comes by mail" names no passcode.
  add('Passcode', pass && /\d/.test(pass) ? pass : null);

  const sums = all(t, AMOUNT);
  const vague = sums.some((m) => VAGUE_BEFORE.test(t.slice(Math.max(0, m.index - 14), m.index)) || VAGUE_AFTER.test(t.slice(m.index + m[0].length)));
  const sum = one(sums.map((m) => m[0].replace(/[¥￥円\s]/g, '')));
  add('Amount', sum && !vague ? `¥${sum}` : null);

  const phones = contactsIn(t).filter((c) => c.kind === 'tel');
  add('Phone', /\bfax\b|ファ(?:ッ)?クス/i.test(t) ? null : one(phones.map((c) => c.text)));

  const place = one(all(t, ADDRESS).map((m) => (m[1] ?? m[2] ?? '').trim().replace(/[.。]$/, '')));
  add('Address', place && /\d/.test(place) && place.length <= 90 ? place : null);
  add('Time', one(all(t, TIME).map((m) => m[1])));
  return out;
}

/** The rows for an open card, from Nexo's last message. What the card already says in its own fields is not repeated. */
export function factsFromLast(card: Card, entries: readonly Entry[]): KeyFact[] {
  const last = [...entries].reverse().find((e) => e.by !== 'eduardo');
  if (!last) return [];
  const timed = (card.due ?? '').length > 10;
  return messageFacts(last.text).filter((f) => !(f.label === 'Time' && timed) && !(f.label === 'Address' && card.place?.trim() && f.value.includes(card.place.trim()))).slice(0, MOST);
}
