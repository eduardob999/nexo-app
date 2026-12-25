(a) => {
  // What Nexo can do on a page. WebActivity runs it with one step at a time; nothing of it stays listening on the page.
  // A field's value never leaves the page: only filled or empty. Same rules as relaunch/browser.py on the PC.
  const SECRET = /passw|\bpwd?\b|passcode|otp|cvc|cvv|card.?num|security.?code|one.?time|verification.?code|auth.?code|\bpin\b|contrase|clave|c[oó]digo de (verif|segur)|パスワード|暗証|認証コード|確認コード|ワンタイム|カード番号|セキュリティ.?コード/i;
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,mat-list-item,[mat-list-item],[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],[role=combobox],[contenteditable=""],[contenteditable=true],[onclick],label[for]';
  const NOT_TEXT = ['submit', 'image', 'button', 'reset', 'checkbox', 'radio', 'range', 'color', 'file', 'hidden'];
  // signs that cannot be seen are taken out, so a name cannot be broken up to look like another
  const tidy = (t, n) => String(t || '').replace(/[\p{Cf}\p{Cc}]+/gu, (c) => /\s/.test(c) ? ' ' : '').replace(/\s+/g, ' ').trim().slice(0, n);
  const isSearch = (x) => !!x && (x.type === 'search' || x.getAttribute('role') === 'searchbox' || /^(q|query|keyword|keywords|search|p|wd|search_query|field-keywords)$/i.test(x.name || ''));
  const about = (e) => {
    const tag = e.tagName, type = (e.getAttribute('type') || '').toLowerCase(), form = e.form || e.closest('form'), doc = e.ownerDocument;
    const textual = (tag === 'INPUT' && !NOT_TEXT.includes(type)) || tag === 'TEXTAREA' || e.isContentEditable;
    const search = isSearch(e) || !!(form && !form.querySelector('input[type=password]') && (form.getAttribute('role') === 'search' || e.closest('[role=search]') || [...form.elements].some(isSearch)));
    const labelled = (e.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => i && doc.getElementById(i)?.innerText).filter(Boolean).join(' ');
    const own = textual || tag === 'SELECT' || ['checkbox', 'radio', 'file'].includes(type);
    const text = e.getAttribute('aria-label') || labelled || (own ? (e.labels?.[0]?.innerText || e.placeholder || e.name) : tag === 'INPUT' ? e.value : e.innerText) || e.title || e.querySelector?.('img[alt]')?.alt;
    const secret = textual && (type === 'password' || /password|one-time-code|cc-/.test(e.autocomplete || '') || SECRET.test([e.name, e.id, e.placeholder, text].join(' ')));
    const go = form && [...form.elements].find((b) => (b.tagName === 'BUTTON' && b.type === 'submit') || (b.tagName === 'INPUT' && ['submit', 'image'].includes(b.type)));
    return { kind: tag === 'INPUT' ? type || 'text' : tag === 'A' ? 'link' : tag.toLowerCase(), text: tidy(text, 120), name: tidy(text, 400), textual, secret, search,
      filled: textual ? !!(e.isContentEditable ? e.innerText.trim() : e.value) : undefined, disabled: !!e.disabled || undefined, fixed: !!e.readOnly || undefined,
      checked: ['checkbox', 'radio'].includes(type) ? e.checked : e.getAttribute('aria-checked') === null ? undefined : e.getAttribute('aria-checked') === 'true',
      href: tag === 'A' ? e.href : undefined, options: tag === 'SELECT' ? [...e.options].slice(0, 40).map((o) => tidy(o.text, 60)) : undefined,
      enter: textual && go ? tidy(go.innerText || go.value || go.getAttribute('aria-label'), 400) : undefined, host: doc.location.host || location.host };
  };
  // this page and the frames of the same site in it; another site's frame cannot be looked into
  const docs = [document], blind = [];
  for (const d of docs) for (const f of d.querySelectorAll('iframe,frame')) {
    let inner = null;
    try { inner = f.contentDocument; } catch (e) { }
    const r = f.getBoundingClientRect();
    if (inner && inner.body) docs.push(inner); else if (r.width > 40 && r.height > 40) { try { blind.push(new URL(f.src).host); } catch (e) { } }
  }
  const all = (root, out) => { for (const e of root.querySelectorAll('*')) { out.push(e); if (e.shadowRoot) all(e.shadowRoot, out); } return out; };
  const el = a.n ? (window[a.key] || [])[a.n - 1] : null;
  if (a.op === 'read') {
    const hand = (e) => getComputedStyle(e).cursor === 'pointer' && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && !e.closest('a[href],button,[role=button]');
    const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden'; };
    const refs = [], hide = [];
    let text = '';
    for (const d of docs) {
      let t = d.body && d.body.getClientRects().length ? d.body.innerText : '';
      for (const e of all(d, [])) {
        if (e.isContentEditable && !e.parentElement?.isContentEditable) { const v = e.innerText.trim(); if (v) t = t.split(v).join('[field]'); }
        const m = e.matches(SEL);
        if (m && e.value && about(e).secret) hide.push(e.value);
        if (refs.length >= 200 || !(m || hand(e))) continue;
        if (seen(e) && !(e.tagName === 'LABEL' && e.control && seen(e.control))) refs.push(e);
      }
      text += (text ? '\n' : '') + t;
    }
    // what he typed into a secret field and the page shows again
    const clean = (t) => { for (const v of hide) if (v.length > 2) for (const w of [v, encodeURIComponent(v), encodeURIComponent(v).replace(/%20/g, '+')]) t = t.split(w).join('[typed by him]'); return t; };
    // a form that puts its fields into the address
    const link = (u) => clean(u.replace(/([?&#])([^=&#]+)=([^&#]*)/g, (all, b, k, v) => v && SECRET.test(k.replace(/_/g, ' ')) ? b + k + '=[hidden]' : all));
    text = clean(text.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim());
    Object.defineProperty(window, a.key, { value: refs, configurable: true });
    const controls = refs.map((e) => { const b = about(e); delete b.name; delete b.enter; delete b.host; b.text = clean(b.text); if (b.href) b.href = link(b.href).slice(0, 160); return b; });
    return { title: clean(document.title).slice(0, 300), url: link(location.href).slice(0, 1000), text: text.slice(0, a.limit), total: text.length, controls, blind: [...new Set(blind)] };
  }
  if (a.op === 'scroll') {
    const room = (e) => e.scrollHeight - e.clientHeight > 4 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY));
    let e = document.scrollingElement || document.documentElement;
    if (!room(e)) for (e = document.elementFromPoint(innerWidth / 2, innerHeight / 2) || e; e.parentElement && !room(e);) e = e.parentElement;
    const was = e.scrollTop;
    e.scrollBy({ top: a.dy, behavior: 'instant' });
    return { moved: Math.round(e.scrollTop - was), left: Math.round(e.scrollHeight - e.clientHeight - e.scrollTop) };
  }
  if (a.op === 'landed') { const g = window[a.key + 'g']; if (g) g.off(); return { fresh: !g, on: !!g && g.on }; }
  if (!window[a.key]) return { changed: true };
  if (!el || !el.isConnected) return { gone: true };
  const now = about(el);
  if (a.op === 'about') return now;
  // from here something happens, and only if the control is still what was looked at
  if (now.name !== a.name) return { changed: true };
  if (a.op === 'fill') {
    if (now.secret || now.disabled || now.fixed) return { refused: true };
    const win = el.ownerDocument.defaultView;
    if (el.tagName === 'SELECT') {
      const want = tidy(a.text, 400), o = [...el.options].find((x) => tidy(x.text, 400) === want) || [...el.options].find((x) => x.value === a.text);
      if (!o) return { none: true };
      el.value = o.value;
    } else if (!now.textual) return { refused: true };
    else if (el.isContentEditable) { el.focus(); win.getSelection().selectAllChildren(el); el.ownerDocument.execCommand('insertText', false, a.text); return { done: true }; }
    else {
      el.scrollIntoView({ block: 'center', behavior: 'instant' }); el.focus();
      // the page's own setter is stepped around, as a hand at the keyboard does
      Object.getOwnPropertyDescriptor((el.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement : win.HTMLInputElement).prototype, 'value').set.call(el, a.text);
      el.dispatchEvent(new win.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: a.text }));
    }
    if (el.tagName === 'SELECT') el.dispatchEvent(new win.Event('input', { bubbles: true, composed: true }));
    el.dispatchEvent(new win.Event('change', { bubbles: true }));
    return { done: true };
  }
  if (a.op === 'press') { el.click(); return { done: true }; }
  if (a.op === 'aim') {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const r = el.getClientRects()[0];
    if (!r) return { hidden: true };
    let x = r.left + r.width / 2, y = r.top + r.height / 2, hit = el.ownerDocument.elementFromPoint(x, y);
    while (hit && hit.shadowRoot && hit.shadowRoot.elementFromPoint(x, y) && hit.shadowRoot.elementFromPoint(x, y) !== hit) hit = hit.shadowRoot.elementFromPoint(x, y);
    while (hit && hit !== el) hit = hit.parentNode || hit.host;
    if (!hit) return { covered: true };
    for (let w = el.ownerDocument.defaultView; w !== window; w = w.parent) { const f = w.frameElement, b = f.getBoundingClientRect(); x += b.left + f.clientLeft; y += b.top + f.clientTop; }
    // A page can move between the look and the finger. A touch that would land on anything else is thrown away.
    const g = { on: false, clicked: false }, wins = [...new Set([window, el.ownerDocument.defaultView])];
    const kinds = ['touchstart', 'pointerdown', 'mousedown', 'touchend', 'pointerup', 'mouseup', 'click'];
    const guard = (ev) => {
      if (g.clicked) return;
      if (ev.composedPath().includes(el) && about(el).name === a.name) { g.on = true; g.clicked = ev.type === 'click'; } else { ev.preventDefault(); ev.stopImmediatePropagation(); }
    };
    for (const w of wins) for (const k of kinds) w.addEventListener(k, guard, { capture: true, passive: false });
    g.off = () => { for (const w of wins) for (const k of kinds) w.removeEventListener(k, guard, { capture: true }); };
    setTimeout(g.off, 1500);
    Object.defineProperty(window, a.key + 'g', { value: g, configurable: true });
    const v = visualViewport;
    return { x: (x - v.offsetLeft) / v.width, y: (y - v.offsetTop) / v.width };
  }
  return { gone: true };
}
