import { useCallback, useEffect, useState } from 'react';
import { addNight, countScreen, goToBed, imUp, editSleep, rateSleep } from '../../cards';
import { SleepTab, type SleepRecording } from './SleepTab';
import './nav.css';
import type { SharedNight } from './sharedsleep';
import { useSharedSleep } from './useSharedSleep';
import { StatsScreen } from './StatsScreen';
import { signOutUser } from '../../auth';
import { wantsMoney } from '../../useHash';
import { Sky } from '../../sky/Sky';
import { ToastHost } from '../../Toast';
import { useSky } from '../../sky/useSky';
import type { Ask } from './asks';
import { AwardsScreen } from './AwardsScreen';
import { BalanceScreen } from './BalanceScreen';
import { ChoresScreen } from './ChoresScreen';
import { FoodScreen } from './FoodScreen';
import { HistoryScreen } from './HistoryScreen';
import { t } from './i18n';
import { initialLang, useKaji } from './index';
import type { HAny } from './housing';
import { HousingScreen } from './HousingScreen';
import type { LedgerEntry } from './ledger';
import { ListsScreen } from './ListsScreen';
import { MoneyTab } from './MoneyScreen';
import type { Lang } from './model';
import { SettingsScreen } from './SettingsScreen';
import { Setup } from './Setup';
import { createHousehold, join } from './store';
import type { KList, KItem } from './store';
import { CardsComing } from '../../CardsComing';
import { TodayScreen } from './TodayScreen';
import type { KajiActions, KajiData } from './ui';
import { WeekScreen } from './WeekScreen';

