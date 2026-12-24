import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModuleProps } from '../types';
import { EMPTY, type CourseLesson, type Progress } from './model';
import { load, save } from './store';
import { CourseView } from './View';

type Change = (p: Progress) => Progress;
/** Back on the page after this long, it asks again what he did on another device. */
const AWAY = 60_000;

/** The course: it reads and saves its own data, so the host only mounts it. */
export function CourseModule({ uid, openId }: ModuleProps) {
  const [x, setX] = useState<{ lessons: CourseLesson[]; progress: Progress } | null>(null);
  const [failed, setFailed] = useState(false);
  const cur = useRef(x);
  const base = useRef(EMPTY);                 // what is saved; `waiting` is what he did since
  const waiting = useRef<Change[]>([]);
  const timer = useRef(0);
  const put = useCallback((n: { lessons: CourseLesson[]; progress: Progress }) => { cur.current = n; setX(n); }, []);
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    if (!cur.current || !waiting.current.length) return;
    save(uid, cur.current.lessons, base.current, cur.current.progress);
    base.current = cur.current.progress;
    waiting.current = [];
  }, [uid]);

  useEffect(() => {
    let live = true;
    let left = 0;
    // What he did while the server was answering is done again on top of what it says.
    const read = () => load(uid, (l) => {
      if (!live || !(l.lessons.length || l.sure)) return;
      base.current = l.progress;
      put({ lessons: l.lessons, progress: waiting.current.reduce((p, f) => f(p), l.progress) });
    }).then(() => { if (live && !cur.current) setFailed(true); }, () => { if (live && !cur.current) setFailed(true); });
    void read();
    const seen = () => {
      if (document.visibilityState === 'hidden') { left = Date.now(); flush(); } else if (left && Date.now() - left > AWAY) void read();
    };
    document.addEventListener('visibilitychange', seen);
    return () => { live = false; document.removeEventListener('visibilitychange', seen); flush(); };
  }, [uid, put, flush]);

  const change = useCallback((f: Change) => {
    if (!cur.current) return;
    waiting.current.push(f);
    put({ ...cur.current, progress: f(cur.current.progress) });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 1500);
  }, [put, flush]);

  return <CourseView lessons={x?.lessons ?? null} progress={x?.progress} failed={failed} openId={openId} onChange={change} />;
}
