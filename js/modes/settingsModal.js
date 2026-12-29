// ============================================================================
// CinéDuo — Panneau Paramètres (10 Thèmes Visuels + Prénoms + Suivi d'Activité)
// ============================================================================

import { formatDuration } from '../data/movies.js?v=12';
import { getAllInfiniteMovies } from '../services/infiniteCatalog.js?v=12';
import {
  ACHIEVEMENT_CATEGORIES,
  TIER_META,
  evaluateAchievements
} from '../services/achievementsService.js?v=12';
import { escapeHtml } from '../engine/tilt3d.js?v=12';
import { withViewTransition } from '../engine/awwwardsMotion.js?v=12';

export const THEME_OPTIONS = [
  {
    id: 'warm-dark',
    name: 'Velours & Ambre',
    group: 'dark',
    desc: 'Cacao chaud, ambre doré et ivoire (défaut)',
    bg: '#0e0b0a',
    card: '#211b18',
    accent: '#f3b37a',
    rose: '#f43f5e'
  },
  {
    id: 'obsidian',
    name: 'Salle Obscure',
    group: 'dark',
    desc: 'Noir pur minimaliste et contrastes platine',
    bg: '#09090b',
    card: '#18181c',
    accent: '#fafafa',
    rose: '#f43f5e'
  },
  {
    id: 'rose-night',
    name: 'Minuit Rosé',
    group: 'dark',
    desc: 'Nuit velours prune et rose poudré',
    bg: '#140f12',
    card: '#271d23',
    accent: '#f2b6c1',
    rose: '#fb7185'
  },
  {
    id: 'bordeaux-velvet',
    name: 'Fauteuil Opéra',
    group: 'dark',
    desc: 'Rideau rouge cinéma et or champagne',
    bg: '#16090c',
    card: '#2d141a',
    accent: '#f3c78b',
    rose: '#fb7185'
  },
  {
    id: 'emerald-club',
    name: 'Grand Hôtel Émeraude',
    group: 'dark',
    desc: 'Vert forêt Art Déco et laiton doré',
    bg: '#0a1310',
    card: '#182b24',
    accent: '#e7c27d',
    rose: '#34d399'
  },
  {
    id: 'midnight-blue',
    name: 'Nuit Étoilée IMAX',
    group: 'dark',
    desc: 'Bleu nuit cosmique et bleu glacier',
    bg: '#080d17',
    card: '#162136',
    accent: '#7dd3fc',
    rose: '#a78bfa'
  },
  {
    id: 'sunset-dune',
    name: 'Dune & Terracotta',
    group: 'dark',
    desc: 'Sable brûlé, cuivre solaire et ocre',
    bg: '#150f0b',
    card: '#2d1f16',
    accent: '#f59e56',
    rose: '#fbd38d'
  },
  {
    id: 'warm-light',
    name: 'Salon Crème',
    group: 'light',
    desc: 'Clair lin chaud, terracotta et espresso',
    bg: '#faf5ef',
    card: '#ffffff',
    accent: '#c26444',
    rose: '#e11d48'
  },
  {
    id: 'matcha-linen',
    name: 'Jardin Ghibli',
    group: 'light',
    desc: 'Clair papier washi et vert sauge doux',
    bg: '#f3f6f1',
    card: '#ffffff',
    accent: '#3f7a56',
    rose: '#c96f55'
  },
  {
    id: 'rose-daylight',
    name: 'Pétale & Cachemire',
    group: 'light',
    desc: 'Clair poudré doux et bois de rose',
    bg: '#fbf3f4',
    card: '#ffffff',
    accent: '#bf5270',
    rose: '#e11d48'
  }
];

const ACTIVITY_ICONS = {
  tonight: '🎬',
  match: '💕',
  duel: '🏆',
  mood: '✨',
  zapping: '🎞️',
  mystery: '🕵️',
  achievement: '🏆',
  ticket: '🎟️',
  jar: '♥',
  spin: '🎲',
  veto: '🪙',
  watched: '★',
  info: '✦'
};

function formatActivityTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  if (sameDay) return `Aujourd'hui à ${hh}h${mm}`;
  const yest = new Date(now.getTime() - 86400000);
  const isYest = d.getFullYear() === yest.getFullYear() && d.getMonth() === yest.getMonth() && d.getDate() === yest.getDate();
  if (isYest) return `Hier à ${hh}h${mm}`;
  const dayStr = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `${dayStr} à ${hh}h${mm}`;
}