type Tab = 'today' | 'food' | 'week' | 'awards' | 'lists' | 'money' | 'sleep' | 'house' | 'more';
const NAV: { id: Tab; d: string }[] = [
  { id: 'today', d: 'M4 4h16v16H4zM9 12l2 2 4-4' },
  { id: 'food', d: 'M5 3v7a3 3 0 006 0V3M8 3v18M17 3c-2 1-3 4-3 7s1 4 3 4v7' },
  { id: 'week', d: 'M4 6h16v14H4zM4 11h16M9 3v5M15 3v5' },
  { id: 'awards', d: 'M12 14a5 5 0 100-10 5 5 0 000 10zM9 13l-2 8 5-3 5 3-2-8' },
  { id: 'lists', d: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' },
  { id: 'money', d: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9 10c0-1.4 1.3-2 3-2s3 .6 3 2-1.3 1.7-3 2-3 .6-3 2 1.3 2 3 2 3-.6 3-2' },
  { id: 'sleep', d: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z' },
  { id: 'more', d: 'M4 6h16M4 12h16M4 18h10' },
];
const LABEL: Record<Tab, string> = { today: 'today', food: 'food', week: 'week', awards: 'awards', lists: 'lists', money: 'money', sleep: 'sleep', house: 'house', more: 'more' };

/** Preview only: `#/preview/guest-today-es-on` shows every guest-action result; without `-on`, the switched-off state. */
function actionVariant(): 'off' | 'on' {
  return window.location.hash.split('-')[3] === 'on' ? 'on' : 'off';
}

function greeting(name: string, now: number): string {
  const h = new Date(now + 9 * 3_600_000).getUTCHours();
  const g = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return `${g}, ${name}`;
}

/** The screens of the guest app, with no Firebase in them: the live app and the preview both feed this. */
export function GuestView({ data, actions, lang, link, tab: forced, onSignOut, onOpen, sleep = [], recording, previewLists, previewLedger, previewAsks, previewHousing }: {
  data: KajiData; actions: KajiActions; lang: Lang; onLang?: (l: Lang) => void; link: string; tab?: Tab; onSignOut: () => void;
  /** Counts each part opened, for the weekly report's feature use (PM/nexo/usage.py). */
  onOpen?: (part: string) => void;
  /** Sleep for both of them, and her own recording (his card nmxvw24rq6di, 2026-12-20). */
  sleep?: SharedNight[]; recording?: SleepRecording;
  previewLists?: { lists: KList[]; items: KItem[] }; previewLedger?: LedgerEntry[]; previewAsks?: Ask[]; previewHousing?: HAny[];
}) {
  const [tab, setTab] = useState<Tab>(forced ?? (wantsMoney() ? 'money' : 'today'));
  const [more, setMore] = useState<'history' | 'balance' | 'stats' | 'chores' | 'settings' | 'house'>('history');
  // House left the bottom bar for Legacy under More (his words, 2026-12-20, nmxvvsfzn2d8); every part opened is counted so the weekly
  // report can see what nobody uses (the miss he named the same day)
  useEffect(() => { onOpen?.(tab === 'more' ? `kaji/more-${more}` : `kaji/${tab}`); }, [tab, more, onOpen]);
  const me = data.members.find((m) => m.uid === data.me);
  const owner = data.members.find((m) => data.house.members[m.uid] === 'owner');
  const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const d = new Date(data.now + 9 * 3_600_000);
  const dateLine = `${WD[d.getUTCDay()]} ${d.getUTCDate()}`;
  return (
    <>
      <main className="screen kaji guest">
        <header className="top"><div><span className="kicker">{data.house.name.toUpperCase()} · {dateLine}</span><h1>{greeting(me?.name ?? '', data.now)}</h1></div></header>
        {tab === 'today' ? <TodayScreen data={data} actions={actions} lang={lang} onFood={() => setTab('food')} {...(previewAsks ? { askPreview: previewAsks, actionPreview: actionVariant(), ...(previewLists ? { previewLists: previewLists.lists } : {}) } : {})} /> : null}
        {tab === 'food' ? <FoodScreen data={data} actions={actions} lang={lang} /> : null}
        {tab === 'week' ? <WeekScreen data={data} lang={lang} actions={actions} /> : null}
        {tab === 'awards' ? <AwardsScreen data={data} lang={lang} /> : null}
        {tab === 'lists' ? <ListsScreen data={data} lang={lang} {...(previewLists ? { preview: previewLists } : {})} /> : null}
        {tab === 'sleep' ? <SleepTab data={data} shared={sleep} recording={recording} /> : null}
        {tab === 'money' ? <MoneyTab data={data} lang={lang} {...(previewLedger ? { preview: previewLedger } : {})} /> : null}
        {tab === 'house' ? <HousingScreen data={data} actions={actions} lang={lang} {...(previewHousing ? { preview: previewHousing } : {})} /> : null}
        {tab === 'more' ? (
          <>
            {/* Leisure left this row too (nmxwz7p9isfl, 2026-12-21); Awards moved to the bottom bar (nmxyrste1m3r, 2026-12-23) */}
            <div className="seg kaji-tabs kaji-nav" role="tablist" style={{ '--kaji-cols': 3 } as React.CSSProperties}>
              {(['history', 'balance', 'stats', 'chores', 'settings'] as const).map((k) => <button key={k} role="tab" aria-pressed={more === k} onClick={() => setMore(k)} style={{ textTransform: 'none' }}>{t(lang, k === 'history' ? 'historyTab' : k)}</button>)}
            </div>
            {more === 'history' ? <HistoryScreen data={data} actions={actions} lang={lang} /> : null}
            {more === 'balance' ? <BalanceScreen data={data} lang={lang} /> : null}
            {more === 'chores' ? <ChoresScreen data={data} actions={actions} lang={lang} /> : null}
            {more === 'stats' ? <StatsScreen data={data} lang={lang} /> : null}
            {more === 'settings' ? <SettingsScreen data={data} actions={actions} lang={lang} link={link} /> : null}
            {more === 'house' ? <HousingScreen data={data} actions={actions} lang={lang} {...(previewHousing ? { preview: previewHousing } : {})} /> : null}
            {more !== 'house' ? <><h2 className="group-title">{t(lang, 'legacy')}</h2><p className="mut kaji-line">{t(lang, 'legacyAbout')}</p>
              <div className="kaji-more-nav"><button type="button" className="chip-btn" onClick={() => setMore('house')}>{t(lang, 'openHouse')}</button></div></> : null}
            <div className="panel settings" style={{ marginTop: 14 }}>
              <div className="setting"><span>{me?.name}{owner ? ` · ${owner.name}` : ''}</span><button className="chip-btn" onClick={onSignOut}>{lang === 'es' ? 'Salir' : lang === 'ja' ? 'ログアウト' : 'Sign out'}</button></div>
            </div>
          </>
        ) : null}
      </main>
      <nav className="tabs tabs-8" aria-label="Sections">
        {NAV.map((n) => (
          <a key={n.id} href={`#/g/${n.id}`} aria-current={tab === n.id ? 'page' : undefined} onClick={(e) => { e.preventDefault(); setTab(n.id); window.scrollTo(0, 0); }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={n.d} /></svg>
            {t(lang, LABEL[n.id])}
          </a>
        ))}
      </nav>
    </>
  );
}

/**
 * Her own nights: written to her own sleep record with the same calls his sleep card uses, then copied to the household by
 * useSharedSleep. Open is a night with a bedtime in the last 16 hours and no wake yet.
 */
function recordingFor(uid: string, sleep: SharedNight[], now: number): SleepRecording {
  const open = sleep.filter((s) => s.uid === uid && !s.wake && now - new Date(s.bed).getTime() < 16 * 3_600_000).sort((a, b) => b.night.localeCompare(a.night))[0] ?? null;
  return {
    open,
    onBed: () => { void goToBed(uid, new Date()); },
    onUp: (night) => { void imUp(uid, night, new Date()); },
    onSave: (night, bed, wake, rating, note, exists) => {
      if (!exists) return addNight(uid, night, bed, wake, rating, {}, note);
      return Promise.all([editSleep(uid, night, { bed, wake }), rateSleep(uid, night, rating, {}, note)]).then(() => {});
    },
  };
}

/** The whole app for a person who belongs to a household and nothing else: no cards, drafts or trips: the house, and since 2026-12-20 her sleep. */
export function GuestApp({ uid }: { uid: string }) {
  const [part, setPart] = useState('kaji/today');
  const openPart = useCallback((opened: string) => { setPart(opened); void countScreen(uid, opened).catch(() => {}); }, [uid]);
  const { hid, data, actions } = useKaji(uid);
  const sleep = useSharedSleep(hid, uid, true);
  const lang = initialLang();
  const sky = useSky([], undefined, true);
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  const joinHid = window.location.hash.startsWith('#/kaji/join-') ? window.location.hash.slice('#/kaji/join-'.length) : null;
  const link = hid ? `${window.location.origin}${window.location.pathname}#/kaji/join-${hid}` : '';
  // A household is known but its documents have not arrived: that is loading, never the place to create a second household.
  if (hid === undefined || (hid && (!data || !actions))) return <main className="screen"><CardsComing what="chores" /></main>;
  if (!hid || !data || !actions) {
    return (
      <main className="screen kaji">
        <header className="top"><div><span className="kicker">KAJI</span><h1>{t(lang, 'kajiSub')}</h1></div></header>
        <Setup lang={lang} defaultName="" joinHid={hid ? null : joinHid}
          onCreate={async (name, me) => { await createHousehold(uid, name, me, lang); }}
          onJoin={async (h, me) => { await join(uid, h, me, lang); window.location.hash = '#/'; }} />
      </main>
    );
  }
  return (
    <>
      <ToastHost />
      {sky ? <Sky state={sky} dark={dark} mode="subtle" quiet={part !== 'kaji/today'} /> : null}
      <GuestView data={data} actions={actions} lang={lang} link={link} onSignOut={() => { void signOutUser(); }} onOpen={openPart} sleep={sleep} recording={recordingFor(uid, sleep, data.now)} />
    </>
  );
}
