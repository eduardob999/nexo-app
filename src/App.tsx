import { CardsComing, notRead } from './CardsComing';
import { WebAsk } from './WebAsk';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentType, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import type { NewCard } from './addmodel';
import type { WakeDoc } from './alarm';
import type { SleepRec } from './sleepmodel';
import { warmDrive } from './drive';
import { AddButtons } from './AddButtons';
import { titleOf } from './title';
import { queueFiles } from './pending';
import { PendingUploads } from './PendingUploads';
import { completeRedirectSignIn, describeAuthError, signInWithGoogle, watchAuthState } from './auth';
import { mergeDrafts } from './draftview';
import { SyncLine, syncStore } from './SyncLine';
import { keepSame, steady, useMinute } from './steady';
import { callNexoInCard, watchCardCalls, countScreen, newCardId, reopenCard, watchCard, joinCards, clearDoneCards, deleteCard, deleteMemo, removeItem, addCard, cyclePriority, setTag, setIncoming, addItem, tickBring, tickItem, selectTrip, addEntry, addMemo, addResource, archiveResource, answerDraft, attachToDraft, detachFromDraft, answerRelay, closeRelay, quietCard, editDraft, reviseDraft, requestDraftEdits, watchDraftEdits, clearDraftEdits, callNexo, cardContext, discardDraft, markCopied, markDone, markReady, discardCard, pendingDraftsOf, cardClosedBySend, moveCard, markSent, requestMailCheck, requestSend, setRecipients, setSleep, answerWake, recordWake, watchWake, watchSleep, goToBed, undoBed, imUp, rateSleep, editSleep, addNight, writeSleepPlan, watchDrafts, watchSentDrafts, watchSentOf, watchRest, markRestDay, undoRestDay, rateRest, watchEntries, watchFiles, watchNexo, watchClosedRelays, watchDoneCards, watchRecentDoneCards, watchAnswered, watchChat, sendChat, watchMemos, watchOpenCards, watchRelays, watchAnsweredRelays, watchResources, watchSync, watchTodayInfo } from './cards';
import { dayStart, doneCutoff } from './shelf';
import { refreshPush } from './push';
import type { RestRec } from './restmodel';
import { isFirebaseConfigured, reconnect } from './firebase';
import { retryDelay } from './idle';
import { nexoSection } from './nexo';
import { nextInQueue } from './nextcard';
import { FIND_EVENT, onShelf as fromShelf, openFind } from './find/FindButton';
import { goTo, reveal, revealId } from './find/reveal';
import { goBack, screenKey, swapTo } from './nav';
import { isList, listHref, useWide, type ListName } from './desk/wide';
import { MoveScreen } from './ui/Move';
import { noteRecent } from './recent';
import { whenText } from './later';
import { useRole } from './role';
import { applySettings, loadSettings, saveSettings, type Settings } from './settings';
import { TabBar } from './TabBar';
import { bandOf, onTodayBoard, sortQueue } from './urgency';
import { isTrip } from './trips';
import type { ChatMsg } from './chatlogic';
import { ToastHost } from './Toast';
import { Sky } from './sky/Sky';
import { useSky } from './sky/useSky';
import { UpdateBar } from './UpdateBar';
import { FirstTime, NoCard, SignIn } from './Welcome';
import { reloadToNewest } from './pwa/registerServiceWorker';
import { flash } from './toast';
import { useBedtime } from './sky/useBedtime';
import { stillMoved, tomorrowDue } from './overdue';
import { queueSend } from './quicksend';
import { retagged } from './cardmeta';
import { uploadFailText } from './addfiles';
import { Confirm, doneDecision, joinBlock } from './ui/Confirm';
import { isQuiet, seenAction } from './quiet';
import { markSeen } from './seen';
import { isShareLoad, takeShared, type Shared } from './share';
import './eco/hub.css';   // Today's, here because a file loaded later waits for its own styles before it runs
import type { Asked } from './news';
import type { Build, Card, CardCall, CardFile, Draft, Entry, Memo, NexoStatus, Relay, Resource, TodayInfo } from './types';
import { useRoute, type Route } from './useHash';
import { VOICE_EVENT, voiceOpen as voiceFlag } from './voice/flag';
import type { VoiceNote, VoiceTarget } from './voice/core';
import type { Take } from './voice/recorder';
import type { VoiceSet } from './voice/store';
import { takeAddFlag } from './eco/launch';
import { closeQuick, holdOpen, isQuick } from './quick';
import { badgeCount, showBadge } from './badge';

/**
 * Screens that are not Today, a card or the tab bar load on first use, so the first paint of Today carries less code.
 * The service worker precaches every chunk, so this works offline. A chunk that fails to load (an old page asking for a
 * file a newer deploy removed) reloads the page once, which picks up the new build.
 */
async function fetched<T>(load: () => Promise<T>): Promise<T> {
  try {
    const C = await load();
    try { sessionStorage.removeItem('nexo:chunk-reload'); } catch { /* ignore */ }
    return C;
  } catch (e) {
    let tried = true;
    try { tried = sessionStorage.getItem('nexo:chunk-reload') === '1'; sessionStorage.setItem('nexo:chunk-reload', '1'); } catch { /* ignore */ }
    if (tried || !navigator.onLine) throw e;
    void reloadToNewest();
    return new Promise<never>(() => {});   // the page is on its way out, so no crash screen in between
  }
}
function lazyScreen<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  return lazy(async () => ({ default: await fetched(load) }));
}
/** Loaded while Today is idle (below), so a tap on + does not wait for it. */
const loadAddSheet = () => import('./AddSheet').then((m) => m.AddSheet);
const AddSheet = lazyScreen(loadAddSheet);
const Desk = lazyScreen(() => import('./desk/Desk').then((m) => m.Desk));
const BuildLine = lazyScreen(() => import('./Builds').then((m) => m.BuildLine));
const DeskEmpty = lazyScreen(() => import('./desk/Desk').then((m) => m.DeskEmpty));
const VoiceSheet = lazyScreen(() => import('./voice/VoiceSheet').then((m) => m.VoiceSheet));
const VoiceTray = lazyScreen(() => import('./voice/VoiceTray').then((m) => m.VoiceTray));
const VoiceEdit = lazyScreen(() => import('./voice/VoiceEdit').then((m) => m.VoiceEdit));
const FudeModule = lazyScreen(() => import('./modules/fude').then((m) => m.FudeModule));
const FudeCardWidget = lazyScreen(() => import('./modules/fude/CardWidget').then((m) => m.FudeCardWidget));
const Practice = lazyScreen(() => import('./eco/Practice').then((m) => m.Practice));
const CourseModule = lazyScreen(() => import('./modules/course').then((m) => m.CourseModule));
const KajiModule = lazyScreen(() => import('./modules/kaji').then((m) => m.KajiModule));
const GuestApp = lazyScreen(() => import('./modules/kaji/GuestApp').then((m) => m.GuestApp));
const SleepScreen = lazyScreen(() => import('./SleepScreen').then((m) => m.SleepScreen));
const StudyPage = lazyScreen(() => import('./eco/StudyPage').then((m) => m.StudyPage));
const Browse = lazyScreen(() => import('./Browse').then((m) => m.Browse));
const SettingsScreen = lazyScreen(() => import('./SettingsScreen').then((m) => m.SettingsScreen));
const Drafts = lazyScreen(() => import('./Drafts').then((m) => m.Drafts));
const Chat = lazyScreen(() => import('./Chat').then((m) => m.Chat));
const WebTab = lazyScreen(() => import('./Web').then((m) => m.WebTab));
const Notes = lazyScreen(() => import('./Notes').then((m) => m.Notes));
const WhatsNew = lazyScreen(() => import('./WhatsNew').then((m) => m.WhatsNew));
const Shelf = lazyScreen(() => import('./Shelf').then((m) => m.Shelf));
const ShareSheet = lazyScreen(() => import('./ShareSheet').then((m) => m.ShareSheet));
const LaterSheet = lazyScreen(() => import('./LaterSheet').then((m) => m.LaterSheet));
const loadUpcoming = () => import('./Upcoming').then((m) => m.Upcoming);
const Upcoming = lazyScreen(loadUpcoming);
const Plans = lazyScreen(() => import('./plans/Plans').then((m) => m.Plans));
const PlanLine = lazyScreen(() => import('./plans/PlanLine').then((m) => m.PlanLine));
const loadFind = () => import('./find/FindSheet').then((m) => m.FindSheet);
const FindSheet = lazyScreen(loadFind);
const openForCard = (...a: Parameters<typeof import('./modules/fude/api').openForCard>) => import('./modules/fude/api').then((m) => m.openForCard(...a));

