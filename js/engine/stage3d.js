// ============================================================================
// CinéDuo — Interactive 3D Astral Aurora & Perspective Bokeh Stage (2026)
// ============================================================================

export function initStage3D(canvas) {
  if (!canvas) return { setTheme() {}, destroy() {} };
  const ctx = canvas.getContext('2d');
  if (!ctx) return { setTheme() {}, destroy() {} };

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = null;
  let paused = false;

  const cam = { x: 0, y: 0, tx: 0, ty: 0 };
  const FOV = 540;
  const DEPTH = 980;
  const PARTICLE_COUNT = reducedMotion ? 28 : 88;

  const particles = Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
    x: (Math.random() - 0.5) * 1750,
    y: (Math.random() - 0.5) * 1200,
    z: Math.random() * DEPTH + 60,
    vx: (Math.random() - 0.5) * 0.16,
    vy: -0.08 - Math.random() * 0.24,
    vz: -0.32 - Math.random() * 0.55,
    radius: 1.5 + Math.random() * 4.2,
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
    cam.tx = ((e.clientX / width) - 0.5) * 155;
    cam.ty = ((e.clientY / height) - 0.5) * 95;
  }

  function onVisibility() {
    paused = document.hidden;
    if (!paused && !rafId) {
      rafId = requestAnimationFrame(render);
    }
  }

  function drawAuroraBloom(x, y, radius, stops) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    stops.forEach(([pos, color]) => g.addColorStop(pos, color));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }

  function drawVolumetricBeams(t) {
    const isLight = theme === 'light';
    const maxDim = Math.max(width, height);

    // 1. Electric Iris / Sapphire Aurora (top-right)
    drawAuroraBloom(
      width * (0.82 + Math.sin(t * 0.00024) * 0.07) - cam.x * 0.35,
      height * (0.14 + Math.cos(t * 0.00020) * 0.06) - cam.y * 0.35,
      maxDim * 0.58,
      isLight
        ? [[0, 'rgba(99, 68, 245, 0.17)'], [0.48, 'rgba(56, 189, 248, 0.08)'], [1, 'rgba(243, 245, 252, 0)']]
        : [[0, 'rgba(124, 92, 255, 0.22)'], [0.46, 'rgba(56, 189, 248, 0.08)'], [1, 'rgba(6, 8, 19, 0)']]
    );

    // 2. Vivid Berry Rose Glow (center-left)
    drawAuroraBloom(
      width * (0.16 + Math.cos(t * 0.00021) * 0.08) + cam.x * 0.28,
      height * (0.44 + Math.sin(t * 0.00018) * 0.07) - cam.y * 0.2,
      maxDim * 0.50,
      isLight
        ? [[0, 'rgba(230, 53, 120, 0.13)'], [0.5, 'rgba(168, 59, 242, 0.06)'], [1, 'rgba(243, 245, 252, 0)']]
        : [[0, 'rgba(255, 77, 141, 0.16)'], [0.5, 'rgba(168, 85, 247, 0.08)'], [1, 'rgba(6, 8, 19, 0)']]
    );

    // 3. Polar Cyan / Mint Halo (bottom-right)
    drawAuroraBloom(
      width * (0.72 + Math.sin(t * 0.00017) * 0.08) + cam.x * 0.22,
      height * (0.88 + Math.cos(t * 0.00023) * 0.05) + cam.y * 0.26,
      maxDim * 0.52,
      isLight
        ? [[0, 'rgba(14, 165, 138, 0.13)'], [0.55, 'rgba(2, 132, 199, 0.06)'], [1, 'rgba(243, 245, 252, 0)']]
        : [[0, 'rgba(46, 230, 197, 0.14)'], [0.52, 'rgba(56, 189, 248, 0.06)'], [1, 'rgba(6, 8, 19, 0)']]
    );
  }

  function render(t) {
    if (paused) {
      rafId = null;
      return;
    }

    ctx.clearRect(0, 0, width, height);
    cam.x += (cam.tx - cam.x) * 0.045;
    cam.y += (cam.ty - cam.y) * 0.045;

    drawVolumetricBeams(t);

    const cx = width * 0.5;
    const cy = height * 0.5;
    const isLight = theme === 'light';

    const darkColors = [
      [139, 110, 255], // electric iris
      [255, 77, 141],  // berry rose
      [56, 189, 248],  // glacier sky
      [46, 230, 197]   // aurora mint
    ];
    const lightColors = [
      [99, 68, 245],   // indigo violet
      [230, 53, 120],  // vivid rose
      [2, 132, 199],   // ocean sky
      [14, 165, 138]   // polar teal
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
          p.x = (Math.random() - 0.5) * 1750;
          p.y = (Math.random() - 0.5) * 1200;
        }
        if (p.y < -680) p.y = 680;
      }

      const scale = FOV / (FOV + p.z);
      const sx = cx + (p.x - cam.x) * scale;
      const sy = cy + (p.y - cam.y) * scale;
      if (sx < -50 || sx > width + 50 || sy < -50 || sy > height + 50) continue;

      const size = Math.max(0.8, p.radius * scale * 1.5);
      const depthAlpha = Math.min(1, Math.max(0, 1 - p.z / DEPTH));
      const twinkle = 0.62 + 0.38 * Math.sin(t * 0.002 + p.phase);
      const alpha = depthAlpha * twinkle * (isLight ? 0.32 : 0.60);
      const [r, g, b] = palette[p.hueType];

      if (size > 2.0) {
        const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, size * 3.8);
        halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha * 0.72})`);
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
      theme = nextTheme === 'light' ? 'light' : 'dark';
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

  const colors = ['#7c5cff', '#ff4d8d', '#2ee6c5', '#38bdf8', '#c084fc', '#ffffff'];
  const pieces = Array.from({ length: 95 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
    const speed = 5.5 + Math.random() * 10.5;
    return {
      x: w * 0.5 + (Math.random() - 0.5) * 130,
      y: h * 0.52,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.2,
      w: 5 + Math.random() * 6,
      h: 7 + Math.random() * 8,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.24,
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
      p.vy += 0.22;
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
