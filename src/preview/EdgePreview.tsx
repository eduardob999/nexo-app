import { useEffect, type ReactNode } from 'react';
import { AddButtons } from '../AddButtons';
import { CardsComing } from '../CardsComing';
import { SyncLine, syncStore } from '../SyncLine';
import { TabBar } from '../TabBar';
import { Today } from '../Today';
import type { Card } from '../types';
import { UpdateLine } from '../UpdateBar';
import { FirstTime, NoCard, SignIn } from '../Welcome';
import { PlansView } from '../plans/Plans';
import type { PlanDoc } from '../plans/model';
import { WebPreview } from './WebPreview';

const none = () => {};
/** The heartbeat stopped long ago, so the line is there at once. */
const late = syncStore();
late.set({ at: 0, cache: false });

const PLANS: PlanDoc[] = [
  { id: 'p1', name: 'Autumn conference', day: '2026-11-20', steps: [{ id: 'gone', title: 'Send the abstract' }, { id: 'a', title: 'Seminar' }, { id: 'b', title: 'Lease form' }, { id: 'c', title: 'Lab visit' }] },
  { id: 'p2', name: 'Moving the bookshelf and everything that stands on it', steps: [{ id: 'b', title: 'Lease form' }] },
];

/** The list of open tabs is behind a button: pressed once the screen stands. */
function OpenTabs() {
  useEffect(() => {
    const t = window.setTimeout(() => { document.querySelector<HTMLElement>('[aria-label^="Tabs,"][aria-expanded="false"]')?.click(); }, 50);
    return () => window.clearTimeout(t);
  }, []);
  return <><WebPreview which="web-tabs" /><TabBar current="web" draftCount={0} /></>;
}

/** Screens that need a moment the other previews never reach: signed out, offline the first time, nothing arrived yet. */
export const EDGES = ['signin', 'signin-error', 'first-offline', 'first-offline-guest', 'card-closed', 'card-offline', 'cards-coming', 'update-bar', 'sync-late', 'plans', 'plans-empty', 'plan-one', 'plan-new', 'web-tabs'];

export function EdgePreview({ which, cards, now }: { which: string; cards: Card[]; now: Date }) {
  const today = (bar: ReactNode) => <>{bar}<Today cards={cards} now={now} fromCache={false} onDone={none} onLater={none} onCallNexo={none} /><AddButtons onAdd={none} onVoice={none} onPhotos={none} /><TabBar current="today" draftCount={2} /></>;
  const plan = (id?: string, plans = PLANS) => <><PlansView uid="preview" cards={cards} plans={plans} now={now} id={id} /><TabBar current="browse" draftCount={0} /></>;
  switch (which) {
    case 'signin': return <SignIn error="" onSignIn={none} />;
    case 'signin-error': return <SignIn error="The sign-in window was closed before it finished. Try again." onSignIn={none} />;
    case 'first-offline': return <FirstTime onAnyway={none} />;
    case 'first-offline-guest': return <FirstTime />;
    case 'card-closed': return <><NoCard waiting={false} fromCache={false} /><TabBar current="today" draftCount={0} /></>;
    case 'card-offline': return <><NoCard waiting={false} fromCache /><TabBar current="today" draftCount={0} /></>;
    case 'cards-coming': return <><main className="screen"><header className="top"><h1>Upcoming</h1></header><CardsComing /></main><TabBar current="upcoming" draftCount={0} /></>;
    case 'update-bar': return today(<UpdateLine onApply={none} />);
    case 'sync-late': return today(<SyncLine store={late} />);
    case 'plans': return plan();
    case 'plans-empty': return plan(undefined, []);
    case 'plan-one': return plan('p1');
    case 'plan-new': return plan('new');
    default: return <OpenTabs />;
  }
}
