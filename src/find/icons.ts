/** The line icons used by the search and Browse, one path each on a 24 grid. */
export type IconName = 'card' | 'done' | 'mail' | 'plus' | 'bell' | 'chat' | 'book' | 'moon' | 'screen' | 'home' | 'pen' | 'clock' | 'steps' | 'note' | 'trip' | 'shelf' | 'globe' | 'gear' | 'nexo' | 'today' | 'week' | 'coin' | 'food' | 'chart';

export const ICONS: Record<IconName, string> = {
  card: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  done: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM8.5 12.2l2.4 2.4 4.6-4.8',
  mail: 'M3 6h18v12H3zM4 8l8 6 8-6',
  plus: 'M12 5v14M5 12h14',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10.3 20a2 2 0 0 0 3.4 0',
  chat: 'M4 5h16v11H9l-5 4z',
  book: 'M5 4h10a4 4 0 0 1 4 4v12H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
  screen: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  home: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5',
  pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
  note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  trip: 'M6 4h12v12H6zM6 11h12M9 20l-2 1M15 20l2 1M9 16v4M15 16v4',
  shelf: 'M4 4v16M20 4v16M4 12h16M4 19h16M8 12V6h3v6M14 12V8h3v4',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  nexo: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  today: 'M4 4h16v16H4zM9 12l2 2 4-4',
  coin: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9 8l3 4 3-4M12 12v5M9.5 13h5M9.5 15.2h5',
  food: 'M4 11h16a8 8 0 0 1-5 7.4V20H9v-1.6A8 8 0 0 1 4 11zM9.5 8c0-2 1.500-2 1.500-4M13.500 8c0-2 1.500-2 1.500-4',
  chart: 'M5 20v-7M12 20V4M19 20v-10',
  steps: 'M5 5h5v5H5zM5 14h5v5H5zM14 7.500h6M14 16.500h6',
  week: 'M4 6h16v14H4zM4 11h16M9 3v5M15 3v5',
};
