import { describe, expect, it } from 'vitest';
import { pasteOnto, withChip } from './typed';

describe('withChip', () => {
  it('keeps the words he typed', () => {
    expect(withChip('I went there and they were closed.', 'Done', ['Done', 'Not yet'])).toBe('I went there and they were closed.\nDone');
  });
  it('fills an empty box, and swaps one chip for another', () => {
    expect(withChip('  ', 'Done')).toBe('Done');
    expect(withChip('Done', 'Not yet', ['Done', 'Not yet'])).toBe('Not yet');
    expect(withChip('Done', 'Done', ['Done'])).toBe('Done');
  });
});

describe('pasteOnto', () => {
  it('keeps what was typed while the clipboard was being read', async () => {
    let box = 'See this';
    let answer: (v: { files: File[]; text: string }) => void = () => {};
    const wait = pasteOnto(new Promise((r) => { answer = r; }), () => box);
    box += ' and the second page';
    answer({ files: [], text: 'PASTED' });
    expect((await wait).text).toBe('See this and the second page\nPASTED');
  });
  it('has nothing to put in the box for a picture or an empty clipboard', async () => {
    const f = new File(['x'], 'a.png');
    expect(await pasteOnto(Promise.resolve({ files: [f], text: '' }), () => 'a')).toEqual({ files: [f], text: null });
    expect((await pasteOnto(Promise.resolve({ files: [], text: '' }), () => 'a')).text).toBeNull();
    expect((await pasteOnto(Promise.resolve({ files: [], text: 'x' }), () => '')).text).toBe('x');
  });
});
