/** What changed in his apps, written by hand with each release. The repository is public: nothing private in these lines. */
import { ECO_APPS } from './eco/contract';
import { withFromNexo } from './eco/useEco';
import type { IconName } from './find/icons';

export type Area = 'nexo' | 'web' | 'fude' | 'kaji' | 'study' | 'android';
export const AREAS: { id: Area; label: string; icon: IconName }[] = [
  { id: 'nexo', label: 'Nexo', icon: 'nexo' }, { id: 'web', label: 'Web tab', icon: 'globe' }, { id: 'fude', label: 'Fude', icon: 'pen' },
  { id: 'kaji', label: 'Kaji', icon: 'home' }, { id: 'study', label: 'Study apps', icon: 'book' }, { id: 'android', label: 'Android app', icon: 'bell' },
];

export interface NewThing {
  /** When it went live, Japan time. */
  at: string;
  area: Area; title: string;
  /** What it does and where to find it, in one or two short sentences. */
  text: string;
  /** Opens the thing itself. Left out when there is no one place to open. */
  href?: string;
  /** Worth trying first. */
  top?: true;
}

export const WHATS_NEW: readonly NewThing[] = [
  { at: '2027-01-02T17:40', area: 'web', title: 'Taps land where you press', text: 'Also on pages wider than the phone. While the PC catches up, scrolling leaves at most a thin empty strip.', href: '#/web' },
  { at: '2027-01-02T17:30', area: 'nexo', title: 'Press for seen, hold for done', text: 'A press on a card’s circle dims it until something new is written. Hold half a second for done.', href: '#/', top: true },
  { at: '2026-12-31T15:23', area: 'nexo', title: 'No draft text is lost when two edits meet', text: 'If your edit replaces a newer text from Nexo, the draft shows it and you can take it back. A refused edit is given back.', href: '#/drafts' },
  { at: '2026-12-31T15:20', area: 'nexo', title: 'Drafts and notes beside their list', text: 'On the computer with two columns, what you open shows next to the list. J and K go to the next and the one before.', href: '#/drafts' },
  { at: '2026-12-31T15:45', area: 'nexo', title: 'Settings on its own screen', text: 'Display, notifications, pause, install and secrets left Browse. Open it from its tile there, or from the sidebar.', href: '#/settings', top: true },
  { at: '2026-12-31T15:44', area: 'nexo', title: 'Blue is the main button', text: 'Call Nexo, Start, + in Kaji and New card with this were black, red, green or brown. Now all are blue.' },
  { at: '2026-12-31T15:17', area: 'nexo', title: 'Drafts as a short list', text: 'Who, what, how it begins and by when. Press one to open it. Send and Copy show, the rest is under More.', href: '#/drafts' },
  { at: '2026-12-31T15:26', area: 'nexo', title: 'Search is at the top of Browse', text: 'One box for everything. The Shelf uses it too: its search button starts on finished cards, links and threads.', href: '#/browse', top: true },
  { at: '2026-12-31T15:25', area: 'nexo', title: 'What Nexo knows about you', text: 'The new name of Notes, now by the settings in Browse. Your notes are the same.', href: '#/notes' },
  { at: '2026-12-31T10:57', area: 'nexo', title: 'See what is being built', text: 'When something you asked for is in the queue, being built or live, Today says so, and so does its card.', top: true },
  { at: '2026-12-31T10:56', area: 'nexo', title: 'On the computer a card opens on its own', text: 'Esc goes back to the list. The switch at the bottom of the sidebar puts the list beside it again.' },
  { at: '2026-12-31T10:55', area: 'nexo', title: 'What you have seen follows you', text: 'A card opened on the phone, or cleared from News, counts as seen on the computer too.' },
  { at: '2026-12-31T10:50', area: 'nexo', title: 'Change the tag of a card', text: 'Open a card, press More, then the tag. Undo puts everything back, and Nexo keeps the tag you chose.', top: true },
  { at: '2026-12-31T10:46', area: 'nexo', title: 'Answers appear while Nexo writes them', text: 'In chat and on cards. If the PC goes quiet for 3 minutes, or never takes the message, it says so.', href: '#/chat', top: true },
  { at: '2026-12-31T10:55', area: 'nexo', title: 'Buttons that look like buttons', text: 'More, Move, Close and Delete are buttons now, dates read the same everywhere, and each browser tab says which screen it is.' },
  { at: '2026-12-31T10:40', area: 'nexo', title: 'Today starts with your tasks', text: 'Weather, news, sleep and study moved under them. The news count by the title jumps there, and + steps aside as you scroll.', href: '#/', top: true },
  { at: '2026-12-31T06:09', area: 'android', title: 'Talk to Nexo with the side button', text: 'Update the app to 1.7 and ask anything, or say “wake me up at 7”. The time shows large first, and “no, 9:10” corrects it.', href: 'https://eduardob999.github.io/nexo-app/install.html', top: true },
  { at: '2026-12-31T00:43', area: 'nexo', title: 'Overdue tasks to tomorrow in one tap', text: 'Press Tomorrow on a task, or Move all to tomorrow, with Undo. Trips, classes, meetings and assignments stay.', href: '#/', top: true },
  { at: '2026-12-31T00:43', area: 'nexo', title: 'Cards open on the latest message', text: 'It is under the title, and older messages of a long card fold. Amounts, codes and phone numbers in it can be copied.' },
  { at: '2026-12-28T23:04', area: 'nexo', title: 'Chat: paste pictures, no cut-off replies', text: 'Paste or drop an image into the chat. The last reply stays fully above the message box.', href: '#/chat' },
  { at: '2026-12-28T21:25', area: 'fude', title: 'Homework checks require the lesson’s grammar', text: 'Sets read from photos now keep each question’s pattern, and a sentence without it is not marked correct.', href: '#/homework' },
  { at: '2026-12-28T21:00', area: 'nexo', title: 'News on Today', text: 'What Nexo did with your requests, and notices, for two days. Press Seen, or open one, and it leaves.', top: true },
  { at: '2026-12-28T17:10', area: 'kaji', title: 'Rate several chores at once', text: 'On the rating sheet, add the other chores done in that time. They share it, and each gets its own rating.', href: '#/kaji', top: true },
  { at: '2026-12-28T12:25', area: 'fude', title: 'Fude: a final check you can talk to', text: 'In Submit. It reads the exact text against the assignment, the lecture and your notes, and says if you can submit.', href: '#/homework', top: true },
  { at: '2026-12-28T12:24', area: 'fude', title: 'Fude: changes over the whole report', text: 'Ask for shorter, or merge and split. The changed paragraphs are listed, and each can go back.', href: '#/homework' },
  { at: '2026-12-28T11:10', area: 'kaji', title: 'Stats show time and tama', text: 'Minutes and tama sit next to the chore counts, per person, per week and for each chore.', href: '#/kaji' },
  { at: '2026-12-28T00:15', area: 'web', title: 'The Web tab is live video', text: 'Pages follow your finger and moving pages move. Mobile data gets a lighter picture, and the old way takes over if it fails.', href: '#/web', top: true },
  { at: '2026-12-27T23:45', area: 'nexo', title: 'The Trips screen is gone', text: 'Nobody opened it. Trips stay on Today, in Upcoming and on their own cards, with tickets and maps.', href: '#/upcoming' },
  { at: '2026-12-27T23:45', area: 'kaji', title: 'Chore swaps are gone', text: 'Nobody used them. To hand a chore over, tap it in the week and pick a time with the other name.', href: '#/kaji' },
  { at: '2026-12-28T00:05', area: 'android', title: 'Alarms: it asks when unsure', text: 'Update the app. If the time you said can be read two ways, the side button asks which one before setting it.', href: '#/browse', top: true },
  { at: '2026-12-27T14:30', area: 'android', title: 'The side button listens', text: 'Update the app, hold the side button and say “wake me up at 7”. Anything else you say becomes a new card.', href: '#/browse', top: true },
  { at: '2026-12-26T23:27', area: 'android', title: 'A clear page to install the app', text: 'Get the app in Browse opens a page with the download, the steps and why Android warns.', href: '#/browse' },
  { at: '2026-12-26T16:22', area: 'nexo', title: 'Depart, when you leave late', text: 'Past the leaving time, a trip shows Depart. Tap it for routes from that minute, with how late each one gets you there.', href: '#/', top: true },
  { at: '2026-12-26T16:20', area: 'nexo', title: 'City buses on trip cards', text: 'Where the walk from the station is long, a trip shows the bus and the subway, with stop, number, times and fare.', href: '#/' },
  { at: '2026-12-26T00:05', area: 'android', title: 'Nexo is one Android app', text: 'Everything here plus widgets, alarms and the side button. Get it in Browse on the phone.', href: '#/browse', top: true },
  { at: '2026-12-25T23:58', area: 'kaji', title: 'Remove what is done', text: 'Done recently and Chores have a Remove button, for both of you, with Undo. A removed chore can also be put back.', href: '#/kaji', top: true },
  { at: '2026-12-25T23:55', area: 'android', title: 'A browser on the phone itself', text: 'Update the Nexo app, then open Phone browser. Pages load on the phone, and Nexo can help while it is open.', href: '#/web', top: true },
  { at: '2026-12-25T23:35', area: 'web', title: 'Sign-in puzzles are shown whole', text: 'A captcha in the Web tab fits the page, and its pieces follow your finger, also when you zoom in with two fingers.', href: '#/web', top: true },
  { at: '2026-12-25T18:42', area: 'nexo', title: 'The day bar counts tasks only', text: 'The green bar on Today fills with your tasks. An assignment counts only by the work sessions planned for today.', href: '#/' },
  { at: '2026-12-25T05:53', area: 'nexo', title: 'Say when, the way you talk', text: 'New cards read “half past two”, “in 20 minutes” and “tomorrow evening at 8”, typed or spoken.', href: '#/', top: true },
  { at: '2026-12-25T05:50', area: 'fude', title: 'Claims your sources deny', text: 'The sources check lists them first, with the passage that says otherwise.', href: '#/homework' },
  { at: '2026-12-25T03:30', area: 'kaji', title: 'Works without signal', text: 'Go out and Back home show at once. A question or call sent without signal is kept and arrives once.', href: '#/kaji' },
  { at: '2026-12-25T02:58', area: 'nexo', title: 'Ask Nexo from any program', text: 'On the PC, Ctrl+Alt+N opens a small chat window with the cursor ready. Esc closes it.' },
  { at: '2026-12-25T02:44', area: 'fude', title: 'Submit says what is still open', text: 'Before you hand in, it shows if a requirement was not checked or not met, or if the text changed since.', href: '#/homework' },
  { at: '2026-12-25T02:43', area: 'nexo', title: 'Drafts show the whole mail', text: 'Most drafts are no longer cut before the end, so you read the last line before you press Send.', href: '#/drafts' },
  { at: '2026-12-25T02:42', area: 'nexo', title: 'Train alerts for your route', text: 'On a day with a trip, Today warns only about the lines you ride, in plain words. The others stay under the weather.', href: '#/' },
  { at: '2026-12-25T02:41', area: 'fude', title: 'Every new assignment opens the same way', text: 'Older ones not begun yet, slides included, use the four-stage screen. Prepare ends with a button to the first draft.', href: '#/homework' },
  { at: '2026-12-25T02:40', area: 'nexo', title: 'Cards open on what matters', text: 'Links say what they are, newest first, and long lists of links and facts fold. Add to a plan is under More.', href: '#/' },
  { at: '2026-12-25T02:25', area: 'kaji', title: 'No food alarm without a count', text: 'Kaji warned of missing meals before any portion was counted. It now waits for the first count, and chores come first.', href: '#/kaji' },
  { at: '2026-12-25T02:15', area: 'kaji', title: 'Leftovers counted as you go', text: 'After cooking, Kaji asks what is left over and of which dish. At a meal at home it offers what is ready.', href: '#/kaji/food' },
  { at: '2026-12-25T01:55', area: 'kaji', title: 'Lists can be corrected', text: 'Tap an item to change it, price it, move it or remove it. Edit list renames or deletes a list, with Undo.', href: '#/kaji/lists' },
  { at: '2026-12-25T01:40', area: 'nexo', title: 'Plans', text: 'One place for a big thing made of many cards, like a move. Name it, tick the cards it suggests, and see what is next.', href: '#/plans', top: true },
  { at: '2026-12-25T01:20', area: 'study', title: 'Kanji without leaving Nexo', text: 'Kanjiba on Today opens the first question at once, and Back is Today. No sound here; the full app has it.', href: '#/practice' },
  { at: '2026-12-25T01:00', area: 'kaji', title: 'Kaji plans at your usual hours', text: 'Chores with a free hour go where each of you usually does them, and a wash starts early enough to hang it that day.', href: '#/kaji/week' },
  { at: '2026-12-25T01:20', area: 'nexo', title: 'Read and reply on Today', text: 'Tap a card on Today to read the whole last message, follow its links and write back without opening it.', href: '#/', top: true },
  { at: '2026-12-25T01:05', area: 'nexo', title: 'When Nexo answers', text: 'A card says by when your message is usually answered, and Answer now starts it at once. Today shows what is still waiting.', href: '#/' },
  { at: '2026-12-25T00:50', area: 'nexo', title: 'A draft opens in your mail app', text: 'Address, subject and text are filled in. Without an address it opens the share menu. Back in Nexo, one tap marks it sent.', href: '#/drafts', top: true },
  { at: '2026-12-25T00:32', area: 'nexo', title: 'From one card to the next', text: 'Next, at the end of a card, opens the one after it in your queue. Back still goes to Today.', href: '#/', top: true },
  { at: '2026-12-24T22:14', area: 'nexo', title: 'Search finds your notes and reports', text: 'Also Shelf links and what is left on Kaji lists, by the words inside them.', href: '#/search' },
  { at: '2026-12-24T21:48', area: 'kaji', title: 'Moving a chore keeps both of your changes', text: 'A move shows on the other phone in about a second. Without signal it waits on your phone and is sent later.', href: '#/kaji/chores' },
  { at: '2026-12-24T21:33', area: 'fude', title: 'Earlier versions of a report', text: 'Fude keeps them by itself while you write. Earlier versions, in the report, shows what changed and puts one back.', href: '#/homework', top: true },
  { at: '2026-12-24T21:14', area: 'android', title: 'An alarm that rings on silent', text: 'It rings before a web step runs out, until you open it or press Stop.' },
  { at: '2026-12-24T20:46', area: 'study', title: 'Course on your project', text: 'Short lessons, then questions that come back when you are about to forget.', href: '#/course', top: true },
  { at: '2026-12-24T20:21', area: 'study', title: 'Guitar joins Nexo', text: 'Skills due and your streak show in Browse and Study, and the app has a way back to Nexo.', href: withFromNexo(`${ECO_APPS.guitar.base}#/practise.auto`) },
  { at: '2026-12-24T19:59', area: 'nexo', title: 'Shelf with a search box', text: 'Resources, finished cards and closed relays in three plain lists.', href: '#/shelf' },
  { at: '2026-12-24T19:56', area: 'web', title: 'One step at a time', text: 'When Nexo needs you on a page it shows one step and puts a ring on the button to press.', href: '#/web' },
  { at: '2026-12-24T19:50', area: 'web', title: 'The Web tab feels like a phone browser', text: 'Pages follow your finger, a long press opens a menu, the back gesture works and addresses are suggested.', href: '#/web', top: true },
  { at: '2026-12-24T19:50', area: 'web', title: 'Save a password after signing in', text: 'The app offers to keep it in Google Password Manager. Nexo never sees it.', href: '#/web' },
  { at: '2026-12-24T16:54', area: 'android', title: 'Nexo controls for Android', text: 'The chore timer in the notification bar and as a widget, what is next, and quick notes.' },
  { at: '2026-12-24T16:47', area: 'nexo', title: 'Mark a trip as ready', text: 'It then sits under In progress on Today.', href: '#/' },
  { at: '2026-12-24T15:51', area: 'fude', title: 'Fude opens on the nearest report', text: 'Each report shows its stage and the time left.', href: '#/homework' },
  { at: '2026-12-24T15:46', area: 'nexo', title: 'A real layout on the computer', text: 'The list and the open card side by side. Press ? for the keys.', href: '#/', top: true },
  { at: '2026-12-24T15:25', area: 'web', title: 'A new tab shows your sites', text: 'The sites you use and the last pages you opened.', href: '#/web' },
  { at: '2026-12-24T14:33', area: 'fude', title: 'Talk', text: 'The whole report on one page, with one box to dictate into or ask for a change.', href: '#/homework', top: true },
  { at: '2026-12-24T10:17', area: 'nexo', title: 'A living background', text: 'Sky, clouds and hills follow the hour and the season, and answer your touch.', href: '#/' },
  { at: '2026-12-24T10:03', area: 'nexo', title: 'Voice notes', text: 'Hold the + button to record, or record on a card.', href: '#/', top: true },
  { at: '2026-12-24T10:04', area: 'kaji', title: 'Errands', text: 'A category of its own in Kaji.', href: '#/kaji/chores' },
  { at: '2026-12-24T09:52', area: 'nexo', title: 'The rest of the day at a glance', text: 'Rain, temperature, daylight and your timed cards on one line of Today.', href: '#/' },
  { at: '2026-12-24T09:44', area: 'nexo', title: 'Quick add understands dates', text: 'Write the day, hour, place and priority in English, Spanish or Japanese.', href: '#/' },
  { at: '2026-12-24T09:41', area: 'kaji', title: 'What is left until payday', text: 'Spending by category and month, on the Money screen.', href: '#/kaji/money' },
  { at: '2026-12-24T05:18', area: 'kaji', title: 'A forgotten timer asks first', text: 'It asks how long the chore really took before anything is logged.', href: '#/kaji' },
  { at: '2026-12-24T04:48', area: 'nexo', title: 'Upcoming is an agenda', text: 'A week strip over the days in order, with deadlines, trips, clashes and free time.', href: '#/upcoming' },
  { at: '2026-12-24T04:42', area: 'nexo', title: 'Drafts read like mail', text: 'Ready ones come first, with who they go to and what Nexo changed.', href: '#/drafts' },
  { at: '2026-12-24T04:34', area: 'kaji', title: 'One timer on both phones', text: 'A timer started on one phone runs on the other too.', href: '#/kaji' },
  { at: '2026-12-24T00:21', area: 'study', title: 'Kanjiba and JLPT on one page', text: 'Streak, reviews ahead, accuracy and weak spots.', href: '#/study' },
  { at: '2026-12-24T00:07', area: 'nexo', title: 'Swipe a card', text: 'Right marks it done, left picks another day.', href: '#/' },
  { at: '2026-12-24T00:00', area: 'nexo', title: 'One search for everything', text: 'Cards, drafts, screens and actions. On a computer it opens with Ctrl and K.', href: '#/search' },
];

export const areaOf = (id: Area) => AREAS.find((a) => a.id === id)!;
export const areasUsed = (all: readonly NewThing[]) => AREAS.filter((a) => all.some((x) => x.area === a.id));
/** Newest first, whatever the order they were written in. */
export const newestFirst = (all: readonly NewThing[]): NewThing[] => [...all].sort((a, b) => b.at.localeCompare(a.at));
/** How many went live after the last time he opened the page. */
export const unseen = (all: readonly NewThing[], seen: string): number => all.filter((x) => x.at > seen).length;

const KEY = (uid: string) => `nexo-new-seen:${uid}`;
export function lastSeen(uid: string): string { try { return window.localStorage.getItem(KEY(uid)) ?? ''; } catch { return ''; } }
export function markSeen(uid: string, all: readonly NewThing[] = WHATS_NEW): void {
  try { window.localStorage.setItem(KEY(uid), newestFirst(all)[0]?.at ?? ''); } catch { /* storage blocked */ }
}
