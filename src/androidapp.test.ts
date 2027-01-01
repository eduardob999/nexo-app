import { describe, expect, it } from 'vitest';
import { ANDROID_SETUP, ANDROID_UPDATE, androidState, takeAppFlag } from './androidapp';

describe('the Android app', () => {
  it('says its version once and leaves the rest of the address alone', () => {
    expect(takeAppFlag({ pathname: '/nexo-app/', search: '?app=4', hash: '' })).toEqual({ code: 4, url: '/nexo-app/' });
    expect(takeAppFlag({ pathname: '/nexo-app/', search: '?app=4&add=1', hash: '#/x' })).toEqual({ code: 4, url: '/nexo-app/?add=1#/x' });
    expect(takeAppFlag({ pathname: '/nexo-app/', search: '?share=1', hash: '' })).toEqual({ code: null, url: '/nexo-app/?share=1' });
    expect(takeAppFlag({ pathname: '/nexo-app/', search: '?app=<b>', hash: '' }).code).toBeNull();
  });
  it('offers the download, the update, or nothing', () => {
    expect(androidState('Mozilla (Linux; Android 16)', 0, 4)).toBe('get');
    expect(androidState('Mozilla (Linux; Android 16)', 3, 4)).toBe('update');
    expect(androidState('Mozilla (Linux; Android 16)', 4, 4)).toBe('current');
    expect(androidState('Mozilla (Windows NT 10.0)', 0, 4)).toBe('none');
  });
  it('asks the app to update, or opens the install page', () => { expect(ANDROID_UPDATE).toMatch(/^intent:\/\/update#Intent;scheme=nexo;.*install\.html;end$/); });
  it('opens the phone settings, or the install page without the app', () => { expect(ANDROID_SETUP).toMatch(/^intent:\/\/setup#Intent;scheme=nexo;package=io\.github\.eduardob999\.nexo;S\.browser_fallback_url=https%3A%2F%2Feduardob999\.github\.io%2Fnexo-app%2Finstall\.html;end$/); });
});
