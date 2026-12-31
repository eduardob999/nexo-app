import type { Route } from './useHash';

const NAMES: Record<Exclude<Route['name'], 'card'>, string> = {
  today: 'Today', nexo: 'With Nexo', drafts: 'Drafts', upcoming: 'Upcoming', browse: 'Browse', settings: 'Settings', search: 'Search', shelf: 'Shelf', new: 'What’s new', plans: 'Plans', notes: 'What Nexo knows about you',
  chat: 'Live chat', web: 'Web', sleep: 'Sleep', study: 'Study', practice: 'Kanji practice', course: 'Course', homework: 'Fude', kaji: 'Kaji',
};

/** What the browser tab, its history and a screen reader call this screen. A card goes by its own title. */
export function titleOf(route: Route, card?: string | null): string {
  return `${route.name === 'card' ? card || 'Card' : NAMES[route.name]} · Nexo`;
}
