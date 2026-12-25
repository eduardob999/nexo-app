import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import type { Uploaded } from '../../drive';
import type { CourseAnswer } from '../../uploadqueue';

/** The record the PC helper watches. Not awaited past the device: without signal it waits there and goes out later. */
export function saveAnswer(uid: string, x: CourseAnswer, up: Uploaded, thumb: string | undefined): Promise<void> {
  const { id, ...rest } = x;
  return setDoc(doc(db, 'users', uid, 'courseAnswers', id), {
    ...rest, driveId: up.driveId, viewUrl: up.viewUrl, ...(thumb ? { thumb } : {}), check: { status: 'requested' },
  });
}
