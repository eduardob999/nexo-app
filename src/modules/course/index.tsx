import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModuleProps } from '../types';
import { merge, type CourseLesson, type Progress } from './model';
import { load, save } from './store';
import { CourseView } from './View';

/** The course: it reads and saves its own data, so the host only mounts it. */
export function CourseModule({ uid, openId }: ModuleProps) {
  const [x, setX] = useState<{ lessons: CourseLesson[]; progress: Progress } | null>(null);
  const [failed, setFailed] = useState(false);
  const cur = useRef(x);
  const timer = useRef(0);
  const put = useCallback((n: { lessons: CourseLesson[]; progress: Progress }) => { cur.current = n; setX(n); }, []);
  const flush = useCallback(() => {
    if (!timer.current) return;
    window.clearTimeout(timer.current);
    timer.current = 0;
    if (cur.current) save(uid, cur.current.lessons, cur.current.progress);
  }, [uid]);

  useEffect(() => {
    let live = true;
    // What he did while the server was answering is kept: it is merged over the server's copy.
    load(uid, (l) => { if (live && (l.lessons.length || l.sure)) put({ lessons: l.lessons, progress: cur.current ? merge(cur.current.progress, l.progress) : l.progress }); })
      .then(() => { if (live && !cur.current) setFailed(true); }, () => { if (live && !cur.current) setFailed(true); });
    const hide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', hide);
    return () => { live = false; document.removeEventListener('visibilitychange', hide); flush(); };
  }, [uid, put, flush]);

  const change = useCallback((f: (p: Progress) => Progress) => {
    if (!cur.current) return;
    put({ ...cur.current, progress: f(cur.current.progress) });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 1500);
  }, [put, flush]);

  return <CourseView lessons={x?.lessons ?? null} progress={x?.progress} failed={failed} openId={openId} onChange={change} />;
}
