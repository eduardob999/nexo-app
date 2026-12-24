import { useState } from 'react';
import { cameBack } from './nav';

const kept = new Map<string, unknown>();

/** State of a screen that is still there when he opens something from it and presses Back. Going to the screen anew starts it fresh. */
export function useKept<T extends string | boolean>(key: string, start: T): [T, (v: T) => void] {
  const [value, set] = useState<T>(() => { if (cameBack() && kept.has(key)) return kept.get(key) as T; kept.delete(key); return start; });
  return [value, (v) => { kept.set(key, v); set(v); }];
}
