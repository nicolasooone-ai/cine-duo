// ============================================================================
// CinéDuo — Vue "Le Bocal" (Watchlist vide par défaut + Retrait facile + Roue 3D + Veto)
// ============================================================================

import { JAR_META, computeEndTime, formatDuration } from '../data/movies.js?v=10';
import { getInitialPosterUrl } from '../services/posterService.js?v=10';
import { searchUniversalMovies } from '../services/infiniteCatalog.js?v=10';
import { pickOneWithRandomness } from '../services/recommendationEngine.js?v=10';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js?v=10';

export function renderJarsView(container, ctx) {
  const { store, celebrateMovie, showToast } = ctx;

  let activeJar = 'all';
  let currentAngle = 0;
  let spinning = false;
  let selectedMovie = null;
  let excludedIds = new Set();
  let vetoFlipping = false;
  let searchQuery = '';
  let liveResults = [];
  let liveLoading = false;
  let spinRaf = null;

  function computeRingGeometry(count) {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const isSmall = vw < 560;
    const cardW = isSmall ? 116 : 148;
    const cardH = Math.round(cardW * 1.48);
    const safeCount = Math.max(3, count);
    const idealRadius = Math.round(((cardW + 18) / 2) / Math.tan(Math.PI / safeCount));
    const maxRadius = isSmall ? 195 : 320;
    const minRadius = isSmall ? 130 : 185;
    const radius = Math.max(minRadius, Math.min(maxRadius, idealRadius));
    return { cardW, cardH, radius };
  }

  function spinCylinder3D(items, isVetoReroll = false) {
    if (spinning || items.length < 2) return;
    const candidates = items.filter((m) => !excludedIds.has(m.id));
    const pool = candidates.length > 0 ? candidates : items;
    const target = pickOneWithRandomness(pool, store.getState(), { excludeId: selectedMovie?.id }) || pool[0];
    const targetIdx = items.findIndex((m) => m.id === target.id);
    if (targetIdx < 0) return;

    spinning = true;
    selectedMovie = null;

    const stepDeg = 360 / items.length;
    const targetModAngle = -targetIdx * stepDeg;
    const extraTurns = (3 + Math.floor(Math.random() * 2)) * 360;
    const startAngle = currentAngle;
    const currentMod = ((startAngle % 360) + 360) % 360;
    const wantedMod = ((targetModAngle % 360) + 360) % 360;
    let delta = wantedMod - currentMod;
    if (delta > 0) delta -= 360;
    const endAngle = startAngle - extraTurns + delta;

    const duration = isVetoReroll ? 2900 : 3200;
    const startTime = performance.now();

    const ringEl = container.querySelector('#jar-ring-3d');
    const spinBtn = container.querySelector('#jar-spin-btn');
    if (spinBtn) {
      spinBtn.disabled = true;
      spinBtn.textContent = isVetoReroll ? 'Tirage définitif en cours…' : 'Tirage en cours…';
    }

    function easeOutQuint(t) {
      return 1 - Math.pow(1 - t, 5);
    }

    function tick(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = easeOutQuint(t);
      currentAngle = startAngle + (endAngle - startAngle) * eased;
      if (ringEl) {
        ringEl.style.setProperty('--ring-angle', `${currentAngle.toFixed(2)}deg`);
      }
      if (t < 1) {
        spinRaf = requestAnimationFrame(tick);
      } else {
        spinning = false;
        selectedMovie = target;
        store.incrementStat('jarSpins');
        store.logActivity({
          type: 'spin',
          title: `Tirage du Bocal : « ${target.title} »`,
          detail: isVetoReroll ? 'Tirage définitif après Jeton Veto' : 'Tiré au sort dans la roue 3D',
          movie: target
        });
        render();
      }
    }

    spinRaf = requestAnimationFrame(tick);
  }

  function handleVeto(items) {
    if (spinning || !selectedMovie || !store.canUseVetoTonight()) return;
    excludedIds.add(selectedMovie.id);
    store.consumeVeto();
    store.incrementStat('vetosUsed');
    store.logActivity({
      type: 'veto',
      title: `Jeton Veto utilisé sur « ${selectedMovie.title} »`,
      detail: 'Relance unique de la roue du Bocal',
      movie: selectedMovie
    });
    vetoFlipping = true;
    render();
    showToast(`Jeton Veto utilisé — « ${selectedMovie.title} » écarté pour ce soir.`);

    setTimeout(() => {
      vetoFlipping = false;
      spinCylinder3D(items, true);
    }, 820);
  }

  function render() {
    const jarItems = store.getJarMovies(activeJar);
    const ringItems = jarItems.slice(0, 12);

    const { cardW, cardH, radius } = computeRingGeometry(ringItems.length);
    const stepDeg = ringItems.length > 0 ? 360 / ringItems.length : 0;
    const canVeto = store.canUseVetoTonight();

    const q = searchQuery.trim().toLowerCase();
    const localSuggestions = q.length >= 2
      ? store.getAllKnownMovies()
        .filter((m) => m.title.toLowerCase().includes(q) || (m.originalTitle || '').toLowerCase().includes(q))
        .slice(0, 6)
      : [];

    const addJarTarget = activeJar === 'all' ? 'must' : activeJar;

    container.innerHTML = `
      <div class="view-enter">
        <div class="mood-header">
          <div>
            <span class="eyebrow">Votre liste à deux · Roue &amp; Veto</span>
            <h1 class="display-title">Le Bocal</h1>
            <p class="lead-copy">
              Ajoutez vos idées de films au fil de la semaine, puis tirez au sort dans la roue 3D avec un jeton Veto unique.
            </p>
          </div>
          ${jarItems.length > 0 ? `
            <button type="button" id="jar-clear-all" class="btn btn-ghost btn-sm">
              Vider ${activeJar === 'all' ? 'tout le bocal' : 'cette section'} (${jarItems.length})
            </button>
          ` : ''}
        </div>

        <div class="jar-tabs" role="tablist" aria-label="Filtrer le bocal">
          ${JAR_META.map((j) => {
            const count = store.getJarMovies(j.id).length;
            return `
              <button type="button" role="tab" aria-selected="${activeJar === j.id}" class="filter-chip ${activeJar === j.id ? 'is-active' : ''}" data-jar-tab="${j.id}">
                <span>${escapeHtml(j.label)}</span>
                <span class="tabular" style="opacity:0.7">(${count})</span>
              </button>
            `;
          }).join('')}
        </div>

        ${ringItems.length >= 2 ? `
          <section class="jar-wheel-panel" aria-label="Roue cylindrique 3D du bocal">
            <div class="jar-stage-3d">
              <span class="jar-stage-pointer">Sélection du soir</span>
              <div
                id="jar-ring-3d"
                class="jar-ring-3d"
                style="--ring-card-w:${cardW}px; --ring-card-h:${cardH}px; --ring-radius:${radius}px; --ring-angle:${currentAngle.toFixed(2)}deg;"
              >
                ${ringItems.map((m, idx) => `
                  <div class="jar-ring-item ${selectedMovie && selectedMovie.id === m.id ? 'is-selected' : ''}" style="--item-angle:${(idx * stepDeg).toFixed(2)}deg;">
                    <div class="jar-ring-card" data-open-movie="${escapeHtml(m.id)}" role="button" tabindex="0">
                      <img src="${escapeHtml(getInitialPosterUrl(m))}" data-poster-id="${escapeHtml(m.id)}" alt="${escapeHtml(m.title)}" />
                      <div class="jar-ring-card__cap">${escapeHtml(m.title)}</div>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="jar-wheel-controls">
              <button type="button" id="jar-spin-btn" class="btn btn-primary btn-lg" ${spinning ? 'disabled' : ''}>
                ${selectedMovie ? 'Relancer le tirage' : 'Tirer notre film du soir'}
              </button>
            </div>

            <div class="veto-bar">
              <div class="veto-coin-stage" aria-hidden="true">
                <div class="veto-coin-3d ${vetoFlipping ? 'is-spinning' : (!canVeto ? 'is-spent' : '')}">
                  <div class="veto-coin__face veto-coin__face--front">
                    <strong>VETO</strong>
                    <span>×1 SOIR</span>
                  </div>
                  <div class="veto-coin__face veto-coin__face--back">
                    <span>VETO<br/>UTILISÉ</span>
                  </div>
                </div>
              </div>
              <div style="text-align:left;max-width:340px">
                <strong style="display:block;font-size:0.88rem">
                  ${canVeto ? '1 Jeton Veto disponible ce soir' : 'Jeton Veto déjà utilisé ce soir'}
                </strong>
                <span style="font-size:0.8rem;color:var(--text-secondary)">
                  ${canVeto
                    ? 'Si le film tiré ne convient pas, utilisez ce jeton pour relancer une unique fois.'
                    : 'Le jeton se recharge demain.'}
                </span>
              </div>
              ${canVeto && selectedMovie ? `
                <button type="button" id="jar-use-veto" class="btn btn-secondary btn-sm">Utiliser le Veto</button>
              ` : (!canVeto ? `
                <button type="button" id="jar-reset-veto" class="btn btn-ghost btn-sm" title="Recharger le jeton">Recharger</button>
              ` : '')}
            </div>

            ${selectedMovie ? `
              <div class="inline-banner" style="width:100%;max-width:740px;margin:4px 0 0">
                <div>
                  <strong style="font-family:var(--font-display);font-size:1.15rem;display:block">${escapeHtml(selectedMovie.title)}</strong>
                  <span style="font-size:0.84rem;color:var(--text-secondary)">
                    ${formatDuration(selectedMovie.duration)} · Fin à <strong>${computeEndTime(selectedMovie.duration).formatted}</strong>
                  </span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px">
                  <button type="button" id="jar-watch-selected" class="btn btn-primary btn-sm">Regarder</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-open-movie="${escapeHtml(selectedMovie.id)}">Synopsis &amp; Trailer</button>
                </div>
              </div>
            ` : ''}
          </section>
        ` : ''}

        <section aria-label="Ajouter un film au bocal">
          <h2 class="section-heading">Ajouter un film</h2>
          <p class="lead-copy">Recherchez n'importe quel film ou cliquez sur le cœur sur une affiche.</p>
          <form id="jar-search-form" class="search-bar">
            <div class="search-input-wrap">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <input id="jar-search-input" class="search-input" type="search" value="${escapeHtml(searchQuery)}" placeholder="Ex. Titanic, Ratatouille, Dune, Harry Potter…" autocomplete="off" />
            </div>
            <button type="submit" class="btn btn-secondary" ${liveLoading ? 'disabled' : ''}>
              ${liveLoading ? 'Recherche…' : 'Chercher'}
            </button>
          </form>

          ${(localSuggestions.length > 0 || liveResults.length > 0) ? `
            <div class="chip-row" style="margin-bottom:20px">
              ${[...localSuggestions, ...liveResults.filter((lr) => !localSuggestions.some((ls) => ls.title.toLowerCase() === lr.title.toLowerCase()))]
                .slice(0, 8)
                .map((m) => {
                  const already = store.isInJar(m.id);
                  return `
                    <button type="button" class="filter-chip ${already ? 'is-active' : ''}" data-quick-add="${escapeHtml(m.id)}">
                      <span>${already ? '✓' : '+'} ${escapeHtml(m.title)} (${m.year})</span>
                    </button>
                  `;
                }).join('')}
            </div>
          ` : ''}
        </section>

        <section style="margin-top:22px" aria-label="Contenu du bocal">
          <h2 class="section-heading">Dans votre bocal (${jarItems.length})</h2>
          ${jarItems.length === 0 ? `
            <div class="curtain-panel" style="margin-top:14px">
              <h3 class="section-heading" style="font-size:1.25rem">Votre bocal est vide</h3>
              <p class="lead-copy" style="text-align:center">
                Ajoutez vos films via la recherche ci-dessus ou en cliquant sur le cœur d'une affiche. Dès 2 films, la roue 3D apparaît.
              </p>
              <button type="button" class="btn btn-primary" data-route="explorer">Ouvrir le catalogue →</button>
            </div>
          ` : `
            <div class="catalog-grid">
              ${jarItems.map((m) => `
                <div style="display:flex;flex-direction:column;gap:8px">
                  ${renderPosterCardHTML(m, { inJar: true })}
                  <div style="display:flex;gap:6px">
                    <select class="filter-chip" style="flex:1;min-width:0;justify-content:center" data-move-jar="${escapeHtml(m.id)}" aria-label="Catégorie bocal pour ${escapeHtml(m.title)}">
                      ${JAR_META.filter((j) => j.id !== 'all').map((j) => `
                        <option value="${j.id}" ${m._jar === j.id ? 'selected' : ''}>${escapeHtml(j.label)}</option>
                      `).join('')}
                    </select>
                    <button type="button" class="btn btn-ghost btn-sm" style="padding:0 11px" data-remove-jar="${escapeHtml(m.id)}" title="Retirer du bocal">✕</button>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </section>
      </div>
    `;

    container.querySelectorAll('[data-jar-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeJar = btn.dataset.jarTab;
        selectedMovie = null;
        currentAngle = 0;
        render();
      });
    });

    container.querySelector('#jar-clear-all')?.addEventListener('click', () => {
      store.clearJar(activeJar);
      selectedMovie = null;
      showToast('Bocal vidé.');
    });

    container.querySelector('#jar-spin-btn')?.addEventListener('click', () => spinCylinder3D(ringItems, false));
    container.querySelector('#jar-use-veto')?.addEventListener('click', () => handleVeto(ringItems));

    container.querySelector('#jar-reset-veto')?.addEventListener('click', () => {
      store.resetVeto();
      excludedIds.clear();
      showToast('Jeton Veto rechargé.');
      render();
    });

    container.querySelector('#jar-watch-selected')?.addEventListener('click', () => {
      if (selectedMovie) celebrateMovie(selectedMovie, 'Tiré au sort dans votre Bocal.');
    });

    const searchInput = container.querySelector('#jar-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        if (searchQuery.trim().length < 2) liveResults = [];
        render();
        const fresh = container.querySelector('#jar-search-input');
        if (fresh) { fresh.focus(); fresh.setSelectionRange(fresh.value.length, fresh.value.length); }
      });
    }

    container.querySelector('#jar-search-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (searchQuery.trim().length < 2) return;
      liveLoading = true;
      render();
      try {
        liveResults = await searchUniversalMovies(searchQuery);
        if (liveResults.length === 0) showToast('Aucun film trouvé pour cette recherche.');
      } catch {
        showToast('Recherche en ligne indisponible hors connexion.');
      } finally {
        liveLoading = false;
        render();
      }
    });

    container.querySelectorAll('[data-quick-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.quickAdd;
        const movie = localSuggestions.find((m) => m.id === id) || liveResults.find((m) => m.id === id);
        if (!movie) return;
        if (store.isInJar(movie.id)) {
          store.removeFromJar(movie.id);
          showToast(`« ${movie.title} » retiré du bocal.`);
        } else {
          store.addToJar(movie, addJarTarget);
          showToast(`« ${movie.title} » ajouté au bocal.`);
        }
      });
    });

    container.querySelectorAll('[data-remove-jar]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = btn.dataset.removeJar;
        const m = store.findMovieById(id);
        store.removeFromJar(id);
        showToast(m ? `« ${m.title} » retiré du bocal.` : 'Film retiré du bocal.');
      });
    });

    container.querySelectorAll('[data-move-jar]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const m = store.findMovieById(sel.dataset.moveJar);
        if (m) {
          store.addToJar(m, sel.value);
          showToast(`Déplacé vers « ${JAR_META.find((j) => j.id === sel.value)?.label || sel.value} »`);
        }
      });
    });
  }

  render();

  return () => {
    if (spinRaf) cancelAnimationFrame(spinRaf);
  };
}
