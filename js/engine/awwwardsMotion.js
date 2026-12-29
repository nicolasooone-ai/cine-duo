// ============================================================================
// CinéDuo — Awwwards Micro-Interactions (Magnetic Pull, Cursor Halo, View Transitions)
// ============================================================================

export function withViewTransition(updateFn) {
  if (typeof document !== 'undefined' && typeof document.startViewTransition === 'function') {
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
      try {
        document.startViewTransition(() => updateFn());
        return;
      } catch {
        // Fallback smoothly
      }
    }
  }
  updateFn();
}

export function initAwwwardsMotion() {
  if (typeof window === 'undefined') return;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (reduced || coarse) return;

  // 1. Soft Lerp Cursor Halo
  const halo = document.getElementById('cursor-halo');
  let hx = window.innerWidth * 0.5;
  let hy = window.innerHeight * 0.5;
  let tx = hx;
  let ty = hy;
  let haloActive = false;

  function animateHalo() {
    if (halo && haloActive) {
      hx += (tx - hx) * 0.11;
      hy += (ty - hy) * 0.11;
      halo.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy.toFixed(1)}px, 0)`;
    }
    requestAnimationFrame(animateHalo);
  }
  if (halo) requestAnimationFrame(animateHalo);

  // 2. Delegated Magnetic Pull on Primary CTAs & Tactile Mode Buttons
  let magTarget = null;

  function releaseMag(el) {
    if (!el) return;
    el.style.removeProperty('--mag-x');
    el.style.removeProperty('--mag-y');
    el.classList.remove('is-magnetic-active');
  }

  document.addEventListener('pointermove', (e) => {
    tx = e.clientX;
    ty = e.clientY;
    if (halo && !haloActive) {
      haloActive = true;
      halo.style.opacity = '1';
    }

    const candidate = e.target && e.target.closest
      ? e.target.closest('.btn-primary, .btn-secondary, .theme-toggle, .couple-pill')
      : null;

    if (magTarget && magTarget !== candidate) {
      releaseMag(magTarget);
      magTarget = null;
    }
    if (!candidate || candidate.disabled) return;
    magTarget = candidate;
    const rect = candidate.getBoundingClientRect();
    const dx = Math.max(-10, Math.min(10, (e.clientX - (rect.left + rect.width / 2)) * 0.22));
    const dy = Math.max(-8, Math.min(8, (e.clientY - (rect.top + rect.height / 2)) * 0.22));
    candidate.classList.add('is-magnetic-active');
    candidate.style.setProperty('--mag-x', `${dx.toFixed(2)}px`);
    candidate.style.setProperty('--mag-y', `${dy.toFixed(2)}px`);
  }, { passive: true });

  document.addEventListener('pointerleave', () => {
    if (halo) {
      haloActive = false;
      halo.style.opacity = '0';
    }
    if (magTarget) {
      releaseMag(magTarget);
      magTarget = null;
    }
  });
}
