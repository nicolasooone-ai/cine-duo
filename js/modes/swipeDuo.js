// ============================================================================
// CinéDuo — Mode "Match Duo" (1 Téléphone + 2 Téléphones En Direct Simultané)
// ============================================================================

import { MOOD_META, computeEndTime, formatDuration } from '../data/movies.js?v=12';
import { getInitialPosterUrl } from '../services/posterService.js?v=12';
import { fetchMovieById, getAllInfiniteMovies, loadFreshInfinitePool } from '../services/infiniteCatalog.js?v=12';
import { getFilteredMovies, DEFAULT_RANDOMNESS } from '../services/state.js?v=12';
import { buildTasteProfile, selectDeckWithRandomness } from '../services/recommendationEngine.js?v=12';
import { createLiveDuoRoom, generateRoomCode, normalizeRoomCode } from '../services/liveDuoSync.js?v=12';
import { escapeHtml, renderPosterCardHTML } from '../engine/tilt3d.js?v=12';

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function encodeDuoPayload({ p1Name, movieIds, votes }) {
  const packed = {
    v: 1,
    n: String(p1Name || 'Cassandre').slice(0, 20),
    ids: movieIds,
    r: movieIds.map((id) => votes[id] || 0)
  };
  return utf8ToBase64Url(JSON.stringify(packed));
}

export function decodeDuoPayload(encoded) {
  try {
    if (!encoded) return null;
    const raw = base64UrlToUtf8(encoded);
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.ids) || !Array.isArray(parsed.r) || parsed.ids.length !== parsed.r.length) {
      return null;
    }
    const votes = {};
    parsed.ids.forEach((id, i) => {
      votes[id] = Number(parsed.r[i]) || 0;
    });
    return {
      p1Name: parsed.n || 'Cassandre',
      movieIds: parsed.ids,
      votes
    };
  } catch {
    return null;
  }
}

export function computeDuoMatches(movies, votes1, votes2) {
  const matches = [];
  const nearMisses = [];

  for (const movie of movies) {
    const v1 = votes1[movie.id] || 0;
    const v2 = votes2[movie.id] || 0;
    if (v1 > 0 && v2 > 0) {
      matches.push({ movie, v1, v2, score: v1 + v2 });
    } else if (v1 > 0 || v2 > 0) {
      nearMisses.push({ movie, v1, v2, score: v1 + v2 });
    }
  }

  matches.sort((a, b) => b.score - a.score || (b.movie.rating || 0) - (a.movie.rating || 0));
  nearMisses.sort((a, b) => b.score - a.score || (b.movie.rating || 0) - (a.movie.rating || 0));

  return {
    matches,
    compromises: nearMisses.slice(0, 3)
  };
}

function shuffle(arr) {
  const c = [...arr];
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [c[i], c[j]] = [c[j], c[i]];
  }
  return c;
}

const ONE_PHONE_SVG = `
<svg viewBox="0 0 180 170" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <g class="phone-unit phone-unit--solo">
    <rect x="52" y="10" width="76" height="148" rx="16" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="2.6"/>
    <rect x="60" y="20" width="60" height="128" rx="10" fill="currentColor" fill-opacity="0.10"/>
    <rect x="78" y="25" width="24" height="4.5" rx="2.25" fill="currentColor" fill-opacity="0.55"/>
    <rect x="70" y="48" width="40" height="56" rx="6" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-opacity="0.35" stroke-width="1.4"/>
    <path d="M90 83l-1.15-1.05C84.75 78.25 82 75.78 82 72.75 82 70.3 83.92 68.4 86.35 68.4c1.38 0 2.7.64 3.65 1.66.95-1.02 2.27-1.66 3.65-1.66 2.43 0 4.35 1.9 4.35 4.35 0 3.03-2.75 5.5-6.85 9.2L90 83z" fill="#f43f5e"/>
    <rect x="78" y="138" width="24" height="3.2" rx="1.6" fill="currentColor" fill-opacity="0.45"/>
  </g>
</svg>
`;

const TWO_PHONES_V_SVG = `
<svg viewBox="0 0 220 170" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <g class="phone-unit phone-unit--left">
    <g transform="translate(66 88) rotate(-22)">
      <rect x="-32" y="-62" width="64" height="124" rx="13" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="2.6"/>
      <rect x="-25" y="-53" width="50" height="106" rx="8" fill="currentColor" fill-opacity="0.10"/>
      <rect x="-10" y="-48" width="20" height="3.8" rx="1.9" fill="currentColor" fill-opacity="0.55"/>
      <rect x="-17" y="-28" width="34" height="46" rx="5" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-opacity="0.32" stroke-width="1.3"/>
      <rect x="-10" y="44" width="20" height="2.8" rx="1.4" fill="currentColor" fill-opacity="0.45"/>
    </g>
  </g>
  <g class="phone-unit phone-unit--right">
    <g transform="translate(154 88) rotate(22)">
      <rect x="-32" y="-62" width="64" height="124" rx="13" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-width="2.6"/>
      <rect x="-25" y="-53" width="50" height="106" rx="8" fill="currentColor" fill-opacity="0.10"/>
      <rect x="-10" y="-48" width="20" height="3.8" rx="1.9" fill="currentColor" fill-opacity="0.55"/>
      <rect x="-17" y="-28" width="34" height="46" rx="5" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-opacity="0.32" stroke-width="1.3"/>
      <rect x="-10" y="44" width="20" height="2.8" rx="1.4" fill="currentColor" fill-opacity="0.45"/>
    </g>
  </g>
  <circle cx="110" cy="40" r="4.5" fill="#10b981"/>
</svg>
`;

async function generateQrSvg(url) {
  try {
    const mod = await import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm');
    const qrcode = mod.default || mod;
    if (typeof qrcode !== 'function') return '';
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    return qr.createSvgTag({ scalable: true, margin: 0 });
  } catch {
    return '';
  }
}

