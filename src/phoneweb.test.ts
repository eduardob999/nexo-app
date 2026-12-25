import { describe, expect, it } from 'vitest';
import { onAndroid, phoneBrowser } from './phoneweb';

describe('the phone browser', () => {
  it('gets the page whole, as one part of the link', () => {
    const l = phoneBrowser('https://shop.example/a?b=1&c=#Intent;package=evil;end');
    expect(l.startsWith('intent://web?url=https%3A%2F%2Fshop.example%2Fa%3Fb%3D1%26c%3D%23Intent%3Bpackage%3Devil%3Bend#Intent;scheme=nexo;package=io.github.eduardob999.nexo;')).toBe(true);
    expect(l.split('#')).toHaveLength(2);
    expect(l.endsWith(';end')).toBe(true);
  });
  it('opens as he left it when there is no page to give', () => {
    expect(phoneBrowser()).toContain('intent://web#Intent;');
    expect(phoneBrowser('javascript:alert(1)')).toContain('intent://web#Intent;');
  });
  it('is offered on Android only', () => {
    expect([onAndroid('Mozilla/5.0 (Linux; Android 16; Pixel)'), onAndroid('Mozilla/5.0 (Windows NT 10.0)')]).toEqual([true, false]);
  });
});
