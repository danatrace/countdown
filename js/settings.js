/*
 * Settings page. Every [data-key] control is bound to a settings path and saved
 * automatically; the display page picks up changes through the storage event.
 */
(function () {
  'use strict';

  const C = window.DTC;
  const $ = (id) => document.getElementById(id);

  C.importFromHash();
  let S = C.load();

  /* ------------------------------------------------------------ persistence */

  let saveTimer = 0;
  const saveState = $('saveState');
  function persist(immediate) {
    saveState.textContent = 'Saving…';
    saveState.classList.add('is-busy');
    clearTimeout(saveTimer);
    const run = () => {
      const ok = C.save(S);
      saveState.textContent = ok ? 'Saved ✓' : 'Not saved (storage blocked)';
      saveState.classList.remove('is-busy');
      saveState.classList.toggle('is-error', !ok);
      updateShareLink();
      updateStatus();
      updateBadges();
    };
    if (immediate) run(); else saveTimer = setTimeout(run, 250);
  }

  /* ------------------------------------------------------------ generic bindings */

  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  function setPath(obj, path, value) {
    const keys = path.split('.');
    let o = obj;
    for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]] = o[keys[i]] || {};
    o[keys[keys.length - 1]] = value;
  }

  function typeOf(el) {
    if (el.dataset.type) return el.dataset.type;
    if (el.type === 'checkbox') return 'bool';
    if (el.type === 'number' || el.type === 'range') return 'num';
    return 'str';
  }

  function writeControl(el) {
    const v = getPath(S, el.dataset.key);
    const t = typeOf(el);
    if (t === 'bool') el.checked = !!v;
    else if (t === 'lines') el.value = (v || []).join('\n');
    else el.value = v == null ? '' : v;
    updateOutput(el);
  }

  function readControl(el) {
    const t = typeOf(el);
    if (t === 'bool') return el.checked;
    if (t === 'num') return el.value === '' ? 0 : Number(el.value);
    if (t === 'lines') return el.value.split('\n').map((x) => x.trim()).filter(Boolean);
    return el.value;
  }

  function updateOutput(el) {
    const out = document.querySelector(`output[data-for="${el.dataset.key}"]`);
    if (out) out.textContent = el.value;
  }

  const controls = [...document.querySelectorAll('[data-key]')];
  function writeAllControls() { controls.forEach(writeControl); }

  controls.forEach((el) => {
    const evt = (el.type === 'checkbox' || el.tagName === 'SELECT') ? 'change' : 'input';
    el.addEventListener(evt, () => {
      setPath(S, el.dataset.key, readControl(el));
      updateOutput(el);
      if (el.dataset.key === 'timezone') { updateTzHint(); renderSessions(); }
      persist();
    });
  });

  /* ------------------------------------------------------------ time zone */

  const COMMON_TZ = ['America/Los_Angeles', 'America/Denver', 'America/Phoenix', 'America/Chicago', 'America/New_York', 'Europe/London', 'Europe/Berlin', 'Europe/Vienna', 'Asia/Singapore', 'Australia/Sydney'];
  (function fillTz() {
    let all = COMMON_TZ;
    try { if (Intl.supportedValuesOf) all = [...new Set(COMMON_TZ.concat(Intl.supportedValuesOf('timeZone')))]; } catch (e) { /* ignore */ }
    $('tzList').innerHTML = all.map((z) => `<option value="${C.esc(z)}"></option>`).join('');
  })();

  function updateTzHint() {
    const tz = S.timezone;
    const hint = $('tzHint');
    const now = Date.now();
    const time = C.fmt(now, tz, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    if (!tz) hint.textContent = `Using this device's local time (now ${time}).`;
    else if (!C.validTz(tz)) hint.textContent = 'Unknown time zone. Falling back to this device\'s local time.';
    else hint.textContent = `Times below are ${tz} time. It is now ${time} ${C.tzAbbr(now, tz)} there.`;
    hint.classList.toggle('is-error', !!tz && !C.validTz(tz));
  }

  /* ------------------------------------------------------------ sessions */

  const list = $('sessions');
  const tpl = $('sessionTpl');

  function renderSessions() {
    list.innerHTML = '';
    S.sessions.forEach((s) => {
      const row = tpl.content.firstElementChild.cloneNode(true);
      row.dataset.id = s.id;
      row.querySelector('.s-title').value = s.title;
      row.querySelector('.s-speaker').value = s.speaker;
      row.querySelector('.s-start').value = s.start;
      row.querySelector('.s-dur input').value = s.duration;
      list.appendChild(row);
    });
    $('noSessions').hidden = S.sessions.length > 0;
    updateBadges();
  }

  const findSession = (id) => S.sessions.find((x) => x.id === id);

  list.addEventListener('input', (e) => {
    const row = e.target.closest('.session');
    if (!row) return;
    const s = findSession(row.dataset.id);
    if (!s) return;
    if (e.target.classList.contains('s-title')) s.title = e.target.value;
    else if (e.target.classList.contains('s-speaker')) s.speaker = e.target.value;
    else if (e.target.classList.contains('s-start')) s.start = e.target.value;
    else if (e.target.closest('.s-dur')) s.duration = Math.max(0, Number(e.target.value) || 0);
    persist();
  });

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('.session');
    const idx = S.sessions.findIndex((x) => x.id === row.dataset.id);
    if (idx < 0) return;
    if (btn.dataset.act === 'del') {
      S.sessions.splice(idx, 1);
    } else if (btn.dataset.act === 'dup') {
      const src = S.sessions[idx];
      const startTs = C.wallToUtc(src.start, S.timezone);
      const copy = Object.assign({}, src, { id: C.uid() });
      if (Number.isFinite(startTs)) copy.start = C.utcToWall(startTs + Math.max(15, src.duration + 15) * 60000, S.timezone);
      S.sessions.splice(idx + 1, 0, copy);
    }
    renderSessions();
    persist(true);
  });

  function roundUp(ts, minutes) { const step = minutes * 60000; return Math.ceil(ts / step) * step; }

  $('addSession').addEventListener('click', () => {
    const withTimes = C.sessionsWithTimes(S);
    const lastEnd = withTimes.length ? Math.max(...withTimes.map((x) => x.endTs)) : 0;
    const start = Math.max(roundUp(Date.now() + 15 * 60000, 5), roundUp(lastEnd + 10 * 60000, 5));
    S.sessions.push({ id: C.uid(), title: '', speaker: '', start: C.utcToWall(start, S.timezone), duration: 20 });
    renderSessions();
    persist(true);
    const rows = list.querySelectorAll('.session');
    const input = rows[rows.length - 1].querySelector('.s-title');
    input.focus();
    input.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });

  $('sortSessions').addEventListener('click', () => {
    S.sessions.sort((a, b) => (C.wallToUtc(a.start, S.timezone) || 0) - (C.wallToUtc(b.start, S.timezone) || 0));
    renderSessions();
    persist(true);
  });

  $('removePast').addEventListener('click', () => {
    const now = Date.now();
    S.sessions = S.sessions.filter((s) => {
      const t = C.wallToUtc(s.start, S.timezone);
      return !Number.isFinite(t) || t + Math.max(0, s.duration) * 60000 > now;
    });
    renderSessions();
    persist(true);
  });

  /* quick actions */

  $('quickStart').addEventListener('click', () => {
    const min = Math.max(0, Number($('quickMin').value) || 0);
    const target = Math.ceil((Date.now() + min * 60000) / 60000) * 60000;
    const st = C.computeState(S, Date.now());
    const next = st.next && findSession(st.next.id);
    if (next) next.start = C.utcToWall(target, S.timezone);
    else S.sessions.push({ id: C.uid(), title: 'Next presentation', speaker: '', start: C.utcToWall(target, S.timezone), duration: 20 });
    renderSessions();
    persist(true);
  });

  document.querySelectorAll('[data-shift]').forEach((btn) => btn.addEventListener('click', () => {
    const delta = Number(btn.dataset.shift) * 60000;
    const now = Date.now();
    S.sessions.forEach((s) => {
      const t = C.wallToUtc(s.start, S.timezone);
      if (Number.isFinite(t) && t > now) s.start = C.utcToWall(t + delta, S.timezone);
    });
    renderSessions();
    persist(true);
  }));

  /* status + badges */

  function fmtLeft(ms) {
    const t = Math.max(0, Math.ceil(ms / 1000));
    const d = Math.floor(t / 86400), h = Math.floor((t % 86400) / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (d ? d + 'd ' : '') + (d || h ? h + 'h ' : '') + C.pad(m) + 'm ' + C.pad(s) + 's';
  }

  function updateStatus() {
    const now = Date.now();
    const st = C.computeState(S, now);
    const box = $('nowStatus');
    let html;
    if (st.live && S.display.showLive) {
      html = `<span class="pill pill--live">LIVE</span> <strong>${C.esc(st.live.title || 'Untitled')}</strong> · ends in ${fmtLeft(st.live.endTs - now)}`;
      if (st.next) html += `<br><span class="muted">Then: ${C.esc(st.next.title || 'Untitled')} in ${fmtLeft(st.next.startTs - now)}</span>`;
    } else if (st.next) {
      html = `<span class="pill pill--next">NEXT</span> <strong>${C.esc(st.next.title || 'Untitled')}</strong> in <span class="mono">${fmtLeft(st.next.startTs - now)}</span>`;
    } else {
      html = `<span class="pill">DONE</span> No upcoming presentations. The display shows “${C.esc(S.text.doneTitle)}”.`;
    }
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  function updateBadges() {
    const now = Date.now();
    const st = C.computeState(S, now);
    list.querySelectorAll('.session').forEach((row) => {
      const s = st.list.find((x) => x.id === row.dataset.id);
      const badge = row.querySelector('.badge');
      let cls = '', txt = '';
      if (!s) { cls = 'badge--warn'; txt = 'No time'; }
      else if (st.live && st.live.id === s.id) { cls = 'badge--live'; txt = 'Live'; }
      else if (st.next && st.next.id === s.id) { cls = 'badge--next'; txt = 'Next'; }
      else if (s.endTs <= now) { cls = 'badge--past'; txt = 'Done'; }
      else if (s.startTs <= now) { cls = 'badge--past'; txt = 'Started'; }
      else { txt = 'Later'; }
      if (badge.textContent !== txt) badge.textContent = txt;
      badge.className = 'badge ' + cls;
      row.classList.toggle('is-past', !!s && s.endTs <= now && !(st.live && st.live.id === s.id));
    });
  }

  /* ------------------------------------------------------------ presets */

  const PRESETS = {
    'Observability blue': { primary: '#1496ff', secondary: '#b455ff', accent: '#73be28', alert: '#ff3d7f', background: '#03040c', effect: 'network', displayFont: 'Orbitron' },
    'Neon purple': { primary: '#a855f7', secondary: '#22d3ee', accent: '#f0abfc', alert: '#ff3d7f', background: '#07020f', effect: 'network', displayFont: 'Orbitron' },
    'Terminal green': { primary: '#22c55e', secondary: '#14b8a6', accent: '#bef264', alert: '#f43f5e', background: '#010805', effect: 'rain', displayFont: 'JetBrains Mono' },
    'Vegas gold': { primary: '#f5b301', secondary: '#ff4fa3', accent: '#00e5ff', alert: '#ff2d55', background: '#0a0612', effect: 'network', displayFont: 'Rajdhani' },
  };
  $('presets').innerHTML = Object.entries(PRESETS).map(([name, p]) =>
    `<button type="button" class="preset" data-preset="${C.esc(name)}" title="${C.esc(name)}" style="--p:${p.primary};--s:${p.secondary};--a:${p.accent}"><i></i>${C.esc(name)}</button>`
  ).join('');
  $('presets').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    Object.assign(S.theme, PRESETS[btn.dataset.preset]);
    writeAllControls();
    persist(true);
  });

  /* ------------------------------------------------------------ share / import / export */

  function displayUrl() { return new URL('index.html', location.href).href; }

  function updateShareLink() {
    $('shareLink').value = displayUrl() + '#cfg=' + C.encodeShare(S);
  }

  const dataMsg = $('dataMsg');
  const say = (msg, err) => { dataMsg.textContent = msg; dataMsg.classList.toggle('is-error', !!err); };

  $('copyLink').addEventListener('click', async () => {
    updateShareLink();
    const input = $('shareLink');
    try {
      await navigator.clipboard.writeText(input.value);
      say('Link copied. Open it on the display device; it imports these settings automatically.');
    } catch (e) {
      input.select();
      say('Select the link above and copy it manually (Ctrl/Cmd + C).');
    }
  });
  $('shareLink').addEventListener('focus', (e) => e.target.select());

  $('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'countdown-settings.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    say('Exported countdown-settings.json.');
  });

  $('importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      S = C.normalize(C.merge(C.defaults(), parsed));
      refreshAll();
      persist(true);
      say(`Imported ${file.name}.`);
    } catch (err) {
      say('That file is not a valid settings export.', true);
    }
  });

  let resetArmed = 0;
  $('resetBtn').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (!resetArmed) {
      btn.textContent = 'Click again to reset';
      resetArmed = setTimeout(() => { resetArmed = 0; btn.textContent = 'Reset everything'; }, 4000);
      return;
    }
    clearTimeout(resetArmed); resetArmed = 0;
    btn.textContent = 'Reset everything';
    S = C.defaults();
    refreshAll();
    persist(true);
    say('All settings reset to defaults (with a sample schedule).');
  });

  /* ------------------------------------------------------------ preview */

  const wrap = $('previewFrameWrap');
  const frame = $('previewFrame');
  function scalePreview() {
    const w = wrap.clientWidth;
    frame.style.transform = `scale(${w / 1920})`;
  }
  if (window.ResizeObserver) new ResizeObserver(scalePreview).observe(wrap);
  scalePreview();
  $('previewToggle').addEventListener('change', (e) => {
    wrap.hidden = !e.target.checked;
    if (e.target.checked) scalePreview();
  });

  // Keep the settings page in sync if another tab edits settings
  window.addEventListener('storage', (e) => {
    if (e.key !== C.STORAGE_KEY) return;
    const active = document.activeElement;
    if (active && (active.matches('input, textarea, select'))) return; // don't clobber while typing
    S = C.load();
    refreshAll();
  });

  /* ------------------------------------------------------------ boot */

  function refreshAll() {
    writeAllControls();
    updateTzHint();
    renderSessions();
    updateShareLink();
    updateStatus();
  }

  refreshAll();
  setInterval(() => { updateStatus(); updateBadges(); }, 1000);
  setInterval(updateTzHint, 30000);
})();
