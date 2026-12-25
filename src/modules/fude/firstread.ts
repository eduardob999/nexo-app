/** The part of a query snapshot this reads. */
export interface Snap { empty: boolean; metadata: { fromCache: boolean }; docChanges(): readonly unknown[] }

/**
 * Lets a list through only once it is known. A phone with nothing saved answers "empty" by itself when it cannot reach the server,
 * and Fude then offered to start a report that already existed. After the first real answer, news that changes no document is skipped.
 */
export function onceRead<S extends Snap>(on: (snap: S) => void): (snap: S) => void {
  let read = false;
  return (snap) => {
    if (!read && snap.empty && snap.metadata.fromCache) return;
    if (read && snap.docChanges().length === 0) return;
    read = true;
    on(snap);
  };
}
