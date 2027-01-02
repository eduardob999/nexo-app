/** The fields of a card the app reads. The document holds more; unknown fields are left alone on write. */
export interface LastEntry {
  by: string;
  text: string;
  ts: string;
}

export interface Card {
  id: string;
  status: 'open' | 'done';
  /** Who has to act: `you` is the decision queue, `nexo` is the assistant's lane. */
  for: string;
  title?: string;
  /** Hours the work needs, for assignments: sets how early the card starts to shout. */
  workHours?: number;
  type?: string;
  /** `him`: he chose the tag, so no rule changes it back. */
  typeBy?: string;
  /** ISO date or date-time. */
  due?: string | null;
  /** End of an hour window (HH:MM or an ISO time), or the last day of a multi-day card (a date). */
  dueEnd?: string | null;
  /** Set by the sync when he deletes the card; the record is kept in state.json but hidden everywhere. */
  deleted?: boolean;
  place?: string;
  /** On a holiday card: `confirm` when classes are off but the lab may be open. */
  lab?: string;
  /** `high` is the old board's Urgent flag; `normal`, `med` and `low` carry no queue meaning. */
  prio?: string;
  /** A question or decision Nexo has put to him. Present only while it is open. */
  ask?: string;
  /** Buttons under `ask`: one tap sends an option (single), or chips are toggled and sent together (multi). Cleared with `ask`. */
  askOptions?: { mode: 'single' | 'multi'; options: string[] };
  /** Calendar coverage marker: `yes`, `queued` or `ics`. */
  cal?: string | null;
  calEvent?: unknown;
  trip?: boolean;
  /** Set on a card that mirrors a relay thread (a P- or G- card); it carries no type tag. */
  relay?: string;
  /** He pressed Ready: in progress, off the high bands, and closed by itself after `until` (never for an assignment). */
  ready?: { at: string; until?: string } | null;
  /** He pressed the ring briefly: seen. `last` is the newest entry's time then; the card is dim while it still is. */
  quiet?: { at: string; last: string } | null;
  /** Cards tied to this one: closing either closes both. */
  linkedNote?: string;
  links?: string[];
  /** He pressed Discard: the card is done and Nexo reads why. */
  discarded?: { at: string; reason: string };
  /** Set when he reopens a finished card. */
  reopenedAt?: string;
  doneAt?: string;
  /** Easy to miss: true always alerts 15 minutes before, false never, absent uses the heuristic. */
  incoming?: boolean;
  /** A mail from his supervisor: the card sits above everything on Today until it is closed. */
  alarm?: boolean;
  /** Personalised reply options Nexo wrote for this card. */
  qreplies?: string[];
  /** When Nexo wrote `qreplies`. Options older than his latest reply are not offered again. */
  qrepliesAt?: string;
  /** Days ahead this card should start showing under Preparation, overriding the default for its kind. */
  lead?: number;
  /** Things to bring and a plan: either marks a card as needing preparation. */
  bring?: { t: string; got?: boolean }[];
  bringAs?: string;
  /** Links, mail addresses and phone numbers from the whole thread, written by the sync so a list row can show them. */
  contacts?: string[];
  items?: { id: string; text: string; done?: boolean; deleted?: boolean }[];
  plan?: Plan;
  /** Denormalised by the writer so a list never has to read the entries subcollection. */
  files?: CardFile[];
  entryCount?: number;
  last?: LastEntry;
  /** When the card was made. A card he typed in carries the same time as its first entry (addCard). */
  ts?: string;
  /** Facts shown in the header box, tap to copy (nmxwrxndo7mg): amounts, account details, codes. Written by Nexo only. */
  keyFacts?: { label: string; value: string | number; copy?: boolean }[];
}

/** An image attached to a card by the loop (a QR code, a screenshot). The picture itself is in `files/{id}.thumb`. */
export interface CardFile {
  id: string;
  name?: string;
  type?: string;
  viewUrl?: string;
  driveId?: string;
  thumb?: string;
  size?: number;
  /** `inline`: Nexo attached it with attach.py, at full size in `thumb`, to be shown (a barcode, a reservation). */
  where?: string;
}

