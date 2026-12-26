/** The browser screen of the Android app (android/, WebActivity): pages load on the phone itself. Without the app, its install page opens. */
export const APK = 'https://github.com/eduardob999/nexo-app/releases/latest/download/nexo-controls.apk';
/** install.html: what the app is, the download and the steps. A whole address, because Android opens it when the app is missing. */
export const INSTALL_PAGE = 'https://eduardob999.github.io/nexo-app/install.html';

export const onAndroid = (agent = navigator.userAgent): boolean => /Android/i.test(agent);

/** Opens `url` there, or the screen as he left it. */
export function phoneBrowser(url = ''): string {
  const at = /^https?:\/\//i.test(url) ? `?url=${encodeURIComponent(url)}` : '';
  return `intent://web${at}#Intent;scheme=nexo;package=io.github.eduardob999.nexo;S.browser_fallback_url=${encodeURIComponent(INSTALL_PAGE)};end`;
}
