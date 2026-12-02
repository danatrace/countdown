/*
 * Shared logic for the display page and the settings page:
 * default settings, persistence (localStorage), time-zone math and schedule state.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'dtCountdown.settings.v1';
  const pad = (n) => String(n).padStart(2, '0');
  const uid = () => Math.random().toString(36).slice(2, 10);

  /* ---------------------------------------------------------------- time zones */

  const dtfCache = new Map();

  function validTz(tz) {
    if (!tz) return false;
    try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch (e) { return false; }
  }

  function partsFormatter(tz) {
    if (!dtfCache.has(tz)) {
      dtfCache.set(tz, new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      }));
    }
    return dtfCache.get(tz);
  }

  /** Offset (ms) of a time zone at a given instant: wall-clock-as-UTC minus real UTC. */
  function tzOffset(ts, tz) {
    const p = {};
    for (const x of partsFormatter(tz).formatToParts(new Date(ts))) p[x.type] = x.value;
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, (+p.hour) % 24, +p.minute, +p.second);
    return asUtc - Math.floor(ts / 1000) * 1000;
  }

  const WALL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/;

  /** "2026-12-08T14:30" interpreted in `tz` (or device local time if tz is empty) -> epoch ms */
  function wallToUtc(str, tz) {
    const m = WALL_RE.exec(str || '');
    if (!m) return NaN;
    const [Y, M, D, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] || 0].map(Number);
    if (!validTz(tz)) return new Date(Y, M - 1, D, h, mi, s).getTime();
    const base = Date.UTC(Y, M - 1, D, h, mi, s);
    let guess = base - tzOffset(base, tz);
    guess = base - tzOffset(guess, tz); // second pass handles DST edges
    return guess;
  }

  /** epoch ms -> "YYYY-MM-DDTHH:MM" wall clock in `tz` (for datetime-local inputs) */
  function utcToWall(ts, tz) {
    let Y, M, D, h, mi;
    if (validTz(tz)) {
      const d = new Date(ts + tzOffset(ts, tz));
      Y = d.getUTCFullYear(); M = d.getUTCMonth() + 1; D = d.getUTCDate(); h = d.getUTCHours(); mi = d.getUTCMinutes();
    } else {
      const d = new Date(ts);
      Y = d.getFullYear(); M = d.getMonth() + 1; D = d.getDate(); h = d.getHours(); mi = d.getMinutes();
    }
    return `${Y}-${pad(M)}-${pad(D)}T${pad(h)}:${pad(mi)}`;
  }

  function fmt(ts, tz, opts) {
    const o = Object.assign({}, opts);
    if (validTz(tz)) o.timeZone = tz;
    return new Intl.DateTimeFormat('en-US', o).format(new Date(ts));
  }

  function tzAbbr(ts, tz) {
    try {
      const o = { timeZoneName: 'short' };
      if (validTz(tz)) o.timeZone = tz;
      const p = new Intl.DateTimeFormat('en-US', o).formatToParts(new Date(ts));
      return (p.find((x) => x.type === 'timeZoneName') || {}).value || '';
    } catch (e) { return ''; }
  }

  /* ---------------------------------------------------------------- defaults */

  const DEFAULT_THEME = {
    primary: '#1496ff',
    secondary: '#b455ff',
    accent: '#73be28',
    alert: '#ff3d7f',
    background: '#03040c',
  };

  function demoSessions(tz) {
    const step = 5 * 60000;
    let t = Math.ceil((Date.now() + 12 * 60000) / step) * step;
    const items = [
      ['From Alerts to Answers: AI-Powered Observability for Cloud Ops', 'Dynatrace Solutions Engineer'],
      ['Taming Kubernetes Complexity with Automated Root-Cause Analysis', 'Dynatrace Product Expert'],
      ['Platform Engineering & Self-Healing Infrastructure', 'Dynatrace Field CTO'],
      ['Live Demo: Agentic AI for IT Operations', 'Dynatrace Solutions Engineer'],
    ];
    return items.map(([title, speaker]) => {
      const s = { id: uid(), title, speaker, start: utcToWall(t, tz), duration: 20 };
      t += 45 * 60000;
      return s;
    });
  }

  function defaults() {
    const tz = 'America/Los_Angeles';
    return {
      version: 1,
      timezone: tz,
      sessions: demoSessions(tz),
      brand: { name: 'dynatrace', logoUrl: '', showName: true },
      event: {
        name: 'Gartner IT Infrastructure, Operations & Cloud Strategies Conference',
        location: 'Las Vegas',
        show: true,
      },
      booth: { show: true, label: 'Join us at booth', number: '', cta: 'Live demos · Expert talks · Giveaways' },
      text: {
        nextLabel: 'Next live session',
        liveLabel: 'Live now',
        liveMessage: 'Happening right now at the Dynatrace booth. Come join us!',
        liveUntilPrefix: 'Until',
        startsAtPrefix: 'Starts at',
        upcomingTitle: 'Coming up',
        doneTitle: 'Thanks for stopping by!',
        doneMessage: 'Talk to our experts at the booth for a 1:1 demo.',
        labelDays: 'Days',
        labelHours: 'Hours',
        labelMinutes: 'Minutes',
        labelSeconds: 'Seconds',
      },
      taglines: [
        'AI-powered observability',
        'Answers, not just data',
        'Automate cloud operations at scale',
        'From signals to self-healing',
      ],
      ticker: {
        show: true,
        includeSessions: true,
        speed: 70,
        messages: ['Live demos all day', 'Meet a Dynatrace expert', 'See AI-powered observability in action'],
      },
      qr: { show: false, url: 'https://www.dynatrace.com', caption: 'Scan to learn more' },
      theme: Object.assign({}, DEFAULT_THEME, {
        effect: 'network', // network | rain | none
        particles: 1,
        glow: 1,
        gridFloor: true,
        scanlines: true,
        displayFont: 'Orbitron',
        bodyFont: 'Chakra Petch',
        digitScale: 1,
      }),
      display: {
        showClock: true,
        clock24h: false,
        showSeconds: true,
        showProgress: true,
        showStartsAt: true,
        showUpcoming: true,
        upcomingCount: 3,
        showLive: true,
        finalCountdownSeconds: 60,
        taglineSeconds: 6,
        hideCursor: true,
      },
    };
  }

  /* ---------------------------------------------------------------- persistence */

  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

  /** Deep-merge saved values onto defaults so new settings keys always exist. */
  function merge(base, saved) {
    if (!isObj(saved)) return base;
    const out = Object.assign({}, base);
    for (const k of Object.keys(saved)) {
      const b = base[k], v = saved[k];
      if (isObj(b) && isObj(v)) out[k] = merge(b, v);
      else if (b === undefined || v === null || typeof b === typeof v || (Array.isArray(b) && Array.isArray(v))) out[k] = v;
    }
    return out;
  }

  let memoryCopy = null; // fallback when localStorage is unavailable

  function save(s) {
    memoryCopy = JSON.parse(JSON.stringify(s));
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); return true; } catch (e) { return false; }
  }

  function load() {
    let raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    if (raw) {
      try { return normalize(merge(defaults(), JSON.parse(raw))); } catch (e) { /* fall through */ }
    }
    if (memoryCopy) return normalize(merge(defaults(), memoryCopy));
    const d = defaults();
    save(d); // persist so the demo schedule stays stable across reloads
    return d;
  }

  function normalize(s) {
    s.sessions = (Array.isArray(s.sessions) ? s.sessions : []).filter(isObj).map((x) => ({
      id: x.id || uid(),
      title: String(x.title || ''),
      speaker: String(x.speaker || ''),
      start: String(x.start || ''),
      duration: Number.isFinite(+x.duration) ? +x.duration : 20,
    }));
    if (!Array.isArray(s.taglines)) s.taglines = [];
    if (!Array.isArray(s.ticker.messages)) s.ticker.messages = [];
    return s;
  }

  /* ---------------------------------------------------------------- share links */

  function encodeShare(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeShare(str) {
    let b = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    const bin = atob(b);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  /** If the URL carries #cfg=..., import it into this browser and strip it from the URL. */
  function importFromHash() {
    const m = /[#&]cfg=([^&]+)/.exec(location.hash);
    if (!m) return false;
    try {
      save(normalize(merge(defaults(), decodeShare(decodeURIComponent(m[1])))));
    } catch (e) {
      console.warn('Could not import settings from link', e);
      return false;
    }
    history.replaceState(null, '', location.pathname + location.search);
    return true;
  }

  /* ---------------------------------------------------------------- schedule */

  function sessionsWithTimes(s) {
    return (s.sessions || []).map((x) => {
      const startTs = wallToUtc(x.start, s.timezone);
      const dur = Math.max(0, Number(x.duration) || 0);
      return Object.assign({}, x, { startTs, endTs: startTs + dur * 60000 });
    }).filter((x) => Number.isFinite(x.startTs)).sort((a, b) => a.startTs - b.startTs);
  }

  function computeState(s, now) {
    const list = sessionsWithTimes(s);
    const live = list.filter((x) => now >= x.startTs && now < x.endTs).pop() || null;
    const upcoming = list.filter((x) => x.startTs > now);
    let prevEnd = -Infinity;
    for (const x of list) if (x.endTs <= now && x.endTs > prevEnd) prevEnd = x.endTs;
    return { list, live, next: upcoming[0] || null, upcoming, prevEnd };
  }

  /* ---------------------------------------------------------------- misc */

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function fontStack(name) {
    const clean = String(name || '').replace(/[^A-Za-z0-9 ]/g, '').trim();
    return (clean ? `'${clean}', ` : '') + "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif";
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  global.DTC = {
    STORAGE_KEY, DEFAULT_THEME, pad, uid, esc,
    validTz, wallToUtc, utcToWall, fmt, tzAbbr,
    defaults, merge, normalize, load, save,
    encodeShare, decodeShare, importFromHash,
    sessionsWithTimes, computeState, hexToRgb, fontStack,
  };
})(window);
