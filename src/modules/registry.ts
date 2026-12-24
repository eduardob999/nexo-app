import { ECO_APPS, ECO_JLPT } from '../eco/contract';
import { withFromNexo } from '../eco/useEco';
import { fudeManifest } from './fude/manifest';
import { courseManifest } from './course/manifest';
import { kajiManifest } from './kaji/manifest';
import type { ModuleManifest } from './types';

/** The other apps of the ecosystem. They are not mounted here; Browse links out to them (CONTRACT 3.3). */
export const APPS: ModuleManifest[] = [
  { id: 'kanjiba', name: ECO_APPS.kanjiba.name, hint: 'Kanji study, with its own schedule', route: '', collections: ['users/{uid}/eco'],
    external: { app: 'kanjiba', href: withFromNexo(`${ECO_APPS.kanjiba.base}#/study.practice`) } },
  { id: 'jlpt', name: ECO_JLPT.name, hint: 'Workbook sections, N5 to N1', route: '', collections: ['users/{uid}/eco'],
    external: { app: 'jlpt', href: withFromNexo(`${ECO_JLPT.base}#/today`) } },
  { id: 'guitar', name: ECO_APPS.guitar.name, hint: 'Short practice, scored by ear', route: '', collections: ['users/{uid}/eco'],
    external: { app: 'guitar', href: withFromNexo(`${ECO_APPS.guitar.base}#/practise.auto`) } },
  { id: 'gre', name: ECO_APPS.gre.name, hint: 'Private, on your computer', route: '', collections: [], external: { app: 'gre', href: '' } },
  { id: 'portfolio', name: ECO_APPS.portfolio.name, hint: 'Your public page: you and Kanjiba', route: '', collections: [],
    external: { app: 'portfolio', href: ECO_APPS.portfolio.base } },
];

/** Every module the host knows. Browse lists these; adding an app to the ecosystem is one line here. */
export const MODULES: ModuleManifest[] = [fudeManifest, kajiManifest, courseManifest, ...APPS];
