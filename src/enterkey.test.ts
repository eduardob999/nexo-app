import { describe, expect, it } from 'vitest';
import { entersSend } from './enterkey';

const enter = { key: 'Enter', shiftKey: false };

describe('entersSend', () => {
  it('sends on desktop', () => expect(entersSend(enter, true)).toBe(true));
  it('breaks the line on touch screens', () => expect(entersSend(enter, false)).toBe(false));
  it('breaks the line with Shift', () => expect(entersSend({ ...enter, shiftKey: true }, true)).toBe(false));
  it('does not send while an IME is composing', () => {
    expect(entersSend({ ...enter, isComposing: true }, true)).toBe(false);
    expect(entersSend({ ...enter, keyCode: 229 }, true)).toBe(false);
  });
});
