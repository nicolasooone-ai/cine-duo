// ============================================================================
// CinéDuo — Warm Architectural Cinema Stage (4 Themes · Zero Polka Dots)
// Subtle Candlelit Projector Wash + Low-Opacity 3D Perspective Grid
// ============================================================================

export function initStage3D(canvas) {
  if (!canvas) return { setTheme() {}, destroy() {} };
  const ctx = canvas.getContext('2d');
  if (!ctx) return { setTheme() {}, destroy() {} };

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let theme = document.documentElement.dataset.theme || 'warm-dark';
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = null;
  let paused = false;

  const cam = { x: 0, y: 0, tx: 0, ty: 0 };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reducedMotion) render();
  }

  function onPointerMove(e) {
    if (reducedMotion || width === 0 || height === 0) return;
    cam.tx = ((e.clientX / width) - 0.5) * 46;
    cam.ty = ((e.clientY / height) - 0.5) * 24;
  }

  function onVisibility() {
    paused = document.hidden;
    if (!paused && !rafId && !reducedMotion) {
      rafId = requestAnimationFrame(render);
    }
  }

  function drawZenithLight() {
    const cx = width * 0.5 - cam.x * 0.65;
    const cy = -height * 0.14 - cam.y * 0.4;
    const r = Math.max(width, height) * 0.88;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);

    if (theme === 'warm-light' || theme === 'light') {
      g.addColorStop(0, 'rgba(212, 118, 85, 0.08)');
      g.addColorStop(0.5, 'rgba(212, 118, 85, 0.025)');
      g.addColorStop(1, 'rgba(250, 245, 239, 0)');
    } else if (theme === 'obsidian') {
      g.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
      g.addColorStop(0.48, 'rgba(255, 255, 255, 0.014)');
      g.addColorStop(1, 'rgba(9, 9, 11, 0)');
    } else if (theme === 'rose-night') {
      g.addColorStop(0, 'rgba(242, 182, 193, 0.09)');
      g.addColorStop(0.48, 'rgba(229, 142, 158, 0.03)');
      g.addColorStop(1, 'rgba(20, 15, 18, 0)');
    } else {
      // warm-dark default: cozy candlelit amber projector glow
      g.addColorStop(0, 'rgba(243, 179, 122, 0.095)');
      g.addColorStop(0.48, 'rgba(229, 147, 101, 0.032)');
      g.addColorStop(1, 'rgba(14, 11, 10, 0)');
    }

    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  function drawPerspectiveGrid() {
    const isLight = theme === 'warm-light' || theme === 'light';
    const horizonY = height * 0.62 - cam.y * 0.42;
    const vanishX = width * 0.5 - cam.x * 0.75;
    const strokeRgb = isLight
      ? '92, 62, 46'
      : (theme === 'obsidian' ? '255, 255, 255' : (theme === 'rose-night' ? '248, 208, 218' : '255, 224, 196'));
    const baseAlpha = isLight ? 0.036 : 0.035;

    ctx.save();
    ctx.lineWidth = 1;

    const rows = 9;
    for (let i = 1; i <= rows; i++) {
      const t = Math.pow(i / rows, 2.25);
      const y = horizonY + t * (height - horizonY + 40);
      const alpha = baseAlpha * (0.15 + t * 0.85);
      ctx.strokeStyle = `rgba(${strokeRgb}, ${alpha.toFixed(4)})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const cols = 12;
    const spread = width * 1.45;
    for (let j = -cols; j <= cols; j++) {
      const bottomX = vanishX + (j / cols) * spread;
      const distFactor = Math.max(0.25, 1 - Math.abs(j) / (cols + 2));
      const grad = ctx.createLinearGradient(vanishX, horizonY, bottomX, height);
      grad.addColorStop(0, `rgba(${strokeRgb}, 0)`);
      grad.addColorStop(0.35, `rgba(${strokeRgb}, ${(baseAlpha * 0.45 * distFactor).toFixed(4)})`);
      grad.addColorStop(1, `rgba(${strokeRgb}, ${(baseAlpha * distFactor).toFixed(4)})`);
      ctx.strokeStyle = grad;
      ctx.beginPath();
      ctx.moveTo(vanishX, horizonY);
      ctx.lineTo(bottomX, height + 20);
      ctx.stroke();
    }

    ctx.restore();
  }

  function render() {
    if (paused) {
      rafId = null;
      return;
    }

    ctx.clearRect(0, 0, width, height);
    cam.x += (cam.tx - cam.x) * 0.05;
    cam.y += (cam.ty - cam.y) * 0.05;

    drawZenithLight();
    drawPerspectiveGrid();

    if (!reducedMotion) {
      rafId = requestAnimationFrame(render);
    } else {
      rafId = null;
    }
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  if (!reducedMotion) {
    rafId = requestAnimationFrame(render);
  } else {
    render();
  }

  return {
    setTheme(nextTheme) {
      theme = nextTheme || 'warm-dark';
      if (reducedMotion) render();
    },
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}

export function fireCinemaConfetti(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const colors = ['#f6c99e', '#e59365', '#f43f5e', '#fbf6f0', '#10b981'];
  const pieces = Array.from({ length: 85 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.45;
    const speed = 5.4 + Math.random() * 9.5;
    return {
      x: w * 0.5 + (Math.random() - 0.5) * 120,
      y: h * 0.52,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.2,
      w: 5 + Math.random() * 6,
      h: 7 + Math.random() * 7,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.22,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1
    };
  });

  let frame = 0;
  function tick() {
    frame++;
    ctx.clearRect(0, 0, w, h);
    let alive = false;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.21;
      p.vx *= 0.99;
      p.rot += p.vrot;
      if (frame > 65) p.alpha = Math.max(0, p.alpha - 0.025);
      if (p.alpha > 0 && p.y < h + 40) alive = true;

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (alive && frame < 150) {
      requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
  }
  requestAnimationFrame(tick);
}
