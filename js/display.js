/*
 * Booth display: renders the countdown to the next session.
 * Settings come from localStorage (written by settings.html) and update live.
 *
 * Keyboard: F = fullscreen, S = open settings in a new tab.
 */
(function () {
  'use strict';

  const C = window.DTC;
  const $ = (id) => document.getElementById(id);
  const body = document.body;
  const PREVIEW = new URLSearchParams(location.search).has('preview');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const el = {
    brandLogo: $('brandLogo'), brandName: $('brandName'),
    eventBlock: $('eventBlock'), eventName: $('eventName'), eventLoc: $('eventLoc'),
    clockBlock: $('clockBlock'), clock: $('clock'), clockSub: $('clockSub'),
    statusLabel: $('statusLabel'), title: $('title'), speaker: $('speaker'),
    countdown: $('countdown'), liveBlock: $('liveBlock'), liveWord: $('liveWord'), liveMsg: $('liveMsg'),
    hero: $('hero'), heroInner: $('heroInner'),
    progress: $('progress'), progressBar: $('progressBar'), startsAt: $('startsAt'),
    band: $('band'), upcoming: $('upcoming'), upcomingTitle: $('upcomingTitle'), upcomingList: $('upcomingList'),
    booth: $('booth'), boothLabel: $('boothLabel'), boothNum: $('boothNum'), tagline: $('tagline'), boothCta: $('boothCta'),
    qr: $('qr'), qrCode: $('qrCode'), qrCaption: $('qrCaption'),
    ticker: $('ticker'), tickerTrack: $('tickerTrack'),
  };

  let S = null;
  let mode = null;
  let lastSec = -1;
  let shownTitle = null;
  let cdKey = '';
  let digitEls = {};
  let upKey = '';
  let tickKey = '';
  let qrKey = '';
  let tagTimer = 0;
  let layoutKey = '';

  /* ------------------------------------------------------------ helpers */

  function setText(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  const SCRAMBLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<>/#%&*+=';
  function scramble(node, text, duration) {
    if (node._scr) cancelAnimationFrame(node._scr);
    if (reduced || !text) { node.textContent = text; return; }
    const dur = duration || Math.min(1100, 300 + text.length * 18);
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const n = Math.floor(p * text.length);
      let out = text.slice(0, n);
      for (let i = n; i < text.length; i++) {
        out += /\s/.test(text[i]) ? text[i] : SCRAMBLE[(Math.random() * SCRAMBLE.length) | 0];
      }
      node.textContent = out;
      if (p < 1) node._scr = requestAnimationFrame(step);
      else { node.textContent = text; node._scr = 0; }
    };
    node._scr = requestAnimationFrame(step);
  }

  function timeStr(ts) {
    return C.fmt(ts, S.timezone, { hour: 'numeric', minute: '2-digit', hour12: !S.display.clock24h });
  }

  function whenStr(ts, now) {
    const sameDay = C.utcToWall(ts, S.timezone).slice(0, 10) === C.utcToWall(now, S.timezone).slice(0, 10);
    if (sameDay) return timeStr(ts);
    return C.fmt(ts, S.timezone, { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + timeStr(ts);
  }

  /* ------------------------------------------------------------ apply settings */

  function applyTheme() {
    const t = S.theme;
    const root = document.documentElement.style;
    const map = { primary: t.primary, secondary: t.secondary, accent: t.accent, alert: t.alert, bg: t.background };
    const rgb = {};
    for (const k of Object.keys(map)) {
      const fallback = k === 'bg' ? C.DEFAULT_THEME.background : C.DEFAULT_THEME[k];
      const c = C.hexToRgb(map[k]) || C.hexToRgb(fallback);
      rgb[k] = c;
      root.setProperty('--' + k, `rgb(${c.join(',')})`);
      root.setProperty('--' + k + '-rgb', c.join(','));
    }
    root.setProperty('--glow', String(Math.max(0, +t.glow || 0)));
    root.setProperty('--digit-scale', String(Math.max(0.4, Math.min(2, +t.digitScale || 1))));
    root.setProperty('--font-display', C.fontStack(t.displayFont));
    root.setProperty('--font-body', C.fontStack(t.bodyFont));
    body.classList.toggle('has-grid', !!t.gridFloor);
    body.classList.toggle('has-scan', !!t.scanlines);
    if (window.DTBackground) {
      window.DTBackground.configure({
        effect: t.effect, density: t.particles,
        colors: { primary: rgb.primary, secondary: rgb.secondary, accent: rgb.accent, bg: rgb.bg },
      });
    }
  }

  function applyStatic() {
    const b = S.brand;
    setText(el.brandName, b.name || '');
    el.brandName.hidden = !(b.showName && b.name);
    if (b.logoUrl) {
      if (el.brandLogo.getAttribute('src') !== b.logoUrl) el.brandLogo.src = b.logoUrl;
      el.brandLogo.hidden = false;
      el.brandLogo.onerror = () => { el.brandLogo.hidden = true; };
    } else {
      el.brandLogo.hidden = true;
      el.brandLogo.removeAttribute('src');
    }

    el.eventBlock.hidden = !S.event.show;
    setText(el.eventName, S.event.name || '');
    setText(el.eventLoc, S.event.location || '');
    el.eventLoc.hidden = !S.event.location;

    el.clockBlock.hidden = !S.display.showClock;

    el.booth.hidden = !S.booth.show;
    setText(el.boothLabel, S.booth.label || '');
    el.boothLabel.hidden = !S.booth.label;
    setText(el.boothNum, S.booth.number || '');
    el.boothNum.hidden = !S.booth.number;
    setText(el.boothCta, S.booth.cta || '');
    el.boothCta.hidden = !S.booth.cta;

    setText(el.upcomingTitle, S.text.upcomingTitle || '');
    el.upcomingTitle.hidden = !S.text.upcomingTitle;

    el.progress.hidden = !S.display.showProgress;
    el.startsAt.hidden = !S.display.showStartsAt;

    renderQR();
    startTaglines();

    // force re-render of dynamic parts
    cdKey = ''; upKey = ''; tickKey = ''; shownTitle = null; layoutKey = ''; lastSec = -1;
  }

  function renderQR() {
    const q = S.qr;
    const show = !!(q.show && q.url);
    el.qr.hidden = !show;
    setText(el.qrCaption, q.caption || '');
    el.qrCaption.hidden = !q.caption;
    if (!show || q.url === qrKey) return;
    qrKey = q.url;
    el.qrCode.innerHTML = '';
    el.qrCode.classList.remove('qr__fallback');
    if (window.QRCode) {
      try {
        // eslint-disable-next-line no-new
        new window.QRCode(el.qrCode, {
          text: q.url, width: 320, height: 320,
          colorDark: '#05060f', colorLight: '#ffffff',
          correctLevel: window.QRCode.CorrectLevel.M,
        });
        return;
      } catch (e) { el.qrCode.innerHTML = ''; }
    }
    el.qrCode.classList.add('qr__fallback');
    el.qrCode.textContent = q.url;
  }

  function startTaglines() {
    clearInterval(tagTimer);
    const list = (S.taglines || []).map((x) => String(x).trim()).filter(Boolean);
    el.tagline.hidden = !list.length;
    if (!list.length) return;
    let i = 0;
    scramble(el.tagline, list[0]);
    if (list.length > 1) {
      tagTimer = setInterval(() => {
        i = (i + 1) % list.length;
        scramble(el.tagline, list[i]);
      }, Math.max(2, +S.display.taglineSeconds || 6) * 1000);
    }
  }

  function applySettings() {
    S = C.load();
    applyTheme();
    applyStatic();
    render(Date.now());
  }

  /* ------------------------------------------------------------ countdown digits */

  function buildCountdown(showDays, showSeconds, dayDigits) {
    const t = S.text;
    const key = [showDays, showSeconds, dayDigits, t.labelDays, t.labelHours, t.labelMinutes, t.labelSeconds].join('|');
    if (key === cdKey) return;
    cdKey = key;
    const groups = [];
    if (showDays) groups.push(['d', dayDigits, t.labelDays]);
    groups.push(['h', 2, t.labelHours], ['m', 2, t.labelMinutes]);
    if (showSeconds) groups.push(['s', 2, t.labelSeconds]);

    el.countdown.innerHTML = groups.map(([g, n, label], i) =>
      (i ? '<div class="cd-sep"><span>:</span></div>' : '') +
      `<div class="cd-group" data-g="${g}"><div class="cd-digits">${'<div class="cd-digit"><span></span></div>'.repeat(n)}</div>` +
      `<div class="cd-label">${C.esc(label || '')}</div></div>`
    ).join('');
    el.countdown.classList.toggle('has-days', showDays);
    el.countdown.classList.toggle('no-seconds', !showSeconds);
    digitEls = {};
    for (const [g] of groups) digitEls[g] = [...el.countdown.querySelectorAll(`[data-g="${g}"] .cd-digit`)];
  }

  function setDigits(g, str) {
    const cells = digitEls[g];
    if (!cells) return;
    cells.forEach((cell, i) => {
      const span = cell.firstChild;
      const ch = str[i] || '0';
      if (span.textContent !== ch) {
        span.textContent = ch;
        cell.classList.remove('flip');
        void cell.offsetWidth; // restart animation
        cell.classList.add('flip');
      }
    });
  }

  /* ------------------------------------------------------------ render */

  function setMode(m) {
    if (m === mode) return;
    const prev = mode;
    mode = m;
    body.classList.remove('mode-countdown', 'mode-live', 'mode-done');
    body.classList.add('mode-' + m);
    el.liveBlock.hidden = m !== 'live';
    shownTitle = null;
    if (prev === 'countdown' && m === 'live') {
      body.classList.remove('launch');
      void body.offsetWidth;
      body.classList.add('launch');
      setTimeout(() => body.classList.remove('launch'), 2400);
    }
  }

  function render(now) {
    if (!S) return;
    const st = C.computeState(S, now);
    let m, f = null;
    if (st.live && S.display.showLive) { m = 'live'; f = st.live; }
    else if (st.next) { m = 'countdown'; f = st.next; }
    else m = 'done';
    setMode(m);

    // title + speaker
    const title = m === 'done' ? (S.text.doneTitle || '') : (f.title || 'Next session');
    const titleKey = m + '|' + (f ? f.id : '') + '|' + title;
    let newTitle = null;
    if (titleKey !== shownTitle) {
      shownTitle = titleKey;
      el.title.classList.toggle('long', title.length > 48 && title.length <= 80);
      el.title.classList.toggle('xlong', title.length > 80);
      if (el.title._scr) { cancelAnimationFrame(el.title._scr); el.title._scr = 0; }
      el.title.textContent = title; // final text first so auto-fit measures the real layout
      newTitle = title;
    }
    setText(el.speaker, m === 'done' ? (S.text.doneMessage || '') : (f.speaker || ''));
    setText(el.statusLabel, m === 'live' ? (S.text.liveLabel || '') : (S.text.nextLabel || ''));

    const tz = C.tzAbbr(now, S.timezone);
    let finalOn = false, final10 = false;

    if (m === 'countdown') {
      const ms = Math.max(0, f.startTs - now);
      const showSec = !!S.display.showSeconds;
      let total = showSec ? Math.ceil(ms / 1000) : Math.ceil(ms / 60000) * 60;
      const d = Math.floor(total / 86400); total %= 86400;
      const h = Math.floor(total / 3600);
      const mi = Math.floor((total % 3600) / 60);
      const s = total % 60;
      const dStr = String(d).padStart(2, '0');
      buildCountdown(d > 0, showSec, dStr.length);
      if (d > 0) setDigits('d', dStr);
      setDigits('h', C.pad(h));
      setDigits('m', C.pad(mi));
      if (showSec) setDigits('s', C.pad(s));

      const finalSec = Math.max(0, +S.display.finalCountdownSeconds || 0);
      finalOn = finalSec > 0 && ms <= finalSec * 1000;
      final10 = finalOn && ms <= 10000;

      const windowStart = Math.max(st.prevEnd, f.startTs - 3600000);
      const p = 1 - ms / Math.max(1, f.startTs - windowStart);
      el.progressBar.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(2) + '%';
      setText(el.startsAt, `${S.text.startsAtPrefix || ''} ${whenStr(f.startTs, now)} ${tz}`.trim());
    } else if (m === 'live') {
      const word = S.text.liveLabel || 'Live';
      if (el.liveWord.dataset.text !== word) { el.liveWord.dataset.text = word; el.liveWord.textContent = word; }
      setText(el.liveMsg, S.text.liveMessage || '');
      el.liveMsg.hidden = !S.text.liveMessage;
      const p = (now - f.startTs) / Math.max(1, f.endTs - f.startTs);
      el.progressBar.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(2) + '%';
      setText(el.startsAt, `${S.text.liveUntilPrefix || ''} ${timeStr(f.endTs)} ${tz}`.trim());
    }
    body.classList.toggle('final', finalOn);
    body.classList.toggle('final10', final10);

    renderUpcoming(m === 'live' ? st.upcoming : st.upcoming.slice(1), now);
    renderTicker(st, now);

    // clock
    if (S.display.showClock) {
      setText(el.clock, C.fmt(now, S.timezone, { hour: 'numeric', minute: '2-digit', hour12: !S.display.clock24h }));
      setText(el.clockSub, `${C.fmt(now, S.timezone, { weekday: 'short', month: 'short', day: 'numeric' })} · ${tz}`);
    }

    el.band.hidden = el.upcoming.hidden && el.booth.hidden && el.qr.hidden;

    const lk = [mode, shownTitle, cdKey, upKey, el.ticker.hidden, el.band.hidden, el.speaker.textContent, window.innerWidth, window.innerHeight].join('#');
    if (lk !== layoutKey) { layoutKey = lk; fitHero(); }
    if (newTitle !== null) scramble(el.title, newTitle);
  }

  /** Shrink title + digits (via --fit) until the hero content fits the available height. */
  function fitHero() {
    const root = document.documentElement.style;
    root.setProperty('--fit', '1');
    let f = 1;
    for (let i = 0; i < 5; i++) {
      const avail = el.hero.clientHeight;
      const need = el.heroInner.offsetHeight;
      if (!avail || need <= avail) break;
      f = Math.max(0.4, f * (avail / need) * 0.98);
      root.setProperty('--fit', f.toFixed(3));
    }
  }

  function renderUpcoming(list, now) {
    const items = list.slice(0, Math.max(0, Math.floor(+S.display.upcomingCount || 0)));
    const show = !!S.display.showUpcoming && items.length > 0;
    el.upcoming.hidden = !show;
    if (!show) { upKey = ''; return; }
    const key = items.map((x) => [x.id, x.title, x.speaker, whenStr(x.startTs, now)].join('~')).join('|');
    if (key === upKey) return;
    upKey = key;
    el.upcomingList.innerHTML = items.map((x) =>
      `<li><span class="up__time">${C.esc(whenStr(x.startTs, now))}</span>` +
      `<span class="up__title">${C.esc(x.title || 'Session')}${x.speaker ? `<small>${C.esc(x.speaker)}</small>` : ''}</span></li>`
    ).join('');
  }

  function renderTicker(st, now) {
    const tk = S.ticker;
    const items = tk.show ? (tk.messages || []).map((x) => String(x).trim()).filter(Boolean) : [];
    if (tk.show && tk.includeSessions) {
      st.upcoming.slice(0, 6).forEach((x) => items.push(`${whenStr(x.startTs, now)} — ${x.title || 'Session'}`));
    }
    const show = items.length > 0;
    el.ticker.hidden = !show;
    body.classList.toggle('no-ticker', !show);
    if (!show) { tickKey = ''; return; }
    const key = items.join('|') + '|' + tk.speed + '|' + window.innerWidth;
    if (key === tickKey) return;
    tickKey = key;
    const block = items.map((t) => `<span class="ticker__item">${C.esc(t)}</span><span class="ticker__sep">◆</span>`).join('');
    const track = el.tickerTrack;
    track.style.animation = 'none';
    track.innerHTML = block;
    const w = track.scrollWidth || 1;
    const reps = Math.max(1, Math.ceil(window.innerWidth / w));
    const half = block.repeat(reps);
    track.innerHTML = half + half;
    const dur = (w * reps) / Math.max(10, +tk.speed || 70);
    track.style.animation = `ticker ${dur.toFixed(2)}s linear infinite`;
  }

  /* ------------------------------------------------------------ booth helpers */

  function setupKiosk() {
    if (PREVIEW) return;

    // keep the screen awake
    let lock = null;
    const requestLock = async () => {
      try { if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch (e) { /* ignore */ }
    };
    requestLock();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') requestLock(); });

    // hide the mouse cursor when idle
    let idle = 0;
    const wake = () => {
      body.classList.remove('hide-cursor');
      clearTimeout(idle);
      if (S && S.display.hideCursor) idle = setTimeout(() => body.classList.add('hide-cursor'), 2500);
    };
    window.addEventListener('mousemove', wake);
    wake();

    const toggleFs = () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen().catch(() => {});
    };
    window.addEventListener('dblclick', toggleFs);
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'f') toggleFs();
      else if (k === 's') window.open('settings.html', '_blank');
    });
  }

  /* ------------------------------------------------------------ boot */

  C.importFromHash();
  applySettings();
  setupKiosk();

  window.addEventListener('storage', (e) => {
    if (e.key === C.STORAGE_KEY || e.key === null) applySettings();
  });
  window.addEventListener('resize', () => { tickKey = ''; render(Date.now()); });

  setInterval(() => {
    const now = Date.now();
    const sec = Math.floor(now / 1000);
    if (sec !== lastSec) { lastSec = sec; render(now); }
  }, 100);
})();