export function renderSwipeDuoView(container, ctx) {
  const {
    state,
    filteredMovies,
    store,
    celebrateMovie,
    showToast,
    openFilters,
    incomingDuoPayload,
    clearIncomingDuo,
    incomingRoomCode,
    clearIncomingRoomCode
  } = ctx;
  const { herName, hisName } = state.couple;

  const session = {
    phase: 'setup', // 'setup' | 'loading' | 'lobby' | 'joining' | 'live-swipe' | 'live-wait' | 'p1' | 'handoff' | 'p2' | 'results'
    playMode: 'same-screen', // 'same-screen' | 'live-duo' | 'two-phones-legacy'
    role: 'host', // 'host' | 'guest'
    roomCode: '',
    qrSvg: '',
    brokerConnected: false,
    partnerJoined: false,
    partnerName: hisName,
    partnerIndex: 0,
    partnerVotes: {},
    liveMatchBanner: null,
    announcedMatches: new Set(),
    resultsLogged: false,
    deckSize: 10,
    useInfinite: true,
    p1Name: herName,
    p2Name: hisName,
    myName: herName,
    deck: [],
    myDeck: [],
    p2Deck: [],
    index: 0,
    votes1: {},
    votes2: {},
    history: []
  };

  let liveRoom = null;
  let cleanupDrag = null;
  let autoStartTimer = null;
  let destroyed = false;

  function teardownLiveRoom() {
    if (autoStartTimer) { clearTimeout(autoStartTimer); autoStartTimer = null; }
    if (liveRoom) {
      liveRoom.destroy();
      liveRoom = null;
    }
  }

  function getRoomShareUrl(code) {
    return `${window.location.origin}${window.location.pathname}#room=${encodeURIComponent(code)}`;
  }

  function checkLiveMatches() {
    if (session.playMode !== 'live-duo') return;
    const myVotes = session.role === 'host' ? session.votes1 : session.votes2;
    const pVotes = session.partnerVotes || {};

    for (const movie of session.deck) {
      if (session.announcedMatches.has(movie.id)) continue;
      if ((myVotes[movie.id] || 0) > 0 && (pVotes[movie.id] || 0) > 0) {
        session.announcedMatches.add(movie.id);
        session.liveMatchBanner = movie;
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate([30, 40, 40]); } catch { /* noop */ }
        }
        store.incrementStat('matchesFound');
        store.logActivity({
          type: 'match',
          title: `Match en direct sur « ${movie.title} »`,
          detail: `${session.myName} & ${session.partnerName}`,
          movie
        });
        showToast(`♥ Match en direct : « ${movie.title} » !`);
        break;
      }
    }
  }

  function handlePartnerLiveUpdate(pState) {
    if (destroyed || !pState) return;
    session.partnerJoined = true;
    if (pState.playerName) session.partnerName = pState.playerName;
    session.partnerIndex = Number(pState.index) || 0;
    session.partnerVotes = pState.votes || {};

    if (session.role === 'host') {
      session.votes2 = session.partnerVotes;
      session.p2Name = session.partnerName;
    } else {
      session.votes1 = session.partnerVotes;
      session.p1Name = session.partnerName;
    }

    // If partner chose a movie live, celebrate on both phones!
    if (pState.chosenMovieId && session.deck.length > 0) {
      const chosen = session.deck.find((m) => m.id === pState.chosenMovieId);
      if (chosen) {
        celebrateMovie(chosen, `Choisi en direct par ${session.myName} & ${session.partnerName} !`);
      }
    }

    // Guest waiting for Host's deck
    if (session.role === 'guest' && session.phase === 'joining' && Array.isArray(pState.deckIds) && pState.deckIds.length >= 2) {
      hydrateGuestLiveDeck(pState.deckIds);
      return;
    }

    // Host in lobby -> auto-start simultaneous swiping when Guest connects!
    if (session.role === 'host' && session.phase === 'lobby') {
      showToast(`${session.partnerName} a rejoint le salon !`);
      render();
      if (!autoStartTimer) {
        autoStartTimer = setTimeout(() => {
          autoStartTimer = null;
          if (!destroyed && session.phase === 'lobby') {
            session.phase = 'live-swipe';
            liveRoom?.publishState({ status: 'playing', index: session.index });
            render();
          }
        }, 550);
      }
      return;
    }

    checkLiveMatches();

    // Auto-transition from live-wait to results as soon as partner finishes!
    if (session.phase === 'live-wait' && session.partnerIndex >= session.deck.length && session.deck.length > 0) {
      finishResultsAndLog();
      session.phase = 'results';
      render();
      return;
    }

    // Smoothly update live partner bar without interrupting active drag on card!
    if (session.phase === 'live-swipe') {
      const bar = container.querySelector('#duo-live-statusbar');
      const bannerSlot = container.querySelector('#duo-live-match-slot');
      if (bar) {
        bar.innerHTML = buildLiveStatusInnerHTML();
      }
      if (bannerSlot && session.liveMatchBanner) {
        bannerSlot.innerHTML = buildLiveMatchBannerHTML(session.liveMatchBanner);
        bindLiveMatchBannerEvents();
      }
    } else if (session.phase === 'live-wait') {
      render();
    }
  }

  async function hydrateGuestLiveDeck(deckIds) {
    const resolved = await Promise.all(
      deckIds.map(async (id) => store.findMovieById(id) || await fetchMovieById(id))
    );
    if (destroyed) return;
    const valid = resolved.filter(Boolean);
    if (valid.length < 2) {
      showToast('Impossible de charger les films du salon.');
      teardownLiveRoom();
      session.phase = 'setup';
      render();
      return;
    }
    session.deck = valid;
    session.myDeck = shuffle(valid);
    session.index = 0;
    session.votes2 = {};
    session.history = [];
    session.phase = 'live-swipe';
    liveRoom?.publishState({
      status: 'playing',
      index: 0,
      total: valid.length,
      votes: {}
    });
    checkLiveMatches();
    render();
  }

  async function startLiveHost() {
    teardownLiveRoom();
    const curState = store.getState();
    const activeCats = curState.filters.categories || [];
    const randomness = typeof curState.filters.randomness === 'number' ? curState.filters.randomness : DEFAULT_RANDOMNESS;
    const profile = buildTasteProfile(curState, getAllInfiniteMovies());

    if (session.useInfinite) {
      session.phase = 'loading';
      render();
      const catToWarm = activeCats.length > 0 ? activeCats[Math.floor(Math.random() * activeCats.length)] : null;
      await loadFreshInfinitePool(catToWarm, profile.topCategories, randomness);
      if (destroyed) return;
    }

    const rawPool = session.useInfinite
      ? getFilteredMovies(getAllInfiniteMovies(), curState, new Date(), { allowUnknownPlatforms: true }).movies
      : filteredMovies;

    if (rawPool.length < 2) {
      session.phase = 'setup';
      showToast('Pas assez de films avec ces filtres — ajustez les filtres en haut.');
      render();
      return;
    }

    const picked = selectDeckWithRandomness(rawPool, curState, Math.min(session.deckSize, rawPool.length), { profile });
    const deck = randomness === 0 ? picked : shuffle(picked);
    const code = generateRoomCode(4);

    session.playMode = 'live-duo';
    session.role = 'host';
    session.roomCode = code;
    session.myName = state.couple.herName;
    session.p1Name = state.couple.herName;
    session.p2Name = state.couple.hisName;
    session.partnerName = state.couple.hisName;
    session.partnerJoined = false;
    session.partnerIndex = 0;
    session.partnerVotes = {};
    session.liveMatchBanner = null;
    session.announcedMatches = new Set();
    session.resultsLogged = false;
    session.deck = deck;
    session.myDeck = deck;
    session.index = 0;
    session.votes1 = {};
    session.votes2 = {};
    session.history = [];
    session.qrSvg = '';
    session.phase = 'lobby';
    store.incrementStat('liveRoomsJoined', 1);

    liveRoom = createLiveDuoRoom({
      roomCode: code,
      role: 'host',
      playerName: session.myName,
      initialDeckIds: deck.map((m) => m.id),
      onPartnerUpdate: handlePartnerLiveUpdate,
      onConnectionChange: (connected) => {
        session.brokerConnected = connected;
        const connEl = container.querySelector('#duo-conn-badge');
        if (connEl) {
          connEl.textContent = connected ? 'Salon en ligne' : 'Connexion au salon…';
        }
      }
    });

    render();

    // Generate QR SVG asynchronously without blocking UI
    generateQrSvg(getRoomShareUrl(code)).then((svg) => {
      if (destroyed || !svg || session.roomCode !== code) return;
      session.qrSvg = svg;
      const box = container.querySelector('#duo-qr-box');
      if (box) {
        box.innerHTML = svg;
        box.hidden = false;
      }
    });
  }

  function joinLiveRoom(rawCode) {
    const code = normalizeRoomCode(rawCode);
    if (code.length < 4) {
      showToast('Entrez un code de salon valide (4 caractères).');
      return;
    }
    teardownLiveRoom();
    session.playMode = 'live-duo';
    session.role = 'guest';
    session.roomCode = code;
    session.myName = state.couple.hisName;
    session.p2Name = state.couple.hisName;
    session.p1Name = state.couple.herName;
    session.partnerName = state.couple.herName;
    session.partnerJoined = false;
    session.partnerIndex = 0;
    session.partnerVotes = {};
    session.liveMatchBanner = null;
    session.announcedMatches = new Set();
    session.resultsLogged = false;
    session.deck = [];
    session.myDeck = [];
    session.index = 0;
    session.votes1 = {};
    session.votes2 = {};
    session.history = [];
    session.phase = 'joining';
    store.incrementStat('liveRoomsJoined', 1);

    liveRoom = createLiveDuoRoom({
      roomCode: code,
      role: 'guest',
      playerName: session.myName,
      initialDeckIds: [],
      onPartnerUpdate: handlePartnerLiveUpdate,
      onConnectionChange: (connected) => {
        session.brokerConnected = connected;
      }
    });

    if (clearIncomingRoomCode) clearIncomingRoomCode();
    render();
  }

  async function hydrateIncomingLegacyDuo(payload) {
    session.phase = 'loading';
    session.p1Name = payload.p1Name || herName;
    session.p2Name = hisName === session.p1Name ? 'Nicolas' : hisName;
    render();

    const resolved = await Promise.all(
      payload.movieIds.map(async (id) => store.findMovieById(id) || await fetchMovieById(id))
    );
    if (destroyed) return;

    const validDeck = resolved.filter(Boolean);
    if (validDeck.length >= 2) {
      session.playMode = 'two-phones-legacy';
      session.deck = validDeck;
      session.p2Deck = shuffle(validDeck);
      session.votes1 = payload.votes;
      session.votes2 = {};
      session.index = 0;
      session.phase = 'p2';
      if (clearIncomingDuo) clearIncomingDuo();
    } else {
      session.phase = 'setup';
      showToast('Impossible de charger la sélection du lien Duo.');
    }
    render();
  }

  async function startSameScreen(deckSize = session.deckSize) {
    teardownLiveRoom();
    const curState = store.getState();
    const activeCats = curState.filters.categories || [];
    const randomness = typeof curState.filters.randomness === 'number' ? curState.filters.randomness : DEFAULT_RANDOMNESS;
    const profile = buildTasteProfile(curState, getAllInfiniteMovies());

    if (session.useInfinite) {
      session.phase = 'loading';
      render();
      const catToWarm = activeCats.length > 0 ? activeCats[Math.floor(Math.random() * activeCats.length)] : null;
      await loadFreshInfinitePool(catToWarm, profile.topCategories, randomness);
      if (destroyed) return;
    }

    const rawPool = session.useInfinite
      ? getFilteredMovies(getAllInfiniteMovies(), curState, new Date(), { allowUnknownPlatforms: true }).movies
      : filteredMovies;

    if (rawPool.length < 2) {
      session.phase = 'setup';
      showToast('Pas assez de films avec ces filtres — ajustez les filtres en haut.');
      render();
      return;
    }

    const picked = selectDeckWithRandomness(rawPool, curState, Math.min(deckSize, rawPool.length), { profile });
    const deck = randomness === 0 ? picked : shuffle(picked);

    session.playMode = 'same-screen';
    session.p1Name = state.couple.herName;
    session.p2Name = state.couple.hisName;
    session.deck = deck;
    session.p2Deck = shuffle(deck);
    session.votes1 = {};
    session.votes2 = {};
    session.history = [];
    session.resultsLogged = false;
    session.index = 0;
    session.phase = 'p1';
    render();
  }

  function finishResultsAndLog() {
    if (session.resultsLogged) return;
    session.resultsLogged = true;
    const { matches } = computeDuoMatches(session.deck, session.votes1, session.votes2);
    store.incrementStat('swipesCompleted');
    if (session.playMode !== 'live-duo' && matches.length > 0) {
      store.incrementStat('matchesFound', matches.length);
      store.logActivity({
        type: 'match',
        title: `${matches.length} Match${matches.length > 1 ? 's' : ''} Duo trouvé${matches.length > 1 ? 's' : ''}`,
        detail: `Top match : « ${matches[0].movie.title} »`,
        movie: matches[0].movie
      });
    }
  }

  function currentDeck() {
    if (session.phase === 'live-swipe') return session.myDeck;
    return session.phase === 'p1' ? session.deck : session.p2Deck;
  }

  function currentVotes() {
    if (session.phase === 'live-swipe') {
      return session.role === 'host' ? session.votes1 : session.votes2;
    }
    return session.phase === 'p1' ? session.votes1 : session.votes2;
  }

  function commitSwipe(voteValue) {
    const deck = currentDeck();
    const movie = deck[session.index];
    if (!movie) return;

    const votes = currentVotes();
    votes[movie.id] = voteValue;
    session.history.push({ movieId: movie.id, index: session.index });
    session.index += 1;

    if (session.phase === 'live-swipe') {
      liveRoom?.publishState({
        status: session.index >= deck.length ? 'done' : 'playing',
        index: session.index,
        total: deck.length,
        votes: { ...votes }
      });
      checkLiveMatches();

      if (session.index >= deck.length) {
        if (session.partnerJoined && session.partnerIndex >= deck.length) {
          finishResultsAndLog();
          session.phase = 'results';
        } else {
          session.phase = 'live-wait';
        }
      }
      render();
      return;
    }

    if (session.index >= deck.length) {
      if (session.phase === 'p1') {
        session.phase = 'handoff';
        session.history = [];
      } else {
        finishResultsAndLog();
        session.phase = 'results';
      }
    }
    render();
  }

  function undoSwipe() {
    if (session.history.length === 0) return;
    const prev = session.history.pop();
    const votes = currentVotes();
    delete votes[prev.movieId];
    session.index = prev.index;
    if (session.phase === 'live-swipe') {
      liveRoom?.publishState({ index: session.index, votes: { ...votes } });
    }
    render();
  }

  function animateCardExit(voteValue) {
    const topCard = container.querySelector('.swipe-card-3d.is-top');
    if (!topCard) {
      commitSwipe(voteValue);
      return;
    }
    topCard.classList.remove('is-dragging');
    const tx = voteValue === 0 ? -460 : (voteValue === 1 ? 460 : 0);
    const ty = voteValue === 2 ? -480 : 40;
    const rz = voteValue === 0 ? -24 : (voteValue === 1 ? 24 : 0);
    topCard.style.transition = 'transform 0.3s cubic-bezier(0.22,1,0.36,1), opacity 0.26s ease';
    topCard.style.transform = `translate3d(${tx}px, ${ty}px, 60px) rotateZ(${rz}deg)`;
    topCard.style.opacity = '0';
    setTimeout(() => commitSwipe(voteValue), 230);
  }

  function attachDragPhysics() {
    if (cleanupDrag) {
      cleanupDrag();
      cleanupDrag = null;
    }
    const card = container.querySelector('.swipe-card-3d.is-top');
    if (!card) return;

    const stampYes = card.querySelector('.swipe-stamp--yes');
    const stampNo = card.querySelector('.swipe-stamp--no');
    const stampSuper = card.querySelector('.swipe-stamp--super');
    const reactiveAura = container.querySelector('#swipe-reactive-aura');

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let dx = 0;
    let dy = 0;

    function onDown(e) {
      if (e.target.closest('button')) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      dx = 0;
      dy = 0;
      card.classList.add('is-dragging');
      if (card.setPointerCapture) {
        try { card.setPointerCapture(e.pointerId); } catch { /* noop */ }
      }
    }

    function onMove(e) {
      if (!dragging) return;
      dx = e.clientX - startX;
      dy = e.clientY - startY;
      const rotZ = Math.max(-22, Math.min(22, dx * 0.08));
      const rotY = Math.max(-16, Math.min(16, dx * 0.05));
      const rotX = Math.max(-10, Math.min(10, -dy * 0.04));
      card.style.transform = `translate3d(${dx}px, ${dy}px, 20px) rotateZ(${rotZ}deg) rotateY(${rotY}deg) rotateX(${rotX}deg)`;

      const yesAlpha = Math.min(1, Math.max(0, (dx - 25) / 85));
      const noAlpha = Math.min(1, Math.max(0, (-dx - 25) / 85));
      const superAlpha = Math.min(1, Math.max(0, (-dy - 35) / 80)) * (1 - Math.max(yesAlpha, noAlpha));
      if (stampYes) stampYes.style.opacity = String(yesAlpha);
      if (stampNo) stampNo.style.opacity = String(noAlpha);
      if (stampSuper) stampSuper.style.opacity = String(superAlpha);
      if (reactiveAura) {
        if (yesAlpha > 0.1) {
          reactiveAura.style.setProperty('--swipe-aura-color', 'radial-gradient(circle, rgba(16, 185, 129, 0.45), transparent 70%)');
          reactiveAura.style.setProperty('--swipe-aura-opacity', String(0.18 + yesAlpha * 0.48));
        } else if (noAlpha > 0.1) {
          reactiveAura.style.setProperty('--swipe-aura-color', 'radial-gradient(circle, rgba(244, 63, 94, 0.45), transparent 70%)');
          reactiveAura.style.setProperty('--swipe-aura-opacity', String(0.18 + noAlpha * 0.48));
        } else if (superAlpha > 0.1) {
          reactiveAura.style.setProperty('--swipe-aura-color', 'radial-gradient(circle, rgba(243, 179, 122, 0.45), transparent 70%)');
          reactiveAura.style.setProperty('--swipe-aura-opacity', String(0.2 + superAlpha * 0.45));
        } else {
          reactiveAura.style.setProperty('--swipe-aura-opacity', '0.16');
        }
      }
    }

    function onUp() {
      if (!dragging) return;
      dragging = false;
      card.classList.remove('is-dragging');

      if (dx > 84) animateCardExit(1);
      else if (dx < -84) animateCardExit(0);
      else if (dy < -88 && Math.abs(dx) < 85) animateCardExit(2);
      else {
        card.style.transform = '';
        if (stampYes) stampYes.style.opacity = '0';
        if (stampNo) stampNo.style.opacity = '0';
        if (stampSuper) stampSuper.style.opacity = '0';
        if (reactiveAura) reactiveAura.style.setProperty('--swipe-aura-opacity', '0.16');
      }
    }

    card.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    cleanupDrag = () => {
      card.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }

  function onKeyDown(e) {
    if (session.phase !== 'p1' && session.phase !== 'p2' && session.phase !== 'live-swipe') return;
    if (document.querySelector('.modal-backdrop:not([hidden])')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); animateCardExit(0); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); animateCardExit(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); animateCardExit(2); }
  }
  window.addEventListener('keydown', onKeyDown);

  function buildLiveStatusInnerHTML() {
    const total = session.deck.length || 1;
    const pPct = Math.min(100, Math.round((session.partnerIndex / total) * 100));
    const matchesCount = session.announcedMatches.size;
    return `
      <div class="duo-live-statusbar__row">
        <span>Toi : <strong>${Math.min(session.index + 1, total)}/${total}</strong></span>
        <span class="duo-live-partner-pill">
          <span class="live-pulse-dot" aria-hidden="true"></span>
          ${session.partnerJoined
            ? `${escapeHtml(session.partnerName)} : <strong>${session.partnerIndex}/${total}</strong>`
            : `Salon ${escapeHtml(session.roomCode)} · En attente…`}
        </span>
        ${matchesCount > 0 ? `<span style="color:var(--accent-rose)">♥ ${matchesCount}</span>` : ''}
      </div>
      <div class="duo-live-progress" aria-label="Avancement du partenaire">
        <div class="duo-live-progress__fill" style="width:${pPct}%"></div>
      </div>
    `;
  }

  function buildLiveMatchBannerHTML(movie) {
    if (!movie) return '';
    return `
      <div class="duo-live-match-toast">
        <img src="${escapeHtml(getInitialPosterUrl(movie))}" data-poster-id="${escapeHtml(movie.id)}" alt="" />
        <div class="duo-live-match-toast__info">
          <span class="duo-live-match-toast__tag">♥ Match en direct !</span>
          <span class="duo-live-match-toast__title">${escapeHtml(movie.title)}</span>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          <button type="button" id="duo-banner-watch" class="btn btn-primary btn-sm">Lancer</button>
          <button type="button" id="duo-banner-dismiss" class="btn btn-ghost btn-sm" aria-label="Continuer">✕</button>
        </div>
      </div>
    `;
  }

  function bindLiveMatchBannerEvents() {
    container.querySelector('#duo-banner-watch')?.addEventListener('click', () => {
      const m = session.liveMatchBanner;
      if (!m) return;
      liveRoom?.publishState({ chosenMovieId: m.id });
      celebrateMovie(m, `Match en direct validé par ${session.myName} & ${session.partnerName} !`);
    });
    container.querySelector('#duo-banner-dismiss')?.addEventListener('click', () => {
      session.liveMatchBanner = null;
      const slot = container.querySelector('#duo-live-match-slot');
      if (slot) slot.innerHTML = '';
    });
  }

  function render() {
    if (cleanupDrag) { cleanupDrag(); cleanupDrag = null; }

    if (session.phase === 'loading') {
      container.innerHTML = `
        <div class="view-enter">
          <div class="curtain-panel">
            <div class="infinite-loader"><span class="spinner-dot"></span> Préparation de votre sélection…</div>
          </div>
        </div>
      `;
      return;
    }

    if (session.phase === 'joining') {
      container.innerHTML = `
        <div class="view-enter">
          <div class="duo-lobby-card">
            <span class="eyebrow">Salon ${escapeHtml(session.roomCode)}</span>
            <h1 class="section-heading">Connexion en direct…</h1>
            <div class="infinite-loader"><span class="spinner-dot"></span> Récupération des films du salon…</div>
            <p class="lead-copy" style="font-size:0.84rem">Dès que le salon répond, vous swipez en même temps sur vos deux téléphones.</p>
            <button type="button" id="duo-cancel-join" class="btn btn-ghost btn-sm">Annuler</button>
          </div>
        </div>
      `;
      container.querySelector('#duo-cancel-join')?.addEventListener('click', () => {
        teardownLiveRoom();
        session.phase = 'setup';
        render();
      });
      return;
    }

    if (session.phase === 'lobby') {
      const shareUrl = getRoomShareUrl(session.roomCode);
      container.innerHTML = `
        <div class="view-enter">
          <div class="duo-lobby-card">
            <span class="eyebrow">
              <span class="live-pulse-dot" aria-hidden="true"></span>
              <span id="duo-conn-badge">${session.brokerConnected ? 'Salon en ligne' : 'Connexion au salon…'}</span>
            </span>
            <h1 class="section-heading">Swipez en même temps !</h1>
            <p class="lead-copy" style="font-size:0.86rem">
              ${session.partnerJoined
                ? `${escapeHtml(session.partnerName)} est connecté(e) ! Lancement en cours…`
                : `Scannez le QR code ou entrez ce code sur le téléphone de ${escapeHtml(session.partnerName)} :`}
            </p>

            <div class="duo-room-code-box">
              <span class="duo-room-code-label">Code du salon</span>
              <span class="duo-room-code">${escapeHtml(session.roomCode)}</span>
            </div>

            <div id="duo-qr-box" class="duo-qr-box" ${session.qrSvg ? '' : 'hidden'}>${session.qrSvg}</div>

            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;width:100%">
              ${navigator.share ? `<button type="button" id="duo-lobby-share" class="btn btn-primary">Partager l'invitation</button>` : ''}
              <button type="button" id="duo-lobby-copy" class="btn ${navigator.share ? 'btn-secondary' : 'btn-primary'}">Copier le lien</button>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:4px">
              <button type="button" id="duo-lobby-start-now" class="btn btn-ghost btn-sm">Commencer à swiper maintenant →</button>
              <button type="button" id="duo-lobby-cancel" class="btn btn-ghost btn-sm">Retour</button>
            </div>
          </div>
        </div>
      `;

      container.querySelector('#duo-lobby-copy')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(shareUrl);
          showToast(`Lien du salon ${session.roomCode} copié !`);
        } catch {
          showToast(`Code du salon : ${session.roomCode}`);
        }
      });

      container.querySelector('#duo-lobby-share')?.addEventListener('click', () => {
        navigator.share?.({
          title: 'CinéDuo — Match Duo en direct',
          text: `Rejoins le salon ${session.roomCode} pour swiper notre film en même temps !`,
          url: shareUrl
        }).catch(() => {});
      });

      container.querySelector('#duo-lobby-start-now')?.addEventListener('click', () => {
        session.phase = 'live-swipe';
        liveRoom?.publishState({ status: 'playing', index: session.index });
        render();
      });

      container.querySelector('#duo-lobby-cancel')?.addEventListener('click', () => {
        teardownLiveRoom();
        session.phase = 'setup';
        render();
      });
      return;
    }

    if (session.phase === 'setup') {
      const activeCats = store.getState().filters.categories || [];
      container.innerHTML = `
        <div class="view-enter">
          <div class="duo-setup-header">
            <h1 class="display-title" style="margin:0;font-size:clamp(1.55rem,3vw,2.15rem)">Match Duo</h1>
            <div class="duo-setup-controls">
              <div class="swipe-size-switch" role="group" aria-label="Nombre de films">
                <button type="button" class="swipe-size-btn ${session.deckSize === 8 ? 'is-active' : ''}" data-set-deck="8">8 films</button>
                <button type="button" class="swipe-size-btn ${session.deckSize === 10 ? 'is-active' : ''}" data-set-deck="10">10 films</button>
              </div>
              <button type="button" id="swipe-toggle-infinite" class="filter-chip ${session.useInfinite ? 'is-active' : ''}">
                <span class="chip-dot"></span>${session.useInfinite ? 'Catalogue Infini' : 'Sélection FR'}
              </button>
            </div>
          </div>

          ${activeCats.length > 0 ? `
            <div class="inline-banner" style="max-width:780px;margin:0 auto 18px">
              <span>Catégories filtrées : <strong>${activeCats.map((c) => MOOD_META[c]?.label || c).join(', ')}</strong></span>
              <button type="button" id="swipe-open-filters" class="btn btn-ghost btn-sm">Modifier</button>
            </div>
          ` : ''}

          <div class="duo-sketch-grid">
            <button type="button" class="duo-sketch-card" data-start-swipe="same-screen" aria-label="1 téléphone — Sur le même écran">
              <div class="duo-sketch-graphic">${ONE_PHONE_SVG}</div>
              <div class="duo-sketch-meta">
                <span class="duo-sketch-num">1</span>
                <p class="duo-sketch-sub">Sur le même téléphone</p>
              </div>
            </button>

            <button type="button" class="duo-sketch-card" data-start-swipe="live-duo" aria-label="2 téléphones — En même temps en direct">
              <span class="duo-live-badge"><span class="live-pulse-dot" aria-hidden="true"></span>En direct</span>
              <div class="duo-sketch-graphic">${TWO_PHONES_V_SVG}</div>
              <div class="duo-sketch-meta">
                <span class="duo-sketch-num">2</span>
                <p class="duo-sketch-sub">En même temps à deux</p>
              </div>
            </button>
          </div>

          <div class="duo-join-bar">
            <span class="duo-join-bar__label">Déjà un code salon sur l'autre téléphone ?</span>
            <form id="duo-join-form" class="duo-join-form">
              <input id="duo-join-code-input" class="duo-code-input" type="text" maxlength="6" placeholder="CODE (ex. K7M2)" autocomplete="off" />
              <button type="submit" class="btn btn-secondary btn-sm">Rejoindre →</button>
            </form>
          </div>
        </div>
      `;

      container.querySelector('#swipe-open-filters')?.addEventListener('click', () => openFilters());
      container.querySelector('#swipe-toggle-infinite').addEventListener('click', () => {
        session.useInfinite = !session.useInfinite;
        render();
      });
      container.querySelectorAll('[data-set-deck]').forEach((btn) => {
        btn.addEventListener('click', () => {
          session.deckSize = Number(btn.dataset.setDeck) || 10;
          render();
        });
      });
      container.querySelector('[data-start-swipe="same-screen"]')?.addEventListener('click', () => startSameScreen(session.deckSize));
      container.querySelector('[data-start-swipe="live-duo"]')?.addEventListener('click', () => startLiveHost());
      container.querySelector('#duo-join-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = container.querySelector('#duo-join-code-input')?.value;
        joinLiveRoom(val);
      });
      return;
    }

    if (session.phase === 'live-wait') {
      const { matches } = computeDuoMatches(session.deck, session.votes1, session.votes2);
      container.innerHTML = `
        <div class="view-enter">
          <div class="duo-lobby-card">
            <span class="eyebrow">
              <span class="live-pulse-dot" aria-hidden="true"></span>
              Salon ${escapeHtml(session.roomCode)} · En direct
            </span>
            <h1 class="section-heading">Tu as terminé tes ${session.deck.length} films !</h1>
            <p class="lead-copy" style="font-size:0.88rem">
              ${session.partnerJoined
                ? `${escapeHtml(session.partnerName)} est à <strong>${session.partnerIndex} / ${session.deck.length}</strong>… Les résultats s'ouvriront automatiquement.`
                : `Partagez le code <strong>${escapeHtml(session.roomCode)}</strong> à ${escapeHtml(session.partnerName)} pour comparer en direct.`}
            </p>

            ${matches.length > 0 ? `
              <div class="inline-banner" style="width:100%;margin:4px 0">
                <span>♥ Déjà <strong>${matches.length} Match${matches.length > 1 ? 's' : ''}</strong> en commun !</span>
                <button type="button" id="duo-wait-show-now" class="btn btn-primary btn-sm">Voir maintenant</button>
              </div>
            ` : `
              <button type="button" id="duo-wait-show-now" class="btn btn-ghost btn-sm">Afficher les résultats</button>
            `}
          </div>
        </div>
      `;
      container.querySelector('#duo-wait-show-now')?.addEventListener('click', () => {
        finishResultsAndLog();
        session.phase = 'results';
        render();
      });
      return;
    }

    if (session.phase === 'handoff') {
      const yesCount = Object.values(session.votes1).filter((v) => v > 0).length;
      container.innerHTML = `
        <div class="view-enter">
          <div class="curtain-panel">
            <span class="eyebrow">Manche de ${escapeHtml(session.p1Name)} terminée · ${yesCount} oui</span>
            <h1 class="section-heading">Passez le téléphone à ${escapeHtml(session.p2Name)}</h1>
            <p class="lead-copy" style="text-align:center">
              Les choix de ${escapeHtml(session.p1Name)} sont masqués. À ${escapeHtml(session.p2Name)} de glisser les mêmes films.
            </p>
            <button type="button" id="duo-start-p2" class="btn btn-primary btn-lg" style="margin-top:6px">
              C'est parti pour ${escapeHtml(session.p2Name)} →
            </button>
          </div>
        </div>
      `;
      container.querySelector('#duo-start-p2')?.addEventListener('click', () => {
        session.phase = 'p2';
        session.index = 0;
        session.history = [];
        render();
      });
      return;
    }

    if (session.phase === 'results') {
      const { matches, compromises } = computeDuoMatches(session.deck, session.votes1, session.votes2);
      const hasMatches = matches.length > 0;

      container.innerHTML = `
        <div class="view-enter">
          <div class="mood-header">
            <div>
              <span class="eyebrow">${hasMatches ? `♥ ${matches.length} Match${matches.length > 1 ? 's' : ''} ce soir` : 'Vos meilleurs compromis'}</span>
              <h1 class="display-title" style="margin-top:8px">
                ${hasMatches ? `Match entre ${escapeHtml(session.p1Name)} &amp; ${escapeHtml(session.p2Name)}` : 'Films les plus proches'}
              </h1>
            </div>
            <button type="button" id="swipe-new-round" class="btn btn-secondary">Nouvelle partie</button>
          </div>

          <div class="podium-grid">
            ${(hasMatches ? matches.slice(0, 6) : compromises).map((item) => {
              const m = item.movie;
              const badge = item.score === 4
                ? '★★ Double Coup de cœur'
                : item.score === 3
                  ? '★ Coup de cœur + Oui'
                  : hasMatches
                    ? '♥ Double Oui'
                    : (item.v1 > 0 ? `Aimé par ${session.p1Name}` : `Aimé par ${session.p2Name}`);
              const end = computeEndTime(m.duration).formatted;
              return `
                <article class="podium-card-wrap ${item.score >= 3 ? 'is-destiny-winner' : ''}">
                  <div class="podium-rank">
                    <span class="podium-rank-label">${escapeHtml(badge)}</span>
                    <span class="meta-pill meta-pill--accent" data-endtime-dur="${m.duration}">Fin ${end}</span>
                  </div>
                  ${renderPosterCardHTML(m, { inJar: store.isInJar(m.id) })}
                  <p class="podium-why">${escapeHtml(m.whyTonight)}</p>
                  <div class="podium-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-swipe-watch="${escapeHtml(m.id)}">Regarder</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-open-movie="${escapeHtml(m.id)}">Synopsis &amp; Trailer</button>
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        </div>
      `;

      container.querySelector('#swipe-new-round').addEventListener('click', () => {
        teardownLiveRoom();
        session.phase = 'setup';
        render();
      });
      container.querySelectorAll('[data-swipe-watch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const m = session.deck.find((x) => x.id === btn.dataset.swipeWatch);
          if (m) {
            if (session.playMode === 'live-duo') liveRoom?.publishState({ chosenMovieId: m.id });
            celebrateMovie(m, `Match validé par ${session.p1Name} & ${session.p2Name}.`);
          }
        });
      });
      return;
    }

    // Active Swipe Arena (same-screen OR simultaneous live-swipe!)
    const isLive = session.phase === 'live-swipe';
    const deck = currentDeck();
    const activePlayer = isLive ? session.myName : (session.phase === 'p1' ? session.p1Name : session.p2Name);
    const visibleCards = deck.slice(session.index, session.index + 3);
    const remaining = deck.length - session.index;

    container.innerHTML = `
      <div class="view-enter">
        <div class="swipe-header">
          <div>
            <span class="eyebrow">${isLive ? `Salon ${escapeHtml(session.roomCode)} · En direct` : `Tour de ${escapeHtml(activePlayer)} · ${session.index + 1} / ${deck.length}`}</span>
          </div>
          <div style="display:flex;gap:6px">
            ${isLive ? `<button type="button" id="swipe-copy-code" class="btn btn-ghost btn-sm">Code ${escapeHtml(session.roomCode)}</button>` : ''}
            <button type="button" id="swipe-abort-btn" class="btn btn-ghost btn-sm">Quitter</button>
          </div>
        </div>

        ${isLive ? `
          <div id="duo-live-statusbar" class="duo-live-statusbar">
            ${buildLiveStatusInnerHTML()}
          </div>
          <div id="duo-live-match-slot">
            ${buildLiveMatchBannerHTML(session.liveMatchBanner)}
          </div>
        ` : ''}

        <div class="swipe-arena-wrap">
          <div id="swipe-reactive-aura" class="swipe-reactive-aura" aria-hidden="true"></div>
          <div class="swipe-arena-3d" aria-label="Pile de films à glisser">
            ${visibleCards.slice().reverse().map((movie, revIdx, arr) => {
              const depth = arr.length - 1 - revIdx;
              const isTop = depth === 0;
              const poster = getInitialPosterUrl(movie);
              const end = computeEndTime(movie.duration).formatted;
              return `
                <div class="swipe-card-3d ${isTop ? 'is-top' : ''}" style="--depth:${depth}">
                  <div class="swipe-card-3d__face">
                    <img class="poster-card__img" src="${escapeHtml(poster)}" data-poster-id="${escapeHtml(movie.id)}" alt="${escapeHtml(movie.title)}" draggable="false" />
                    <div class="poster-card__scrim"></div>
                  </div>
                  ${isTop ? `
                    <span class="swipe-stamp swipe-stamp--yes">OUI</span>
                    <span class="swipe-stamp swipe-stamp--no">PASSER</span>
                    <span class="swipe-stamp swipe-stamp--super">COUP DE CŒUR</span>
                    <button type="button" class="swipe-info-trigger" data-open-movie="${escapeHtml(movie.id)}">i · Synopsis &amp; Trailer</button>
                  ` : ''}
                  <div class="swipe-card-3d__info">
                    <div class="chip-row" style="margin-bottom:6px">
                      <span class="poster-score-pill">★ ${Number(movie.rating || 7.5).toFixed(1)}</span>
                      <span class="poster-endtime-pill">${formatDuration(movie.duration)} · Fin ${end}</span>
                    </div>
                    <h2 class="swipe-card-3d__title" data-movie-title-id="${escapeHtml(movie.id)}">${escapeHtml(movie.title)}</h2>
                    <p class="swipe-card-3d__why">${escapeHtml(movie.pitch)}</p>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="swipe-controls">
          <button type="button" id="swipe-undo" class="swipe-circle-btn swipe-circle-btn--sm" ${session.history.length === 0 ? 'disabled' : ''} title="Revenir en arrière" aria-label="Annuler">↺</button>
          <button type="button" id="swipe-no" class="swipe-circle-btn swipe-circle-btn--no" title="Passer (←)" aria-label="Passer">✕</button>
          <button type="button" id="swipe-super" class="swipe-circle-btn swipe-circle-btn--super" title="Coup de cœur (↑)" aria-label="Coup de cœur">★</button>
          <button type="button" id="swipe-yes" class="swipe-circle-btn swipe-circle-btn--yes" title="Oui (→)" aria-label="Oui">♥</button>
        </div>
        <p class="duel-keyboard-hint">${remaining} film${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}</p>
      </div>
    `;

    container.querySelector('#swipe-abort-btn').addEventListener('click', () => {
      teardownLiveRoom();
      session.phase = 'setup';
      render();
    });
    container.querySelector('#swipe-copy-code')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(getRoomShareUrl(session.roomCode));
        showToast(`Lien du salon ${session.roomCode} copié !`);
      } catch {
        showToast(`Code du salon : ${session.roomCode}`);
      }
    });
    container.querySelector('#swipe-undo').addEventListener('click', undoSwipe);
    container.querySelector('#swipe-no').addEventListener('click', () => animateCardExit(0));
    container.querySelector('#swipe-yes').addEventListener('click', () => animateCardExit(1));
    container.querySelector('#swipe-super').addEventListener('click', () => animateCardExit(2));

    if (isLive) bindLiveMatchBannerEvents();
    attachDragPhysics();
  }

  if (incomingRoomCode) {
    joinLiveRoom(incomingRoomCode);
  } else if (incomingDuoPayload) {
    hydrateIncomingLegacyDuo(incomingDuoPayload);
  } else {
    render();
  }

  return () => {
    destroyed = true;
    teardownLiveRoom();
    window.removeEventListener('keydown', onKeyDown);
    if (cleanupDrag) cleanupDrag();
  };
}