function buildEffectiveActivityLog(state) {
  const log = Array.isArray(state.activityLog) ? [...state.activityLog] : [];
  if (log.length > 0) return log;

  const synthetic = [];
  (state.watched || []).forEach((w) => {
    synthetic.push({
      id: `w-${w.movieId}`,
      type: 'watched',
      title: `« ${w.title} » vu ensemble`,
      detail: `${'★'.repeat(w.stars || 5)} · Carnet Ciné`,
      movieId: w.movieId,
      movieTitle: w.title,
      ts: w.watchedAt || Date.now()
    });
  });
  (state.jars || []).slice(0, 8).forEach((j) => {
    synthetic.push({
      id: `j-${j.movieId}`,
      type: 'jar',
      title: `Film ajouté dans votre Bocal`,
      detail: j.movieData?.title || j.movieId,
      movieId: j.movieId,
      movieTitle: j.movieData?.title || null,
      ts: j.addedAt || Date.now()
    });
  });
  return synthetic.sort((a, b) => (b.ts || 0) - (a.ts || 0));
}

export function renderSettingsModal(container, ctx) {
  const {
    store,
    resolveMovie,
    openMovieModal,
    closeSettingsModal,
    showToast,
    canInstallPwa = false,
    isPwaStandalone = false,
    installPwa = null
  } = ctx;

  let activeTab = ctx.initialTab || 'appearance';
  let activityFilter = 'all';
  let achFilter = 'all';
  let confirmClear = false;

  function computeWatchedMinutes(state) {
    return (state.watched || []).reduce((acc, w) => {
      const m = resolveMovie(w.movieId);
      return acc + (m?.duration || 110);
    }, 0);
  }

  function renderThemeCards(list, currentTheme) {
    return list.map((t) => {
      const active = currentTheme === t.id;
      return `
        <button type="button" class="theme-swatch-card ${active ? 'is-active' : ''}" data-pick-theme="${t.id}">
          <div class="theme-swatch-preview" style="background:${t.bg}">
            <span class="theme-swatch-dots">
              <span class="theme-swatch-dot" style="background:${t.card}"></span>
              <span class="theme-swatch-dot" style="background:${t.accent}"></span>
              <span class="theme-swatch-dot" style="background:${t.rose}"></span>
            </span>
            <span class="theme-swatch-pill" style="background:${t.accent}"></span>
          </div>
          <span class="theme-swatch-name">${escapeHtml(t.name)}${active ? ' · Actif' : ''}</span>
          <span class="theme-swatch-desc">${escapeHtml(t.desc)}</span>
        </button>
      `;
    }).join('');
  }

  function render() {
    const state = store.getState();
    const stats = state.stats || {};
    const watchedCount = (state.watched || []).length;
    const totalChosen = Math.max(watchedCount, stats.moviesChosen || 0);
    const totalMinutes = computeWatchedMinutes(state);
    const totalTimeLabel = totalMinutes > 0 ? formatDuration(totalMinutes) : '0h';

    const darkThemes = THEME_OPTIONS.filter((t) => t.group === 'dark');
    const lightThemes = THEME_OPTIONS.filter((t) => t.group === 'light');
    const ach = evaluateAchievements(state, getAllInfiniteMovies());
    const achPct = Math.round((ach.unlockedCount / Math.max(1, ach.totalCount)) * 100);

    const fullLog = buildEffectiveActivityLog(state);
    const filteredLog = fullLog.filter((item) => {
      if (activityFilter === 'films') return item.type === 'tonight' || item.type === 'watched' || item.type === 'ticket';
      if (activityFilter === 'games') return item.type === 'match' || item.type === 'duel' || item.type === 'mood' || item.type === 'zapping' || item.type === 'mystery' || item.type === 'achievement';
      if (activityFilter === 'jar') return item.type === 'jar' || item.type === 'spin' || item.type === 'veto';
      return true;
    });

    container.innerHTML = `
      <div class="settings-head">
        <span class="eyebrow">Paramètres · ${escapeHtml(state.couple.herName)} &amp; ${escapeHtml(state.couple.hisName)}</span>
        <h2 id="settings-modal-title" class="section-heading" style="margin-top:8px">Thèmes, Succès &amp; Suivi</h2>
      </div>

      <div class="settings-tabs" role="tablist" aria-label="Sections des paramètres">
        <button type="button" role="tab" aria-selected="${activeTab === 'appearance'}" class="settings-tab-btn ${activeTab === 'appearance' ? 'is-active' : ''}" data-settings-tab="appearance">
          Thèmes (${THEME_OPTIONS.length})
        </button>
        <button type="button" role="tab" aria-selected="${activeTab === 'achievements'}" class="settings-tab-btn ${activeTab === 'achievements' ? 'is-active' : ''}" data-settings-tab="achievements">
          🏆 Succès (${ach.unlockedCount}/${ach.totalCount})
        </button>
        <button type="button" role="tab" aria-selected="${activeTab === 'activity'}" class="settings-tab-btn ${activeTab === 'activity' ? 'is-active' : ''}" data-settings-tab="activity">
          Suivi (${fullLog.length})
        </button>
      </div>

      ${activeTab === 'appearance' ? `
        <section class="settings-section">
          <h3 class="settings-section__title">Application sur votre téléphone (PWA)</h3>
          <div class="inline-banner" style="margin:0">
            ${isPwaStandalone ? `
              <span>✓ Application CinéDuo installée en mode plein écran !</span>
            ` : canInstallPwa ? `
              <span>📱 Installez CinéDuo sur l’écran d’accueil (sans barre navigateur, accès hors-ligne).</span>
              <button type="button" id="settings-install-pwa" class="btn btn-primary btn-sm">📲 Installer l’app</button>
            ` : `
              <span>📱 Sur iPhone : touchez <strong>Partager ⍐</strong> puis <strong>« Sur l’écran d’accueil »</strong> · Sur Android/PC : menu navigateur → <strong>Installer l’application</strong>.</span>
            `}
          </div>
        </section>

        <section class="settings-section">
          <h3 class="settings-section__title">Ambiances Sombres Cinéma (${darkThemes.length})</h3>
          <div class="theme-picker-grid">
            ${renderThemeCards(darkThemes, state.theme)}
          </div>
        </section>

        <section class="settings-section">
          <h3 class="settings-section__title">Ambiances Claires &amp; Douces (${lightThemes.length})</h3>
          <div class="theme-picker-grid">
            ${renderThemeCards(lightThemes, state.theme)}
          </div>
        </section>

        <section class="settings-section">
          <h3 class="settings-section__title">Vos prénoms</h3>
          <form id="settings-couple-form" class="settings-couple-form">
            <label class="field-label">
              <span>Joueuse 1</span>
              <input id="settings-her-name" type="text" maxlength="20" value="${escapeHtml(state.couple.herName)}" autocomplete="off" />
            </label>
            <label class="field-label">
              <span>Joueur 2</span>
              <input id="settings-his-name" type="text" maxlength="20" value="${escapeHtml(state.couple.hisName)}" autocomplete="off" />
            </label>
            <button type="submit" class="btn btn-primary btn-sm" style="grid-column:1 / -1">Enregistrer les prénoms</button>
          </form>
        </section>

        <section class="settings-section">
          <h3 class="settings-section__title">Jeton Veto du soir</h3>
          <div class="inline-banner" style="margin:0">
            <span>${store.canUseVetoTonight() ? '🪙 1 Jeton Veto disponible ce soir.' : 'Jeton Veto déjà utilisé ce soir.'}</span>
            ${!store.canUseVetoTonight() ? `<button type="button" id="settings-reset-veto" class="btn btn-ghost btn-sm">Recharger</button>` : ''}
          </div>
        </section>
      ` : activeTab === 'achievements' ? `
        <section class="settings-section">
          <div class="achievements-rank-card">
            <div class="achievements-rank-card__head">
              <div>
                <span class="eyebrow">${ach.coupleRank.badge} Rang du Couple</span>
                <h3 class="section-heading" style="margin-top:6px;font-size:1.2rem">${escapeHtml(ach.coupleRank.title)}</h3>
              </div>
              <strong class="achievements-rank-score tabular">${ach.unlockedCount} / ${ach.totalCount}</strong>
            </div>
            <div class="achievements-progress-track">
              <div class="achievements-progress-fill" style="width:${achPct}%"></div>
            </div>
            <p style="margin:0;font-size:0.78rem;color:var(--text-secondary)">
              ${ach.coupleRank.nextTitle
                ? `${achPct}% complété · Encore <strong>${ach.coupleRank.remainingForNext}</strong> succès avant « ${escapeHtml(ach.coupleRank.nextTitle)} » !`
                : `100% complété · Vous avez atteint le rang suprême de CinéDuo ! 👑`}
            </p>
            <div class="ach-tiers-row">
              ${Object.values(TIER_META).map((t) => {
                const tc = ach.tierCounts?.[t.id] || { unlocked: 0, total: 0 };
                return `<span class="ach-tier-chip ach-tier-chip--${t.id} tabular">${t.badge} ${t.label} ${tc.unlocked}/${tc.total}</span>`;
              }).join('')}
            </div>
          </div>
        </section>

        <section class="settings-section">
          <div class="ach-cat-bar" role="tablist" aria-label="Filtrer les succès par catégorie">
            ${ACHIEVEMENT_CATEGORIES.map((cat) => {
              let countLabel = '';
              if (cat.id === 'all') countLabel = `${ach.totalCount}`;
              else if (cat.id === 'unlocked') countLabel = `${ach.unlockedCount}`;
              else if (cat.id === 'locked') countLabel = `${ach.totalCount - ach.unlockedCount}`;
              else {
                const inCat = ach.items.filter((i) => i.category === cat.id);
                const doneCat = inCat.filter((i) => i.unlocked).length;
                countLabel = `${doneCat}/${inCat.length}`;
              }
              return `
                <button type="button" class="filter-chip ${achFilter === cat.id ? 'is-active' : ''}" data-ach-filter="${cat.id}">
                  ${escapeHtml(cat.label)} <span style="opacity:0.75">(${countLabel})</span>
                </button>
              `;
            }).join('')}
          </div>

          ${(() => {
            const visibleAch = ach.items
              .filter((item) => {
                if (achFilter === 'unlocked') return item.unlocked;
                if (achFilter === 'locked') return !item.unlocked;
                if (achFilter !== 'all') return item.category === achFilter;
                return true;
              })
              .sort((a, b) => {
                if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
                const ra = a.progress / Math.max(1, a.target);
                const rb = b.progress / Math.max(1, b.target);
                return rb - ra;
              });

            if (visibleAch.length === 0) {
              return `<p class="lead-copy" style="font-size:0.86rem;padding:12px 0">Aucun succès dans ce filtre pour le moment.</p>`;
            }

            return `
              <div class="achievements-grid">
                ${visibleAch.map((item) => {
                  const pct = Math.min(100, Math.round((item.progress / Math.max(1, item.target)) * 100));
                  const tierInfo = TIER_META[item.tier] || TIER_META.bronze;
                  const unit = item.unit || '';
                  return `
                    <article class="achievement-card achievement-card--${item.tier} ${item.unlocked ? 'is-unlocked' : ''}">
                      <span class="achievement-card__icon" aria-hidden="true">${item.icon}</span>
                      <div class="achievement-card__body">
                        <div class="achievement-card__top">
                          <span class="achievement-card__title">${escapeHtml(item.title)}</span>
                          <span class="achievement-card__pill tabular">${item.unlocked ? '✓ Débloqué' : `${item.progress}${unit}/${item.target}${unit}`}</span>
                        </div>
                        <p class="achievement-card__desc">${escapeHtml(item.desc)}</p>
                        <div class="achievement-card__foot">
                          <span class="achievement-tier-tag achievement-tier-tag--${item.tier}">${tierInfo.badge} ${tierInfo.label}</span>
                          <div class="achievement-card__bar">
                            <div class="achievement-card__bar-fill" style="width:${pct}%"></div>
                          </div>
                        </div>
                      </div>
                    </article>
                  `;
                }).join('')}
              </div>
            `;
          })()}
        </section>
      ` : `
        <section class="settings-section">
          <h3 class="settings-section__title">Votre bilan cinéma à deux</h3>
          <div class="activity-stats-grid">
            <div class="activity-stat-box">
              <strong>${totalChosen}</strong>
              <span>Films lancés / vus</span>
            </div>
            <div class="activity-stat-box">
              <strong>${totalTimeLabel}</strong>
              <span>Cinéma partagé</span>
            </div>
            <div class="activity-stat-box">
              <strong>${stats.matchesFound || 0}</strong>
              <span>Matchs Duo</span>
            </div>
            <div class="activity-stat-box">
              <strong>${stats.duelsCompleted || 0}</strong>
              <span>Duels terminés</span>
            </div>
            <div class="activity-stat-box">
              <strong>${stats.trailersZapped || 0}</strong>
              <span>Trailers zappés</span>
            </div>
            <div class="activity-stat-box">
              <strong>${stats.mysteriesSolved || 0}</strong>
              <span>Films Mystères</span>
            </div>
            <div class="activity-stat-box">
              <strong>${stats.ticketsShared || 0}</strong>
              <span>Tickets partagés</span>
            </div>
            <div class="activity-stat-box">
              <strong>${ach.unlockedCount}/${ach.totalCount}</strong>
              <span>Succès débloqués</span>
            </div>
            <div class="activity-stat-box">
              <strong>${state.jars.length}</strong>
              <span>Films dans le Bocal</span>
            </div>
          </div>
        </section>

        <section class="settings-section">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <h3 class="settings-section__title">Ce que vous avez fait</h3>
            ${state.activityLog.length > 0 ? `
              <button type="button" id="settings-clear-log" class="btn btn-ghost btn-sm">
                ${confirmClear ? 'Confirmer la suppression ?' : 'Effacer le journal'}
              </button>
            ` : ''}
          </div>

          <div class="chip-row">
            <button type="button" class="filter-chip ${activityFilter === 'all' ? 'is-active' : ''}" data-log-filter="all">Tout</button>
            <button type="button" class="filter-chip ${activityFilter === 'films' ? 'is-active' : ''}" data-log-filter="films">Films choisis</button>
            <button type="button" class="filter-chip ${activityFilter === 'games' ? 'is-active' : ''}" data-log-filter="games">Jeux Duo</button>
            <button type="button" class="filter-chip ${activityFilter === 'jar' ? 'is-active' : ''}" data-log-filter="jar">Bocal &amp; Veto</button>
          </div>

          ${filteredLog.length === 0 ? `
            <p class="lead-copy" style="font-size:0.86rem;padding:12px 0">
              Aucune activité enregistrée dans cette catégorie pour le moment. Lancez un Duel, un Match Duo, un Sur-Mesure ou choisissez un film pour alimenter votre historique !
            </p>
          ` : `
            <div class="activity-timeline">
              ${filteredLog.map((item) => {
                const icon = ACTIVITY_ICONS[item.type] || '✦';
                const canOpen = Boolean(item.movieId && resolveMovie(item.movieId));
                return `
                  <div class="activity-item">
                    <span class="activity-item__icon" aria-hidden="true">${icon}</span>
                    <div class="activity-item__content">
                      <div class="activity-item__title">${escapeHtml(item.title)}</div>
                      <div class="activity-item__meta">
                        ${item.detail ? `${escapeHtml(item.detail)} · ` : ''}${escapeHtml(formatActivityTime(item.ts))}
                      </div>
                    </div>
                    ${canOpen ? `
                      <button type="button" class="btn btn-ghost btn-sm" data-settings-open-movie="${escapeHtml(item.movieId)}">Voir</button>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </section>
      `}
    `;

    container.querySelectorAll('[data-settings-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.settingsTab;
        confirmClear = false;
        render();
      });
    });

    container.querySelectorAll('[data-pick-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTheme = btn.dataset.pickTheme;
        withViewTransition(() => {
          store.setTheme(nextTheme);
        });
        const label = THEME_OPTIONS.find((t) => t.id === nextTheme)?.name || nextTheme;
        showToast(`Thème « ${label} » appliqué.`);
        render();
      });
    });

    container.querySelector('#settings-install-pwa')?.addEventListener('click', async () => {
      if (typeof installPwa === 'function') {
        const ok = await installPwa();
        if (ok) closeSettingsModal();
      }
    });

    container.querySelector('#settings-couple-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const her = container.querySelector('#settings-her-name')?.value;
      const his = container.querySelector('#settings-his-name')?.value;
      store.setCouple(her, his);
      showToast(`Prénoms mis à jour : ${store.getState().couple.herName} & ${store.getState().couple.hisName}.`);
      render();
    });

    container.querySelector('#settings-reset-veto')?.addEventListener('click', () => {
      store.resetVeto();
      showToast('Jeton Veto rechargé pour ce soir.');
      render();
    });

    container.querySelectorAll('[data-log-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activityFilter = btn.dataset.logFilter;
        render();
      });
    });

    container.querySelectorAll('[data-ach-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        achFilter = btn.dataset.achFilter;
        render();
      });
    });

    container.querySelector('#settings-clear-log')?.addEventListener('click', () => {
      if (!confirmClear) {
        confirmClear = true;
        render();
        return;
      }
      confirmClear = false;
      store.clearActivityLog();
      showToast('Journal d\'activité effacé.');
      render();
    });

    container.querySelectorAll('[data-settings-open-movie]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = resolveMovie(btn.dataset.settingsOpenMovie);
        if (m) {
          closeSettingsModal();
          openMovieModal(m);
        }
      });
    });
  }

  render();
}
