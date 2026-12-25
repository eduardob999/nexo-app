import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../../firebase';
import { queueFiles } from '../../pending';
import type { Attempt, PaperIO } from './Paper';

/** Photos of answers go the way every photo goes (pending.ts): kept on the phone until they are in Drive and on their record. */
export function paperIO(uid: string): PaperIO {
  return {
    watch: (qid, since, on) => onSnapshot(query(collection(db, 'users', uid, 'courseAnswers'), where('qid', '==', qid)), (s) => {
      const all = s.docs.map((d) => ({ ...(d.data() as Omit<Attempt, 'id'>), id: d.id })).filter((a) => a.at >= since);
      on(all.sort((x, y) => y.at - x.at)[0] ?? null);
    }, (e) => { console.warn('[course]', e); on(null); }),
    send: async (q, file) => {
      const at = Date.now();
      const r = await queueFiles(uid, [file], { target: { courseAnswer: { id: `${at.toString(36)}-${q.id}`, qid: q.id, q: q.q, a: q.a, at }, thumbMax: 1600 } });
      return r.waiting === 0;
    },
  };
}