export interface Entry {
  id: string;
  by: string;
  text: string;
  ts: string;
  /** Capabilities a Nexo answer used ("Deep search", "Mail"...), shown as chips on the message (nmxqzrxapat7). */
  tools?: string[];
}

/**
 * "Call Nexo" pressed inside a card (nmxo90hic4u9). The responder on his PC (PM relaunch/cardcall.py) answers it at
 * once with only this card in view and writes progress and the answer back here; the answer is also a card entry.
 */
export interface CardCall {
  id: string;
  cardId: string;
  ts: string;
  status: 'new' | 'working' | 'done' | 'error';
  /** His entry sent with the press, when he typed one. */
  entryId?: string;
  text?: string;
  /** What Nexo is doing while it works ("Searching the web"). */
  note?: string;
  /** The answer as it is being written. Gone when a tool starts and at the end. */
  partial?: string;
  startedAt?: string;
  /** Written once a minute while the PC works on it. */
  beatAt?: string;
  reply?: string;
  /** Where the answer sits in the card's thread, so the card stops showing it from here once the entry arrives. */
  replyIndex?: number;
  error?: string;
}

/** A file attached to a draft: the same record a card keeps in `files`. The picture is in the linked card's files subcollection. */
export interface DraftAttachment { id: string; name: string; type?: string; size?: number; driveId: string; viewUrl?: string }

/** A reply the loop has drafted. Sending is always his act, never the app's. */
export interface Draft {
  id: string;
  linkedNote?: string;
  status: 'drafted' | 'needs-info' | 'sent' | 'discarded';
  topic?: string;
  subject?: string;
  to?: string[];
  text?: string;
  /** English translation of a Japanese draft, for him to read; never copied or sent (card nmx6zjri8dzd). */
  translation?: string;
  /** He edited the text after the translation was written, so it describes the earlier text. */
  translationOutdated?: boolean;
  translatedAt?: string;
  attachments?: DraftAttachment[];
  cc?: string[];
  bcc?: string[];
  need?: string;
  copiedAt?: string;
  /** He pressed Send; the loop sends on its next run and then sets status `sent`. */
  sendRequestedAt?: string;
  /** He asked Nexo to rewrite it; set until the new text lands. */
  revise?: { text: string; at: string; by?: string };
  answer?: string;
  answeredAt?: string;
  editedAt?: string;
  editedBy?: string;
  /** A newer text from Nexo that his edit replaced before he had seen it. */
  replaced?: { text: string; at: string };
  /** Where a reply goes when it is not an email address: a phone number, a form, a person. */
  contact?: string;
  revisedAt?: string;
  /** Each text Nexo replaced, oldest first, with what he had asked for (PM/board/draft.py --revise). */
  revisions?: { revisedAt?: string; previous?: string; previousTranslation?: string; instruction?: string; requestedAt?: string; by?: string }[];
  sentAt?: string;
  sentBy?: string;
  sentVia?: string;
  ts?: string;
}

export type { TodayInfo } from './strip';

/** What the sync service publishes at meta/nexo. */
export interface Build { cardId: string; title: string; state: 'queued' | 'building' | 'live' | 'stopped'; since: string; endedAt?: string }

export interface NexoStatus {
  phase: 'idle' | 'queued' | 'working';
  startedAt: string | null;
  queuedAt: string | null;
  cards: { id: string; title: string; answered: boolean }[];
  total: number;
  answered: number;
  lastOutcome: 'ok' | 'failed' | null;
  lastEndedAt: string | null;
  /** While set and in the future, the loop makes no calls at all. */
  sleepUntil?: string | null;
  /** What is being built from his cards, newest first, one per card, kept two days after its end. */
  builds?: Build[];
  /** A mail-check request still waiting in the loop's inbox, since when. */
  mailCheckSince?: string | null;
  /** How the loop looks from outside, worked out by the sync from the loop's own files. */
  health?: { state: 'ok' | 'late' | 'offline' | 'blocked' | 'asleep'; note: string; lastBeatAt?: string | null } | null;
}

