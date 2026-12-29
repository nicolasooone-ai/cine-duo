// ============================================================================
// CinéDuo — Organic Silk Ribbons & Pale Rose / Beige 3D Bokeh Stage (Awwwards)
// ============================================================================

export function initStage3D(canvas) {
  if (!canvas) return { setTheme() {}, destroy() {} };
  const ctx = canvas.getContext('2d');
  if (!ctx) return { setTheme() {}, destroy() {} };

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = null;
  let paused = false;

  const cam = { x: 0, y: 0, tx: 0, ty: 0 };
  const FOV = 560;
  const DEPTH = 960;
  const PARTICLE_COUNT = reducedMotion ? 22 : 68;

  const particles = Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
    x: (Math.random() - 0.5) * 1700,
    y: (Math.random() - 0.5) * 1150,
    z: Math.random() * DEPTH + 60,
    vx: (Math.random() - 0.5) * 0.14,
    vy: -0.06 - Math.random() * 0.18,
    vz: -0.26 - Math.random() * 0.42,
    radius: 1.8 + Math.random() * 4.8,
    hueType: i % 4,
    phase: Math.random() * Math.PI * 2
  }));

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function onPointerMove(e) {
    if (reducedMotion || width === 0 || height === 0) return;
    cam.tx = ((e.clientX / width) - 0.5) * 135;
    cam.ty = ((e.clientY / height) - 0.5) * 85;
  }

  function onVisibility() {
    paused = document.hidden;
    if (!paused && !rafId) {
      rafId = requestAnimationFrame(render);
    }
  }

  function drawSilkBloom(x, y, radius, stops) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    stops.forEach(([pos, color]) => g.addColorStop(pos, color));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  function drawSilkRibbons(t, isLight) {
    // Delicate translucent floating silk curve ribbons (editorial Awwwards touch)
    ctx.save();
    for (let r = 0; r < 2; r++) {
      ctx.beginPath();
      const baseY = height * (r === 0 ? 0.30 : 0.72);
      for (let x = -40; x <= width + 40; x += 48) {
        const wave = Math.sin(x * 0.0028 + t * 0.00045 + r * 2.2) * 44
          + Math.cos(x * 0.0014 - t * 0.0003 + r) * 26
          - cam.y * 0.14;
        if (x === -40) ctx.moveTo(x, baseY + wave);
        else ctx.lineTo(x, baseY + wave);
      }
      ctx.strokeStyle = isLight
        ? (r === 0 ? 'rgba(204, 134, 144, 0.14)' : 'rgba(196, 166, 144, 0.16)')
        : (r === 0 ? 'rgba(230, 174, 181, 0.10)' : 'rgba(228, 204, 185, 0.09)');
      ctx.lineWidth = r === 0 ? 1.4 : 1.1;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawAtmosphericWash(t) {
    const isLight = theme === 'light';
    const maxDim = Math.max(width, height);

    // 1. Pale Petal Blush Cloud (top-right)
    drawSilkBloom(
      width * (0.80 + Math.sin(t * 0.00022) * 0.07) - cam.x * 0.32,
      height * (0.16 + Math.cos(t * 0.00018) * 0.06) - cam.y * 0.32,
      maxDim * 0.58,
      isLight
        ? [[0, 'rgba(236, 182, 189, 0.36)'], [0.48, 'rgba(234, 206, 194, 0.16)'], [1, 'rgba(246, 239, 233, 0)']]
        : [[0, 'rgba(230, 174, 181, 0.16)'], [0.48, 'rgba(200, 134, 144, 0.07)'], [1, 'rgba(21, 17, 18, 0)']]
    );

    // 2. Warm Oat Beige & Rose Mist (center-left)
    drawSilkBloom(
      width * (0.16 + Math.cos(t * 0.00019) * 0.08) + cam.x * 0.24,
      height * (0.48 + Math.sin(t * 0.00016) * 0.07) - cam.y * 0.18,
      maxDim * 0.52,
      isLight
        ? [[0, 'rgba(232, 206, 186, 0.34)'], [0.52, 'rgba(238, 194, 202, 0.14)'], [1, 'rgba(246, 239, 233, 0)']]
        : [[0, 'rgba(228, 204, 185, 0.12)'], [0.5, 'rgba(214, 152, 162, 0.06)'], [1, 'rgba(21, 17, 18, 0)']]
    );

    // 3. Soft Sage / Pearl Balance (bottom-right)
    drawSilkBloom(
      width * (0.74 + Math.sin(t * 0.00015) * 0.07) + cam.x * 0.2,
      height * (0.86 + Math.cos(t * 0.00021) * 0.05) + cam.y * 0.22,
      maxDim * 0.48,
      isLight
        ? [[0, 'rgba(226, 178, 188, 0.26)'], [0.55, 'rgba(204, 218, 210, 0.12)'], [1, 'rgba(246, 239, 233, 0)']]
        : [[0, 'rgba(182, 146, 158, 0.12)'], [0.55, 'rgba(137, 196, 174, 0.05)'], [1, 'rgba(21, 17, 18, 0)']]
    );
  }

  function render(t) {
    if (paused) {
      rafId = null;
      return;
    }

    ctx.clearRect(0, 0, width, height);
    cam.x += (cam.tx - cam.x) * 0.04;
    cam.y += (cam.ty - cam.y) * 0.04;

    const isLight = theme === 'light';
    drawAtmosphericWash(t);
    drawSilkRibbons(t, isLight);

    const cx = width * 0.5;
    const cy = height * 0.5;

    const lightColors = [
      [204, 134, 144], // dusty rose
      [226, 178, 184], // pale petal
      [198, 168, 146], // warm sand beige
      [152, 182, 168]  // muted sage
    ];
    const darkColors = [
      [234, 184, 190], // pale blush
      [228, 204, 185], // champagne linen
      [206, 144, 154], // rosewood mist
      [176, 198, 188]  // soft celadon
    ];
    const palette = isLight ? lightColors : darkColors;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!reducedMotion) {
        p.x += p.vx;
        p.y += p.vy;
        p.z += p.vz;
        if (p.z < 40) {
          p.z = DEPTH;
          p.x = (Math.random() - 0.5) * 1700;
          p.y = (Math.random() - 0.5) * 1150;
        }
        if (p.y < -650) p.y = 650;
      }

      const scale = FOV / (FOV + p.z);
      const sx = cx + (p.x - cam.x) * scale;
      const sy = cy + (p.y - cam.y) * scale;
      if (sx < -50 || sx > width + 50 || sy < -50 || sy > height + 50) continue;

      const size = Math.max(0.9, p.radius * scale * 1.5);
      const depthAlpha = Math.min(1, Math.max(0, 1 - p.z / DEPTH));
      const twinkle = 0.65 + 0.35 * Math.sin(t * 0.0017 + p.phase);
      const alpha = depthAlpha * twinkle * (isLight ? 0.38 : 0.48);
      const [r, g, b] = palette[p.hueType];

      if (size > 2.1) {
        const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, size * 3.8);
        halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha * 0.68})`);
        halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(sx, sy, size * 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, size, 0, Math.PI * 2);
      ctx.fill();
    }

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
  rafId = requestAnimationFrame(render);

  return {
    setTheme(nextTheme) {
      theme = nextTheme === 'dark' ? 'dark' : 'light';
      if (reducedMotion) render(performance.now());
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

  const colors = ['#e6aeb5', '#c97b84', '#e8d2c0', '#f7ebe3', '#96bfa9', '#ffffff'];
  const pieces = Array.from({ length: 90 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
    const speed = 5.2 + Math.random() * 10;
    return {
      x: w * 0.5 + (Math.random() - 0.5) * 130,
      y: h * 0.52,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.2,
      w: 5 + Math.random() * 6,
      h: 7 + Math.random() * 8,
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
