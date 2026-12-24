import { useState } from 'react';
import { auth } from '../firebase';
import { goBack } from '../nav';
import { ECO_APPS, ECO_JLPT, tokyoDay } from './contract';
import { STUDY_START, studyView } from './Study';
import { useEco } from './useEco';
import './practice.css';

/**
 * Today's kanji round without leaving Nexo (#/practice). The questions, the grading and the saving are Kanjiba's own: it
 * runs in a frame on the same site, with the same sign-in, and hides its bars when it sees `?in=nexo`. The count above
 * comes from the summary it already sends.
 */
export const PRACTICE_SRC = `${new URL(ECO_APPS.kanjiba.base).pathname}?in=nexo#/study.practice-silent`;

export function Practice({ dark }: { dark: boolean }) {
  const { docs, plan, now } = useEco(auth.currentUser?.uid);
  const [up, setUp] = useState(false);
  const rows = plan && plan.day === tokyoDay(now) ? studyView(docs, plan, now, true).rows : [];
  const mine = rows.find((r) => r.app === 'kanjiba');
  const jlpt = rows.find((r) => r.app === 'jlpt' && r.planned && !r.met);
  return (
    <main className="practice">
      <header>
        <button type="button" className="practice-back" aria-label="Back" onClick={goBack}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
        </button>
        <h1>Kanji</h1>
        {mine && mine.target > 0 ? <span className="practice-n num" role="status" aria-label={`${mine.done} of ${mine.target} done today`}>{mine.met ? 'Done today' : `${mine.done}/${mine.target}`}</span> : null}
        {mine?.met && jlpt ? <a href={STUDY_START.jlpt}>{ECO_JLPT.name} next</a> : <a href={STUDY_START.kanjiba}>Full app</a>}
      </header>
      <div className="practice-body" aria-busy={!up}>
        {up ? null : <p>Opening your questions</p>}
        <iframe title="Kanji questions" src={PRACTICE_SRC} data-up={up ? '' : undefined} style={{ colorScheme: dark ? 'dark' : 'light' }} allow="clipboard-write" onLoad={() => setUp(true)} />
      </div>
    </main>
  );
}