/** A prompt for another model that he carries by hand. `open` is the only state that waits on him. */
export interface Relay {
  id: string;
  target?: string;
  mode?: string;
  status: 'open' | 'answered' | 'filed' | 'closed';
  topic: string;
  prompt?: string;
  response?: string;
  ts?: string;
}

export interface Resource {
  id: string;
  kind: string;
  title: string;
  url?: string;
  note?: string;
  ts?: string;
  archived?: boolean;
}

export interface Leg { t?: string; txt?: string; dur?: string }
/** One step of a journey: the bike or walk to the station, a train, or a change between trains. Platforms are shown only when the lookup gave one. */
export interface TripStep {
  kind: 'bike' | 'walk' | 'train' | 'change';
  from?: string; to?: string; at?: string;
  start?: string; end?: string; min?: number;
  board?: string; alight?: string; line?: string; toward?: string; platform?: string | null; note?: string | null;
  wait_min?: number; from_platform?: string | null; to_platform?: string | null;
  txt?: string;
  /** This leg in Google Maps: the streets, the station exit. */
  map?: string;
  /** The streets of a leg on foot, an encoded polyline from the station to the place. */
  path?: string;
}
/** One whole journey from a timetable lookup (nexo/trains.py). `pick` marks the one the card plans around; `late` arrives after the deadline. */
export interface TrainOption {
  /** Stable id of the itinerary; without one the app uses `leave-arrive`. */
  id?: string;
  /** When he starts moving (leaves the lab or the dojo). Older options only have `leave`, which means the same. */
  start?: string;
  leave: string; arrive: string; txt?: string; pick?: boolean; late?: boolean; /** The last train of the night on this route. */ last?: boolean;
  /** IC fare in yen, and the same split by company, so a pass can be taken off by eye. */
  fare?: number; fares?: { co: string; yen: number }[];
  /** What it still costs with his commuter pass; absent when there is none or it is not known. */
  pay?: number;
  /** The whole way in Google Maps, with live times. */
  map?: string;
  steps?: TripStep[];
}
export interface PlanSide { leave?: string; arrive?: string; from?: string; to?: string; legs?: Leg[]; txt?: string; options?: TrainOption[]; /** The itinerary he chose; absent means the planned one. */ selected?: string; /** The hour he was due there, kept when he takes a late route. */ dueArrive?: string }
/** A trip ticket: the way there, the way back, what to know. Times are HH:MM. */
export interface Plan {
  from?: string;
  to?: string;
  why?: string;
  out?: PlanSide;
  back?: PlanSide | null;
  know?: string[];
  est?: string;
  maps?: string;
}

export interface Memo { id: string; tags: string[]; text: string; ts: string; deleted?: boolean }

/** `dismissed`: hidden from the month ('month') or for good, which also stops it repeating ('forever'). His request, 2026-11-22, for "Cantina". */
export interface Alloc { id: string; label: string; amount: number; done: boolean; ts?: string; month?: string; recurring?: boolean; tag?: string; dismissed?: 'month' | 'forever'; dismissedRepeat?: boolean }

export interface Market { items: { id: string; name: string }[]; log: { id: string; itemId?: string | null; name: string; ts: string; price?: number | null; receiptId?: string; deleted?: boolean }[] }
export interface ReceiptLine { name: string; qty?: number; unit?: number; amount: number; tax?: number; item?: string }
export interface Receipt { id: string; amount: number; cat: string; vendor: string; ts: string; files?: CardFile[]; deleted?: boolean; lines?: ReceiptLine[]; subtotal?: number; taxTotal?: number; paid?: number; change?: number; /** Why its photo could not be read; a new photo clears it. */ needsCheck?: string }
