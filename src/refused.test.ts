import { describe, expect, it, vi } from 'vitest';

const said = vi.hoisted(() => [] as string[]);
vi.mock('./toast', () => ({ flash: (m: string) => { said.push(m); } }));
const { tellAll } = await import('./refused');

describe('a refused save', () => {
  it('is said, and still reaches a screen that waits for it; an action that speaks for itself stays silent', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const no = async () => { throw new Error('permission-denied'); };
    const a = tellAll({ save: no, ask: no, fine: async (n: number) => n + 1 }, ['ask']);
    await expect(a.save()).rejects.toThrow('permission-denied');
    expect(said).toEqual(['Not saved: the server refused that change']);
    await expect(a.ask()).rejects.toThrow();
    expect(await a.fine(1)).toBe(2);
    expect(said).toHaveLength(1);
  });
});
