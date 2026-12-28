// ============================================================================
// CinéDuo — Interactive 3D Cinema Atmosphere Stage (Perspective Projection)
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
  const DEPTH = 950;
  const PARTICLE_COUNT = reducedMotion ? 26 : 72;

  const particles = Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
    x: (Math.random() - 0.5) * 1600,
    y: (Math.random() - 0.5) * 1100,
    z: Math.random() * DEPTH + 60,
    vx: (Math.random() - 0.5) * 0.16,
    vy: -0.08 - Math.random() * 0.22,
    vz: -0.35 - Math.random() * 0.55,
    radius: 1.4 + Math.random() * 3.8,
    hueType: i % 3,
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
    cam.tx = ((e.clientX / width) - 0.5) * 140;
    cam.ty = ((e.clientY / height) - 0.5) * 90;
  }

  function onVisibility() {
    paused = document.hidden;
    if (!paused && !rafId) {
      rafId = requestAnimationFrame(render);
    }
  }

  function drawVolumetricBeams(t) {
    const isLight = theme === 'light';

    // Top-right warm projector bloom
    const bx1 = width * (0.82 + Math.sin(t * 0.00025) * 0.06) - cam.x * 0.35;
    const by1 = height * (0.14 + Math.cos(t * 0.00021) * 0.05) - cam.y * 0.35;
    const r1 = Math.max(width, height) * 0.52;
    const g1 = ctx.createRadialGradient(bx1, by1, 0, bx1, by1, r1);
    if (isLight) {
      g1.addColorStop(0, 'rgba(232, 162, 86, 0.22)');
      g1.addColorStop(0.5, 'rgba(222, 126, 92, 0.08)');
      g1.addColorStop(1, 'rgba(246, 242, 234, 0)');
    } else {
      g1.addColorStop(0, 'rgba(243, 181, 98, 0.16)');
      g1.addColorStop(0.45, 'rgba(233, 106, 84, 0.07)');
      g1.addColorStop(1, 'rgba(9, 9, 13, 0)');
    }
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, width, height);

    // Bottom-left velvet / prism glow
    const bx2 = width * (0.16 + Math.cos(t * 0.00019) * 0.07) + cam.x * 0.25;
    const by2 = height * (0.84 + Math.sin(t * 0.00023) * 0.05) + cam.y * 0.25;
    const r2 = Math.max(width, height) * 0.48;
    const g2 = ctx.createRadialGradient(bx2, by2, 0, bx2, by2, r2);
    if (isLight) {
      g2.addColorStop(0, 'rgba(208, 120, 96, 0.16)');
      g2.addColorStop(0.55, 'rgba(235, 198, 132, 0.07)');
      g2.addColorStop(1, 'rgba(246, 242, 234, 0)');
    } else {
      g2.addColorStop(0, 'rgba(116, 88, 196, 0.15)');
      g2.addColorStop(0.5, 'rgba(230, 126, 145, 0.05)');
      g2.addColorStop(1, 'rgba(9, 9, 13, 0)');
    }
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, width, height);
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
      [245, 190, 114], // warm amber dust
      [233, 106, 84],  // coral flare
      [218, 206, 255]  // soft starlight
    ];
    const lightColors = [
      [205, 130, 46],  // golden ochre
      [200, 78, 55],   // terracotta rose
      [158, 124, 82]   // warm bronze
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
          p.x = (Math.random() - 0.5) * 1600;
          p.y = (Math.random() - 0.5) * 1100;
        }
        if (p.y < -650) p.y = 650;
      }

      const scale = FOV / (FOV + p.z);
      const sx = cx + (p.x - cam.x) * scale;
      const sy = cy + (p.y - cam.y) * scale;
      if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;

      const size = Math.max(0.7, p.radius * scale * 1.45);
      const depthAlpha = Math.min(1, Math.max(0, 1 - p.z / DEPTH));
      const twinkle = 0.65 + 0.35 * Math.sin(t * 0.0018 + p.phase);
      const alpha = depthAlpha * twinkle * (isLight ? 0.34 : 0.52);
      const [r, g, b] = palette[p.hueType];

      // Soft bokeh halo for closer 3D particles
      if (size > 2.1) {
        const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, size * 3.4);
        halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha * 0.72})`);
        halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(sx, sy, size * 3.4, 0, Math.PI * 2);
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

/**
 * Cinema golden confetti burst for Duel winner & Tonight Movie celebration.
 */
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

  const colors = ['#f5be72', '#e96a54', '#ffe5a3', '#e67e91', '#5bd6a2', '#ffffff'];
  const pieces = Array.from({ length: 85 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.45;
    const speed = 5 + Math.random() * 10;
    return {
      x: w * 0.5 + (Math.random() - 0.5) * 120,
      y: h * 0.52,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2,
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
    if (alive && frame < 145) {
      requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, w, h);
    }
  }
  requestAnimationFrame(tick);
}
