/*
 * Animated canvas background.
 *  - "network": drifting topology nodes with links and data packets travelling along them
 *  - "rain":    falling hex/data characters
 *  - "none":    static
 */
(function () {
  'use strict';

  const canvas = document.getElementById('bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const speedK = reduced ? 0.35 : 1;

  let W = 0, H = 0, dpr = 1;
  let effect = 'network';
  let density = 1;
  let colors = { primary: [20, 150, 255], secondary: [180, 85, 255], accent: [115, 190, 40], bg: [3, 4, 12] };
  let nodes = [], packets = [], drops = [], fontSize = 16;
  let raf = 0, lastRain = 0;

  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const rand = (a, b) => a + Math.random() * (b - a);

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    init();
  }

  function init() {
    ctx.clearRect(0, 0, W, H);
    if (effect === 'network') {
      const n = Math.round(Math.min(190, Math.max(24, (W * H) / 15000 * density)));
      nodes = Array.from({ length: n }, () => ({
        x: rand(0, W), y: rand(0, H),
        vx: rand(-0.3, 0.3) * speedK, vy: rand(-0.3, 0.3) * speedK,
        r: rand(0.8, 2.4), ph: rand(0, Math.PI * 2), hub: Math.random() < 0.08,
      }));
      packets = [];
    } else if (effect === 'rain') {
      fontSize = Math.max(12, Math.round(W / 85 / Math.sqrt(Math.max(0.2, density))));
      const cols = Math.ceil(W / fontSize);
      drops = Array.from({ length: cols }, () => rand(-H / fontSize, 0));
      ctx.fillStyle = rgba(colors.bg, 1);
      ctx.fillRect(0, 0, W, H);
    }
  }

  function linkDist() { return Math.max(110, Math.min(230, Math.min(W, H) * 0.17)); }

  function drawNetwork(t) {
    ctx.clearRect(0, 0, W, H);
    const D = linkDist(), D2 = D * D;

    for (const p of nodes) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < -20) p.x = W + 20; else if (p.x > W + 20) p.x = -20;
      if (p.y < -20) p.y = H + 20; else if (p.y > H + 20) p.y = -20;
    }

    ctx.lineWidth = 1;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 < D2) {
          ctx.strokeStyle = rgba(colors.primary, (1 - Math.sqrt(d2) / D) * 0.38);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }

    for (const p of nodes) {
      const pulse = 0.6 + 0.4 * Math.sin(t / 900 + p.ph);
      const c = p.hub ? colors.secondary : colors.primary;
      const r = p.hub ? p.r * 2.2 : p.r;
      ctx.fillStyle = rgba(c, 0.12 * pulse);
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba(c, 0.85 * pulse);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }

    // data packets travelling along links
    if (packets.length < nodes.length / 5 && Math.random() < 0.12 * density) spawnPacket(Math.floor(Math.random() * nodes.length));
    for (let k = packets.length - 1; k >= 0; k--) {
      const pk = packets[k];
      pk.t += pk.sp;
      const a = nodes[pk.a], b = nodes[pk.b];
      if (pk.t >= 1) {
        packets.splice(k, 1);
        if (Math.random() < 0.55) spawnPacket(pk.b, pk.a);
        continue;
      }
      const x = a.x + (b.x - a.x) * pk.t, y = a.y + (b.y - a.y) * pk.t;
      ctx.fillStyle = rgba(colors.accent, 0.18);
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgba(colors.accent, 0.95);
      ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  function spawnPacket(from, avoid) {
    const a = nodes[from];
    if (!a) return;
    const D2 = linkDist() ** 2;
    const options = [];
    for (let j = 0; j < nodes.length; j++) {
      if (j === from || j === avoid) continue;
      const dx = a.x - nodes[j].x, dy = a.y - nodes[j].y;
      if (dx * dx + dy * dy < D2 * 0.8) options.push(j);
    }
    if (!options.length) return;
    packets.push({ a: from, b: options[Math.floor(Math.random() * options.length)], t: 0, sp: rand(0.008, 0.022) * speedK });
  }

  const GLYPHS = '0123456789ABCDEF<>/{}[]=+*#$%';

  function drawRain(t) {
    if (t - lastRain < (reduced ? 120 : 50)) return;
    lastRain = t;
    ctx.fillStyle = rgba(colors.bg, 0.14);
    ctx.fillRect(0, 0, W, H);
    ctx.font = `${fontSize}px 'JetBrains Mono', monospace`;
    for (let i = 0; i < drops.length; i++) {
      const y = drops[i] * fontSize;
      const ch = GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      const head = Math.random() < 0.06;
      ctx.fillStyle = head ? rgba(colors.accent, 0.95) : rgba(i % 7 === 0 ? colors.secondary : colors.primary, 0.55);
      ctx.fillText(ch, i * fontSize, y);
      if (y > H && Math.random() > 0.975) drops[i] = rand(-20, 0);
      drops[i] += 1;
    }
  }

  function loop(t) {
    if (effect === 'network') drawNetwork(t);
    else if (effect === 'rain') drawRain(t);
    raf = requestAnimationFrame(loop);
  }

  function configure(opts) {
    const newEffect = ['network', 'rain', 'none'].includes(opts.effect) ? opts.effect : 'network';
    const newDensity = Math.max(0.2, Math.min(3, Number(opts.density) || 1));
    const changed = newEffect !== effect || newDensity !== density || !raf;
    effect = newEffect; density = newDensity;
    if (opts.colors) colors = Object.assign({}, colors, opts.colors);
    if (changed) {
      cancelAnimationFrame(raf); raf = 0;
      resize();
      if (effect !== 'none') raf = requestAnimationFrame(loop);
    } else if (effect === 'rain') {
      init();
    }
  }

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 150);
  });

  window.DTBackground = { configure };
})();
