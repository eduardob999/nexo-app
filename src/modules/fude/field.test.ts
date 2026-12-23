import { describe, expect, it } from 'vitest';
import { keptText } from './field';

describe('words kept over a reload', () => {
  const raw = JSON.stringify({ base: 'One.', text: 'One. Two' });
  it('come back while the stored text is still the one they were typed over', () => {
    expect(keptText(raw, 'One.')).toBe('One. Two');
  });
  it('are dropped once they were saved, or the text has moved on', () => {
    expect(keptText(raw, 'One. Two')).toBeNull();
    expect(keptText(raw, 'Written on the laptop')).toBeNull();
    expect(keptText('', 'One.')).toBeNull();
    expect(keptText('{"base":1}', 'One.')).toBeNull();
  });
});
