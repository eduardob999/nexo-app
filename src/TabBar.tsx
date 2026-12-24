export const TABS = [
  { id: 'today', label: 'Today', href: '#/', d: 'M4 4h16v16H4zM9 12l2 2 4-4' },
  { id: 'upcoming', label: 'Upcoming', href: '#/upcoming', d: 'M4 6h16v14H4zM4 11h16M9 3v5M15 3v5' },
  { id: 'kaji', label: 'Kaji', href: '#/kaji', d: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5' },
  { id: 'drafts', label: 'Drafts', href: '#/drafts', d: 'M3 6h18v12H3zM4 8l8 6 8-6' },
  { id: 'web', label: 'Web', href: '#/web', d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18' },
  { id: 'browse', label: 'Browse', href: '#/browse', d: 'M4 6h16M4 12h16M4 18h10' },
] as const;

export function TabBar({ current, draftCount = 0, todayCount = 0, browseCount = 0 }: { current: string; draftCount?: number; todayCount?: number; browseCount?: number }) {
  return (
    <nav className="tabs tabs-6" aria-label="Sections">
      {TABS.map((t) => {
        const icon = (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t.d} /></svg>
        );
        const n = t.id === 'drafts' ? draftCount : t.id === 'today' ? todayCount : t.id === 'browse' ? browseCount : 0;
        const badge = n > 0 ? <i className={`badge ${t.id === 'drafts' ? '' : 'quiet'}`}>{n}</i> : null;
        return (
          <a key={t.id} href={t.href} aria-current={t.id === current ? 'page' : undefined}>{icon}{t.label}{badge}</a>
        );
      })}
    </nav>
  );
}
