// ============================================================================
// CinéDuo — Delegated 3D Card Tilt & Collector Poster Card Renderer
// Isolated 3D perspective wrap so flat 2D heart button is NEVER occluded
// ============================================================================

import { computeEndTime, formatDuration } from '../data/movies.js?v=12';
import { getInitialPosterUrl } from '../services/posterService.js?v=12';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderHeartIconSVG(filled) {
  return `<svg viewBox="0 0 24 24" width="17" height="17" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>`;
}

export function initTilt3D() {
  if (typeof window === 'undefined') return;
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (reducedMotion || isCoarse) return;

  let activeEl = null;

  function resetCard(el) {
    if (!el) return;
    el.classList.remove('is-tilting');
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--scale', '1');
    el.style.setProperty('--glare-opacity', '0');
  }

  document.addEventListener('pointermove', (e) => {
    if (e.target && e.target.closest && e.target.closest('[data-toggle-jar]')) {
      if (activeEl) {
        resetCard(activeEl);
        activeEl = null;
      }
      return;
    }

    const card = e.target && e.target.closest ? e.target.closest('[data-tilt3d]') : null;
    if (activeEl && activeEl !== card) {
      resetCard(activeEl);
      activeEl = null;
    }
    if (!card) return;
    activeEl = card;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const maxTilt = Number(card.dataset.tiltMax) || 9;
    const rx = ((0.5 - py) * 2 * maxTilt).toFixed(2);
    const ry = ((px - 0.5) * 2 * maxTilt).toFixed(2);

    card.classList.add('is-tilting');
    card.style.setProperty('--rx', `${rx}deg`);
    card.style.setProperty('--ry', `${ry}deg`);
    card.style.setProperty('--scale', '1.025');
    card.style.setProperty('--glare-x', `${(px * 100).toFixed(1)}%`);
    card.style.setProperty('--glare-y', `${(py * 100).toFixed(1)}%`);
    card.style.setProperty('--glare-opacity', '1');
  }, { passive: true });

  document.addEventListener('pointerleave', () => {
    if (activeEl) {
      resetCard(activeEl);
      activeEl = null;
    }
  });
}

/**
 * Collector 3D movie poster card HTML.
 * `.poster-card` lives inside isolated `.poster-card-3d-wrap` (with perspective),
 * while `.poster-jar-btn` sits AFTER it in flat 2D stacking space (z-index: 40).
 */
export function renderPosterCardHTML(movie, options = {}) {
  const {
    inJar = false,
    showJarBtn = true,
    showEndTime = true,
    clickableDetail = true,
    compact = false,
    affinityHint = ''
  } = options;

  const poster = getInitialPosterUrl(movie);
  const endTime = computeEndTime(movie.duration).formatted;
  const dur = formatDuration(movie.duration);
  const actionAttr = clickableDetail ? `data-open-movie="${escapeHtml(movie.id)}"` : '';

  return `
    <div class="poster-card-stage">
      <div class="poster-card-3d-wrap">
        <div class="poster-card" data-tilt3d ${actionAttr} role="button" tabindex="0" aria-label="Voir la fiche de ${escapeHtml(movie.title)}">
          <div class="poster-card__surface img-skeleton">
            <img
              class="poster-card__img"
              src="${escapeHtml(poster)}"
              data-poster-id="${escapeHtml(movie.id)}"
              alt="Affiche de ${escapeHtml(movie.title)}"
              loading="lazy"
            />
            <div class="poster-card__scrim"></div>
          </div>
          <div class="poster-card__glare"></div>
          <div class="poster-card__top-badge">
            <span class="poster-score-pill">★ ${Number(movie.rating || 7.5).toFixed(1)}</span>
            ${showEndTime && !showJarBtn ? `<span class="poster-endtime-pill" data-endtime-dur="${movie.duration}">Fin ${endTime}</span>` : ''}
          </div>
          ${clickableDetail && !compact ? `
            <div class="poster-hover-pill" aria-hidden="true">▶ Synopsis &amp; Trailer</div>
          ` : ''}
          <div class="poster-card__bottom">
            ${affinityHint && !compact ? `<div class="poster-affinity-tag">✦ ${escapeHtml(affinityHint)}</div>` : ''}
            <h3 class="poster-card__title" data-movie-title-id="${escapeHtml(movie.id)}">${escapeHtml(movie.title)}</h3>
            <div class="poster-card__sub">
              <span>${movie.year || ''}</span>
              <span>·</span>
              <span>${dur}</span>
              ${showEndTime && !compact ? `<span>·</span><span data-endtime-dur="${movie.duration}">Fin ${endTime}</span>` : ''}
            </div>
          </div>
        </div>
      </div>
      ${showJarBtn ? `
        <button
          type="button"
          class="poster-jar-btn ${inJar ? 'is-in-jar' : ''}"
          data-toggle-jar="${escapeHtml(movie.id)}"
          aria-pressed="${inJar ? 'true' : 'false'}"
          aria-label="${inJar ? 'Retirer du bocal' : 'Ajouter au bocal'}"
          title="${inJar ? 'Retirer du bocal' : 'Ajouter au bocal'}"
        >${renderHeartIconSVG(inJar)}</button>
      ` : ''}
    </div>
  `;
}
