// ============================================================================
// CinéDuo — Vue Explorer, Recherche Mondiale Live & Carnet Ciné (Déjà vus)
// ============================================================================

import { MOOD_META } from '../data/movies.js';
import { hydrateMovieList, searchLiveMovies } from '../services/posterService.js';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js';

export function renderExplorerView(container, ctx) {
  const { state, filteredMovies, store, openMovieModal, showToast } = ctx;

  let activeTab = 'catalog'; // 'catalog' | 'diary'
  let moodFilter = 'all';
  let query = '';
  let liveResults = [];
  let liveSearching = false;

  function render() {
    if (activeTab === 'diary') {
      const watched = state.watched || [];
      container.innerHTML = `
        <div class="view-enter">
          <div class="mood-header">
            <div>
              <span class="eyebrow">♥ Votre historique à deux</span>
              <h1 class="display-title" style="margin-top:8px">Notre Carnet Ciné</h1>
              <p class="lead-copy">Tous les films que vous avez marqués comme vus (automatiquement masqués des prochains tirages).</p>
            </div>
            <div class="chip-row">
              <button type="button" class="filter-chip" data-exp-tab="catalog">Catalogue (${filteredMovies.length})</button>
              <button type="button" class="filter-chip is-active" data-exp-tab="diary">Carnet Ciné (${watched.length})</button>
            </div>
          </div>

          ${watched.length === 0 ? `
            <div class="curtain-panel">
              <h2 class="section-heading">Votre carnet est encore vierge</h2>
              <p class="lead-copy" style="text-align:center">
                Dès que vous cliquez sur « On regarde ça ! » ou « Marquer comme vu » sur une fiche, le film s'enregistre ici avec votre note complice.
              </p>
              <button type="button" class="btn btn-primary" data-exp-tab="catalog">Explorer les films</button>
            </div>
          ` : `
            <div class="podium-grid">
              ${watched.map((entry) => {
                const m = store.findMovieById(entry.movieId);
                const dateStr = new Date(entry.watchedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
                return `
                  <article class="podium-card-wrap">
                    <div class="podium-rank">
                      <span class="podium-rank-label">Vu le ${escapeHtml(dateStr)}</span>
                      <button type="button" class="btn btn-ghost btn-sm" data-unwatch="${escapeHtml(entry.movieId)}">Remettre en jeu</button>
                    </div>
                    ${m ? renderPosterCardHTML(m, { inJar: store.isInJar(m.id), showEndTime: false }) : `<h3>${escapeHtml(entry.title)}</h3>`}
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:6px">
                      <span style="font-size:0.82rem;color:var(--text-secondary)">Votre note :</span>
                      <div style="display:flex;gap:4px">
                        ${[1, 2, 3, 4, 5].map((s) => `
                          <button
                            type="button"
                            class="btn btn-ghost btn-sm"
                            style="min-height:30px;padding:0 8px;color:${s <= (entry.stars || 5) ? 'var(--accent-amber)' : 'var(--text-muted)'}"
                            data-rate-movie="${escapeHtml(entry.movieId)}"
                            data-rate-stars="${s}"
                            aria-label="Noter ${s} sur 5"
                          >★</button>
                        `).join('')}
                      </div>
                    </div>
                  </article>
                `;
              }).join('')}
            </div>
          `}
        </div>
      `;

      bindCommon();
      container.querySelectorAll('[data-unwatch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          store.unmarkWatched(btn.dataset.unwatch);
          showToast('Film remis dans les propositions !');
          render();
        });
      });
      container.querySelectorAll('[data-rate-movie]').forEach((btn) => {
        btn.addEventListener('click', () => {
          store.setWatchedStars(btn.dataset.rateMovie, Number(btn.dataset.rateStars));
          render();
        });
      });
      return;
    }

    // Catalog + Live Search
    const q = query.trim().toLowerCase();
    const localList = filteredMovies.filter((m) => {
      if (moodFilter !== 'all' && !(m.moods || []).includes(moodFilter)) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        (m.originalTitle || '').toLowerCase().includes(q) ||
        (m.genres || []).some((g) => g.toLowerCase().includes(q)) ||
        (m.pitch || '').toLowerCase().includes(q)
      );
    });

    hydrateMovieList(localList.slice(0, 18));

    container.innerHTML = `
      <div class="view-enter">
        <div class="mood-header">
          <div>
            <span class="eyebrow">✦ Catalogue complet &amp; Recherche en direct</span>
            <h1 class="display-title" style="margin-top:8px">Explorer le catalogue</h1>
          </div>
          <div class="chip-row">
            <button type="button" class="filter-chip is-active" data-exp-tab="catalog">Catalogue (${filteredMovies.length})</button>
            <button type="button" class="filter-chip" data-exp-tab="diary">Carnet Ciné (${state.watched.length})</button>
          </div>
        </div>

        <form id="exp-search-form" class="search-bar">
          <div class="search-input-wrap">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input id="exp-search-input" class="search-input" type="search" value="${escapeHtml(query)}" placeholder="Rechercher un titre, un genre ou lancer une recherche mondiale…" autocomplete="off" />
          </div>
          <button type="submit" class="btn btn-primary" ${liveSearching ? 'disabled' : ''}>
            ${liveSearching ? 'Recherche…' : 'Chercher partout'}
          </button>
        </form>

        <div class="jar-tabs">
          <button type="button" class="filter-chip ${moodFilter === 'all' ? 'is-active' : ''}" data-mood-filter="all">Toutes les ambiances</button>
          ${Object.values(MOOD_META).map((m) => `
            <button type="button" class="filter-chip ${moodFilter === m.id ? 'is-active' : ''}" data-mood-filter="${m.id}">
              ${m.emoji} ${escapeHtml(m.label)}
            </button>
          `).join('')}
        </div>

        ${liveResults.length > 0 ? `
          <section style="margin:20px 0 28px">
            <h2 class="section-heading">Résultats en direct (${liveResults.length})</h2>
            <p class="lead-copy">Cliquez sur une affiche pour voir le synopsis, la bande-annonce vidéo ou l'ajouter à vos Bocaux.</p>
            <div class="catalog-grid">
              ${liveResults.map((m) => renderPosterCardHTML(m, { inJar: store.isInJar(m.id) })).join('')}
            </div>
          </section>
        ` : ''}

        <section>
          <h2 class="section-heading">Sélection CinéDuo (${localList.length})</h2>
          ${localList.length === 0 ? `
            <p class="lead-copy">Aucun film local ne correspond à « ${escapeHtml(query)} ». Cliquez sur « Chercher partout » pour interroger la base cinéma mondiale !</p>
          ` : `
            <div class="catalog-grid">
              ${localList.map((m) => renderPosterCardHTML(m, { inJar: store.isInJar(m.id) })).join('')}
            </div>
          `}
        </section>
      </div>
    `;

    bindCommon();

    const inp = container.querySelector('#exp-search-input');
    if (inp) {
      inp.addEventListener('input', (e) => {
        query = e.target.value;
        if (query.trim().length < 2) liveResults = [];
        render();
        const nextInp = container.querySelector('#exp-search-input');
        if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length); }
      });
    }

    const form = container.querySelector('#exp-search-form');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (query.trim().length < 2) return;
        liveSearching = true;
        render();
        try {
          liveResults = await searchLiveMovies(query);
          // Register live results on ctx cache so modal & heart button find them seamlessly
          if (ctx.registerTransientMovies) ctx.registerTransientMovies(liveResults);
          if (liveResults.length === 0) showToast('Aucun résultat en ligne pour ce titre.');
        } catch {
          showToast('Recherche en ligne indisponible hors connexion.');
        } finally {
          liveSearching = false;
          render();
        }
      });
    }

    container.querySelectorAll('[data-mood-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        moodFilter = btn.dataset.moodFilter;
        render();
      });
    });
  }

  function bindCommon() {
    container.querySelectorAll('[data-exp-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.expTab;
        render();
      });
    });
  }

  render();
  return () => {};
}
