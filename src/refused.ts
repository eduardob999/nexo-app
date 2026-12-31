import { flash } from './toast';

/** Says it when the server refuses a write, so a refused save never looks like a saved one. With no signal a write waits and nothing is said. */
export function told<T>(save: Promise<T>): Promise<T> {
  save.catch((e: unknown) => { console.warn('[save]', e); flash('Not saved: the server refused that change', 'warn'); });
  return save;
}

type Acts = Record<string, (...a: never[]) => Promise<unknown>>;
/** The same for a whole set of actions. Those in `except` already say what went wrong themselves. */
export function tellAll<A extends object>(actions: A, except: readonly (keyof A)[] = []): A {
  return Object.fromEntries(Object.entries(actions as unknown as Acts).map(([k, f]) => [k, except.includes(k as keyof A) ? f : (...a: never[]) => told(f(...a))])) as unknown as A;
}