/**
 * A screen in a file of its own that is asked for before it is needed, and drawn directly once it is here. Not with lazy():
 * that shows its fallback for a frame even when the file has arrived, and holds the screen back up to 0.3 s after a fallback.
 */
function early<P extends object>(get: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | null = null;
  const load = () => get().then((C) => { ready = C; return C; });
  function Early(props: P) {
    const [Screen, setScreen] = useState<ComponentType<P> | null>(() => ready);
    useEffect(() => {
      if (Screen) return undefined;
      let on = true;
      void fetched(load).then((C) => { if (on) setScreen(() => C); }, (e: unknown) => { if (on) setScreen(() => { throw e; }); });
      return () => { on = false; };
    }, [Screen]);
    return Screen ? <Screen {...props} /> : <main className="screen" aria-busy="true" />;
  }
  return { load, Early };
}
type ThreadScreen = typeof import('./Thread').Thread;
const { load: loadThread, Early: CardScreen } = early(() => import('./Thread').then((m) => m.Thread));
const { load: loadToday, Early: TodayScreen } = early(() => import('./Today').then((m) => m.Today));
/** Drawn again when a card, the minute or something else it shows changes, and not when a sheet opens over it. */
const Today = steady(TodayScreen);
// The first screen is fetched while the account and the saved cards are read, so it is here before they are.
if (window.location.hash.startsWith('#/card/')) void loadThread().catch(() => {});
else if (/^(#\/?(nexo)?)?$/.test(window.location.hash)) void loadToday().catch(() => {});

/** The lists that are read with the cards. Before anything is read they would each say there is nothing. */
const COMING: Partial<Record<Route['name'], [title: string, what: string]>> = {
  upcoming: ['Upcoming', 'cards'], drafts: ['Drafts', 'drafts'], shelf: ['Shelf', 'saved things'], sleep: ['Sleep', 'nights'],
};

function Loading() {
  return <main className="screen center" aria-busy="true"><p className="notice">Loading</p></main>;
}

/** A card that is not among the open ones: read it directly, so a finished card's thread opens and can be reopened. */
function ClosedThread({ build, uid, id, drafts, fromCache, onBack = goBack }: { build?: Build | undefined; onBack?: () => void; uid: string; id: string; drafts: Draft[]; fromCache: boolean }) {
  const [card, setCard] = useState<Card | null | undefined>(undefined);
  useEffect(() => { setCard(undefined); return watchCard(uid, id, setCard); }, [uid, id]);
  if (card) return <ThreadView build={build} key={card.id} uid={uid} card={card} drafts={drafts} onBack={onBack} />;
  return <NoCard waiting={card === undefined} fromCache={fromCache} />;
}

function ThreadView({ build, next, uid, card: real, board, drafts, onDone, onMove, onVoice, onBack = goBack }: { build?: Build | undefined; next?: ComponentProps<ThreadScreen>['next']; onBack?: () => void; uid: string; card: Card; board?: Card[]; drafts: Draft[]; onDone?: (c: Card) => void; onMove?: (c: Card) => void; onVoice?: () => void }) {
  /** A new tag shows at once and is written a few seconds later, so Undo brings back everything it changes: the question too. */
  const [tag, setNewTag] = useState('');
  const card = tag ? retagged(real, tag) : real;
  const waiting = useRef<() => boolean>(() => false);
  const onTag = (t: string) => {
    waiting.current();                             // a second change within those seconds takes the place of the first
    setNewTag(t);
    const cancel = queueSend(() => { void setTag(uid, real, t); setNewTag(''); });
    waiting.current = cancel;
    flash(`Tag changed to ${t}`, 'ok', { label: 'Undo', run: () => { if (cancel()) { setNewTag(''); flash('Tag back as it was'); } else flash('Already saved. Change it again on the card.', 'warn'); } });
  };
  const [entries, setEntries] = useState<Entry[]>([]);
  useEffect(() => watchEntries(uid, card.id, setEntries, (e) => console.warn('[entries]', e)), [uid, card.id]);
  const [pics, setPics] = useState<CardFile[]>([]);
  useEffect(() => watchFiles(uid, card.id, setPics, (e) => console.warn('[files]', e)), [uid, card.id]);
  const [sent, setSent] = useState<Draft[]>([]);
  useEffect(() => watchSentOf(uid, card.id, setSent), [uid, card.id]);
  const [calls, setCalls] = useState<CardCall[]>([]);
  useEffect(() => watchCardCalls(uid, card.id, setCalls, (e) => console.warn('[cardcalls]', e)), [uid, card.id]);
  // Whatever way a card was opened, the search offers it again under Recent.
  useEffect(() => { noteRecent(uid, { key: `card:${card.id}`, title: card.title ?? card.id, href: `#/card/${encodeURIComponent(card.id)}` }); }, [uid, card.id, card.title]);
  return (
    <CardScreen next={next} card={card} board={board} entries={entries} pics={pics} drafts={mergeDrafts(drafts, sent)} now={new Date()} calls={calls}
      waiting={<WebAsk uid={uid} cardId={card.id} />} widget={<><Suspense fallback={null}>{build ? <BuildLine build={build} now={new Date()} /> : null}<PlanLine uid={uid} card={card} /></Suspense>{(card.type ?? '').toUpperCase() === 'ASSIGNMENT' ? <Suspense fallback={null}><FudeCardWidget uid={uid} card={{ ...card, entries, files: pics.length ? pics : card.files }} /></Suspense> : null}</>}
      onBack={onBack}
      onReply={(t) => { void addEntry(uid, card, t); flash('Reply sent to Nexo'); }}
      onCallNexo={(t, reopen) => { void callNexoInCard(uid, card, t, reopen).catch(() => flash('Could not reach Nexo. Try again.', 'warn')); }}
      onTag={onTag} onPriority={() => { void cyclePriority(uid, card); }} onIncoming={(v) => { void setIncoming(uid, card, v); }} onBring={(i, g) => { void tickBring(uid, card, i, g); }} onTripSelect={(side, id) => { void selectTrip(uid, card, side, id); }} onItem={(id, d) => { void tickItem(uid, card, id, d); }} onAddItem={(t) => { void addItem(uid, card, t); }} onRemoveItem={(id) => { void removeItem(uid, card, id); }}
      onReopen={() => { void reopenCard(uid, card.id); flash('Reopened'); }}
      {...(onDone ? { onDone: () => onDone(card) } : {})} {...(onMove ? { onMove: () => onMove(card) } : {})} {...(onVoice ? { onVoice } : {})}
      onDelete={() => { void deleteCard(uid, card.id); window.location.hash = '#/'; flash('Card deleted'); }}
      onAttach={async (files) => { const r = await queueFiles(uid, files, { target: { cardId: card.id }, announce: { id: card.id, ...(card.for ? { for: card.for } : {}), ...(card.status ? { status: card.status } : {}), ...(card.type ? { type: card.type } : {}) } }); flash(r.waiting > 0 ? 'Saved on this phone, sending' : 'Attached'); return []; }} />
  );
}

/** Upload the files chosen in the Add sheet onto the card just made. Not after the server has it: with no connection that never comes, and the photo has to be kept on the phone at once. */
async function uploadNewCardFiles(uid: string, cardId: string, files: File[]): Promise<void> {
  if (files.length === 0) return;
  try {
    const r = await queueFiles(uid, files, { target: { cardId } });
    flash(r.waiting > 0 ? 'Card added, photo saved and sending' : files.length > 1 ? 'Card added with photos' : 'Card added with photo');
  } catch (e) { flash(uploadFailText(e), 'warn'); }
}

function OwnerApp() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [cards, setCards] = useState<Card[]>([]);
  const latest = useRef(cards);
  latest.current = cards;
  const [fromCache, setFromCache] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  /** Voice notes (src/voice/). The tray is asked for only while a note is under way. */
  const [speaking, setSpeaking] = useState<VoiceTarget | 'card' | null>(null);
  const [voiceOn, setVoiceOn] = useState(voiceFlag);
  const [fixing, setFixing] = useState<VoiceNote | null>(null);
  const voiceEmpty = useCallback(() => setVoiceOn(false), []);
  useEffect(() => { const on = () => setVoiceOn(voiceFlag()); window.addEventListener(VOICE_EVENT, on); return () => window.removeEventListener(VOICE_EVENT, on); }, []);
  /** The one search (src/find/). `addText` is what was typed there when he chose to make a card of it. */
  const [finding, setFinding] = useState<false | 'all' | 'shelf'>(false);
  const queue = useRef<string[]>([]);
  const [addText, setAddText] = useState('');
  /** The day in Upcoming the Add sheet was opened on. */
  const [addDay, setAddDay] = useState<string>();
  /** The card whose new day is being chosen. */
  const [moving, setMoving] = useState<Card | null>(null);
  const [confirmDone, setConfirmDone] = useState<{ card: Card; discarding: string[]; claim: string; body: string } | null>(null);
  /** What another app shared in; the picker shows while it is set. `addingShared` is the same thing on its way into a new card. */
  const [shared, setShared] = useState<Shared | null>(null);
  const [addingShared, setAddingShared] = useState<Shared | null>(null);
  const [shareBusy, setShareBusy] = useState('');
  /** Those that still need him; `sent` is empty until Drafts or the search asks for them. */
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [sent, setSent] = useState<Draft[]>([]);
  const [olderSent, setOlderSent] = useState(false);
  const [nexo, setNexo] = useState<NexoStatus | null | undefined>(undefined);
  const [relays, setRelays] = useState<Relay[]>([]);
  const [answeredRelays, setAnsweredRelays] = useState<Relay[]>([]);
  const [info, setInfo] = useState<TodayInfo | null>(null);
  const [wake, setWake] = useState<WakeDoc | null>(null);
  const [sleep, setSleepRecs] = useState<SleepRec[]>([]);
  const [rest, setRest] = useState<RestRec[]>([]);
  const [doneCards, setDoneCards] = useState<Card[]>([]);
  const [showOlderDone, setShowOlderDone] = useState(false);
  const [closedRelays, setClosedRelays] = useState<Relay[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [memos, setMemos] = useState<Memo[]>([]);
  const [sync] = useState(syncStore);
  /** His cards finished today, and his requests Nexo answered lately: kept here, so going back to Today draws it once. */
  const [finished, setFinished] = useState<Card[]>([]);
  const [answered, setAnswered] = useState<Asked[]>([]);
  const minute = useMinute();
  const route = useRoute();
  const wide = useWide();
  const lastList = useRef<ListName>('today');
  if (isList(route.name)) lastList.current = route.name;
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  /** At a computer, if he chose so: the list a card opened from stays beside it. */
  const two = wide && settings.desk === 'two';
  const [prefersDark, setPrefersDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return undefined;
    const on = () => setPrefersDark(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const isDark = settings.theme === 'dark' || (settings.theme === 'auto' && prefersDark);
  const sky = useSky(cards, useBedtime(sleep, cards, wake, settings.sky !== 'off'), settings.sky !== 'off');
  const changeSettings = (next: Settings) => { setSettings(next); saveSettings(next); applySettings(next); };

  useEffect(() => {
    applySettings(settings);
    if (!window.location.hash && settings.start === 'upcoming') window.location.hash = '#/upcoming';
    // Run once at launch: later changes to the setting must not move him off the screen he is on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void completeRedirectSignIn();
    return watchAuthState(setUser);
  }, []);

  useEffect(() => {
    if (!user) return;
    // The "New card" home-screen shortcut (manifest) opens the Add sheet once.
    const { add, voice, say, url } = takeAddFlag(window.location);
    if (!add && !voice) return;
    window.history.replaceState(null, '', url);
    if (voice) setSpeaking('card'); else { if (say) setAddText(say); setAdding(true); }
  }, [user]);

  useEffect(() => {
    if (!user || !isShareLoad(window.location.search)) return;
    // Taken once: the stash is emptied on reading and the address loses ?share=1, so a reload does not offer it again.
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    void takeShared().then((s) => { if (s && (s.files.length > 0 || s.text)) setShared(s); else flash('Nothing to share arrived', 'warn'); }, () => flash('Could not read what was shared', 'warn'));
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    (window as unknown as { __nexoDiag?: string }).__nexoDiag = `${document.querySelector<HTMLMetaElement>('meta[name="nexo-version"]')?.content || '?'} uid …${user.uid.slice(-4)}`;
    return watchOpenCards(user.uid, (c, cache) => { setCards((old) => keepSame(old, c)); setFromCache(cache); }, (e) => { (window as unknown as { __nexoDiag?: string }).__nexoDiag += ` ${e.message}`; setError(e.message); });
  }, [user]);

  // The installed icon shows how many cards need him today (research 2026-12-17: badge the due count).
  const badge = user && !fromCache ? badgeCount(cards, new Date()) : null;
  useEffect(() => { if (badge !== null) showBadge(badge); }, [badge]);

  useEffect(() => {
    if (!user) return undefined;
    return watchDrafts(user.uid, (d) => setDrafts((old) => keepSame(old, d)), (e) => setError(e.message));
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    return watchRelays(user.uid, setRelays, (e) => setError(e.message));
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    return watchAnsweredRelays(user.uid, setAnsweredRelays, (e) => console.warn('[relays]', e));
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    return watchTodayInfo(user.uid, setInfo);
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    return watchWake(user.uid, setWake);
  }, [user]);
  useEffect(() => {
    if (user) void refreshPush(user.uid).catch((e) => console.warn('[push]', e));
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    return watchSleep(user.uid, setSleepRecs, (e) => console.warn('[sleep]', e));
  }, [user]);
  // Her sleep tab starts from his times, so his last nights go to the household as they are recorded.
  useEffect(() => {
    if (!user || !sleep.length) return;
    void import('./modules/kaji/mirrorsleep').then((m) => m.mirrorRecent(user.uid, sleep)).catch((e: unknown) => console.warn('[sleep share]', e));
  }, [user, sleep]);

  useEffect(() => {
    if (!user) return undefined;
    return watchRest(user.uid, setRest, (e) => console.warn('[rest]', e));
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    const cacheRef = { cache: true, since: Date.now() };
    const stop = watchSync(user.uid, (ms, cache, box) => {
      if (cache !== cacheRef.cache) cacheRef.since = Date.now();
      cacheRef.cache = cache;
      sync.set({ at: ms, outbox: box ?? null, cache, since: cacheRef.since });
    });
    const stopNexo = watchNexo(user.uid, setNexo);
    // Coming back to the app, or the network returning, can leave the live listener on the saved copy.
    // If the server has not answered within a few seconds, reopen the connection instead of waiting for a reload.
    let kick: number | undefined;
    const wake = () => {
      if (document.visibilityState === 'hidden') return;
      cacheRef.cache = true;
      cacheRef.since = Date.now();
      sync.set({ cache: true, since: cacheRef.since });
      window.clearTimeout(kick);
      // Keep trying while on screen, so a window left open cannot stay stale; each wait is longer than the last.
      let tries = 0;
      let askedAt = 0;   // kept apart from cacheRef.since, which says how long the screen has been on saved data
      const retry = () => {
        if (document.visibilityState === 'hidden') return;
        // an answer from the server resets the pace for the next time the connection drops
        if (cacheRef.cache && Date.now() - Math.max(cacheRef.since, askedAt) >= retryDelay(tries)) { tries += 1; askedAt = Date.now(); void reconnect().catch(() => {}); }
        else if (!cacheRef.cache) tries = 0;
        kick = window.setTimeout(retry, 5_000);
      };
      kick = window.setTimeout(retry, 5_000);
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('nexo:resume', wake);
    wake();
    return () => { stop(); stopNexo(); window.clearTimeout(kick); document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); window.removeEventListener('nexo:resume', wake); };
  }, [user, sync]);

  // What he has opened counts as seen on his other devices too. The quick chat shows no cards, so it does not ask.
  useEffect(() => {
    if (!user || isQuick(window.location.search)) return undefined;
    let stop = () => {};
    let gone = false;
    void import('./seensync').then((m) => { if (!gone) stop = m.syncSeen(user.uid); }).catch(() => {});
    return () => { gone = true; stop(); };
  }, [user]);

  // Which screens he opens, for the weekly report. An offline write is queued by Firestore.
  useEffect(() => {
    if (!user || route.name === 'search') return;   // the search counts itself when it opens
    void countScreen(user.uid, route.name).catch((e: unknown) => console.warn('[usage]', e));
  }, [user, route.name]);

  const onChat = route.name === 'chat';
  const [chat, setChat] = useState<ChatMsg[]>([]);
  useEffect(() => {
    if (!user || !onChat) return undefined;
    return watchChat(user.uid, setChat, (e) => console.warn('[chat]', e));
  }, [user, onChat]);

  const onNotes = route.name === 'notes';
  useEffect(() => {
    if (!user || !onNotes) return undefined;
    return watchMemos(user.uid, setMemos, (e) => console.warn('[notes]', e));
  }, [user, onNotes]);

  const onShelf = route.name === 'shelf';
  useEffect(() => {
    if (!user || !onShelf) return undefined;
    const warn = (e: Error) => console.warn('[shelf]', e);
    // The last month by default; "Show older" asks for everything, once, and only when he taps it.
    const stops = [showOlderDone ? watchDoneCards(user.uid, setDoneCards, warn) : watchRecentDoneCards(user.uid, doneCutoff(new Date(), 30), setDoneCards, warn), watchClosedRelays(user.uid, setClosedRelays, warn), watchResources(user.uid, setResources, warn)];
    return () => stops.forEach((s) => s());
  }, [user, onShelf, showOlderDone]);

  // A tapped notification, when the service worker could not move this window itself.
  useEffect(() => {
    const on = (e: MessageEvent) => { const d = e.data as { type?: string; hash?: string } | null; if (d?.type === 'OPEN' && d.hash?.startsWith('#/')) window.location.hash = d.hash; };
    navigator.serviceWorker?.addEventListener('message', on);
    return () => navigator.serviceWorker?.removeEventListener('message', on);
  }, []);

  // Search: "/" or Ctrl+K on a keyboard, the button in a screen's header, or the old #/search address.
  const signedIn = !!user;
  useEffect(() => {
    if (!signedIn) return undefined;
    const open = (e?: Event) => { if (!document.querySelector('dialog[open]')) setFinding(e && fromShelf(e) ? 'shelf' : 'all'); };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t?.closest?.('input, textarea, select, [contenteditable]');
      if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey)) { e.preventDefault(); open(); }
    };
    window.addEventListener(FIND_EVENT, open);
    window.addEventListener('keydown', onKey);
    // Fetched once the first screen is up, so the first press opens it at once.
    // Before the others: a card is what he opens most.
    void loadThread().catch(() => {});
    void loadToday().catch(() => {});
    const warm = window.setTimeout(() => { void loadAddSheet().catch(() => {}); void loadFind().catch(() => {}); void loadUpcoming().catch(() => {}); }, 4000);
    return () => { window.removeEventListener(FIND_EVENT, open); window.removeEventListener('keydown', onKey); window.clearTimeout(warm); };
  }, [signedIn]);
  useEffect(() => {
    if (!signedIn || route.name !== 'search') return;
    window.location.replace('#/');
    openFind();
  }, [signedIn, route.name]);
  const uid = user?.uid;
  useEffect(() => {
    if (uid && finding) void countScreen(uid, 'search').catch((e: unknown) => console.warn('[usage]', e));
  }, [uid, finding]);
  // An address that names one draft, or one part of Browse, scrolls to it.
  useEffect(() => {
    const id = revealId(window.location.hash);
    return id ? reveal(id) : undefined;
  }, [route]);

  /** What the search can use without a read: it is here already. */
  const heldDone = useMemo(() => [...doneCards, ...finished], [doneCards, finished]);
  const heldSaved = useMemo(() => ({ memos, resources, threads: closedRelays }), [memos, resources, closedRelays]);

  // From the first time Drafts or the search is opened, then for as long as the app is open.
  const sentOnce = useRef(false);
  if (route.name === 'drafts' || finding) sentOnce.current = true;
  const readSent = sentOnce.current;
  useEffect(() => {
    if (!user || !readSent) return undefined;
    return watchSentDrafts(user.uid, olderSent, (d) => setSent((old) => keepSame(old, d)), (e) => console.warn('[drafts]', e));
  }, [user, readSent, olderSent]);
  const allDrafts = useMemo(() => mergeDrafts(drafts, sent), [drafts, sent]);

  const withDraft = useMemo(() => new Set(drafts.map((d) => d.linkedNote ?? '')), [drafts]);
  // Today's clock: a new time with every change of what it shows and with every minute, and otherwise the same one.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todayNow = useMemo(() => new Date(), [minute, route, cards, fromCache, drafts, nexo, info, wake, sleep, rest, relays, answeredRelays, finished, answered]);
  const day = todayNow.toDateString();
  // From the first time Today is shown, then for as long as the app is open.
  const shownOnce = useRef(false);
  if (route.name === 'today' || (two && route.name === 'card' && lastList.current === 'today')) shownOnce.current = true;
  const lists = shownOnce.current;
  useEffect(() => {
    if (!user || !lists) return undefined;
    const stops = [watchRecentDoneCards(user.uid, dayStart(new Date()), (c) => setFinished((old) => keepSame(old, c)), (e) => console.warn('[done today]', e)),
      watchAnswered(user.uid, (c) => setAnswered((old) => keepSame(old, c)), (e) => console.warn('[news]', e))];
    return () => stops.forEach((s) => s());
  }, [user, day, lists]);

  // No effect closes a Ready card when its time passes any more: that took a trip card off his board at departure
  // (nmxvituy9jtc, 2026-12-20). A Ready card stays until he marks it done himself. For the same reason, marking a draft
  // sent (onSent below) no longer closes the card it answers when that card is Ready or a trip.

  if (!isFirebaseConfigured) return <main className="screen center"><p className="notice">Firebase is not configured. Fill in .env.local.</p></main>;
  if (user === undefined) return <main className="screen center"><p className="notice">Loading</p></main>;
  if (user === null) {
    return <SignIn error={error} onSignIn={() => { signInWithGoogle().catch((e: unknown) => setError(describeAuthError(e))); }} />;
  }
  const done = (c: Card) => {
    const decision = doneDecision(c, pendingDraftsOf(c.id, drafts), drafts);
    // A card with an unsent draft asks first (N4); the draft is discarded only by an explicit tap on Close and discard.
    if (decision.confirm) { setConfirmDone({ card: c, discarding: decision.discarding, ...decision.confirm }); return; }
    finishDone(c, []);
  };
  const finishDone = (c: Card, discarding: string[]) => {
    void markDone(user.uid, c.id, discarding);
    // Undo is offered only when Done is fully reversible: reopening does not bring back drafts it discarded.
    if (discarding.length) flash('Marked done, its unsent drafts discarded');
    else flash('Marked done', 'ok', { label: 'Undo', run: () => { void reopenCard(user.uid, c.id); flash('Reopened'); } });
  };
  // A short press on a card's ring: seen. Holding it is done (nmye3tqe7oxa).
  const seenPress = (c: Card) => {
    const now = new Date();
    const act = seenAction(c, cards, pendingDraftsOf(c.id, drafts).length, now);
    markSeen(c.id);
    if (act === 'close') { void markDone(user.uid, c.id); flash('Seen and closed', 'ok', { label: 'Undo', run: () => { void reopenCard(user.uid, c.id); flash('Reopened'); } }); return; }
    if (act === 'read') { flash('Marked read. Hold the mark when it is done'); return; }
    if (isQuiet(c, now)) { flash('Already seen. Hold the mark for done'); return; }
    void quietCard(user.uid, c, true);
    flash('Seen. Hold the mark for done', 'ok', { label: 'Undo', run: () => { void quietCard(user.uid, c, false); } });
  };
  // Later, from the row, a swipe or the card itself: choose the day first. Undo puts the old date back; a card that had none has no date to go back to.
  const putBack = (moved: { card: Card; to: string }[]) => {
    const back = stillMoved(moved, latest.current);
    back.forEach((c) => { void moveCard(user.uid, c, c.due as string); });
    if (back.length === moved.length) flash('Moved back'); else flash(back.length ? 'Moved back, except what has been moved again since' : 'Moved again since, so it stays where it is', 'warn');
  };
  const move = (c: Card, due: string) => {
    void moveCard(user.uid, c, due);
    flash(`Moved to ${whenText(due)}`, 'ok', c.due ? { label: 'Undo', run: () => putBack([{ card: c, to: due }]) } : undefined);
  };
  const tomorrow = (cs: Card[]) => {
    const now = new Date();
    const moved = cs.map((card) => ({ card, to: tomorrowDue(card, now) }));
    moved.forEach((m) => { void moveCard(user.uid, m.card, m.to); });
    flash(cs.length > 1 ? `${cs.length} cards moved to tomorrow` : 'Moved to tomorrow', 'ok', { label: 'Undo', run: () => putBack(moved) });
  };
  // A suggested reply tapped from the list goes through addEntry, the same path as a reply typed in the card, after a
  // short wait so Undo can still take it back (quicksend.ts).
  const quickReply = (c: Card, t: string) => {
    const cancel = queueSend(() => { void addEntry(user.uid, c, t).then(() => flash('Reply sent to Nexo')); });
    flash(`Sending: ${t.length > 60 ? `${t.slice(0, 57)}...` : t}`, 'ok', { label: 'Undo', run: () => { if (cancel()) flash('Not sent'); else flash('Already sent; reply on the card to correct it', 'warn'); } });
  };
  const ready = (c: Card) => {
    void markReady(user.uid, c.id, c.ready ? null : { at: new Date().toISOString() });
    flash(c.ready ? 'Back in its place' : 'In progress');
  };
  const discard = (c: Card, reason: string) => {
    void discardCard(user.uid, c.id, reason, pendingDraftsOf(c.id, drafts));
    flash(`Discarded: ${reason}`);
  };
  const card = route.name === 'card' ? cards.find((c) => c.id === route.id) : undefined;
  document.title = titleOf(route, card?.title);

  const barTab = ['nexo', 'search', 'shelf', 'settings', 'new', 'plans', 'notes', 'sleep', 'homework', 'study', 'practice', 'course'].includes(route.name) ? 'browse' : route.name;
  const todayCount = cards.filter((c) => c.for === 'you' && ['alarm', 'incoming', 'urgent', 'overdue'].includes(bandOf(c, new Date()))).length + relays.length;
  const draftCount = drafts.length;
  const tabBar = wide ? null : (
    <TabBar todayCount={todayCount} browseCount={cards.filter((c) => c.for === 'nexo' && ['nexo', 'close'].includes(nexoSection(c, new Date()))).length + answeredRelays.length} current={barTab} draftCount={draftCount} />
  );

  const checkMail = () => { void callNexo(user.uid); void requestMailCheck(user.uid); flash('Nexo called, mail check included'); };
  const findSheet = finding ? (
    <Suspense fallback={null}>
      <FindSheet uid={user.uid} cards={cards} drafts={allDrafts} done={heldDone} live={heldSaved} shelf={finding === 'shelf'} now={new Date()} onGo={goTo} onClose={() => setFinding(false)}
        doers={{ newCard: (t) => { setAddText(t ?? ''); setAdding(true); }, callNexo: () => { void callNexo(user.uid); flash('Nexo called'); }, checkMail,
          wakeNexo: nexo?.sleepUntil && Date.parse(nexo.sleepUntil) > Date.now() ? () => { void setSleep(user.uid, null); flash('Waking Nexo'); } : undefined,
          settings, onSettings: changeSettings }} />
    </Suspense>
  ) : null;
  const saveNew = (c: NewCard, files: File[], lines: string[], callNow: boolean) => {
    const id = newCardId();
    void addCard(user.uid, c, id, lines, callNow).catch(() => flash('Card not saved', 'warn'));
    void uploadNewCardFiles(user.uid, id, files);
    if (callNow) window.location.hash = `#/card/${id}`;
  };
  const sendNote = (take: Take, target: VoiceTarget | null, set?: VoiceSet) => {
    void import('./voice/store').then((m) => m.sendVoice(user.uid, take, target, set, () => flash('The voice note was not sent', 'warn'))).catch((e: unknown) => {
      void import('./voice/store').then((m) => m.keepTake(take));
      flash(e instanceof Error ? e.message : 'The voice note was not sent', 'warn');
    });
  };
  const voiceUi = <>
    {speaking ? <Suspense fallback={null}><VoiceSheet label={speaking === 'card' ? 'Voice note' : 'Reply by voice'} onSend={(t) => sendNote(t, speaking === 'card' ? null : speaking)} onClose={() => setSpeaking(null)} /></Suspense> : null}
    {fixing ? <Suspense fallback={null}><VoiceEdit uid={user.uid} note={fixing} cards={cards} onClose={() => setFixing(null)} /></Suspense> : null}
  </>;
  const addSheet = adding ? <Suspense fallback={null}><AddSheet cards={cards} initialText={addText} day={addDay} onClose={() => { setAdding(false); setAddText(''); setAddDay(undefined); }} onAdd={saveNew} onVoice={(t, set) => sendNote(t, null, set)} /></Suspense> : null;
  // Messages, the search and the Add sheet sit beside the screen, not in it, so a change of screen does not take them away.
  const shell = (screen: ReactNode) => <><ToastHost />{voiceOn ? <Suspense fallback={null}><VoiceTray uid={user.uid} onEdit={setFixing} onEmpty={voiceEmpty} /></Suspense> : null}{screen}{addSheet}{voiceUi}{findSheet}{moving ? <Suspense fallback={null}><LaterSheet card={moving} now={new Date()} onMove={(due) => move(moving, due)} onClose={() => setMoving(null)} /></Suspense> : null}</>;

  /** At a computer every screen sits in the same frame: sidebar, the card list when there is one, and the rest. */
  const byId = (id: string, go: (c: Card) => void) => { const c = cards.find((x) => x.id === id); if (c) go(c); };
  const frame = (screen: ReactNode, list?: { name: ListName; body: ReactNode; open: string | null }) => (wide ? shell(
    <Suspense fallback={<Loading />}>
      <Desk uid={user.uid} cards={cards} memos={memos.length} counts={{ today: todayCount, drafts: draftCount }} current={list ? list.name : route.name === 'card' ? lastList.current : route.name === 'kaji' && route.id ? `kaji/${route.id}` : route.name}
        two={two} split={two && (route.name === 'notes' || (route.name === 'drafts' && !notRead(cards, fromCache)))} onNew={() => setAdding(true)} onDone={(id) => byId(id, done)} onLater={(id) => byId(id, setMoving)} onTwo={(on) => changeSettings({ ...settings, desk: on ? 'two' : 'one' })}
        {...(list ? { list: list.body, listKey: list.name, back: listHref(list.name), open: list.open } : !two && (isList(route.name) || route.name === 'card') ? { one: true, open: route.name === 'card' ? route.id : null, onClose: goBack } : {})}>{screen}</Desk>
    </Suspense>) : shell(screen));
  const confirmBox = confirmDone ? <Confirm claim={confirmDone.claim} body={confirmDone.body} keepLabel="Keep open" actLabel="Close and discard" onKeep={() => setConfirmDone(null)} onAct={() => { const x = confirmDone; setConfirmDone(null); finishDone(x.card, x.discarding); }} /> : null;
  const backToList = two ? { onBack: () => { window.location.hash = listHref(lastList.current); } } : {};
  // His queue in Today's order, as it was when he left Today: an answered card leaves it, and the one after it is still wanted.
  const live = sortQueue(cards.filter((c) => onTodayBoard(c, new Date())), new Date()).map((c) => c.id);
  if (route.name !== 'card' || queue.current.length === 0) queue.current = live;
  const after = card && !two ? cards.find((c) => c.id === nextInQueue(queue.current, card.id, live)) : undefined;
  const next = after ? { title: after.title ?? after.id, go: () => swapTo(`#/card/${encodeURIComponent(after.id)}`) } : undefined;
  const build = route.name === 'card' ? nexo?.builds?.find((b) => b.cardId === route.id) : undefined;
  const cardScreen = card ? <ThreadView build={build} next={next} key={card.id} uid={user.uid} card={card} board={cards} drafts={drafts} onDone={done} onMove={setMoving} onVoice={() => setSpeaking({ kind: 'reply', cardId: card.id, title: card.title ?? '' })} {...backToList} />
    : route.name === 'card' ? <ClosedThread build={build} uid={user.uid} id={route.id} drafts={drafts} fromCache={fromCache} {...backToList} /> : null;

  if (route.name === 'web') return frame(<><MoveScreen key="web"><Suspense fallback={<Loading />}><WebTab uid={user.uid} /></Suspense></MoveScreen>{tabBar}</>);

  if (route.name === 'chat') {
    return frame(<MoveScreen key="chat"><Suspense fallback={<Loading />}><Chat msgs={chat} waiting={<WebAsk uid={user.uid} cardId="" />} quick={isQuick(window.location.search)} onBack={isQuick(window.location.search) ? () => { void closeQuick(); } : goBack} onSend={(t, f) => { void holdOpen(sendChat(user.uid, t, f)).catch(() => flash('Message not sent', 'warn')); }} /></Suspense></MoveScreen>);
  }

  if (route.name === 'card' && !two) return frame(<><MoveScreen key={`card:${route.id}`}>{cardScreen}</MoveScreen>{card ? confirmBox : null}</>);

  const screenOf = (tab: Route['name']) => (
      <Suspense fallback={<Loading />}>
      {COMING[tab] && notRead(cards, fromCache) ? (
        <main className="screen"><header className="top"><h1>{COMING[tab][0]}</h1></header><CardsComing what={COMING[tab][1]} /></main>
      ) : tab === 'notes' ? (
        <Notes two={two} unread={notRead(cards, fromCache)} asked={route.name === 'notes' ? route : undefined} memos={memos} onKeep={(t, g) => { void addMemo(user.uid, t, g); }} onDelete={(m) => { void deleteMemo(user.uid, m.id); flash('Note deleted'); }} onCard={(t) => { setAddText(t); setAdding(true); }} />
      ) : tab === 'sleep' ? (
        <SleepScreen recs={sleep} cards={cards} now={new Date()} wake={wake} rest={rest}
          restActions={{
            onMark: (d, k) => {
              const fresh = !rest.some((r) => r.date === d);   // undoing a re-mark would delete the rating already given
              void markRestDay(user.uid, d, k);
              flash(k === 'full' ? 'Full rest day. Enjoy it.' : 'Light rest day noted', 'ok', fresh ? { label: 'Undo', run: () => { void undoRestDay(user.uid, d); flash('Rest day removed'); } } : undefined);
            },
            onUndo: (d) => { void undoRestDay(user.uid, d); flash('Rest day removed'); },
            onRate: (d, p) => { void rateRest(user.uid, d, p); flash('Rest saved'); },
          }} />
      ) : tab === 'study' ? (
        <StudyPage cards={cards} />
      ) : tab === 'practice' ? (
        <Practice dark={isDark} />
      ) : tab === 'course' ? (
        <CourseModule uid={user.uid} openId={route.name === 'course' ? route.id : undefined} />
      ) : tab === 'homework' ? (
        <FudeModule uid={user.uid} openId={route.name === 'homework' ? route.id : undefined} host={{ assignments: cards.flatMap((c) => (c.status !== 'done' && (c.type ?? '').toUpperCase() === 'ASSIGNMENT' ? [{ id: c.id, title: c.title ?? 'Homework', ...(c.due ? { due: c.due } : {}), ...(() => { const l = c.keyFacts?.find((f) => f.label === 'Language'); return l ? { language: String(l.value) } : {}; })() }] : [])), startCard: (id) => { const c = cards.find((x) => x.id === id); if (c) void cardContext(user.uid, c).then((full) => openForCard(user.uid, full)); }, markCardDone: (cardId) => markDone(user.uid, cardId), reopenCard: (cardId) => reopenCard(user.uid, cardId), sendBackDraft: (draftId, text) => { const d = drafts.find((x) => x.id === draftId); if (d) { void editDraft(user.uid, d, text); flash('Text sent back to the draft'); window.location.hash = '#/drafts'; } else flash('That draft is no longer waiting', 'warn'); } }} />
      ) : tab === 'kaji' ? (
        <KajiModule uid={user.uid} openId={route.name === 'kaji' ? route.id : undefined} />
      ) : tab === 'plans' ? (
        <Plans uid={user.uid} cards={cards} id={route.name === 'plans' ? route.id : undefined} cardId={route.name === 'plans' ? route.card : undefined} />
      ) : tab === 'new' ? (
        <WhatsNew uid={user.uid} />
      ) : tab === 'shelf' ? (
        <Shelf asked={route.name === 'shelf' ? route.id : undefined} done={doneCards} closed={closedRelays} resources={resources} onShowOlder={showOlderDone ? undefined : () => setShowOlderDone(true)}
          onAdd={(r) => { void addResource(user.uid, r); }} onArchive={(r, a) => { void archiveResource(user.uid, r, a); }}
          onReopen={(c) => { void reopenCard(user.uid, c.id); flash('Reopened'); }}
          onClearDone={(ids) => { void clearDoneCards(user.uid, ids); flash(`Cleared ${ids.length} done cards`); }} />
      ) : tab === 'upcoming' ? (
        <Upcoming cards={cards} now={new Date()} onDone={done} onSeen={seenPress} onLater={setMoving} onAdd={(d) => { setAddDay(d); setAdding(true); }} withDraft={withDraft} />
      ) : tab === 'browse' ? (
        <Browse uid={user.uid} cards={cards} memos={memos.length} />
      ) : tab === 'settings' ? (
        <SettingsScreen uid={user.uid} settings={settings} onSettings={changeSettings}
          onSleep={(until) => { void setSleep(user.uid, until); }} />
      ) : tab === 'drafts' ? (
        <Drafts two={two} asked={route.name === 'drafts' ? route : undefined} drafts={allDrafts} onOlderSent={olderSent ? undefined : () => setOlderSent(true)} cards={cards}
          watchPics={(id, on) => watchFiles(user.uid, id, on, (e) => console.warn('[files]', e))}
          onAttachExisting={(d, f) => { if (f.driveId) void attachToDraft(user.uid, d, { id: f.id, name: f.name ?? 'file', ...(f.type ? { type: f.type } : {}), driveId: f.driveId, ...(f.viewUrl ? { viewUrl: f.viewUrl } : {}) }); }}
          onDetach={(d, id) => { void detachFromDraft(user.uid, d, id); }}
          onUpload={async (d, files) => { const r = await queueFiles(user.uid, files, { target: d.linkedNote ? { cardId: d.linkedNote } : {}, draftId: d.id }); flash(r.waiting > 0 ? 'Saved on this phone, sending' : 'Attached to draft'); }}
          onCopied={(id, opened) => { void markCopied(user.uid, id); if (!opened) flash('Copied'); }}
          onSent={(id) => { const d = drafts.find((x) => x.id === id); const linked = d ? cardClosedBySend(d, drafts, cards) : undefined; const lc = cards.find((x) => x.id === linked); const close = lc && !lc.ready && !isTrip(lc) ? linked : undefined; void markSent(user.uid, id, close); if (close) flash('Sent, card marked done'); }}
          onDiscard={(id) => { void discardDraft(user.uid, id); }}
          nexo={nexo} onMailCheck={() => { void requestMailCheck(user.uid); }}
          onRecipients={(d, l) => { void setRecipients(user.uid, d, l); }}
          onSend={(d) => { void requestSend(user.uid, d); flash('Send requested. Nexo sends it on its next run.'); }}
          outbox={sync} onEdit={(d, t, was) => { void editDraft(user.uid, d, t, was); }}
          onRevise={(d, t) => { void reviseDraft(user.uid, d, t); }}
          onAskEdits={(d, list) => requestDraftEdits(user.uid, d, list)}
          watchEdits={(id, on) => watchDraftEdits(user.uid, id, on)}
          onClearEdits={(id) => { void clearDraftEdits(user.uid, id); }}
          onAnswer={(d, t) => { void answerDraft(user.uid, d, t); }} />
      ) : (
        <Today cards={cards} now={todayNow} fromCache={fromCache} finished={finished} answered={answered} watchPics={(id, on) => watchFiles(user.uid, id, on, (e) => console.warn('[files]', e))} onTripSelect={(c, side, id) => { void selectTrip(user.uid, c, side, id); }} onBring={(c, i, g) => { void tickBring(user.uid, c, i, g); }} onFude={(c) => { void cardContext(user.uid, c).then((full) => openForCard(user.uid, full)); }} lane={tab === 'nexo' ? 'nexo' : 'you'}
          withDraft={withDraft}
          waiting={cards.filter((c) => c.status === 'open' && c.last?.by === 'eduardo').length} nexo={nexo} info={info} wake={wake} sleep={sleep}
          rest={rest} onRateRest={(d, p) => { void rateRest(user.uid, d, p); flash('Rest saved'); }}
          sleepActions={{
            onGoToBed: () => { void goToBed(user.uid, new Date()).then(() => flash('Good night')); },
            onUndoBed: (n) => { void undoBed(user.uid, n); flash('Bedtime removed'); },
            onImUp: (n) => { void imUp(user.uid, n, new Date()); },
            onRate: (n, r, f, t) => { void rateSleep(user.uid, n, r, f, t); flash('Sleep saved'); },
            onEditTimes: (n, t) => { void editSleep(user.uid, n, t); },
            onAddNight: (n, b, w, r, f, t) => { void addNight(user.uid, n, b, w, r, f, t); flash('Sleep saved'); },
            onPlan: (p) => { void writeSleepPlan(user.uid, p); },
          }}
          onRecordWake={(d, r) => { void recordWake(user.uid, d, r); }} onAnswerWake={(d, r, f, p) => { void answerWake(user.uid, d, r, f, p); flash('Thanks, noted'); }}
          relays={relays} answeredRelays={answeredRelays} onAnswerRelay={(r, t) => { void answerRelay(user.uid, r, t); }} onCloseRelay={(r) => { void closeRelay(user.uid, r); }}
          watchSaid={(id, on) => watchEntries(user.uid, id, on, () => {})} onDone={done} onSeen={seenPress} onLater={setMoving} onTomorrow={tomorrow} onReady={ready} onDiscard={discard} onQuickReply={quickReply} onJoin={(cs) => { const block = joinBlock(cs, (id) => pendingDraftsOf(id, drafts), drafts); if (block) { flash(block, 'warn'); return; } void joinCards(user.uid, cs).then(() => flash(`Joined ${cs.length} cards`)); }} onCallNexo={(mail) => { void callNexo(user.uid); if (mail) void requestMailCheck(user.uid); flash(mail ? 'Nexo called, mail check included' : 'Nexo called'); }} onWake={() => { void setSleep(user.uid, null); }} />
      )}
      </Suspense>
  );
  const listed: ListName | null = !two ? null : route.name === 'card' ? lastList.current : isList(route.name) ? route.name : null;
  return frame(
    <>
      <UpdateBar />
      <PendingUploads />
      {/* Lessons are read, and the hills would run behind the text. */}
      {sky && route.name !== 'course' && !(route.name === 'plans' && route.id) && route.name !== 'practice' ? <Sky state={sky} dark={isDark} mode={settings.sky === 'full' ? 'full' : 'subtle'} quiet={route.name !== 'today'} /> : null}
      {/* A kanji round keeps its answers by itself, and this line would cover its way back. */}
      {route.name === 'practice' ? null : <SyncLine store={sync} />}
      {listed ? <MoveScreen key={route.name === 'card' ? `card:${route.id}` : 'none'}>{cardScreen ?? <DeskEmpty n={cards.filter((c) => c.for === (listed === 'nexo' ? 'nexo' : 'you')).length} />}</MoveScreen>
        : <MoveScreen key={screenKey(route)}>{screenOf(route.name)}</MoveScreen>}
      {route.name === 'today' && !wide ? <AddButtons onAdd={() => setAdding(true)} onVoice={() => setSpeaking('card')} onPhotos={(files) => setAddingShared({ files, text: '' })} /> : null}
      {/* A lesson is one thing at a time, with its own button where the bar would be. */}
      {(route.name === 'course' && route.id) || route.name === 'practice' ? null : tabBar}
      {shared && !addingShared ? (
        <Suspense fallback={null}><ShareSheet shared={shared} cards={cards} busy={shareBusy} onClose={() => setShared(null)}
          onNew={() => { setAddingShared(shared); setShared(null); }}
          onAttach={(card) => {
            if (shared.files.length > 0) warmDrive();
            setShareBusy(shared.files.length > 0 ? 'Uploading' : 'Attaching');
            void (async () => {
              try {
                await queueFiles(user.uid, shared.files, { target: { cardId: card.id } });
                // Not waited for: with no connection the server never answers, and the text is already on the phone.
                if (shared.text) addEntry(user.uid, card, shared.text).catch(() => flash('The shared text was not saved', 'warn'));
                flash(`Attached to ${card.title ?? 'the card'}`);
                setShared(null);
                window.location.hash = `#/card/${card.id}`;
              } catch (e) { flash(uploadFailText(e), 'warn'); }
              setShareBusy('');
            })();
          }} /></Suspense>
      ) : null}
      {addingShared ? <Suspense fallback={null}><AddSheet cards={cards} initialFiles={addingShared.files} initialText={addingShared.text} onClose={() => setAddingShared(null)} onAdd={saveNew} /></Suspense> : null}
      {confirmBox}
    </>,
    listed ? { name: listed, body: screenOf(listed), open: route.name === 'card' ? route.id : null } : undefined,
  );
}

/** First opening on this phone with no connection: which app this person gets is not known, and neither is guessed. */
/**
 * Which app this person gets. Someone who belongs to a household as a plain member gets the guest app (the house and nothing else);
 * everyone else gets the full app. The answer is saved on the device so the right app opens at once the next time.
 */
export function App() {
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  useEffect(() => watchAuthState((u) => setUid(u ? u.uid : null)), []);
  const { role, offline } = useRole(uid);
  /** Who chose to open the full app without knowing. */
  const [chose, setChose] = useState('');
  const anyway = !!uid && chose === uid;
  // Another account on the same phone starts from an empty app: nothing the last person had on screen is carried over.
  const person = useRef({ uid: '', n: 0 });
  if (uid && person.current.uid !== uid) person.current = { uid, n: person.current.uid ? person.current.n + 1 : 0 };
  // The owner's phone remembers that it is his, so he is never held here; on a new phone he can open it empty.
  if (uid && offline && role !== 'owner' && !anyway) return <FirstTime onAnyway={role === 'guest' ? undefined : () => setChose(uid)} />;
  if (uid && !(offline && anyway) && role === 'unknown') return <main className="screen"><p className="empty">…</p></main>;
  if (uid && role === 'guest') return <><UpdateBar /><Suspense fallback={<Loading />}><GuestApp uid={uid} /></Suspense></>;
  return <OwnerApp key={person.current.n} />;
}
