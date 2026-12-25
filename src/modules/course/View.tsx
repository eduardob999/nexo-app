import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FindButton } from '../../find/FindButton';
import { answer, blocks, diagnose, diagnoseAgain, diagnosis, dueNow, EMPTY, finish, inline, isKnown, moveTo, nextDue, nextLesson, offersDiagnosis, probe, skipDiagnosis, stepAt, streak, type CourseLesson, type Due, type Inline, type Progress, type Step } from './model';
import './course.css';

interface Props {
  /** null while they load. */
  lessons: CourseLesson[] | null;
  progress?: Progress | undefined;
  failed?: boolean;
  /** 'review', a lesson id, or nothing for the list. */
  openId?: string | undefined;
  onChange: (f: (p: Progress) => Progress) => void;
  /** Answering on paper: what sits under a question. Absent where there is nowhere to keep a photo. */
  paper?: Paper | undefined;
}

/** `reveal` is called when there is a photo, so the model answer shows beside it; `verdict` when it has been checked. */
export type Paper = (q: { id: string; q: string; a: string }, o: { shown: boolean; reveal: () => void; verdict: (v: Verdict | null) => void; since?: number | undefined }) => ReactNode;
export type Verdict = 'right' | 'partial' | 'wrong' | 'unreadable';

const HOME = '#/course';
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const dayName = (d: string) => new Date(`${d}T12:00:00+09:00`).toLocaleDateString('en-GB', { timeZone: 'Asia/Tokyo', weekday: 'long', day: 'numeric', month: 'short' }).replace(',', '');
const Icon = ({ d, size = 20 }: { d: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const TICK = 'm4 12.5 5 5L20 6.5';
const CROSS = 'M6 6l12 12M18 6 6 18';

function Runs({ c }: { c: Inline[] }) {
  return <>{c.map((x, i) => (x.t === 'b' ? <b key={i}>{x.s}</b> : x.t === 'i' ? <em key={i}>{x.s}</em> : x.t === 'code' ? <code key={i}>{x.s}</code> : x.s))}</>;
}
const Line = ({ s }: { s: string }) => <Runs c={inline(s)} />;
function Prose({ md }: { md: string }) {
  return <div className="cr-prose">{blocks(md).map((b, i) => (b.t === 'p' ? <p key={i}><Runs c={b.c} /></p> : <ul key={i}>{b.items.map((x, k) => <li key={k}><Runs c={x} /></li>)}</ul>))}</div>;
}

export function CourseView({ lessons, progress = EMPTY, failed = false, openId, onChange, paper }: Props) {
  const lesson = lessons?.find((l) => l.id === openId);
  if (lessons && lesson) return <Lesson key={lesson.id} lesson={lesson} all={lessons} progress={progress} onChange={onChange} paper={paper} />;
  if (lessons && openId === 'review') return <Review lessons={lessons} progress={progress} onChange={onChange} paper={paper} />;
  if (lessons && openId === 'diagnosis') return <Diagnose lessons={lessons} progress={progress} onChange={onChange} paper={paper} />;
  return (
    <main className="screen course-page">
      <header className="top"><div><a className="cr-up kicker" href="#/study">STUDY</a><h1>Course</h1></div><FindButton /></header>
      {lessons ? <Home lessons={lessons} progress={progress} onChange={onChange} /> : <p className="notice" role="status">{failed ? 'The lessons could not be loaded. Open this once with a connection.' : 'Loading'}</p>}
    </main>
  );
}

function Home({ lessons, progress, onChange }: { lessons: CourseLesson[]; progress: Progress; onChange: Props['onChange'] }) {
  const now = Date.now();
  if (!lessons.length) return <p className="notice">No lessons yet.</p>;
  const check = diagnosis(lessons, progress);
  const first = offersDiagnosis(lessons, progress);
  if (first && !check.answered) {
    return (
      <section className="cr-intro">
        <h2>First, what you already know</h2>
        <p>{count(check.total, 'question')}, one for each lesson. What you know is not taught again. Stop whenever you like and it continues from there.</p>
        <a className="cr-main" href={`${HOME}/diagnosis`}>Start the diagnosis</a>
        <button type="button" className="cr-back" onClick={() => onChange(skipDiagnosis)}>Skip it</button>
      </section>
    );
  }
  const next = nextLesson(lessons, progress);
  const due = dueNow(lessons, progress, now).length;
  const done = lessons.filter((l) => progress.done[l.id] || isKnown(progress, l.id)).length;
  const days = streak(progress, now);
  const back = due ? null : nextDue(lessons, progress);
  const at = next ? stepAt(next, progress) : 0;
  const units = [...new Set(lessons.map((l) => l.unit))];
  return (
    <>
      <div className="cr-bar" role="img" aria-label={`${done} of ${count(lessons.length, 'lesson')} done`}><i style={{ inlineSize: `${(done / lessons.length) * 100}%` }} /></div>
      <p className="cr-facts num">{done} of {count(lessons.length, 'lesson')}{days > 1 ? ` · ${days} days in a row` : ''}{back ? ` · questions back ${dayName(back)}` : ''}</p>
      {first ? (
        <>
          <a className="cr-card" href={`${HOME}/diagnosis`}><span><small className="num">{check.answered} of {check.total} answered</small><b>Diagnosis</b></span><span className="cr-go">Continue</span></a>
          <button type="button" className="cr-link" onClick={() => onChange(skipDiagnosis)}>Skip the rest of the diagnosis</button>
        </>
      ) : null}
      {due ? (
        <a className={`cr-card${first ? ' quiet' : ''}`} href={`${HOME}/review`}><span><small>Recall</small><b>{count(due, 'question')} due</b></span><span className="cr-go">Review</span></a>
      ) : null}
      {next ? (
        <a className={`cr-card${due || first ? ' quiet' : ''}`} href={`${HOME}/${next.id}`}>
          <span><small className="num">{at ? `Step ${at + 1} of ${next.steps.length}` : `Lesson ${lessons.indexOf(next) + 1} · ${next.minutes} min`}</small><b>{next.title}</b></span>
          <span className="cr-go">{at ? 'Continue' : 'Start'}</span>
        </a>
      ) : null}
      {units.map((u) => (
        <section key={u} className="cr-unit">
          <h2 className="group-title">{u}</h2>
          <ol className="cr-list">
            {lessons.map((l, i) => (l.unit !== u ? null : (
              <li key={l.id}>
                <a href={`${HOME}/${l.id}`} data-done={progress.done[l.id] || isKnown(progress, l.id) ? '' : undefined} aria-current={l === next ? 'step' : undefined}>
                  <span className="cr-n num">{progress.done[l.id] || isKnown(progress, l.id) ? <><Icon d={TICK} size={16} /><span className="sr">Done</span></> : i + 1}</span>
                  <b>{l.title}</b><small className="num">{!progress.done[l.id] && isKnown(progress, l.id) ? 'Known' : `${l.minutes} min`}</small>
                </a>
              </li>
            )))}
          </ol>
        </section>
      ))}
      {progress.skip && check.next ? <a className="cr-link" href={`${HOME}/diagnosis`}>Take the diagnosis, {count(check.total - check.answered, 'question')}</a> : null}
    </>
  );
}

/** The frame of a lesson and of a review: a way out, where he is, and one button under the thumb. */
function Player({ label, at, of, foot, children }: { label: string; at: number; of: number; foot: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (first.current) { first.current = false; return; }
    box.current?.focus({ preventScroll: true });   // a screen reader starts at the new step, not at the old button
  }, [at]);
  return (
    <main className="screen cr-player">
      <header className="cr-head">
        <a className="cr-x" href={HOME} aria-label="Close, back to the course"><Icon d={CROSS} /></a>
        <div className="cr-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={of} aria-valuenow={at}><i style={{ inlineSize: `${(at / of) * 100}%` }} /></div>
        <span className="num cr-at">{Math.min(at + 1, of)}/{of}</span>
      </header>
      <div className="cr-step" ref={box} tabIndex={-1} key={at}>{children}</div>
      <footer className="cr-foot">{foot}</footer>
    </main>
  );
}

function Lesson({ lesson, all, progress, onChange, paper }: { lesson: CourseLesson; all: CourseLesson[]; progress: Progress; onChange: Props['onChange']; paper: Paper | undefined }) {
  const [i, setI] = useState(() => stepAt(lesson, progress));
  const [shown, setShown] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const step = lesson.steps[i];
  const go = (n: number) => {
    setI(n); setShown(false); setChosen(null);
    if (n >= lesson.steps.length) onChange((p) => finish(p, lesson, Date.now())); else onChange((p) => moveTo(p, lesson.id, n));
  };
  if (!step) return <Done lesson={lesson} all={all} progress={progress} />;
  const open = step.kind === 'read' || (step.kind === 'ask' ? shown : chosen != null);
  return (
    <Player label={lesson.title} at={i} of={lesson.steps.length} foot={<>
      {i ? <button type="button" className="cr-back" onClick={() => go(i - 1)}>Back</button> : null}
      {step.kind === 'ask' && !shown ? <button type="button" className="cr-main" onClick={() => setShown(true)}>Show answer</button>
        : <button type="button" className="cr-main" disabled={!open} onClick={() => go(i + 1)}>{i + 1 === lesson.steps.length ? 'Finish' : 'Next'}</button>}
    </>}>
      <p className="cr-kicker">{lesson.title}</p>
      <StepBody step={step} shown={shown} chosen={chosen} onChoose={setChosen} />
      {step.kind === 'ask' ? <div key={i}>{paper?.({ id: `${lesson.id}-s${i}`, q: step.q, a: step.a }, { shown, reveal: () => setShown(true), verdict: () => {} })}</div> : null}
    </Player>
  );
}

function StepBody({ step, shown, chosen, onChoose }: { step: Step; shown: boolean; chosen: number | null; onChoose: (i: number) => void }) {
  if (step.kind === 'read') return <Prose md={step.md} />;
  if (step.kind === 'ask') {
    return (
      <>
        <h1 className="cr-q"><Line s={step.q} /></h1>
        {shown ? <Answer a={step.a} why={step.why} /> : <p className="cr-hint">Say it aloud or write it first.</p>}
      </>
    );
  }
  const state = (k: number) => (chosen == null ? undefined : k === step.answer ? 'right' : k === chosen ? 'wrong' : 'rest');
  return (
    <>
      <h1 className="cr-q"><Line s={step.q} /></h1>
      <ul className="cr-options">
        {step.options.map((o, k) => (
          <li key={k}><button type="button" data-s={state(k)} aria-pressed={chosen === k} disabled={chosen != null} onClick={() => onChoose(k)}>
            <span><Line s={o} /></span>
            {state(k) === 'right' ? <><Icon d={TICK} /><span className="sr">Correct</span></> : state(k) === 'wrong' ? <><Icon d={CROSS} /><span className="sr">Not this one</span></> : null}
          </button></li>
        ))}
      </ul>
      <div role="status">{chosen != null ? <Answer a={step.why} /> : null}</div>
    </>
  );
}

function Answer({ a, why }: { a: string; why?: string | undefined }) {
  return <div className="cr-answer"><p><Line s={a} /></p>{why ? <p className="why"><Line s={why} /></p> : null}</div>;
}

function Done({ lesson, all, progress }: { lesson: CourseLesson; all: CourseLesson[]; progress: Progress }) {
  const due = dueNow(all, progress, Date.now()).length;
  const next = nextLesson(all, progress);
  return (
    <main className="screen cr-player cr-done">
      <div className="cr-step">
        <span className="cr-seal"><Icon d={TICK} size={34} /></span>
        <h1>{lesson.title}</h1>
        <p className="cr-hint">{lesson.recall.length ? `${count(lesson.recall.length, 'question')} from it ${lesson.recall.length === 1 ? 'comes' : 'come'} back tomorrow.` : 'Lesson done.'}</p>
        {lesson.sources.length ? <details className="cr-src"><summary>Where this comes from</summary><ul>{lesson.sources.map((s) => <li key={s}>{s}</li>)}</ul></details> : null}
      </div>
      <footer className="cr-foot">
        {next ? <a className="cr-back" href={`${HOME}/${next.id}`}>Next lesson</a> : null}
        <a className="cr-main" href={due ? `${HOME}/review` : HOME}>{due ? `Review ${count(due, 'question')}` : 'Done for today'}</a>
      </footer>
    </main>
  );
}

/** What was due when he opened it. One not known comes round again at the end, until it is known; only the first answer
 * counts. One answered on another device meanwhile is passed over. */
function Review({ lessons, progress, onChange, paper }: { lessons: CourseLesson[]; progress: Progress; onChange: Props['onChange']; paper: Paper | undefined }) {
  const start = useMemo(() => dueNow(lessons, progress, Date.now()), []);   // eslint-disable-line react-hooks/exhaustive-deps
  const [queue, setQueue] = useState<(Due & { again?: boolean })[]>(start);
  const [from, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [knew, setKnew] = useState(0);
  const [asked, setAsked] = useState(0);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const opened = useRef(Date.now());
  const due = new Set(dueNow(lessons, progress, Date.now()).map((d) => d.id));
  let i = from;
  while (queue[i] && !queue[i]?.again && !due.has(queue[i]?.id ?? '')) i++;
  const q = queue[i];
  if (!q) {
    const back = nextDue(lessons, progress);
    return (
      <main className="screen cr-player cr-done">
        <div className="cr-step">
          <span className="cr-seal"><Icon d={TICK} size={34} /></span>
          <h1>{asked ? `${knew} of ${asked} known` : 'Nothing due'}</h1>
          <p className="cr-hint">{back ? `The next questions come back ${dayName(back)}.` : 'Questions arrive when you finish a lesson.'}</p>
        </div>
        <footer className="cr-foot"><a className="cr-main" href={HOME}>Back to the course</a></footer>
      </main>
    );
  }
  const say = (ok: boolean) => {
    if (!q.again) { onChange((p) => answer(p, q.id, ok, Date.now(), q.of)); setAsked(asked + 1); if (ok) setKnew(knew + 1); }
    if (!ok) setQueue([...queue, { ...q, again: true }]);
    setShown(false); setVerdict(null); setI(i + 1);
  };
  return (
    <Player label="Review" at={i} of={queue.length} foot={shown
      ? <SelfMark verdict={verdict} onSay={say} />
      : <button type="button" className="cr-main" onClick={() => setShown(true)}>Show answer</button>}>
      <p className="cr-kicker">{q.again ? 'Once more' : q.lesson}</p>
      <h1 className="cr-q"><Line s={q.q} /></h1>
      {shown ? <Answer a={q.a} /> : <p className="cr-hint">Say it aloud or write it first.</p>}
      <div key={i}>{paper?.(q, { shown, reveal: () => setShown(true), verdict: setVerdict, since: q.again ? opened.current : undefined })}</div>
    </Player>
  );
}

/** His own mark. The check of a photo only says which button stands out. */
function SelfMark({ verdict, onSay }: { verdict: Verdict | null; onSay: (ok: boolean) => void }) {
  const no = verdict === 'partial' || verdict === 'wrong';
  return (
    <div className="cr-mark">
      <button type="button" className={no ? 'cr-main' : 'cr-back'} onClick={() => onSay(false)}>Not yet</button>
      <button type="button" className={no ? 'cr-back' : 'cr-main'} onClick={() => onSay(true)}>Knew it</button>
    </div>
  );
}

/** One question a lesson, each answer saved as it is given, so closing it loses nothing. */
function Diagnose({ lessons, progress, onChange, paper }: { lessons: CourseLesson[]; progress: Progress; onChange: Props['onChange']; paper: Paper | undefined }) {
  const [shown, setShown] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [last, setLast] = useState<CourseLesson | null>(null);
  const d = diagnosis(lessons, progress);
  const lesson = d.next;
  // One wrong tap would drop a lesson, or teach one he knows, so the last answer can be turned round.
  const fix = last && progress.diag[last.id] != null ? (
    <p className="cr-last">Last one marked <b>{isKnown(progress, last.id) ? 'Knew it' : 'Not yet'}</b> <button type="button" onClick={() => onChange((p) => diagnoseAgain(p, last, !isKnown(p, last.id), Date.now()))}>Change to {isKnown(progress, last.id) ? 'Not yet' : 'Knew it'}</button></p>
  ) : null;
  const q = lesson && probe(lesson);
  if (!lesson || !q) {
    const gaps = lessons.filter((l) => !progress.done[l.id] && !isKnown(progress, l.id)).length;
    const next = nextLesson(lessons, progress);
    return (
      <main className="screen cr-player cr-done">
        <div className="cr-step">
          <span className="cr-seal"><Icon d={TICK} size={34} /></span>
          <h1>You knew {d.known} of {d.total}</h1>
          <p className="cr-hint">{gaps ? `${count(gaps, 'lesson')} to study.` : 'Nothing left to teach. The questions come back now and then.'}</p>
          {fix}
        </div>
        <footer className="cr-foot">
          <a className="cr-back" href={HOME}>Course</a>
          {next ? <a className="cr-main" href={`${HOME}/${next.id}`}>Start the first gap</a> : null}
        </footer>
      </main>
    );
  }
  const say = (ok: boolean) => { setShown(false); setVerdict(null); setLast(lesson); onChange((p) => diagnose(p, lesson, ok, Date.now())); };
  return (
    <Player label="Diagnosis" at={d.answered} of={d.total} foot={shown
      ? <SelfMark verdict={verdict} onSay={say} />
      : <><button type="button" className="cr-back" onClick={() => say(false)}>I don't know</button><button type="button" className="cr-main" onClick={() => setShown(true)}>Show answer</button></>}>
      <p className="cr-kicker">{lesson.unit}</p>
      <h1 className="cr-q"><Line s={q.q} /></h1>
      {shown ? <Answer a={q.a} /> : <p className="cr-hint">Say it aloud or write it first.</p>}
      <div key={lesson.id}>{paper?.(q, { shown, reveal: () => setShown(true), verdict: setVerdict })}</div>
      {shown ? null : fix}
    </Player>
  );
}
