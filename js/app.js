(function (global) {
  'use strict';

  const St = global.SFStorage;
  const Api = global.SFTmdb;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mediaTypeOf = (item) => (item?.media_type === 'tv' || item?.type === 'tv' || (item?.first_air_date && !item?.release_date) ? 'tv' : 'movie');
  const titleOf = (item) => item?.title || item?.name || item?.original_title || item?.original_name || 'Senza titolo';
  const yearOf = (item) => String(item?.release_date || item?.first_air_date || '').slice(0, 4);
  const initialsOf = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '?';

  const DEPT_IT = {
    Acting: 'Recitazione', Directing: 'Regia', Writing: 'Sceneggiatura',
    Production: 'Produzione', Editing: 'Montaggio', Sound: 'Suono',
    Camera: 'Fotografia', Art: 'Scenografia', Crew: 'Troupe', Visual_Effects: 'Effetti visivi'
  };

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function updateNavCounts() {
    const wCount = String(St.getWatched().length);
    const wlCount = String(St.getWatchlist().length);
    const fCount = String(St.getFollowed().length);
    $('count-watched').textContent = Number(wCount) + St.getContinueWatching().filter(x=>x.type==='tv'&&!St.isWatched(x.id,'tv')).length;
    $('count-watchlist').textContent = wlCount;
    $('count-followed').textContent = fCount;
    if ($('mcount-watched')) $('mcount-watched').textContent = Number(wCount) + St.getContinueWatching().filter(x=>x.type==='tv'&&!St.isWatched(x.id,'tv')).length;
    if ($('mcount-watchlist')) $('mcount-watchlist').textContent = wlCount;
    if ($('mcount-followed')) $('mcount-followed').textContent = fCount;
    if ($('hcount-followed')) $('hcount-followed').textContent = fCount;
    updateNavSyncDot();
  }

  function updateNavSyncDot() {
    const dot = $('nav-sync-dot');
    if (!dot) return;
    const cfg = St.getSyncConfig();
    const active = Boolean(cfg.lastAt || (cfg.token && cfg.gistId));
    dot.classList.toggle('is-synced', active);
    dot.title = cfg.lastAt
      ? `Sincronizzato ${new Date(cfg.lastAt).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`
      : (active ? 'Cloud Sync configurato' : 'Cloud Sync solo locale');
  }

  let activeView = 'home';
  function switchView(view) {
    activeView = view;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
    document.querySelectorAll('.nav-link').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    $('modal-recommend')?.classList.add('hidden');
    document.querySelector('.main')?.scrollTo({ top: 0 });
    document.querySelectorAll('.bottom-nav-btn[data-bnav]').forEach((b) => b.classList.toggle('active', b.dataset.bnav === view));
    document.querySelectorAll('.mqs-pill[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (view === 'home') loadHome();
    if (view === 'calendar') renderCalendar();
    if (view === 'watched') renderWatched();
    if (view === 'watchlist') renderWatchlist();
    if (view === 'followed') renderFollowed();
    if (view === 'explore' && !exploreState.loaded) runExplore(1);
  }


  const unavailableKey='sf_unavailable_v1';
  const normTitle=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  function unavailableSet(){try{return new Set(JSON.parse(localStorage.getItem(unavailableKey)||'[]'));}catch{return new Set();}}
  function isUnavailable(item){const s=unavailableSet();const t=normTitle(item.title||item.name||item.original_title||item.original_name);return s.has(`${item.media_type||item.type||''}:${item.id}`)||s.has(`title:${t}`)||t==='social por accidente'||t==='socias por accidente';}
  window.SFHideUnavailable=(item)=>{const s=unavailableSet();s.add(`${item.media_type||item.type||''}:${item.id}`);s.add(`title:${normTitle(item.title||item.name||item.original_title||item.original_name)}`);localStorage.setItem(unavailableKey,JSON.stringify([...s]));document.querySelectorAll('.card').forEach(c=>{if(normTitle(c.title).includes(normTitle(item.title||item.name)))c.remove();});};
  function createMediaCard(item, opts = {}) {
    if(isUnavailable(item)){const d=document.createElement("div");d.className="hidden";return d;}
    const type = opts.type || mediaTypeOf(item);
    const title = titleOf(item);
    const year = yearOf(item);
    const poster = item.poster_path ? Api.imgUrl(item.poster_path, 'w342') : '';
    const watched = St.isWatched(item.id, type);
    const tvProgress = type === 'tv' ? St.getContinueWatching().find((x) => Number(x.id) === Number(item.id) && x.type === 'tv') : null;
    const inList = St.isInWatchlist(item.id, type);
    const tmdbVote = Number(item.vote_average) || 0;
    const match = St.computeMatch(item);
    const relBadge = opts.releaseBadge || item._releaseBadge || '';
    const relClass = opts.releaseClass || item._releaseClass || '';

    const card = document.createElement('div');
    card.className = 'card';
    card.role = 'button';
    card.tabIndex = 0;
    card.title = title;
    card.innerHTML =
      `<div class="card-poster">` +
        (poster ? `<img src="${esc(poster)}" alt="${esc(title)}" loading="lazy" decoding="async" />` : `<div class="card-noposter">${esc(title)}</div>`) +
        `<span class="badge-tl">${type === 'tv' ? 'Serie TV' : 'Film'}</span>` +
        (relBadge ? `<span class="badge-release ${esc(relClass)}">${esc(relBadge)}</span>` : (tvProgress ? `<span class="badge-tr">▶ S${tvProgress.season || 1}:E${tvProgress.episode || 1}</span>` : (watched ? `<span class="badge-tr">✓ Visto</span>` : ''))) +
        (tmdbVote > 0 ? `<span class="badge-bl">★ ${tmdbVote.toFixed(1)}</span>` : '') +
        `<span class="badge-br">${match}%</span>` +
        `</div>` +
      `</div>` +
      `<div class="card-info">` +
        `<div class="card-title">${esc(title)}</div>` +
        `<div class="card-sub">${esc([year, St.getRating(item.id, type) ? `Mio voto ${St.getRating(item.id, type)}/10` : '', opts.sub || ''].filter(Boolean).join(' · ') || '—')}</div>` +
      `</div>`;

    const img = card.querySelector('img');
    if (img) img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('div'), { className: 'card-noposter', textContent: title })); });

    card.querySelector('[data-qa="play"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      window.SFPlayer?.play(item, { type });
    });
    const listBtn = card.querySelector('[data-qa="list"]');
    listBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if(!St.isInWatchlist(item.id,type)&&(St.isWatched(item.id,type)||St.getContinueWatching().some(x=>Number(x.id)===Number(item.id)&&x.type===type))){toast(St.isWatched(item.id,type)?'Già in Già visti: rimuovilo prima per metterlo in Da vedere':'È in Continua: finiscilo o rimuovilo prima');return;} const added = St.toggleWatchlist(item, type);
      listBtn.classList.toggle('is-active', added);
      listBtn.textContent = added ? '✓' : '+';
      listBtn.title = added ? 'Rimuovi da Da vedere' : 'Aggiungi a Da vedere';
      updateNavCounts();
      toast(added ? 'Aggiunto a Da vedere' : 'Rimosso da Da vedere');
      if (activeView === 'watchlist') renderWatchlist();
    });
    const seenBtn = card.querySelector('[data-qa="seen"]');
    seenBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const now = St.toggleWatched(item, type);
      seenBtn.classList.toggle('is-active', now);
      seenBtn.title = now ? 'Rimuovi da Già visti' : 'Segna come visto';
      updateNavCounts();
      toast(now ? 'Segnato come visto' : 'Rimosso da Già visti');
      if (activeView === 'watched') renderWatched();
    });

    card.addEventListener('click', () => openDetail(item, type));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDetail(item, type);
      }
    });
    return card;
  }

  function createPersonCard(person) {
    const photo = person.profile_path ? Api.imgUrl(person.profile_path, 'w185') : '';
    const role = DEPT_IT[person.known_for_department || person.role] || person.known_for_department || person.role || '';
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'person-card';
    card.innerHTML =
      (photo ? `<img src="${esc(photo)}" alt="${esc(person.name)}" loading="lazy" />` : `<div class="person-avatar">${esc(initialsOf(person.name))}</div>`) +
      `<div class="person-card-name">${esc(person.name)}</div>` +
      (role ? `<div class="person-card-role">${esc(role)}</div>` : '');
    const img = card.querySelector('img');
    if (img) img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('div'), { className: 'person-avatar', textContent: initialsOf(person.name) })); });
    card.addEventListener('click', () => openPerson(person.id, person));
    return card;
  }

  function renderRow(title, items) {
    if (!items.length) return null;
    const sec = document.createElement('section');
    sec.className = 'row';
    const head = document.createElement('div');
    head.className = 'row-head';
    head.innerHTML = `<h2>${esc(title)}</h2>`;
    sec.appendChild(head);
    const track = document.createElement('div');
    track.className = 'row-track';
    for (const it of items) track.appendChild(createMediaCard(it));
    sec.appendChild(track);
    return sec;
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
  }

  // Expose toast globally for player.js
  window.sfToast = toast;

  function renderContinueRow() {
    const items = St.getContinueWatching();
    if (!items.length) return null;
    const sec = document.createElement('section');
    sec.className = 'row-section';
    sec.id = 'home-continue-row';
    const head = document.createElement('div');
    head.className = 'row-head';
    const h = document.createElement('h2');
    h.textContent = 'Continua a riprodurre';
    head.appendChild(h);
    const track = document.createElement('div');
    track.className = 'row-track continue-track';

    for (const item of items.slice(0, 16)) {
      const card = document.createElement('article');
      card.className = 'card continue-card';
      card.dataset.continueKey = `${item.type}:${item.id}`;
      const poster = Api.imgUrl(item.backdrop_path || item.poster_path, 'w500');
      const pct = Math.min(100, Math.max(0, Number(item.progress) || 0));
      const ep = item.type === 'tv' ? `S${item.season || 1}:E${item.episode || 1} · ` : '';
      const timeLabel = item.currentTime > 10 ? `${ep}${formatClock(item.currentTime)}` : (item.type === 'tv' ? `S${item.season || 1}:E${item.episode || 1}` : 'In corso');
      const isTrackingThis = Boolean(
        window.SFPlayer?.externalActive &&
        window.SFPlayer?.currentMedia &&
        Number(window.SFPlayer.currentMedia.id) === Number(item.id) &&
        window.SFPlayer.currentMedia.type === item.type
      );
      card.innerHTML = `
        <div class="card-poster continue-poster">
          ${poster ? `<img src="${esc(poster)}" alt="${esc(titleOf(item))}" loading="lazy" decoding="async" />` : '<div class="poster-fallback"></div>'}
          <button type="button" class="continue-remove" title="Rimuovi da Continua a riprodurre" aria-label="Rimuovi">&times;</button>
          <span class="continue-play-badge">▶</span>
          <span class="continue-time-badge">${esc(timeLabel)}</span>
          <div class="continue-progress-bar"><div class="continue-progress-fill" style="width:${pct}%"></div></div>
        </div>
        <div class="card-info">
          <div class="card-title">${esc(titleOf(item))}</div>
          <div class="card-sub continue-meta-row">
            <span>${item.type === 'tv' ? 'Serie TV' : 'Film'}${pct > 0 ? ` · ${pct}%` : ''}</span>
            <span class="continue-card-actions">
              ${isTrackingThis ? '<button type="button" class="btn-link continue-stop-link" title="Ferma il timer">⏸ Stop</button>' : ''}
              <button type="button" class="btn-link continue-time-link" title="Imposta minuto esatto">⏱</button>
              <button type="button" class="btn-link continue-info-link">Info</button>
            </span>
          </div>
        </div>
      `;
      card.querySelector('.continue-remove').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isTrackingThis) window.SFPlayer?.stopExternalSession();
        St.removeContinueEntry(item.id, item.type);
        refreshContinueRow();
        toast('Rimosso da Continua a riprodurre');
      });
      card.querySelector('.continue-stop-link')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        window.SFPlayer?.stopExternalSession();
        toast('Timer fermato e minuto salvato');
      });
      card.querySelector('.continue-time-link')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openContinueTimeEditor(item);
      });
      card.querySelector('.continue-info-link').addEventListener('click', (e) => {
        e.stopPropagation();
        openDetail(item, item.type);
      });
      card.addEventListener('click', () => window.SFPlayer?.play(item, {
        type: item.type,
        season: item.season || 1,
        episode: item.episode || 1,
        episodeTitle: item.episodeTitle || '',
        currentTime: item.currentTime || 0,
        duration: item.duration || 0
      }));
      track.appendChild(card);
    }
    sec.append(head, track);
    return sec;
  }

  function openContinueTimeEditor(item) {
    const old = $('sf-continue-time-modal');
    if (old) old.remove();

    const curSec = Math.max(0, Math.floor(Number(item.currentTime) || 0));
    const maxSec = Math.max(Number(item.duration) || 0, 7200);
    let draftSec = curSec;

    const presets = [
      { label: '15m', sec: 900 },
      { label: '30m', sec: 1800 },
      { label: '45m', sec: 2700 },
      { label: '1h', sec: 3600 },
      { label: '1h15', sec: 4500 },
      { label: '1h30', sec: 5400 }
    ].filter((p) => p.sec <= maxSec);

    const modal = document.createElement('div');
    modal.id = 'sf-continue-time-modal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal-box continue-time-modal-box">
        <button type="button" class="modal-close" data-ct-close aria-label="Chiudi">&times;</button>
        <div class="continue-time-modal-inner">
          <h3>Imposta minuto · ${esc(titleOf(item))}</h3>
          <p class="muted small">Trascina lo slider o tocca un punto rapido per segnare subito il minuto esatto (anche se non è passato quel tempo).</p>
          <div class="ct-slider-wrap">
            <input type="range" class="ct-slider" data-ct-slider min="0" max="${maxSec}" step="30" value="${Math.min(curSec, maxSec)}" />
            <div class="ct-slider-labels">
              <span>00:00</span>
              <strong data-ct-live>${formatClock(curSec)}</strong>
              <span>${formatClock(maxSec)}</span>
            </div>
          </div>
          <div class="ct-presets">
            ${presets.map((p) => `<button type="button" class="ct-preset-btn" data-ct-preset="${p.sec}">${p.label}</button>`).join('')}
          </div>
          <div class="sf-player-time-quick">
            <button type="button" class="btn btn-ghost btn-sm" data-ct-delta="-300">-5m</button>
            <button type="button" class="btn btn-ghost btn-sm" data-ct-delta="-60">-1m</button>
            <button type="button" class="btn btn-ghost btn-sm" data-ct-delta="60">+1m</button>
            <button type="button" class="btn btn-ghost btn-sm" data-ct-delta="300">+5m</button>
          </div>
          <div class="sf-player-time-form">
            <input type="text" class="input" data-ct-input value="${formatClock(curSec)}" placeholder="mm:ss o hh:mm:ss" />
            <button type="button" class="btn btn-red btn-sm" data-ct-save>Salva</button>
          </div>
          <div class="continue-time-footer">
            <button type="button" class="btn btn-ghost btn-sm" data-ct-reset>Azzera (00:00)</button>
            <button type="button" class="btn btn-white btn-sm" data-ct-play>Salva e apri ↗</button>
          </div>
        </div>
      </div>
    `;

    const input = modal.querySelector('[data-ct-input]');
    const slider = modal.querySelector('[data-ct-slider]');
    const liveLabel = modal.querySelector('[data-ct-live]');
    const syncDraft = (sec) => {
      draftSec = Math.max(0, Math.min(maxSec, Math.floor(sec)));
      input.value = formatClock(draftSec);
      slider.value = String(draftSec);
      if (liveLabel) liveLabel.textContent = formatClock(draftSec);
    };
    const parseInput = (val) => {
      const clean = String(val || '').trim();
      if (!clean) return NaN;
      if (/^\d+$/.test(clean)) return Number(clean) * 60;
      const parts = clean.split(':').map((p) => Number(p.trim()));
      if (parts.some((n) => !Number.isFinite(n) || n < 0)) return NaN;
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      return NaN;
    };

    const saveTime = (sec, reopen = false) => {
      const safe = Math.max(0, Math.floor(sec));
      const dur = Number(item.duration) || 0;
      const pct = dur > 0 ? Math.min(100, Math.round((safe / dur) * 100)) : (safe > 10 ? 15 : 5);
      St.saveContinueEntry(Object.assign({}, item, {
        currentTime: safe,
        duration: dur,
        progress: pct,
        updatedAt: Date.now()
      }));
      if (window.SFPlayer?.externalActive && Number(window.SFPlayer.currentMedia?.id) === Number(item.id)) {
        window.SFPlayer.sessionBaseTime = safe;
        window.SFPlayer.sessionStartedAt = Date.now();
        window.SFPlayer.lastTracked.currentTime = safe;
        window.SFPlayer.saveActiveSession?.();
        window.SFPlayer.notifyExternalBar?.();
      }
      modal.remove();
      refreshContinueRow();
      toast(`Ripresa impostata su ${formatClock(safe)}`);
      if (reopen) {
        window.SFPlayer?.play(Object.assign({}, item, { currentTime: safe }), {
          type: item.type,
          season: item.season || 1,
          episode: item.episode || 1,
          episodeTitle: item.episodeTitle || '',
          currentTime: safe,
          duration: dur
        });
      }
    };

    slider.addEventListener('input', () => syncDraft(Number(slider.value)));
    modal.querySelectorAll('[data-ct-preset]').forEach((b) => {
      b.addEventListener('click', () => syncDraft(Number(b.dataset.ctPreset)));
    });
    modal.querySelector('[data-ct-close]').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
    modal.querySelectorAll('[data-ct-delta]').forEach((b) => {
      b.addEventListener('click', () => {
        const parsed = parseInput(input.value);
        syncDraft((Number.isFinite(parsed) ? parsed : draftSec) + Number(b.dataset.ctDelta));
      });
    });
    modal.querySelector('[data-ct-reset]').addEventListener('click', () => saveTime(0, false));
    modal.querySelector('[data-ct-save]').addEventListener('click', () => {
      const sec = parseInput(input.value);
      if (!Number.isFinite(sec) || sec < 0) { toast('Formato non valido (usa mm:ss o hh:mm:ss)'); return; }
      saveTime(sec, false);
    });
    modal.querySelector('[data-ct-play]').addEventListener('click', () => {
      const sec = parseInput(input.value);
      if (!Number.isFinite(sec) || sec < 0) { toast('Formato non valido (usa mm:ss o hh:mm:ss)'); return; }
      saveTime(sec, true);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        modal.querySelector('[data-ct-save]').click();
      } else if (e.key === 'Escape') {
        modal.remove();
      }
    });

    document.body.appendChild(modal);
    // No autofocus: keyboard opens only if the user taps the time field.
  }

  // Mini-bar & smart return prompt callbacks for SFPlayer external sessions
  window.sfUpdateMiniBar = function (state) {
    const bar = $('sf-mini-bar');
    if (!bar) return;
    if (!state || !state.media) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    bar.classList.toggle('is-paused', Boolean(state.paused));
    const titleEl = $('sf-mini-title');
    const timeEl = $('sf-mini-time');
    const pauseBtn = $('sf-mini-pause');
    const fill = $('sf-mini-bar-fill');
    if (titleEl) titleEl.textContent = titleOf(state.media);
    if (timeEl) timeEl.textContent = formatClock(state.currentTime || 0) + (state.duration > 0 ? ` / ${formatClock(state.duration)}` : '');
    if (pauseBtn) {
      pauseBtn.textContent = state.paused ? '▶' : '⏸';
      pauseBtn.title = state.paused ? 'Riprendi timer' : 'Metti in pausa timer';
    }
    if (fill) {
      const pct = state.duration > 0 ? Math.min(100, Math.round(((state.currentTime || 0) / state.duration) * 100)) : 8;
      fill.style.width = `${pct}%`;
    }
  };

  window.sfShowReturnPrompt = function (state) {
    const box = $('sf-return-prompt');
    const txt = $('sf-return-text');
    if (!box || !txt || !state || !state.media) return;
    txt.innerHTML = `Sei tornato da <strong>${esc(titleOf(state.media))}</strong>: minuto attuale <strong>${formatClock(state.currentTime || 0)}</strong>. È corretto?`;
    box.classList.remove('hidden');
  };

  function refreshContinueRow() {
    const rowsEl = $('home-rows');
    if (!rowsEl) return;
    const old = $('home-continue-row');
    const items = St.getContinueWatching().slice(0, 16);
    const oldTrack = old?.querySelector('.continue-track');
    const scrollLeft = oldTrack?.scrollLeft || 0;
    const oldKeys = oldTrack
      ? Array.from(oldTrack.children).map((c) => c.dataset.continueKey)
      : [];
    const newKeys = items.map((item) => `${item.type}:${item.id}`);
    // Same cards in same order: update time/progress in place, never rebuild.
    if (old && oldKeys.length === newKeys.length && oldKeys.every((k, i) => k === newKeys[i])) {
      items.forEach((item, i) => {
        const card = oldTrack.children[i];
        const pct = Math.min(100, Math.max(0, Number(item.progress) || 0));
        const ep = item.type === 'tv' ? `S${item.season || 1}:E${item.episode || 1} · ` : '';
        const timeLabel = item.currentTime > 10
          ? `${ep}${formatClock(item.currentTime)}`
          : (item.type === 'tv' ? `S${item.season || 1}:E${item.episode || 1}` : 'In corso');
        const badge = card.querySelector('.continue-time-badge');
        if (badge && badge.textContent !== timeLabel) badge.textContent = timeLabel;
        const fill = card.querySelector('.continue-progress-fill');
        if (fill) fill.style.width = `${pct}%`;
        const meta = card.querySelector('.card-sub > span');
        const metaText = `${item.type === 'tv' ? 'Serie TV' : 'Film'}${pct > 0 ? ` · ${pct}%` : ''}`;
        if (meta && meta.textContent !== metaText) meta.textContent = metaText;
      });
      oldTrack.scrollLeft = scrollLeft;
      return;
    }
    if (old) old.remove();
    const row = renderContinueRow();
    if (row) {
      rowsEl.prepend(row);
      const track = row.querySelector('.continue-track');
      if (track) track.scrollLeft = scrollLeft;
    }
  }

  function buildSkeletonHtml(rows = 2) {
    let html = '';
    for (let r = 0; r < rows; r++) {
      html += '<section class="row"><div class="skel-block skel-title"></div><div class="skel-track">' +
        Array(6).fill('<div class="skel-block skel-card"></div>').join('') +
        '</div></section>';
    }
    return html;
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const target = Date.parse(dateStr + 'T00:00:00');
    if (!Number.isFinite(target)) return null;
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target - today) / 86400000);
  }

  async function renderEpisodeAlerts(container) {
    const tvMap = new Map();
    for (const h of St.getContinueWatching()) if (h.type === 'tv') tvMap.set(Number(h.id), h);
    for (const w of St.getWatchlist()) if (w.type === 'tv') tvMap.set(Number(w.id), w);
    for (const w of St.getWatched()) if (w.type === 'tv') tvMap.set(Number(w.id), w);
    const trackedTv = Array.from(tvMap.values()).slice(0, 40);
    if (!trackedTv.length) return;

    const alerts = [];
    await Promise.all(trackedTv.map(async (show) => {
      try {
        const d = await Api.getDetails('tv', show.id);
        const nextEp = d?.next_episode_to_air;
        const lastEp = d?.last_episode_to_air;
        if (nextEp?.air_date) {
          const days = daysUntil(nextEp.air_date);
          if (days !== null && days >= 0 && days <= 30) {
            alerts.push({
              show: Object.assign({}, show, d),
              label: days === 0 ? `S${nextEp.season_number}:E${nextEp.episode_number} · Oggi!` : `S${nextEp.season_number}:E${nextEp.episode_number} · Tra ${days}g`,
              sort: days
            });
            return;
          }
        }
        if (lastEp?.air_date) {
          const daysAgo = daysUntil(lastEp.air_date);
          if (daysAgo !== null && daysAgo >= -14 && daysAgo <= 0) {
            alerts.push({
              show: Object.assign({}, show, d),
              label: `Nuovo ep. S${lastEp.season_number}:E${lastEp.episode_number}`,
              sort: Math.abs(daysAgo) + 0.5
            });
          }
        }
      } catch {}
    }));

    if (!alerts.length || !container.isConnected) return;
    alerts.sort((a, b) => a.sort - b.sort);
    const old = $('home-ep-alerts');
    if (old) old.remove();
    const wrap = document.createElement('section');
    wrap.id = 'home-ep-alerts';
    wrap.className = 'ep-alerts-wrap';
    wrap.innerHTML = `<div class="ep-alerts-head"><h2>Nuovi episodi e stagioni</h2><span class="muted small">${alerts.length} in arrivo o appena usciti</span></div><div class="ep-alerts-list"></div>`;
    const list = wrap.querySelector('.ep-alerts-list');
    for (const a of alerts.slice(0, 10)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'ep-alert-chip';
      const poster = a.show.poster_path ? Api.imgUrl(a.show.poster_path, 'w154') : '';
      chip.innerHTML = `${poster ? `<img src="${esc(poster)}" alt="" loading="lazy" decoding="async" />` : ''}<div><strong>${esc(titleOf(a.show))}</strong><span>${esc(a.label)}</span></div>`;
      chip.addEventListener('click', () => openDetail(a.show, 'tv'));
      list.appendChild(chip);
    }
    const contRow = $('home-continue-row');
    if (contRow && contRow.parentElement === container) contRow.after(wrap);
    else container.prepend(wrap);
  }

  // ==================== HOME ====================
  let homeLoaded = false;
  async function loadHome(force = false) {
    if (homeLoaded && !force) return;
    const rowsEl = $('home-rows');
    rowsEl.innerHTML = buildSkeletonHtml(3);
    try {
      const [trending, topMovies, popularTv, nowPlaying, upcoming, onAir] = await Promise.all([
        Api.getTrending(),
        Api.getTopRatedMovies(),
        Api.getPopularTv(),
        Api.getNowPlayingMovies().catch(() => ({ results: [] })),
        Api.getUpcomingMovies().catch(() => ({ results: [] })),
        Api.getOnTheAirTv().catch(() => ({ results: [] }))
      ]);
      const trendList = (trending.results || []).filter((x) => (x.media_type === 'movie' || x.media_type === 'tv') && (x.poster_path || x.backdrop_path));
      const heroItem = trendList.find((x) => x.backdrop_path) || trendList[0];
      if (heroItem) renderHero(heroItem);

      rowsEl.innerHTML = '';
      const rCont = renderContinueRow();
      if (rCont) rowsEl.appendChild(rCont);

      // Novità e prossime uscite row with badges: In sala / Nuovo episodio / Tra X giorni
      const releases = [];
      const seenRel = new Set();
      for (const m of (upcoming.results || []).slice(0, 8)) {
        const d = daysUntil(m.release_date);
        if (!m.poster_path || seenRel.has('m_' + m.id)) continue;
        seenRel.add('m_' + m.id);
        const badge = d !== null && d > 0 ? `Tra ${d} giorni` : 'In sala';
        releases.push(Object.assign({}, m, { media_type: 'movie', _releaseBadge: badge, _releaseClass: d !== null && d > 0 ? 'is-soon' : '' }));
      }
      for (const tv of (onAir.results || []).slice(0, 6)) {
        if (!tv.poster_path || seenRel.has('t_' + tv.id)) continue;
        seenRel.add('t_' + tv.id);
        releases.push(Object.assign({}, tv, { media_type: 'tv', _releaseBadge: 'Nuovo episodio', _releaseClass: 'is-new-ep' }));
      }
      for (const m of (nowPlaying.results || []).slice(0, 6)) {
        if (!m.poster_path || seenRel.has('m_' + m.id)) continue;
        seenRel.add('m_' + m.id);
        releases.push(Object.assign({}, m, { media_type: 'movie', _releaseBadge: 'In sala', _releaseClass: '' }));
      }
      const rRel = renderRow('Novità e prossime uscite', releases.slice(0, 16));
      if (rRel) rowsEl.appendChild(rRel);

      const r1 = renderRow('Di tendenza questa settimana', trendList.slice(0, 16));
      if (r1) rowsEl.appendChild(r1);

      const watched = St.getWatched().sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0));
      if (watched.length) {
        try {
          const seed = watched[0];
          const recs = await Api.getRecommendations(seed.type, seed.id);
          const recItems = (recs.results || []).filter((x) => x.poster_path && !St.isWatched(x.id, seed.type)).slice(0, 14);
          const rSeed = renderRow(`Perché hai visto "${titleOf(seed)}"`, recItems);
          if (rSeed) rowsEl.appendChild(rSeed);
        } catch {}
      }

      const r2 = renderRow('Film più votati di sempre', (topMovies.results || []).slice(0, 16).map((x) => Object.assign({}, x, { media_type: 'movie' })));
      if (r2) rowsEl.appendChild(r2);
      const r3 = renderRow('Serie TV popolari', (popularTv.results || []).slice(0, 16).map((x) => Object.assign({}, x, { media_type: 'tv' })));
      if (r3) rowsEl.appendChild(r3);
      homeLoaded = true;
      renderEpisodeAlerts(rowsEl);
    } catch (err) {
      rowsEl.innerHTML = '<div class="empty"><h3>Impossibile caricare il catalogo</h3><p>Controlla la connessione o la chiave API TMDB in Impostazioni.</p></div>';
    }
  }

  let heroLogoToken = 0;
  function renderHero(item) {
    const type = mediaTypeOf(item);
    const isMobile = window.innerWidth <= 720;
    const bgSize = isMobile ? 'w780' : 'w1280';
    $('hero-backdrop').style.backgroundImage = item.backdrop_path ? `url("${Api.imgUrl(item.backdrop_path, bgSize)}")` : 'none';
    $('hero-eyebrow').textContent = type === 'tv' ? 'Serie TV in tendenza' : 'Film in tendenza';

    const titleEl = $('hero-title');
    const logoEl = $('hero-logo');
    titleEl.textContent = titleOf(item);
    titleEl.classList.remove('hidden');
    if (logoEl) {
      logoEl.classList.add('hidden');
      logoEl.removeAttribute('src');
      const token = ++heroLogoToken;
      Api.getLogoUrl(type, item.id).then((logoUrl) => {
        if (token !== heroLogoToken || !logoUrl) return;
        logoEl.onload = () => {
          if (token !== heroLogoToken) return;
          logoEl.classList.remove('hidden');
          titleEl.classList.add('hidden');
        };
        logoEl.alt = titleOf(item);
        logoEl.src = logoUrl;
      }).catch(() => {});
    }
    const meta = [yearOf(item), item.vote_average ? `★ ${Number(item.vote_average).toFixed(1)} TMDB` : '', `${St.computeMatch(item)}% per te`].filter(Boolean);
    $('hero-meta').innerHTML = meta.map((m) => `<span class="pill">${esc(m)}</span>`).join('');
    $('hero-overview').textContent = item.overview || '';
    const actions = $('hero-actions');
    actions.innerHTML = '';

    const btnPlay = document.createElement('button');
    btnPlay.type = 'button';
    btnPlay.className = 'btn btn-red';
    const savedHero = St.getContinueWatching().find((x) => Number(x.id) === Number(item.id) && x.type === type);
    btnPlay.textContent = savedHero && savedHero.currentTime > 10 ? `▶ Riprendi (${formatClock(savedHero.currentTime)})` : '▶ Guarda ora';
    btnPlay.addEventListener('click', () => window.SFPlayer?.play(item, { type }));

    const btnInfo = document.createElement('button');
    btnInfo.type = 'button';
    btnInfo.className = 'btn btn-white';
    btnInfo.textContent = 'Dettagli, Cast e Saga';
    btnInfo.addEventListener('click', () => openDetail(item, type));

    const btnSeen = document.createElement('button');
    btnSeen.type = 'button';
    const seen = St.isWatched(item.id, type);
    btnSeen.className = `btn ${seen ? 'btn-active' : 'btn-ghost'}`;
    btnSeen.textContent = seen ? '✓ Già visto' : '+ Segna come visto';
    btnSeen.addEventListener('click', () => {
      const now = St.toggleWatched(item, type);
      btnSeen.className = `btn ${now ? 'btn-active' : 'btn-ghost'}`;
      btnSeen.textContent = now ? '✓ Già visto' : '+ Segna come visto';
      updateNavCounts();
      toast(now ? 'Aggiunto a Già visti' : 'Rimosso da Già visti');
    });

    actions.append(btnPlay, btnInfo, btnSeen);
  }

  // ==================== EXPLORE & SEARCH ====================
  const exploreState = { query: '', page: 1, totalPages: 1, loaded: false, token: 0, controller: null };

  function initExploreFilters() {
    const genreSel = $('exp-genre');
    const genres = Object.entries(Api.GENRE_NAMES).sort((a, b) => a[1].localeCompare(b[1], 'it'));
    genreSel.innerHTML = '<option value="">Tutti i generi</option>' + genres.map(([id, name]) => `<option value="${id}">${esc(name)}</option>`).join('');

    const yearSel = $('exp-year');
    const curYear = new Date().getFullYear() + 1;
    let opts = '<option value="">Tutti gli anni</option>';
    for (let y = curYear; y >= 1940; y--) opts += `<option value="${y}">${y}</option>`;
    yearSel.innerHTML = opts;

    const trigger = () => { exploreState.query = ''; $('search-input').value = ''; runExplore(1); };
    $('exp-type').addEventListener('change', trigger);
    $('exp-genre').addEventListener('change', trigger);
    $('exp-year').addEventListener('change', trigger);
    $('exp-sort').addEventListener('change', trigger);
    $('exp-reset').addEventListener('click', () => {
      $('exp-genre').value = '';
      $('exp-year').value = '';
      $('exp-sort').value = 'popularity.desc';
      exploreState.query = '';
      $('search-input').value = '';
      runExplore(1);
    });
    $('exp-load-more').addEventListener('click', () => runExplore(exploreState.page + 1));
  }

  function renderSagaCards(container, parts, currentMovieId = null) {
    container.innerHTML = '';
    const curIdx = currentMovieId ? parts.findIndex((p) => Number(p.id) === Number(currentMovieId)) : -1;
    parts.forEach((p, idx) => {
      const isCur = currentMovieId && Number(p.id) === Number(currentMovieId);
      const rel = curIdx >= 0 ? (idx < curIdx ? 'prev' : idx > curIdx ? 'next' : 'curr') : 'next';
      const tagLabel = isCur
        ? `Questo film #${idx + 1}`
        : rel === 'prev'
          ? `← Precedente #${idx + 1}`
          : curIdx >= 0
            ? `Successivo #${idx + 1} →`
            : `Capitolo #${idx + 1}`;
      const watched = St.isWatched(p.id, 'movie');
      const poster = p.poster_path ? Api.imgUrl(p.poster_path, 'w300') : '';
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `saga-card ${isCur ? 'is-current' : ''}`;
      card.innerHTML =
        `<div class="saga-tag ${rel}">${esc(tagLabel)}</div>` +
        `<div class="saga-poster">` +
          (poster ? `<img src="${esc(poster)}" alt="${esc(titleOf(p))}" loading="lazy" />` : `<div class="card-noposter">${esc(titleOf(p))}</div>`) +
          (watched ? `<span class="badge-tr">✓ Visto</span>` : '') +
        `</div>` +
        `<div class="saga-info"><div class="saga-title">${esc(titleOf(p))}</div><div class="saga-year">${esc(yearOf(p) || 'In arrivo / n.d.')}</div></div>`;
      card.addEventListener('click', () => { if (!isCur) openDetail(p, 'movie'); });
      container.appendChild(card);
    });
  }

  async function loadSearchSaga(topMovie) {
    const wrap = $('explore-saga-wrap');
    const grid = $('explore-saga-grid');
    if (!topMovie?.id || !wrap || !grid) return;
    try {
      const details = await Api.getDetails('movie', topMovie.id);
      const colId = details?.belongs_to_collection?.id;
      if (!colId) return;
      const col = await Api.getCollection(colId);
      const parts = (col?.parts || [])
        .filter((p) => p && p.id)
        .sort((a, b) => String(a.release_date || '9999').localeCompare(String(b.release_date || '9999')));
      if (parts.length < 2) return;
      const seenCount = parts.filter((p) => St.isWatched(p.id, 'movie')).length;
      const cleanName = String(col.name || 'Saga').replace(/\s*[-–]?\s*Collezione$/i, '').trim();
      $('explore-saga-title').textContent = `Saga: ${cleanName} (ordine cronologico)`;
      $('explore-saga-progress').textContent = `${seenCount} / ${parts.length} visti`;
      renderSagaCards(grid, parts, topMovie.id);
      wrap.classList.remove('hidden');
    } catch {}
  }

  const normalizeSearch = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function normalizeSearchText(value) { return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function rankSearchResults(results, q) {
    const yearMatch = q.match(/\b(19|20)\d{2}\b/);
    const year = yearMatch ? yearMatch[0] : '';
    const needle = normalizeSearch(year ? q.replace(year, '') : q);
    const score = (x) => {
      const titles = [x.title, x.name, x.original_title, x.original_name].map(normalizeSearch).filter(Boolean);
      let s = Math.min(40, Number(x.popularity) || 0);
      s += (Number(x.vote_average) || 0) * 2 + Math.min(20, Math.log10((Number(x.vote_count) || 0) + 1) * 5);
      if (titles.some((t) => t === needle)) s += 1000;
      else if (titles.some((t) => t.startsWith(needle))) s += 600;
      else if (titles.some((t) => t.split(' ').some((w) => w.startsWith(needle)))) s += 350;
      else if (titles.some((t) => t.includes(needle))) s += 180;
      if (year && String(x.release_date || x.first_air_date || '').startsWith(year)) s += 250;
      if (x.poster_path || x.profile_path) s += 25; else s -= 40;
      if (x.media_type === 'movie' || x.media_type === 'tv') {
        if (St.isWatched(x.id, x.media_type)) s += 30;
        if (St.isInWatchlist(x.id, x.media_type)) s += 45;
      }
      if (x.media_type === 'person' && St.isFollowed(x.id)) s += 80;
      if (x.media_type === 'person' && titles.some((t) => t === needle)) s += 2000;
      return s;
    };
    const seen = new Set();
    return (results || [])
      .filter((x) => {
        const k = x.media_type === 'person'
          ? `person:${normalizeSearch(x.name)}:${x.profile_path || ''}`
          : `${x.media_type || ''}:${x.id}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((x, y) => score(y) - score(x));
  }

  async function runExplore(page = 1) {
    exploreState.loaded = true;
    exploreState.page = page;
    const grid = $('explore-grid');
    const peopleWrap = $('explore-people-wrap');
    const peopleGrid = $('explore-people-grid');
    const sagaWrap = $('explore-saga-wrap');
    const q = exploreState.query.trim();

    const token = ++exploreState.token;
    exploreState.controller?.abort();
    exploreState.controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    document.body.classList.toggle('is-searching', Boolean(q));
    if (page === 1) {
      grid.innerHTML = '<p class="muted">Ricerca in corso…</p>';
      $('exp-load-more')?.classList.add('hidden');
      peopleWrap.classList.add('hidden');
      peopleGrid.innerHTML = '';
      sagaWrap.classList.add('hidden');
      $('explore-saga-grid').innerHTML = '';
    }

    const hasFilters = Boolean($('exp-genre').value || $('exp-year').value || q);
    $('exp-reset').classList.toggle('hidden', !hasFilters);

    try {
      let res;
      if (q) {
        $('explore-title').textContent = `Risultati per "${q}"`;
        $('explore-subtitle').textContent = 'Film, serie TV, attori e registi.';
        res = await Api.searchMulti(q.replace(/\b(19|20)\d{2}\b/g, '').trim() || q, page, exploreState.controller?.signal);
        if (token !== exploreState.token) return;
        res = Object.assign({}, res, { results: rankSearchResults(res.results, q).filter((x) => x.media_type === 'person' || normalizeSearchText(q).split(/\s+/).filter((t) => !/^\d{4}$/.test(t)).every((t) => normalizeSearchText(titleOf(x) + ' ' + (x.original_title || x.original_name || '')).includes(t)) || normalizeSearchText(x.original_title || x.original_name || '').includes(normalizeSearchText(q))) });
        const people = (res.results || []).filter((x) => x.media_type === 'person');
        if (page === 1 && people.length) {
          peopleWrap.classList.remove('hidden');
          for (const p of people.slice(0, 6)) peopleGrid.appendChild(createPersonCard(p));
        }
        if (page === 1) {
          const topMovie = (res.results || []).find((x) => x.media_type === 'movie');
          if (topMovie) loadSearchSaga(topMovie);
        }
      } else {
        const type = $('exp-type').value;
        $('explore-title').textContent = type === 'tv' ? 'Esplora Serie TV' : 'Esplora Film';
        $('explore-subtitle').textContent = 'Filtra per genere, anno e ordinamento.';
        const params = {
          page,
          sort_by: $('exp-sort').value === 'primary_release_date.desc' && type === 'tv' ? 'first_air_date.desc' : $('exp-sort').value,
          'vote_count.gte': $('exp-sort').value === 'vote_average.desc' ? 120 : 20
        };
        if ($('exp-genre').value) params.with_genres = $('exp-genre').value;
        if ($('exp-year').value) {
          if (type === 'tv') params.first_air_date_year = $('exp-year').value;
          else params.primary_release_year = $('exp-year').value;
        }
        res = await Api.discover(type, params);
        if (token !== exploreState.token) return;
      }

      exploreState.totalPages = Number(res.total_pages) || 1;
      const items = (res.results || []).filter((x) => (x.media_type ? (x.media_type === 'movie' || x.media_type === 'tv') : true));
      if (page === 1) grid.innerHTML = '';
      if (page === 1 && !items.length && !peopleGrid.children.length) {
        grid.innerHTML = '<div class="empty"><h3>Nessun risultato</h3><p>Prova a cambiare ricerca o filtri.</p></div>';
      } else {
        for (const it of items) grid.appendChild(createMediaCard(it, { type: q ? mediaTypeOf(it) : $('exp-type').value }));
      }
      $('exp-load-more').classList.toggle('hidden', page >= exploreState.totalPages);
    } catch (err) {
      if (err?.name === 'AbortError' || token !== exploreState.token) return;
      if (!grid.children.length) grid.innerHTML = '<div class="empty"><h3>Errore nel caricamento</h3><p>Riprova tra qualche secondo.</p></div>';
    }
  }

  // ==================== WATCHED, DNA & INCOMPLETE SAGAS ====================
  let sagasToken = 0;
  function renderWatchedDNA(allList) {
    const wrap = $('watched-dna-wrap');
    if (!allList.length) {
      wrap.classList.add('hidden');
      wrap.innerHTML = '';
      return;
    }

    const counts = Array(10).fill(0);
    const genreCounts = new Map();
    const diffs = [];
    for (const item of allList) {
      const r = St.getRating(item.id, item.type);
      if (r >= 1 && r <= 10) counts[r - 1]++;
      for (const gid of item.genre_ids || []) {
        const name = Api.GENRE_NAMES[Number(gid)];
        if (name) genreCounts.set(name, (genreCounts.get(name) || 0) + 1);
      }
      const tv = Number(item.vote_average) || 0;
      if (r > 0 && tv > 0) diffs.push({ item, my: r, tmdb: tv, delta: r - tv });
    }
    const maxBar = Math.max(1, ...counts);
    const topGenres = Array.from(genreCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const topDiffs = diffs.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 3);

    wrap.innerHTML = '';

    // 1. Distribuzione voti
    const c1 = document.createElement('div');
    c1.className = 'dna-card';
    c1.innerHTML = '<h3>Distribuzione dei tuoi voti</h3>' +
      '<div class="dna-bars">' +
        counts.map((cnt, i) => {
          const pct = Math.round((cnt / maxBar) * 100);
          return `<div class="dna-bar-col" title="Voto ${i + 1}: ${cnt} titoli">` +
            `<div class="dna-bar-fill ${cnt ? '' : 'is-zero'}" style="height:${cnt ? Math.max(12, pct) : 6}%"></div>` +
            `<span class="dna-bar-lbl">${i + 1}</span>` +
          `</div>`;
        }).join('') +
      '</div>';
    wrap.appendChild(c1);

    // 2. Generi più visti
    const c2 = document.createElement('div');
    c2.className = 'dna-card';
    c2.innerHTML = '<h3>I tuoi generi più visti</h3>' +
      (topGenres.length
        ? `<div class="dna-pills">${topGenres.map(([g, n]) => `<span class="pill">${esc(g)} · ${n}</span>`).join('')}</div>`
        : '<p class="muted small">Nessun genere registrato ancora.</p>');
    wrap.appendChild(c2);

    // 3. Io vs TMDB
    const c3 = document.createElement('div');
    c3.className = 'dna-card';
    c3.innerHTML = '<h3>Io vs TMDB</h3>';
    if (!topDiffs.length) {
      c3.innerHTML += '<p class="muted small">Dai un voto (1–10) ad almeno un titolo per confrontarlo con la media pubblica.</p>';
    } else {
      const listEl = document.createElement('div');
      listEl.className = 'dna-diff-list';
      for (const d of topDiffs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dna-diff-item';
        const sign = d.delta > 0 ? '+' : '';
        const cls = d.delta >= 0 ? 'dna-diff-pos' : 'dna-diff-neg';
        btn.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(titleOf(d.item))}</span>` +
          `<span class="${cls}">${d.my} vs ${d.tmdb.toFixed(1)} (${sign}${d.delta.toFixed(1)})</span>`;
        btn.addEventListener('click', () => openDetail(d.item, d.item.type));
        listEl.appendChild(btn);
      }
      c3.appendChild(listEl);
    }
    wrap.appendChild(c3);
    wrap.classList.remove('hidden');
  }

  let sagasCacheAt = 0; let sagaWatchedIds=new Set(); let sagaRerendering=false; let currentDetailSaga=null; let watchedGroupMode=localStorage.getItem('sf_watched_group_mode')||'grouped';
  let sagasCacheKey = '';
  async function renderIncompleteSagas(allList) { const tf=$('watched-filter-type')?.value||'all',sf=$('watched-filter-status')?.value||'all',q=($('watched-search')?.value||'').trim().toLowerCase(); if(tf==='tv'||sf==='favorites'||sf==='unrated'){$('watched-sagas-wrap')?.classList.add('hidden');if($('count-sagas-section'))$('count-sagas-section').textContent=0;return;}
    const token = ++sagasToken;
    const wrap = $('watched-sagas-wrap');
    const listEl = $('watched-sagas-list');
    const movies = allList.filter((x) => x.type === 'movie').sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0));
    if (!movies.length) {
      wrap.classList.add('hidden');
      return;
    }
    const key = movies.map((m) => m.id).join(',');
    if (key === sagasCacheKey && Date.now() - sagasCacheAt < 10 * 60 * 1000 && listEl.children.length) {
      wrap.classList.remove('hidden');
      return;
    }
    sagasCacheKey = key;
    sagasCacheAt = Date.now();

    const colIds = new Set();
    await Promise.all(movies.map(async (m) => {
      try {
        const d = await Api.getDetails('movie', m.id);
        if (d?.belongs_to_collection?.id) colIds.add(d.belongs_to_collection.id);
      } catch {}
    }));
    if (token !== sagasToken || !colIds.size) {
      wrap.classList.add('hidden');
      return;
    }

    const sagas = [];
    await Promise.all(Array.from(colIds).map(async (cid) => {
      try {
        const col = await Api.getCollection(cid);
        const parts = (col?.parts || []).filter((p) => p?.id && p.release_date)
          .sort((a, b) => String(a.release_date).localeCompare(String(b.release_date)));
        if (parts.length < 2) return;
        const seen = parts.filter((p) => St.isWatched(p.id, 'movie')).length;
        const next = parts.find((p) => !St.isWatched(p.id, 'movie'));
        if (seen > 0) {
          sagas.push({
            name: String(col.name || 'Saga').replace(/\s*[-–]?\s*Collezione$/i, '').trim(),
            seen,
            total: parts.length,
            parts,
            next,
            nextNum: next ? parts.indexOf(next) + 1 : null
          });
        }
      } catch {}
    }));

    if (token !== sagasToken || !sagas.length) {
      wrap.classList.add('hidden');
      return;
    }

    sagaWatchedIds=new Set(sagas.flatMap(s=>s.parts.filter(p=>St.isWatched(p.id,'movie')).map(p=>Number(p.id)))); listEl.innerHTML=''; const visibleSagas=q?sagas.filter(s=>s.name.toLowerCase().includes(q)||s.parts.some(p=>titleOf(p).toLowerCase().includes(q))):sagas; if($('count-sagas-section'))$('count-sagas-section').textContent=visibleSagas.filter(s=>s.next).length; for (const s of visibleSagas.sort((a, b) => (b.seen / b.total) - (a.seen / a.total))) {
      const pct = Math.round((s.seen / s.total) * 100);
      const poster = s.next?.poster_path ? Api.imgUrl(s.next.poster_path, 'w185') : '';
      const card = document.createElement('details');
      card.className = 'incomplete-saga-card saga-group-card';
      const posterPart = s.next || s.parts[0];
      const groupPoster = posterPart?.poster_path ? Api.imgUrl(posterPart.poster_path, 'w185') : poster;
      card.innerHTML =
        `<summary>` +
          `<span class="incomplete-saga-poster">${groupPoster ? `<img src="${esc(groupPoster)}" alt="" loading="lazy" />` : ''}</span>` +
          `<span class="incomplete-saga-info">` +
            `<span class="incomplete-saga-title">${esc(s.name)} (${s.seen}/${s.total}) ${s.next ? '' : '· Completata'}</span>` +
            `<span class="saga-progress-bar"><span class="saga-progress-fill" style="width:${pct}%"></span></span>` +
            `<span class="incomplete-saga-next">${s.next ? `Prossimo #${s.nextNum}: ${esc(titleOf(s.next))}` : 'Saga completata'}</span>` +
          `</span>` +
        `</summary>` +
        `<div class="saga-group-parts">${s.parts.map((p, i) => { const watched=St.isWatched(p.id,'movie'); const isNext=s.next && Number(s.next.id)===Number(p.id); const state=watched?'Visto':isNext?'Prossimo':'Da vedere'; return `<button type="button" class="saga-group-part ${watched?'is-watched':''} ${isNext?'is-next':''}" data-part-id="${p.id}">${p.poster_path?`<img src="${esc(Api.imgUrl(p.poster_path,'w185'))}" alt="" loading="lazy" />`:''}<span class="saga-part-main"><span class="saga-part-title">${i+1}. ${esc(titleOf(p))}</span><span class="saga-part-meta">${esc(yearOf(p)||'In arrivo')} · ${state}</span></span><span class="saga-part-state">${watched?'✓ Visto':isNext?'▶ Prossimo':'○ Da vedere'}</span></button>`; }).join('')}</div>`;
      card.querySelectorAll('[data-part-id]').forEach((btn) => {
        btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation();
          const part = s.parts.find((p) => Number(p.id) === Number(btn.dataset.partId));
          if (part) openDetail(part, 'movie');
        });
      });
      listEl.appendChild(card);
    }
    wrap.classList.toggle('hidden',watchedGroupMode!=='grouped'); if(watchedGroupMode==='grouped'&&!sagaRerendering){sagaRerendering=true;renderWatched();sagaRerendering=false;}
  }


  async function renderWatchedProgress(statusFilter,typeFilter,query){
    const wrap=$('watched-progress-wrap'),listEl=$('watched-progress-list');if(!wrap||!listEl)return;
    let items=St.getContinueWatching().filter(x=>x.type==='tv');
    if(typeFilter==='movie'||statusFilter==='favorites'||statusFilter==='unrated')items=[];
    if(query)items=items.filter(x=>titleOf(x).toLowerCase().includes(query));
    wrap.classList.toggle('hidden',!items.length);if($('count-progress-section'))$('count-progress-section').textContent=items.length;listEl.innerHTML='';
    for(const it of items){
      const card=document.createElement('article');card.className='progress-series-card';
      const poster=it.poster_path?Api.imgUrl(it.poster_path,'w185'):'';
      card.innerHTML=`${poster?`<img src="${esc(poster)}" alt="">`:''}<div class="progress-main"><strong>${esc(titleOf(it))}</strong><div class="muted small">Visto fino a ${(()=>{const w=[...(it.watchedEpisodes||[])].map(x=>x.split(':').map(Number)).sort((x,y)=>x[0]-y[0]||x[1]-y[1]);const last=w[w.length-1];return last?`S${last[0]}:E${last[1]}`:`S${it.season||1}:E${Math.max(1,(it.episode||1)-1)}`;})()} · Prossimo S${it.season||1}:E${it.episode||1}</div><div class="progress-meta muted small">Calcolo episodi…</div><div class="progress-bar"><div class="progress-fill" style="width:${Math.max(2,Number(it.progress)||2)}%"></div></div><div class="progress-season muted small"></div><div class="progress-bar"><div class="progress-fill progress-season-fill" style="width:2%"></div></div><div class="progress-actions"><button type="button" class="btn btn-red btn-sm" data-progress-open>▶ Continua S${it.season||1}:E${it.episode||1}</button></div></div>`;
      card.onclick=card.querySelector('[data-progress-open]').onclick=()=>{window.__sfScrollToEpisode={id:Number(it.id),season:Number(it.season)||1,episode:Number(it.episode)||1};openDetail(it,'tv');};
      listEl.appendChild(card);
      try{const d=await Api.getDetails('tv',it.id);const seasons=(d.seasons||[]).filter(s=>s.season_number>0);const last=d.last_episode_to_air;let total=0,seasonTotal=0,before=0;for(const s of seasons){let count=Number(s.episode_count)||0;if(last&&s.season_number===last.season_number)count=Math.min(count,last.episode_number);if(last&&s.season_number>last.season_number)count=0;total+=count;if(s.season_number<(it.season||1))before+=count;if(s.season_number===(it.season||1))seasonTotal=count;}
        const seenSet=new Set(it.watchedEpisodes||[]);const seen=seenSet.size||Math.min(total,before+Math.max(0,(Number(it.episode)||1)-1));const seasonSeen=[...seenSet].filter(x=>Number(x.split(':')[0])===(it.season||1)).length||Math.max(0,(Number(it.episode)||1)-1);const pct=total?Math.round(seen/total*100):0;const spct=seasonTotal?Math.round(seasonSeen/seasonTotal*100):0;
        card.querySelector('.progress-meta').textContent=`Serie ${seen}/${total||'?'} episodi · ${pct}% · Stagione ${seasonSeen}/${seasonTotal||'?'} · ${spct}%`;
        card.querySelector('.progress-fill').style.width=`${Math.max(2,pct)}%`;card.querySelector('.progress-season').textContent=`Stagione ${it.season||1}: ${seasonSeen}/${seasonTotal||'?'} · ${spct}%`;card.querySelector('.progress-season-fill').style.width=`${Math.max(2,spct)}%`;
      }catch{card.querySelector('.progress-meta').textContent=`Progresso episodio ${Math.round(Number(it.progress)||0)}%`;}
    }
  }
  function renderWatched() { updateNavCounts();
    const typeFilter = $('watched-filter-type').value;
    const sortBy = $('watched-sort').value;
    const allList = St.getWatched();
    let list = allList.slice();
    $('watched-stats').innerHTML = `<span class="pill pill-green">${allList.length} finiti · ${St.getContinueWatching().filter(x=>x.type==='tv').length} da finire</span>`;if($('count-finished-section'))$('count-finished-section').textContent=list.length;if($('count-progress-section'))$('count-progress-section').textContent=St.getContinueWatching().filter(x=>x.type==='tv').length;

    renderIncompleteSagas(allList);
    // Genre percentages (point 3): split each title equally among its genres.
    const genreBase = typeFilter === 'all' ? allList : allList.filter((x) => x.type === typeFilter);
    const genreWeights = new Map();
    for (const item of genreBase) {
      const gids = (item.genre_ids || []).filter((g) => Api.GENRE_NAMES[Number(g)]);
      if (!gids.length) continue;
      for (const gid of gids) genreWeights.set(Number(gid), (genreWeights.get(Number(gid)) || 0) + 1 / gids.length);
    }
    const genreTotal = Array.from(genreWeights.values()).reduce((s, v) => s + v, 0);
    const genreRows = Array.from(genreWeights.entries())
      .map(([gid, weight]) => ({ name: Api.GENRE_NAMES[gid], pct: genreTotal ? (weight / genreTotal) * 100 : 0 }))
      .sort((x, y) => y.pct - x.pct);
    $('genre-stats-bars').innerHTML = genreRows.length
      ? genreRows.map((g) => `<div class="genre-stat-row"><span class="genre-stat-name">${esc(g.name)}</span><div class="genre-stat-track"><div class="genre-stat-fill" style="width:${Math.max(2, g.pct).toFixed(1)}%"></div></div><strong>${g.pct.toFixed(1).replace('.', ',')}%</strong></div>`).join('')
      : '<p class="muted small">Segna alcuni titoli come visti per vedere le percentuali per genere.</p>';

    if (typeFilter !== 'all') list = list.filter((x) => x.type === typeFilter);
    const watchedQuery = ($('watched-search')?.value || '').trim().toLowerCase();
    if (watchedQuery) list = list.filter((x) => titleOf(x).toLowerCase().includes(watchedQuery) || String(yearOf(x)).includes(watchedQuery));
    const statusFilter = $('watched-filter-status')?.value || 'all';
    if (statusFilter === 'in-progress') {
      const progressIds = new Set(St.getContinueWatching().filter((x) => x.type === 'tv').map((x) => Number(x.id)));
      list = list.filter((x) => x.type === 'tv' && progressIds.has(Number(x.id)));
    } else if (statusFilter === 'favorites') list = list.filter((x) => (St.getRating(x.id, x.type) || 0) >= 8);
    else if (statusFilter === 'unrated') list = list.filter((x) => !St.getRating(x.id, x.type));
    $('watched-sagas-section').style.display=(typeFilter==='tv'||statusFilter==='favorites'||statusFilter==='unrated')?'none':'';$('watched-progress-section').style.display=(typeFilter==='movie'||statusFilter==='favorites'||statusFilter==='unrated')?'none':'';renderWatchedProgress(statusFilter,typeFilter,watchedQuery);
    if (sortBy === 'tmdb') list.sort((a, b) => (Number(b.vote_average) || 0) - (Number(a.vote_average) || 0));
    else if (sortBy === 'year') list.sort((a, b) => String(b.release_date || '').localeCompare(String(a.release_date || '')));
    else if (sortBy === 'myrating') list.sort((a, b) => (St.getRating(b.id, b.type) || 0) - (St.getRating(a.id, a.type) || 0));
    else if (sortBy === 'title') list.sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'it'));
    else list.sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0));

    if(watchedGroupMode==='grouped' && statusFilter==='all') list=list.filter(x=>!(x.type==='movie'&&sagaWatchedIds.has(Number(x.id))));
    $('watched-stats').innerHTML = `<span class="pill pill-green">${allList.length} finiti · ${St.getContinueWatching().filter(x=>x.type==='tv').length} da finire</span>`;if($('count-finished-section'))$('count-finished-section').textContent=list.length;if($('count-progress-section'))$('count-progress-section').textContent=St.getContinueWatching().filter(x=>x.type==='tv').length;
    const grid = $('watched-grid');
    grid.innerHTML = '';
    if (!list.length) {
      grid.innerHTML = `<div class="empty"><h3>${allList.length ? 'Nessun titolo con questi filtri' : 'Ancora nessun titolo visto'}</h3><p>${allList.length ? 'Prova a cambiare ricerca o filtro.' : 'Apri un film o una serie TV e clicca Segna come visto.'}</p></div>`;
      return;
    }
    for (const it of list) grid.appendChild(createMediaCard(it, { type: it.type }));
  }

  // ==================== CALENDAR (PROSSIME USCITE) ====================
  let calendarItemsCache = null;
  let calendarLoadedAt = 0;

  async function loadCalendarItems(force = false) {
    if (!force && calendarItemsCache && Date.now() - calendarLoadedAt < 10 * 60 * 1000) {
      return calendarItemsCache;
    }
    const todayIso = new Date().toISOString().slice(0, 10);
    const [up1, up2, discMovies, nowMovies, onAir1, onAir2] = await Promise.all([
      Api.getUpcomingMovies(1).catch(() => ({ results: [] })),
      Api.getUpcomingMovies(2).catch(() => ({ results: [] })),
      Api.discover('movie', { 'primary_release_date.gte': todayIso, sort_by: 'popularity.desc', region: 'IT', page: 1 }).catch(() => ({ results: [] })),
      Api.getNowPlayingMovies(1).catch(() => ({ results: [] })),
      Api.getOnTheAirTv(1).catch(() => ({ results: [] })),
      Api.getOnTheAirTv(2).catch(() => ({ results: [] }))
    ]);
    const list = [];
    const seen = new Set();

    const add = (raw, type, dateStr) => {
      if (!raw || !raw.id || raw.adult || !dateStr) return;
      if (St.isWatched(raw.id, type) || St.getFeedback(raw.id, type) === 'dislike') return;
      const k = `${type}_${raw.id}`;
      if (seen.has(k)) return;
      seen.add(k);
      const d = daysUntil(dateStr);
      if (d === null || d < -7) return;
      list.push(Object.assign({}, raw, {
        media_type: type,
        type,
        _releaseDate: dateStr,
        _daysUntil: d,
        _match: St.computeMatch(raw)
      }));
    };

    for (const m of up1.results || []) add(m, 'movie', m.release_date);
    for (const m of up2.results || []) add(m, 'movie', m.release_date);
    for (const m of discMovies.results || []) add(m, 'movie', m.release_date);
    for (const m of nowMovies.results || []) add(m, 'movie', m.release_date);
    for (const tv of onAir1.results || []) add(tv, 'tv', tv.first_air_date);
    for (const tv of onAir2.results || []) add(tv, 'tv', tv.first_air_date);

    // Enrich tracked TV shows with exact next_episode_to_air dates
    const trackedTvIds = new Set();
    for (const h of St.getContinueWatching()) if (h.type === 'tv') trackedTvIds.add(Number(h.id));
    for (const w of St.getWatchlist()) if (w.type === 'tv') trackedTvIds.add(Number(w.id));
    for (const w of St.getWatched()) if (w.type === 'tv') trackedTvIds.add(Number(w.id));
    await Promise.all(Array.from(trackedTvIds).slice(0, 10).map(async (id) => {
      try {
        const d = await Api.getDetails('tv', id);
        const ne = d?.next_episode_to_air;
        if (ne?.air_date) {
          const days = daysUntil(ne.air_date);
          if (days !== null && days >= 0) {
            list.push(Object.assign({}, d, {
              media_type: 'tv',
              type: 'tv',
              _releaseDate: ne.air_date,
              _daysUntil: days,
              _epTag: `S${ne.season_number}:E${ne.episode_number}`
            }));
          }
        }
      } catch {}
    }));

    list.sort((a, b) => a._daysUntil - b._daysUntil || String(a._releaseDate).localeCompare(String(b._releaseDate)));
    calendarItemsCache = list;
    calendarLoadedAt = Date.now();
    return list;
  }

  async function renderCalendar(force = false) {
    const container = $('calendar-groups');
    if (!container) return;
    const typeFilter = $('calendar-filter-type')?.value || 'all';
    const rangeFilter = $('calendar-filter-range')?.value || 'all';
    const sortMode = $('calendar-filter-sort')?.value || 'match';
    container.innerHTML = buildSkeletonHtml(1);

    try {
      let items = await loadCalendarItems(force);
      items = items.slice();
      if (typeFilter !== 'all') items = items.filter((x) => x.type === typeFilter);
      if (rangeFilter !== 'all') {
        const maxD = Number(rangeFilter);
        items = items.filter((x) => x._daysUntil <= maxD);
      }
      if (sortMode === 'match') {
        items.sort((a, b) => (Number(b._match) || 0) - (Number(a._match) || 0) || a._daysUntil - b._daysUntil);
      } else {
        items.sort((a, b) => a._daysUntil - b._daysUntil || String(a._releaseDate).localeCompare(String(b._releaseDate)));
      }
      if (!items.length) {
        container.innerHTML = '<div class="empty"><h3>Nessuna uscita trovata</h3><p>Prova ad ampliare l\'intervallo o cambiare filtro.</p></div>';
        return;
      }

      const groups = [
        { title: 'Oggi e in sala ora', items: items.filter((x) => x._daysUntil <= 0) },
        { title: 'Prossimi 7 giorni', items: items.filter((x) => x._daysUntil >= 1 && x._daysUntil <= 7) },
        { title: 'Prossimi 30 giorni', items: items.filter((x) => x._daysUntil >= 8 && x._daysUntil <= 30) },
        { title: 'Più avanti', items: items.filter((x) => x._daysUntil > 30) }
      ].filter((g) => g.items.length > 0);

      container.innerHTML = '';
      for (const g of groups) {
        const sec = document.createElement('section');
        sec.className = 'calendar-group';
        sec.innerHTML = `<div class="calendar-group-head"><h2>${esc(g.title)}</h2><span class="muted small">${g.items.length} titoli</span></div><div class="calendar-list"></div>`;
        const listEl = sec.querySelector('.calendar-list');

        for (const it of g.items) {
          const poster = it.poster_path ? Api.imgUrl(it.poster_path, 'w154') : '';
          const dLabel = it._daysUntil < 0
            ? 'Già uscito'
            : it._daysUntil === 0
              ? 'Esce oggi'
              : it._daysUntil === 1
                ? 'Domani'
                : `Tra ${it._daysUntil} giorni`;
          const dateIt = new Date(it._releaseDate + 'T00:00:00').toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
          const inList = St.isInWatchlist(it.id, it.type);
          const badgeClass = it._daysUntil <= 0 ? 'is-today' : (it.type === 'tv' ? 'is-tv' : '');

          const row = document.createElement('article');
          row.className = 'calendar-item';
          row.innerHTML =
            `${poster ? `<img class="calendar-thumb" src="${esc(poster)}" alt="${esc(titleOf(it))}" loading="lazy" decoding="async" />` : '<div class="calendar-thumb"></div>'}` +
            `<div class="calendar-info">` +
              `<div class="calendar-title">${esc(titleOf(it))}</div>` +
              `<div class="calendar-meta">${it.type === 'tv' ? 'Serie TV' : 'Film'}${it._epTag ? ` · ${esc(it._epTag)}` : ''} · ${esc(dateIt)} · <span class="calendar-match">${Number(it._match || St.computeMatch(it))}% per te</span></div>` +
              `<span class="calendar-countdown ${badgeClass}">${esc(dLabel)}</span>` +
            `</div>` +
            `<div class="calendar-actions">` +
              `<button type="button" class="btn ${inList ? 'btn-active' : 'btn-ghost'} btn-sm" data-cal-list>${inList ? '✓' : '+'}</button>` +
            `</div>`;
          row.querySelector('.calendar-thumb').addEventListener('click', () => openDetail(it, it.type));
          row.querySelector('.calendar-info').addEventListener('click', () => openDetail(it, it.type));
          const listBtn = row.querySelector('[data-cal-list]');
          listBtn.title = inList ? 'Rimuovi da Da vedere' : 'Aggiungi a Da vedere';
          listBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const added = St.toggleWatchlist(it, it.type);
            listBtn.className = `btn ${added ? 'btn-active' : 'btn-ghost'} btn-sm`;
            listBtn.textContent = added ? '✓' : '+';
            updateNavCounts();
            toast(added ? 'Aggiunto a Da vedere' : 'Rimosso da Da vedere');
          });
          listEl.appendChild(row);
        }
        container.appendChild(sec);
      }
    } catch {
      container.innerHTML = '<div class="empty"><h3>Impossibile caricare il calendario</h3><p>Controlla la connessione e riprova.</p></div>';
    }
  }

  // ==================== WATCHLIST ====================
  function renderWatchlist() {
    const typeFilter = $('watchlist-filter-type').value;
    let list = St.getWatchlist().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    if (typeFilter !== 'all') list = list.filter((x) => x.type === typeFilter);
    const grid = $('watchlist-grid');
    grid.innerHTML = '';
    if (!list.length) {
      grid.innerHTML = '<div class="empty"><h3>La tua lista "Da vedere" è vuota</h3><p>Salva qui i film e le serie TV che vuoi recuperare.</p></div>';
      return;
    }
    for (const it of list) grid.appendChild(createMediaCard(it, { type: it.type }));
  }

  function renderFollowed() {
    const list = St.getFollowed();
    const grid = $('followed-grid');
    grid.innerHTML = '';
    if (!list.length) {
      grid.innerHTML = '<div class="empty"><h3>Nessuna persona seguita</h3><p>Clicca su un attore o un regista dentro la scheda di un film e premi "+ Segui".</p></div>';
      return;
    }
    for (const p of list) grid.appendChild(createPersonCard(p));
  }

  // ==================== DETAIL MODAL (NO VIDEO) ====================
  let detailToken = 0;
  async function openDetail(seedItem, forcedType) {
    const token = ++detailToken;
    const type = forcedType || mediaTypeOf(seedItem);
    const id = Number(seedItem.id);
    const overlay = $('modal-detail');
    overlay.classList.remove('hidden');
    document.body.classList.add('modal-open');
    overlay.scrollTop = 0;

    $('detail-title').textContent = titleOf(seedItem);
    $('detail-backdrop').src = seedItem.backdrop_path ? Api.imgUrl(seedItem.backdrop_path, 'w1280') : (seedItem.poster_path ? Api.imgUrl(seedItem.poster_path, 'w780') : '');
    $('detail-badges').innerHTML = '';
    $('detail-overview').textContent = seedItem.overview || 'Caricamento trama completa…';
    $('detail-error').classList.add('hidden');
    $('detail-side').innerHTML = '';
    $('detail-saga-section').classList.add('hidden');
    $('detail-episodes-section')?.classList.add('hidden');
    $('detail-cast-section').classList.add('hidden');
    $('detail-cast-more').classList.add('hidden');
    $('detail-similar-section').classList.add('hidden');
    $('detail-note').value = St.getNote(id, type);

    const renderActionsAndRating = (itemData) => {
      const actions = $('detail-actions');
      actions.innerHTML = '';
      const watched = St.isWatched(id, type);
      const inList = St.isInWatchlist(id, type);
      const fb = St.getFeedback(id, type);

      const mkBtn = (label, cls, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `btn ${cls}`;
        b.textContent = label;
        b.addEventListener('click', fn);
        return b;
      };

      const savedCw = St.getContinueWatching().find((x) => Number(x.id) === id && x.type === type);
      const playLabel = savedCw && savedCw.currentTime > 10
        ? (type === 'tv' ? `▶ Riprendi S${savedCw.season || 1}:E${savedCw.episode || 1}` : `▶ Riprendi (${formatClock(savedCw.currentTime)})`)
        : '▶ Riproduci';
      actions.appendChild(mkBtn(playLabel, 'btn-red', () => {
        if (window.SFPlayer?.currentServer !== 'vixsrc') closeDetail();
        window.SFPlayer?.play(itemData, {
          type,
          season: savedCw?.season || 1,
          episode: savedCw?.episode || 1,
          currentTime: savedCw?.currentTime || 0,
          duration: savedCw?.duration || (Number(itemData.runtime) ? Number(itemData.runtime) * 60 : 0)
        });
      }));

      actions.appendChild(mkBtn(watched ? '✓ Già visto' : '+ Segna come visto', watched ? 'btn-active' : 'btn-white', () => {
        const now = St.toggleWatched(itemData, type);
        updateNavCounts();
        toast(now ? 'Segnato come visto' : 'Rimosso da Già visti'); if(currentDetailSaga){const seen=currentDetailSaga.parts.filter(p=>St.isWatched(p.id,'movie')).length;$('detail-saga-progress').textContent=`${seen} / ${currentDetailSaga.parts.length} visti`;renderSagaCards($('detail-saga-grid'),currentDetailSaga.parts,currentDetailSaga.id);} renderActionsAndRating(itemData);
        if (activeView === 'watched') renderWatched();
        if (activeView === 'watchlist') renderWatchlist();
      }));

      actions.appendChild(mkBtn(inList ? '✓ In Da vedere' : '+ Da vedere', inList ? 'btn-active' : 'btn-ghost', () => {
        if(!St.isInWatchlist(id,type)&&(watched||savedCw)){toast(watched?'Già in Già visti: rimuovilo prima per metterlo in Da vedere':'È in Continua: finiscilo o rimuovilo prima');return;} const now = St.toggleWatchlist(itemData, type);
        updateNavCounts();
        toast(now ? 'Aggiunto a Da vedere' : 'Rimosso da Da vedere');
        renderActionsAndRating(itemData);
        if (activeView === 'watchlist') renderWatchlist();
      }));

      actions.appendChild(mkBtn('👍 Mi piace', fb === 'like' ? 'btn-active' : 'btn-ghost', () => {
        St.setFeedback(itemData, type, fb === 'like' ? null : 'like');
        renderActionsAndRating(itemData);
      }));

      actions.appendChild(mkBtn('👎 Non fa per me', fb === 'dislike' ? 'btn-dislike-active' : 'btn-ghost', () => {
        St.setFeedback(itemData, type, fb === 'dislike' ? null : 'dislike');
        renderActionsAndRating(itemData);
      }));
    };

    renderActionsAndRating(seedItem);
    $('detail-note-save').onclick = () => {
      St.setNote(id, type, $('detail-note').value);
      toast('Nota personale salvata');
    };

    try {
      const data = await Api.getDetails(type, id);
      if (token !== detailToken) return;
      renderActionsAndRating(data);

      $('detail-title').textContent = titleOf(data);
      $('detail-backdrop').src = data.backdrop_path ? Api.imgUrl(data.backdrop_path, 'w1280') : (data.poster_path ? Api.imgUrl(data.poster_path, 'w780') : '');
      const year = yearOf(data);
      const runtime = data.runtime ? `${data.runtime} min` : (data.number_of_seasons ? `${data.number_of_seasons} stagioni` : '');
      const tmdbVote = Number(data.vote_average) > 0 ? `★ ${Number(data.vote_average).toFixed(1)} TMDB (${data.vote_count || 0} voti)` : '';
      const match = `${St.computeMatch(data)}% per te`;
      $('detail-badges').innerHTML = [
        `<span class="pill">${type === 'tv' ? 'Serie TV' : 'Film'}</span>`,
        year ? `<span class="pill">${esc(year)}</span>` : '',
        runtime ? `<span class="pill">${esc(runtime)}</span>` : '',
        tmdbVote ? `<span class="pill pill-gold">${esc(tmdbVote)}</span>` : '',
        `<span class="pill pill-green">${esc(match)}</span>`
      ].filter(Boolean).join('');

      $('detail-overview').textContent = data.overview || 'Trama non disponibile.';

      // Side info with clickable director / creators
      const side = $('detail-side');
      side.innerHTML = '';
      const genres = (data.genres || []).map((g) => g.name).join(', ');
      if (genres) side.innerHTML += `<div class="detail-side-row"><span>Generi: </span>${esc(genres)}</div>`;
      if (data.status) side.innerHTML += `<div class="detail-side-row"><span>Stato: </span>${esc({Released:'Uscito',Ended:'Conclusa','Returning Series':'In corso','In Production':'In produzione',Canceled:'Cancellata'}[data.status] || data.status)}</div>`;

      const appendPersonGroup = (label, list) => {
        if (!list.length) return;
        const row = document.createElement('div');
        row.className = 'detail-side-row';
        row.innerHTML = `<span>${esc(label)}:</span>`;
        const chips = document.createElement('div');
        chips.className = 'person-chips-row';
        list.forEach((p) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'inline-person-link';
          btn.textContent = p.name;
          btn.addEventListener('click', () => openPerson(p.id, p));
          chips.appendChild(btn);
        });
        row.appendChild(chips);
        side.appendChild(row);
      };

      const directors = (data.credits?.crew || []).filter((c) => c.job === 'Director');
      const writers = (data.credits?.crew || []).filter((c) => ['Writer', 'Screenplay', 'Story'].includes(c.job))
        .filter((v, i, arr) => arr.findIndex((x) => x.id === v.id) === i).slice(0, 4);
      const creators = Array.isArray(data.created_by) ? data.created_by : [];
      appendPersonGroup('Regia', directors);
      appendPersonGroup('Creato da', creators);
      appendPersonGroup('Sceneggiatura', writers);

      // TV Episodes selector & player launch
      const epSec = $('detail-episodes-section');
      const seasonSel = $('detail-season-select');
      const epList = $('detail-episodes-list');
      if (type === 'tv' && epSec && seasonSel && epList) {
        const seasons = Array.isArray(data.seasons) && data.seasons.length
          ? data.seasons.filter((s) => s.season_number >= 1)
          : [{ season_number: 1, name: 'Stagione 1' }];
        const savedTv = St.getContinueWatching().find((x) => Number(x.id) === id && x.type === 'tv');
        const initSeason = savedTv?.season && seasons.some((s) => s.season_number === Number(savedTv.season))
          ? Number(savedTv.season)
          : seasons[0].season_number;
        seasonSel.innerHTML = seasons.map((s) => { const y = String(s.air_date || '').slice(0, 4); const future = s.air_date && new Date(s.air_date) > new Date(); return `<option value="${s.season_number}">S${s.season_number}${y ? ' · ' + y : ''}${future ? ' · In arrivo' : ''} · ${s.episode_count || 0} ep.</option>`; }).join('');
        seasonSel.value = String(initSeason);
        epSec.classList.remove('hidden');

        const loadSeasonEps = async (sNum) => {
          epList.innerHTML = '<p class="muted small">Caricamento episodi…</p>';
          try {
            const sd = await Api.getSeason(id, sNum);
            if (token !== detailToken) return;
            const eps = Array.isArray(sd?.episodes) ? sd.episodes : [];
            if (!eps.length) {
              epList.innerHTML = '<p class="muted small">Nessun episodio trovato.</p>';
              return;
            }
            epList.innerHTML = '';
            const savedNow = St.getContinueWatching().find((x) => Number(x.id) === id && x.type === 'tv');
            const watchedEps = new Set(savedNow?.watchedEpisodes || []);
            for (const ep of eps) {
              const row = document.createElement('div');
              const isCurrent = Number(savedNow?.season) === sNum && Number(savedNow?.episode) === ep.episode_number;
              const isWatched = watchedEps.has(`${sNum}:${ep.episode_number}`);
              const isFuture = ep.air_date && new Date(ep.air_date) > new Date();
              row.className = 'episode-row' + (isCurrent ? ' is-current-episode' : '') + (isWatched ? ' is-watched-episode' : '');
              const still = ep.still_path ? Api.imgUrl(ep.still_path, 'w300') : '';
              const airLabel = ep.air_date
                ? new Date(`${ep.air_date}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })
                : 'Data non disponibile';
              row.innerHTML = `
                <div class="episode-num">${ep.episode_number}</div>
                <div class="episode-thumb">${still ? `<img src="${esc(still)}" alt="" loading="lazy" />` : '<span>▶</span>'}</div>
                <div class="episode-info">
                  <strong>S${sNum} E${ep.episode_number} · ${esc(ep.name || `Episodio ${ep.episode_number}`)}${isCurrent ? ' · Sei qui' : ''}${isWatched ? ' · ✓ Visto' : ''}</strong>
                  <p class="muted small">${isFuture ? 'In arrivo il' : 'Uscito il'} ${esc(airLabel)}${ep.runtime ? ` · ${ep.runtime} min` : ''}</p>
                  <p class="muted small">${esc((ep.overview || '').slice(0, 140))}</p>
                </div>
                <div class="episode-actions">
                  <button type="button" class="btn btn-red btn-sm" ${isFuture ? 'disabled' : ''}>▶ Guarda</button>
                  <button type="button" class="btn btn-ghost btn-sm episode-watched-btn" ${isFuture ? 'disabled' : ''}>${isWatched ? '✓ Visto fino a qui' : 'Ho visto fino a qui'}</button>
                </div>
              `;
              row.querySelector('.episode-watched-btn')?.addEventListener('click', (ev) => {
                ev.stopPropagation();
                const cur = St.getContinueWatching().find((x) => Number(x.id) === id && x.type === 'tv') || {};
                const set = new Set(cur.watchedEpisodes || []);
                const key = `${sNum}:${ep.episode_number}`;
                const wasWatched = set.has(key);
                if (wasWatched) {
                  set.delete(key);
                } else {
                  // "Ho visto fino a qui": everything before is logically watched.
                  for (const season of seasons) {
                    if (season.season_number < sNum) {
                      for (let n = 1; n <= (season.episode_count || 0); n++) set.add(`${season.season_number}:${n}`);
                    }
                  }
                  for (const prev of eps) {
                    if (prev.episode_number <= ep.episode_number && !(prev.air_date && new Date(prev.air_date) > new Date())) {
                      set.add(`${sNum}:${prev.episode_number}`);
                    }
                  }
                }
                const nextEp = eps.find((x) => x.episode_number > ep.episode_number && !(x.air_date && new Date(x.air_date) > new Date()));
                St.saveContinueEntry(Object.assign({}, data, cur, {
                  id, type: 'tv',
                  season: !wasWatched && nextEp ? sNum : (cur.season || sNum),
                  episode: !wasWatched && nextEp ? nextEp.episode_number : (cur.episode || ep.episode_number),
                  episodeTitle: !wasWatched && nextEp ? (nextEp.name || '') : (cur.episodeTitle || ep.name || ''),
                  watchedEpisodes: Array.from(set),
                  currentTime: !wasWatched && nextEp ? 0 : (cur.currentTime || 0)
                }));
                loadSeasonEps(sNum);
                refreshHomeRows();
              });
              row.addEventListener('click', () => {
                if (window.SFPlayer?.currentServer !== 'vixsrc') closeDetail();
                window.SFPlayer?.play(data, {
                  type: 'tv',
                  season: sNum,
                  episode: ep.episode_number,
                  episodeTitle: ep.name || ''
                });
              });
              epList.appendChild(row);
            }
            const target=window.__sfScrollToEpisode;if(target&&target.id===id&&target.season===sNum){const row=epList.querySelector('.is-current-episode');if(row){row.classList.add('episode-target');setTimeout(()=>row.scrollIntoView({behavior:'smooth',block:'center'}),250);}window.__sfScrollToEpisode=null;}
          } catch {
            epList.innerHTML = '<p class="muted small">Errore nel caricamento degli episodi.</p>';
          }
        };
        seasonSel.onchange = () => loadSeasonEps(Number(seasonSel.value) || 1);
        loadSeasonEps(initSeason);
      }

      // Saga / film precedenti e successivi (awaited explicitly)
      if (type === 'movie' && data.belongs_to_collection?.id) {
        try {
          const col = await Api.getCollection(data.belongs_to_collection.id);
          if (token === detailToken && col?.parts?.length) {
            const parts = col.parts.slice().sort((a, b) => String(a.release_date || '9999').localeCompare(String(b.release_date || '9999')));
            const seenCount = parts.filter((p) => St.isWatched(p.id, 'movie')).length;
            const cleanName = String(col.name || 'Ordine della saga').replace(/\s*[-–]?\s*Collezione$/i, '').trim();
            currentDetailSaga={parts,id}; $('detail-saga-title').textContent = `Saga: ${cleanName}`;
            $('detail-saga-progress').textContent = `${seenCount} / ${parts.length} visti`;
            renderSagaCards($('detail-saga-grid'), parts, id);
            $('detail-saga-section').classList.remove('hidden');
          }
        } catch {}
      }

      // Cast completo cliccabile (18 iniziali + espansione a blocchi).
      // Per le serie TV i credits normali contengono solo il cast corrente:
      // aggregate_credits include anche gli attori delle stagioni passate.
      const aggregateCast = type === 'tv' && Array.isArray(data.aggregate_credits?.cast) ? data.aggregate_credits.cast : [];
      const rawCast = aggregateCast.length ? aggregateCast : (Array.isArray(data.credits?.cast) ? data.credits.cast : []);
      const fullCast = rawCast
        .map((p) => ({
          ...p,
          character: p.character || (Array.isArray(p.roles) ? p.roles.map((r) => r.character).filter(Boolean).join(' / ') : '')
        }))
        .sort((a, b) => (Number(b.total_episode_count) || 0) - (Number(a.total_episode_count) || 0));
      if (fullCast.length) {
        const cg = $('detail-cast-grid');
        const moreBtn = $('detail-cast-more');
        const countEl = $('detail-cast-count');
        let castVisible = 18;
        const renderCastSlice = () => {
          cg.innerHTML = '';
          const slice = fullCast.slice(0, castVisible);
          for (const p of slice) {
            const photo = p.profile_path ? Api.imgUrl(p.profile_path, 'w185') : '';
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'cast-card';
            card.innerHTML =
              `<div class="cast-photo">${photo ? `<img src="${esc(photo)}" alt="${esc(p.name)}" loading="lazy" />` : esc(initialsOf(p.name))}</div>` +
              `<div class="cast-info"><div class="cast-name">${esc(p.name)}</div><div class="cast-role">${esc(p.character || '')}${p.total_episode_count ? ` · ${p.total_episode_count} ep.` : ''}</div></div>`;
            const im = card.querySelector('img');
            if (im) im.addEventListener('error', () => { im.replaceWith(document.createTextNode(initialsOf(p.name))); });
            card.addEventListener('click', () => openPerson(p.id, p));
            cg.appendChild(card);
          }
          countEl.textContent = `Mostrati ${slice.length} di ${fullCast.length} — clicca per altri film e serie`;
          const hiddenCount = fullCast.length - slice.length;
          moreBtn.classList.toggle('hidden', hiddenCount <= 0);
          if (hiddenCount > 0) {
            moreBtn.textContent = hiddenCount <= 60
              ? `Mostra tutto il cast (+${hiddenCount})`
              : `Mostra altri attori (+60 di ${hiddenCount})`;
            moreBtn.onclick = () => { castVisible += 60; renderCastSlice(); };
          }
        };
        renderCastSlice();
        $('detail-cast-section').classList.remove('hidden');
      }

      // Simili / consigliati
      const sim = (data.recommendations?.results?.length ? data.recommendations.results : data.similar?.results) || [];
      if (sim.length) {
        const simGrid = $('detail-similar-grid');
        simGrid.innerHTML = '';
        for (const s of sim.slice(0, 12)) simGrid.appendChild(createMediaCard(s, { type: mediaTypeOf(s) || type }));
        $('detail-similar-section').classList.remove('hidden');
      }
    } catch (err) {
      $('detail-overview').textContent = seedItem.overview || 'Impossibile caricare la trama completa.';
      $('detail-error-msg').textContent = `Errore caricamento dettagli: ${err?.message || 'rete non disponibile'}`;
      $('detail-retry-btn').onclick = () => openDetail(seedItem, type);
      $('detail-error').classList.remove('hidden');
    }
  }

  function closeDetail() {
    detailToken++;
    $('modal-detail').classList.add('hidden');
    if ($('modal-person').classList.contains('hidden') && $('modal-settings').classList.contains('hidden') && $('modal-recommend')?.classList.contains('hidden')) {
      document.body.classList.remove('modal-open');
    }
  }

  // ==================== PERSON MODAL ====================
  const personState = { token: 0, id: null, data: null, seed: null, filmo: [], tab: 'all', year: '', genre: '', role: 'all', sort: 'newest', visible: 24, bioExpanded: false };

  function updatePersonFollowBtn() {
    const btn = $('person-follow-btn');
    const following = St.isFollowed(personState.id);
    btn.className = `btn btn-sm ${following ? 'btn-active' : 'btn-white'}`;
    btn.textContent = following ? '✓ Seguito' : '+ Segui';
  }

  async function openPerson(personId, seed = null) {
    const token = ++personState.token;
    personState.id = Number(personId);
    personState.seed = seed;
    personState.data = null;
    personState.filmo = [];
    personState.tab = 'all';
    personState.year = '';
    personState.genre = '';
    personState.role = 'all';
    personState.sort = 'newest';
    personState.visible = 24;
    personState.bioExpanded = false;

    const overlay = $('modal-person');
    overlay.classList.remove('hidden');
    document.body.classList.add('modal-open');
    overlay.scrollTop = 0;

    $('person-name').textContent = seed?.name || 'Caricamento…';
    $('person-photo').innerHTML = seed?.profile_path
      ? `<img src="${esc(Api.imgUrl(seed.profile_path, 'w300'))}" alt="${esc(seed.name || '')}" />`
      : esc(initialsOf(seed?.name || ''));
    $('person-meta').innerHTML = '';
    $('person-bio').textContent = 'Caricamento biografia…';
    $('person-bio-toggle').classList.add('hidden');
    $('person-filmo-grid').innerHTML = '<p class="muted">Caricamento filmografia…</p>';
    $('person-more-wrap').innerHTML = '';
    $('person-filter-year').value = '';
    $('person-filter-genre').value = '';
    $('person-filter-role').value = 'all';
    $('person-filter-sort').value = 'newest';
    resetCollab();
    updatePersonFollowBtn();

    try {
      const p = await Api.getPerson(personState.id);
      if (token !== personState.token) return;
      personState.data = p;
      $('person-name').textContent = p.name || seed?.name || '';
      if (p.profile_path) $('person-photo').innerHTML = `<img src="${esc(Api.imgUrl(p.profile_path, 'w300'))}" alt="${esc(p.name)}" />`;
      const chips = [];
      if (p.known_for_department) chips.push(`<span class="pill">${esc(DEPT_IT[p.known_for_department] || p.known_for_department)}</span>`);
      if (p.birthday) {
        const d = new Date(`${p.birthday}T12:00:00`);
        const label = Number(p.gender) === 1 ? 'Nata il' : Number(p.gender) === 2 ? 'Nato il' : 'Nato/a il';
        const formatted = Number.isNaN(d.getTime()) ? p.birthday : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
        chips.push(`<span class="pill">${label} ${esc(formatted)}</span>`);
      }
      if (p.place_of_birth) chips.push(`<span class="pill">${esc(String(p.place_of_birth).replace(/\bUSA\b/g, 'Stati Uniti'))}</span>`);
      $('person-meta').innerHTML = chips.join('');

      const bio = $('person-bio');
      const text = String(p.biography || '').replace(/\s*Description above from the Wikipedia article[\s\S]*$/i, '').trim();
      bio.textContent = text ? (p._bioTranslated ? `${text}\n\nTraduzione automatica.` : p._bioEn ? `${text} (in inglese)` : text) : 'Biografia non disponibile.';
      const isLong = text.length > 320;
      bio.classList.toggle('is-clamped', isLong);
      $('person-bio-toggle').classList.toggle('hidden', !isLong);
      $('person-bio-toggle').textContent = 'Leggi tutto';

      // Build deduplicated combined filmography tracking role buckets
      const map = new Map();
      const pushCredit = (c, bucket, role) => {
        if (!c?.id || (c.media_type !== 'movie' && c.media_type !== 'tv') || c.adult) return;
        const k = `${c.media_type}_${c.id}`;
        if (map.has(k)) {
          const prev = map.get(k);
          if (role && !prev._roles.includes(role)) prev._roles.push(role);
          prev._buckets.add(bucket);
        } else {
          map.set(k, Object.assign({}, c, { _roles: role ? [role] : [], _buckets: new Set([bucket]) }));
        }
      };
      for (const c of p.combined_credits?.cast || []) pushCredit(c, 'cast', c.character || 'Attore / Attrice');
      for (const c of p.combined_credits?.crew || []) pushCredit(c, c.job === 'Director' ? 'director' : 'other', c.job || 'Crew');
      const roleIt={'Himself':'Se stesso','Herself':'Se stessa','Self':'Se stesso','Thanks':'Ringraziamenti','Music':'Musica','Original Music Composer':'Colonna sonora originale','Director':'Regia','Writer':'Sceneggiatura','Producer':'Produzione'};
      personState.filmo = Array.from(map.values()).map(c=>({...c,_roles:c._roles.map(x=>roleIt[x]||x)})).filter((c) => (c.poster_path || c.backdrop_path || (c.vote_count || 0) > 0) && (!p.birthday || !yearOf(c) || Number(yearOf(c))>=Number(String(p.birthday).slice(0,4))));
      if(!p.profile_path){const fallback=personState.filmo.find(c=>c.backdrop_path)||personState.filmo.find(c=>c.poster_path);if(fallback)$('person-photo').innerHTML=`<img src="${esc(Api.imgUrl(fallback.backdrop_path||fallback.poster_path,'w500'))}" alt="${esc(p.name||'')}" /><span class="person-initials">${esc(initialsOf(p.name||seed?.name||''))}</span>`;}
      populatePersonFilters();
      renderPersonFilmo();
    } catch {
      $('person-filmo-grid').innerHTML = '<div class="empty"><h3>Scheda non disponibile</h3></div>';
    }
  }

  function populatePersonFilters() {
    const years = new Set();
    let hasNoYear = false;
    const genres = new Map();
    for (const c of personState.filmo) {
      const y = yearOf(c);
      if (/^\d{4}$/.test(y)) years.add(y);
      else hasNoYear = true;
      for (const gid of c.genre_ids || []) {
        const label = Api.GENRE_NAMES[Number(gid)];
        if (label) genres.set(Number(gid), label);
      }
    }
    $('person-filter-year').innerHTML = '<option value="">Tutti gli anni</option>' +
      Array.from(years).sort((a, b) => Number(b) - Number(a)).map((y) => `<option value="${y}">${y}</option>`).join('') +
      (hasNoYear ? '<option value="__none__">Senza anno</option>' : '');

    $('person-filter-genre').innerHTML = '<option value="">Tutte le categorie</option>' +
      Array.from(genres.entries()).sort((a, b) => a[1].localeCompare(b[1], 'it')).map(([id, label]) => `<option value="${id}">${esc(label)}</option>`).join('');
  }

  function renderPersonFilmo() {
    const hasFilters = Boolean(personState.year || personState.genre || personState.role !== 'all');
    $('person-filter-reset').classList.toggle('hidden', !hasFilters && personState.sort === 'newest');

    const base = personState.filmo.filter((c) => {
      if (personState.role !== 'all' && !c._buckets?.has(personState.role)) return false;
      if (personState.year) {
        const y = yearOf(c);
        if (personState.year === '__none__' && /^\d{4}$/.test(y)) return false;
        if (personState.year !== '__none__' && y !== personState.year) return false;
      }
      if (personState.genre) {
        const gid = Number(personState.genre);
        if (!Array.isArray(c.genre_ids) || !c.genre_ids.map(Number).includes(gid)) return false;
      }
      return true;
    });

    $('ptab-all').textContent = String(base.length);
    $('ptab-movie').textContent = String(base.filter((c) => c.media_type === 'movie').length);
    $('ptab-tv').textContent = String(base.filter((c) => c.media_type === 'tv').length);
    document.querySelectorAll('#person-tabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === personState.tab));

    const items = personState.tab === 'all' ? base : base.filter((c) => c.media_type === personState.tab);
    if (personState.sort === 'oldest') items.sort((a, b) => String(a.release_date || a.first_air_date || '9999').localeCompare(String(b.release_date || b.first_air_date || '9999')));
    else if (personState.sort === 'rating') items.sort((a, b) => (Number(b.vote_average) || 0) - (Number(a.vote_average) || 0));
    else if (personState.sort === 'popular') items.sort((a, b) => (Number(b.popularity) || 0) - (Number(a.popularity) || 0));
    else items.sort((a, b) => String(b.release_date || b.first_air_date || '').localeCompare(String(a.release_date || a.first_air_date || '')));

    const grid = $('person-filmo-grid');
    const moreWrap = $('person-more-wrap');
    grid.innerHTML = '';
    moreWrap.innerHTML = '';

    if (!items.length) {
      $('person-filmo-status').textContent = '0 titoli';
      grid.innerHTML = '<div class="empty"><h3>Nessun titolo trovato</h3><p>Prova a cambiare anno o categoria.</p></div>';
      return;
    }

    const limit = Math.min(personState.visible, items.length);
    $('person-filmo-status').textContent = `Mostrati ${limit} di ${items.length}` + (hasFilters ? ` (su ${personState.filmo.length})` : '');
    for (const c of items.slice(0, limit)) {
      const card = createMediaCard(c, { type: c.media_type, sub: c._roles.slice(0, 2).join(' / ') });
      card.addEventListener('click', () => closePerson());
      grid.appendChild(card);
    }

    if (items.length > limit) {
      const rem = items.length - limit;
      const b1 = document.createElement('button');
      b1.type = 'button';
      b1.className = 'btn btn-ghost';
      b1.textContent = `Carica altri (+${Math.min(24, rem)})`;
      b1.addEventListener('click', () => { personState.visible += 24; renderPersonFilmo(); });
      moreWrap.appendChild(b1);

      if (rem > 24) {
        const b2 = document.createElement('button');
        b2.type = 'button';
        b2.className = 'btn btn-white';
        b2.textContent = `Mostra tutti (${items.length})`;
        b2.addEventListener('click', () => { personState.visible = items.length; renderPersonFilmo(); });
        moreWrap.appendChild(b2);
      }
    }
  }

  // ==================== INSIEME SUL SET (COLLAB) ====================
  let collabTimer = null;
  function resetCollab() {
    $('collab-input').value = '';
    $('collab-suggestions').innerHTML = '';
    $('collab-suggestions').classList.add('hidden');
    $('collab-results').innerHTML = '';
    $('collab-results').classList.add('hidden');
    $('collab-clear').classList.add('hidden');
  }

  async function searchCollabPeople(query) {
    const q = query.trim();
    const sug = $('collab-suggestions');
    if (q.length < 2) {
      sug.classList.add('hidden');
      sug.innerHTML = '';
      return;
    }
    try {
      const res = await Api.searchMulti(q, 1);
      const people = (res.results || []).filter((x) => x.media_type === 'person' && Number(x.id) !== Number(personState.id)).slice(0, 6);
      sug.innerHTML = '';
      if (!people.length) {
        sug.classList.add('hidden');
        return;
      }
      for (const p of people) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'collab-chip';
        const img = p.profile_path ? `<img src="${esc(Api.imgUrl(p.profile_path, 'w185'))}" alt="" />` : '';
        btn.innerHTML = `${img}<span>${esc(p.name)}</span>`;
        btn.addEventListener('click', () => runCollabCompare(p));
        sug.appendChild(btn);
      }
      sug.classList.remove('hidden');
    } catch {}
  }

  async function runCollabCompare(otherPerson) {
    const resEl = $('collab-results');
    $('collab-suggestions').classList.add('hidden');
    $('collab-input').value = otherPerson.name || '';
    $('collab-clear').classList.remove('hidden');
    resEl.classList.remove('hidden');
    resEl.innerHTML = '<p class="muted small">Cerco titoli in comune…</p>';
    try {
      const other = await Api.getPerson(otherPerson.id);
      const otherKeys = new Map();
      const addOther = (c, role) => {
        if (!c?.id || (c.media_type !== 'movie' && c.media_type !== 'tv')) return;
        const k = `${c.media_type}_${c.id}`;
        if (!otherKeys.has(k)) otherKeys.set(k, new Set());
        if (role) otherKeys.get(k).add(role);
      };
      for (const c of other.combined_credits?.cast || []) addOther(c, c.character || 'Attore');
      for (const c of other.combined_credits?.crew || []) addOther(c, c.job || 'Crew');

      const shared = personState.filmo.filter((c) => otherKeys.has(`${c.media_type}_${c.id}`));
      resEl.innerHTML = '';
      const titleA = personState.data?.name || personState.seed?.name || 'Persona';
      const head = document.createElement('p');
      head.className = 'small';
      head.style.margin = '0 0 8px';
      head.innerHTML = shared.length
        ? `<strong>${shared.length} titoli in comune</strong> tra ${esc(titleA)} e ${esc(other.name || otherPerson.name)}`
        : `Nessun titolo in comune trovato tra ${esc(titleA)} e ${esc(other.name || otherPerson.name)}.`;
      resEl.appendChild(head);

      if (shared.length) {
        const grid = document.createElement('div');
        grid.className = 'cards-grid cards-grid-compact';
        for (const c of shared.sort((a, b) => String(b.release_date || b.first_air_date || '').localeCompare(String(a.release_date || a.first_air_date || '')))) {
          const card = createMediaCard(c, { type: c.media_type, sub: yearOf(c) });
          card.addEventListener('click', () => closePerson());
          grid.appendChild(card);
        }
        resEl.appendChild(grid);
      }
    } catch {
      resEl.innerHTML = '<p class="muted small">Errore nel confronto, riprova.</p>';
    }
  }

  function closePerson() {
    personState.token++;
    $('modal-person').classList.add('hidden');
    if ($('modal-detail').classList.contains('hidden') && $('modal-settings').classList.contains('hidden') && $('modal-recommend')?.classList.contains('hidden')) {
      document.body.classList.remove('modal-open');
    }
  }

  function syncStatusUI() {
    const cfg = St.getSyncConfig();
    if ($('sync-github-token') && document.activeElement !== $('sync-github-token')) $('sync-github-token').value = cfg.token || '';
    if ($('sync-gist-id') && document.activeElement !== $('sync-gist-id')) $('sync-gist-id').value = cfg.gistId || '';
    if ($('sync-auto-toggle')) $('sync-auto-toggle').checked = Boolean(cfg.auto);
    const badge = $('sync-status-badge');
    if (!badge) return;
    if (cfg.lastAt) {
      const d = new Date(cfg.lastAt);
      badge.textContent = `Sincronizzato ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
      badge.classList.add('is-active');
    } else if (cfg.token && cfg.gistId) {
      badge.textContent = 'Cloud configurato';
      badge.classList.add('is-active');
    } else {
      badge.textContent = 'Solo locale';
      badge.classList.remove('is-active');
    }
    updateNavSyncDot();
  }

  function refreshAllViewsAfterSync() {
    updateNavCounts();
    refreshContinueRow();
    if (activeView === 'watched') renderWatched();
    if (activeView === 'watchlist') renderWatchlist();
    if (activeView === 'followed') renderFollowed();
  }

  // ==================== CONSIGLIA FILM ====================
  const recommendState = { mood: 'per_te', type: 'movie', pool: [], seed: 0, token: 0 };

  const RECOMMEND_MOODS = {
    per_te: { label: 'In base ai tuoi gusti' },
    sorprendimi: { label: 'Scelta a sorpresa' },
    adrenalina: { label: 'Adrenalina pura', movieGenres: '28|53|12', tvGenres: '10759|80' },
    leggero: { label: 'Leggero e divertente', movieGenres: '35|10749|16', tvGenres: '35|16' },
    mindbending: { label: 'Mind-bending', movieGenres: '878|9648|53', tvGenres: '10765|9648' },
    brivido: { label: 'Brivido e tensione', movieGenres: '27|53|9648', tvGenres: '9648|80' },
    capolavori: { label: 'Capolavori valutati bene', sort: 'vote_average.desc', minVotes: 1500, minRating: 7.8 },
    breve: { label: 'Durata sotto i 100 min', maxRuntime: 100 }
  };

  function openRecommend() {
    const overlay = $('modal-recommend');
    if (!overlay) return;
    overlay.classList.remove('hidden');
    document.body.classList.add('modal-open');
    recommendState.seed++;
    loadRecommendations(true);
  }

  function closeRecommend() {
    const overlay = $('modal-recommend');
    if (!overlay) return;
    overlay.classList.add('hidden');
    recommendState.token++;
    if ($('modal-detail').classList.contains('hidden') && $('modal-person').classList.contains('hidden') && $('modal-settings').classList.contains('hidden')) {
      document.body.classList.remove('modal-open');
    }
  }

  async function fetchRecommendPool(moodKey, typePref) {
    const cfg = RECOMMEND_MOODS[moodKey] || RECOMMEND_MOODS.per_te;
    const types = typePref === 'all' ? ['movie', 'tv'] : [typePref];
    const items = [];
    const seen = new Set();

    const push = (raw, t, reason) => {
      if (!raw || !raw.id) return;
      const k = `${t}_${raw.id}`;
      if (seen.has(k)) return;
      if (St.isWatched(raw.id, t)) return;
      if (isUnavailable(raw) || St.getFeedback(raw.id, t) === 'dislike' || St.isNotInterested(raw.id,t) || St.notInterestedPenalty(raw)>=45) return;
      if (!raw.backdrop_path && !raw.poster_path) return;
      seen.add(k);
      items.push(Object.assign({}, raw, {
        media_type: t,
        type: t,
        _recReason: reason || cfg.label
      }));
    };

    const tasks = [];

    if (moodKey === 'per_te' || moodKey === 'sorprendimi') {
      const seeds = St.getWatched()
        .filter((w) => types.includes(w.type))
        .sort((a, b) => {
          const ra = St.getRating(a.id, a.type) || (St.getFeedback(a.id, a.type) === 'like' ? 9 : 6);
          const rb = St.getRating(b.id, b.type) || (St.getFeedback(b.id, b.type) === 'like' ? 9 : 6);
          return rb - ra || (b.watchedAt || 0) - (a.watchedAt || 0);
        })
        .slice(0, 3);

      for (const s of seeds) {
        tasks.push(
          Api.getRecommendations(s.type, s.id)
            .then((r) => (r.results || []).forEach((x) => push(x, s.type, `Simile a "${titleOf(s)}"`)))
            .catch(() => {})
        );
      }
    }

    for (const t of types) {
      const page = 1 + (recommendState.seed % 3);
      const params = {
        sort_by: cfg.sort || 'popularity.desc',
        'vote_count.gte': cfg.minVotes || 150,
        page
      };
      if (cfg.minRating) params['vote_average.gte'] = cfg.minRating;
      const g = t === 'tv' ? cfg.tvGenres : cfg.movieGenres;
      if (g) params.with_genres = g;
      if (t === 'movie' && cfg.maxRuntime) params['with_runtime.lte'] = cfg.maxRuntime;

      tasks.push(
        Api.discover(t, params)
          .then((r) => (r.results || []).forEach((x) => push(x, t, cfg.label)))
          .catch(() => {})
      );
    }

    if (moodKey === 'per_te' || moodKey === 'sorprendimi') {
      tasks.push(
        Api.getTrending()
          .then((r) => (r.results || []).forEach((x) => {
            const mt = x.media_type === 'tv' ? 'tv' : (x.media_type === 'movie' ? 'movie' : null);
            if (mt && types.includes(mt)) push(x, mt, 'Molto popolare questa settimana');
          }))
          .catch(() => {})
      );
    }

    await Promise.all(tasks);

    const ranked = items
      .map((it) => {
        const match = St.computeMatch(it);
        const jitter = Math.random() * (moodKey === 'sorprendimi' ? 28 : 14);
        return Object.assign(it, { _match: match, _score: match + jitter });
      })
      .sort((a, b) => b._score - a._score);

    // Italy availability + Italian language check before recommending.
    const checked = ranked.slice(0, 24);
    await Promise.all(checked.map(async (it) => {
      try {
        const data = await Api.getWatchProviders(it.type, it.id);
        const itProviders = data?.results?.IT || null;
        const flat = [...(itProviders?.flatrate || []), ...(itProviders?.free || []), ...(itProviders?.ads || [])];
        const rentBuy = [...(itProviders?.rent || []), ...(itProviders?.buy || [])];
        const names = [...flat, ...rentBuy].map((p) => p.provider_name).filter(Boolean);
        it._providersIT = Array.from(new Set(names)).slice(0, 3);
        it._availableIT = names.length > 0;
        it._italianLabel = it.original_language === 'it'
          ? 'Audio italiano'
          : (it._availableIT ? 'Italiano da verificare' : 'Non disponibile in Italia');
        it._score += flat.length ? 60 : rentBuy.length ? 35 : -80;
        if (it.original_language === 'it') it._score += 25;
      } catch {
        it._providersIT = [];
        it._availableIT = false;
        it._italianLabel = 'Italiano da verificare';
      }
    }));
    return [...checked.sort((a, b) => b._score - a._score), ...ranked.slice(24)];
  }

  function renderRecommendCards(picks) {
    const box = $('recommend-results');
    const status = $('recommend-status');
    if (!box) return;
    if (!picks.length) {
      box.innerHTML = '<div class="empty"><h3>Nessun titolo trovato</h3><p>Prova un altro mood o premi "Cambia scelte".</p></div>';
      if (status) status.textContent = '';
      return;
    }
    box.innerHTML = '';
    for (const item of picks) {
      const t = item.type || 'movie';
      const img = Api.imgUrl(item.backdrop_path || item.poster_path, 'w500');
      const year = yearOf(item);
      const vote = Number(item.vote_average) ? `★ ${Number(item.vote_average).toFixed(1)}` : '';
      const inList = St.isInWatchlist(item.id, t);
      const card = document.createElement('article');
      card.className = 'recommend-card';
      card.innerHTML = `
        <div class="recommend-poster">
          ${img ? `<img src="${esc(img)}" alt="${esc(titleOf(item))}" loading="lazy" />` : '<div class="card-noposter"></div>'}
          <span class="recommend-match-badge">${item._match}% per te</span>
          ${vote ? `<span class="recommend-vote-badge">${esc(vote)}</span>` : ''}
        </div>
        <div class="recommend-body">
          <div class="recommend-title">${esc(titleOf(item))}</div>
          <div class="recommend-meta">${t === 'tv' ? 'Serie TV' : 'Film'}${year ? ` · ${esc(year)}` : ''}</div>
          <div class="recommend-reason">${esc(item._recReason || '')}</div>
          <div class="recommend-meta">${item._providersIT?.length ? esc(item._providersIT.join(' · ')) + ' · ' : ''}${esc(item._italianLabel || 'Italiano da verificare')}</div>
          <p class="recommend-overview">${esc(item.overview || 'Trama disponibile nella scheda dettagli.')}</p>
          <div class="recommend-actions">
            <button type="button" class="btn btn-red btn-sm" data-rec-play>▶ Guarda</button>
            <button type="button" class="btn ${inList ? 'btn-active' : 'btn-ghost'} btn-sm" data-rec-list>${inList ? '✓ In lista' : '+ Da vedere'}</button>
            <button type="button" class="btn btn-ghost btn-sm" data-rec-info>Info</button><button type="button" class="btn btn-ghost btn-sm rec-not-interested" data-rec-not>✕ Non mi interessa</button>
          </div>
        </div>
      `;
      card.querySelector('.recommend-poster').addEventListener('click', () => { closeRecommend(); openDetail(item, t); });
      card.querySelector('[data-rec-info]').addEventListener('click', () => { closeRecommend(); openDetail(item, t); });
      card.querySelector('[data-rec-play]').addEventListener('click', () => {
        if (window.SFPlayer?.currentServer !== 'vixsrc') closeRecommend();
        window.SFPlayer?.play(item, { type: t });
      });
      const listBtn = card.querySelector('[data-rec-list]');
      listBtn.addEventListener('click', () => {
        const added = St.toggleWatchlist(item, t);
        listBtn.className = `btn ${added ? 'btn-active' : 'btn-ghost'} btn-sm`;
        listBtn.textContent = added ? '✓ In lista' : '+ Da vedere';
        updateNavCounts();
        toast(added ? 'Aggiunto a Da vedere' : 'Rimosso da Da vedere');
        if (activeView === 'watchlist') renderWatchlist();
      });
      card.querySelector('[data-rec-not]').addEventListener('click',()=>{const actions=card.querySelector('.recommend-actions');actions.innerHTML='<span class="muted small">Perché?</span>'+[['title','Solo titolo'],['genre','Genere'],['similar','Simili'],['moment','Non ora'],['cancel','Annulla']].map(([v,l])=>`<button type="button" class="btn btn-ghost btn-sm" data-not-reason="${v}">${l}</button>`).join('');actions.querySelectorAll('[data-not-reason]').forEach(b=>b.onclick=()=>{if(b.dataset.notReason==='cancel'){renderRecommendCards(picks);return;}St.setNotInterested(item,t,b.dataset.notReason);recommendState.pool=recommendState.pool.filter(x=>!(Number(x.id)===Number(item.id)&&x.type===t)&&St.notInterestedPenalty(x)<45);toast('Non te lo ripropongo e penalizzo i simili');loadRecommendations(false);});});
      box.appendChild(card);
    }
    if (status) status.textContent = `${picks.length} consigli su ${recommendState.pool.length} trovati`;
  }

  async function loadRecommendations(refetch = true) {
    const token = ++recommendState.token;
    const box = $('recommend-results');
    const status = $('recommend-status');
    document.querySelectorAll('#recommend-moods .recommend-mood').forEach((b) => {
      b.classList.toggle('active', b.dataset.mood === recommendState.mood);
    });

    if (refetch || !recommendState.pool.length) {
      if (box) box.innerHTML = '<p class="muted">Cerco i migliori titoli non ancora visti…</p>';
      if (status) status.textContent = '';
      try {
        const pool = await fetchRecommendPool(recommendState.mood, recommendState.type);
        if (token !== recommendState.token) return;
        recommendState.pool = pool;
      } catch {
        if (token !== recommendState.token) return;
        if (box) box.innerHTML = '<div class="empty"><h3>Errore nel caricamento</h3><p>Controlla la connessione e riprova.</p></div>';
        return;
      }
    }

    const start = ((recommendState.seed - 1) * 6) % Math.max(1, recommendState.pool.length);
    const picks = [];
    for (let i = 0; i < Math.min(6, recommendState.pool.length); i++) {
      picks.push(recommendState.pool[(start + i) % recommendState.pool.length]);
    }
    renderRecommendCards(picks);
  }

  // ==================== SETTINGS / BACKUP ====================
  function renderNotInterestedSettings(){const box=$('not-interested-list');if(!box)return;const items=St.getNotInterested();box.innerHTML=items.length?items.map(x=>`<div class="not-interested-row"><span>${esc(x.title)} <small class="muted">${esc(x.reason||'')}</small></span><button type="button" class="btn btn-ghost btn-sm" data-restore-not="${x.id}" data-type="${x.type}">Ripristina</button></div>`).join(''):'<p class="muted small">Nessun titolo scartato.</p>';box.querySelectorAll('[data-restore-not]').forEach(b=>b.onclick=()=>{St.removeNotInterested(b.dataset.restoreNot,b.dataset.type);renderNotInterestedSettings();toast('Titolo ripristinato');});}
  function openSettings() { renderNotInterestedSettings();
    $('setting-api-key').value = St.getApiKey();
    syncStatusUI();
    $('modal-settings').classList.remove('hidden');
    document.body.classList.add('modal-open');
  }
  function closeSettings() {
    if ($('sync-github-token') && $('sync-gist-id')) {
      St.setSyncConfig({
        token: $('sync-github-token').value.trim(),
        gistId: $('sync-gist-id').value.trim()
      });
    }
    $('modal-settings').classList.add('hidden');
    if ($('modal-detail').classList.contains('hidden') && $('modal-person').classList.contains('hidden') && $('modal-recommend')?.classList.contains('hidden')) {
      document.body.classList.remove('modal-open');
    }
  }

  // ==================== INIT ====================
  function init() {
    if (window.SFPlayer) {
      window.SFPlayer.onCloseCallback = () => {
        updateNavCounts();
        refreshContinueRow();
        if (activeView === 'watched') renderWatched();
        if (activeView === 'watchlist') renderWatchlist();
      };
    }

    // Bind mini-bar and smart return prompt controls
    $('sf-mini-pause')?.addEventListener('click', () => window.SFPlayer?.toggleExternalPause?.());
    $('sf-mini-edit')?.addEventListener('click', () => {
      const st = window.SFPlayer?.getExternalState?.();
      if (st?.media) openContinueTimeEditor(Object.assign({}, st.media, { currentTime: st.currentTime, duration: st.duration }));
    });
    $('sf-mini-done')?.addEventListener('click', () => window.SFPlayer?.markExternalFinished?.());
    $('sf-mini-open')?.addEventListener('click', () => window.SFPlayer?.openCurrentInNewTab?.());
    $('sf-mini-close')?.addEventListener('click', () => {
      window.SFPlayer?.stopExternalSession?.();
      toast('Sessione salvata in Continua a riprodurre');
    });

    $('sf-return-keep')?.addEventListener('click', () => {
      $('sf-return-prompt')?.classList.add('hidden');
      toast('Minuto confermato!');
    });
    $('sf-return-edit')?.addEventListener('click', () => {
      $('sf-return-prompt')?.classList.add('hidden');
      const st = window.SFPlayer?.getExternalState?.();
      if (st?.media) openContinueTimeEditor(Object.assign({}, st.media, { currentTime: st.currentTime, duration: st.duration }));
    });
    $('sf-return-done')?.addEventListener('click', () => {
      $('sf-return-prompt')?.classList.add('hidden');
      window.SFPlayer?.markExternalFinished?.();
    });
    $('sf-return-close')?.addEventListener('click', () => $('sf-return-prompt')?.classList.add('hidden'));

    initExploreFilters();
    updateNavCounts();
    loadHome();

    $('btn-brand').addEventListener('click', () => switchView('home'));
    document.querySelectorAll('.nav-link').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));

    // Mobile Bottom Navigation Bar & Quick Strip
    $('bottom-nav')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.bottom-nav-btn[data-bnav]');
      if (!btn) return;
      const target = btn.dataset.bnav;
      if (target === 'recommend') openRecommend();
      else switchView(target);
    });
    $('mobile-quick-strip')?.addEventListener('click', (e) => {
      const pill = e.target.closest('.mqs-pill[data-view]');
      if (pill) switchView(pill.dataset.view);
    });
    $('btn-mqs-recommend')?.addEventListener('click', openRecommend);
    document.querySelectorAll('.header-shortcut[data-view]').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));
    document.querySelectorAll('#watched-type-toggle .watched-type-btn').forEach((btn) => btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation();
      document.querySelectorAll('#watched-type-toggle .watched-type-btn').forEach((b) => b.classList.toggle('active', b === btn));
      $('watched-filter-type').value = btn.dataset.typeFilter;window.__sfSyncWatchedFilters?.();renderWatched();
    }));
    document.querySelectorAll('#watched-chips .watched-chip').forEach((chip) => chip.addEventListener('click', () => {
      document.querySelectorAll('#watched-chips .watched-chip').forEach((c) => c.classList.toggle('active', c === chip));
      const v = chip.dataset.chip;
      if(v!=='all')document.querySelector('#watched-main-tabs [data-main-filter="finished"]')?.click();$('watched-filter-status').value = ['favorites','unrated'].includes(v) ? v : 'all';window.__sfSyncWatchedFilters?.();renderWatched();
    }));

    // Auto-hiding compact navbar on scroll
    const navbar = $('navbar');
    let lastScrollY = window.scrollY || 0;
    let navTicking = false;
    window.addEventListener('scroll', () => {
      if (navTicking) return;
      navTicking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY || 0;
        const searchOpen = $('search-expand')?.classList.contains('is-open');
        if (navbar && !searchOpen && !document.body.classList.contains('modal-open')) {
          if (y > 90 && y > lastScrollY + 6) navbar.classList.add('is-hidden');
          else if (y < lastScrollY - 6 || y <= 60) navbar.classList.remove('is-hidden');
        }
        lastScrollY = y;
        navTicking = false;
      });
    }, { passive: true });

    // Expandable search bar + live instant results rendered directly as media cards
    const searchExpand = $('search-expand');
    const searchToggle = $('btn-search-toggle');
    const searchClose = $('btn-search-close');
    const searchInput = $('search-input');
    let searchTimer = null;
    let previousViewBeforeSearch = 'home';

    const openSearchBar = () => {
      searchExpand?.classList.add('is-open');
      searchToggle?.setAttribute('aria-expanded', 'true');
      navbar?.classList.remove('is-hidden');
      setTimeout(() => searchInput?.focus(), 40);
    };

    const resetExploreSearch = () => {
      clearTimeout(searchTimer);
      exploreState.query = '';
      exploreState.controller?.abort();
      document.body.classList.remove('is-searching');
      if (searchInput) { searchInput.value = ''; searchInput.blur(); }
      $('explore-saga-wrap')?.classList.add('hidden');
      if ($('explore-saga-grid')) $('explore-saga-grid').innerHTML = '';
      $('explore-people-wrap')?.classList.add('hidden');
      if ($('explore-people-grid')) $('explore-people-grid').innerHTML = '';
      if ($('explore-grid')) $('explore-grid').innerHTML = '';
      if (activeView !== 'explore') switchView('explore');
      runExplore(1);
      document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const closeSearchBar = ({ restoreView = false } = {}) => {
      searchExpand?.classList.remove('is-open');
      searchToggle?.setAttribute('aria-expanded', 'false');
      if (restoreView) resetExploreSearch();
      else if (searchInput) searchInput.value = '';
    };

    searchToggle?.addEventListener('click', openSearchBar);
    searchClose?.addEventListener('click', () => closeSearchBar({ restoreView: true }));

    searchInput?.addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      const q = e.target.value.trim();
      if (q.length === 0) {
        if (activeView === 'explore' && exploreState.query) resetExploreSearch();
        return;
      }
      if (q.length < 2) return;
      searchTimer = setTimeout(() => {
        if (activeView !== 'explore') previousViewBeforeSearch = activeView;
        exploreState.query = q;
        if (activeView !== 'explore') switchView('explore');
        runExplore(1);
      }, 180);
    });

    searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeSearchBar({ restoreView: true });
      }
    });

    $('search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      clearTimeout(searchTimer);
      const q = $('search-input').value.trim();
      if (!q) return;
      if (activeView !== 'explore') previousViewBeforeSearch = activeView;
      exploreState.query = q;
      if (activeView !== 'explore') switchView('explore');
      runExplore(1);
    });

    window.__sfSyncWatchedFilters=()=>{const type=$('watched-filter-type').value,status=$('watched-filter-status').value;document.querySelectorAll('#watched-type-toggle [data-type-filter]').forEach(b=>b.classList.toggle('active',b.dataset.typeFilter===type));document.querySelectorAll('#watched-chips [data-chip]').forEach(b=>b.classList.toggle('active',b.dataset.chip===(status==='in-progress'?'all':status)));document.querySelectorAll('#watched-group-toggle [data-group-mode]').forEach(b=>b.classList.toggle('active',b.dataset.groupMode===watchedGroupMode));const chips=[];if(type!=='all')chips.push({label:type==='tv'?'Serie TV ×':'Film ×',clear:()=>$('watched-filter-type').value='all'});if(status==='favorites'||status==='unrated')chips.push({label:(status==='favorites'?'Preferiti ×':'Da votare ×'),clear:()=>$('watched-filter-status').value='all'});if(watchedGroupMode!=='grouped')chips.push({label:'Singoli film ×',clear:()=>watchedGroupMode='grouped'});const box=$('watched-active-filters');box.innerHTML='';box.classList.toggle('hidden',!chips.length);chips.forEach(ch=>{const b=document.createElement('button');b.textContent=ch.label;b.onclick=()=>{ch.clear();window.__sfSyncWatchedFilters();renderWatched();};box.appendChild(b);});if(chips.length){const b=document.createElement('button');b.className='reset';b.textContent='Azzera tutto';b.onclick=()=>$('watched-reset-filters').click();box.appendChild(b);}};
    $('watched-reset-filters').onclick=()=>{$('watched-filter-type').value='all';$('watched-filter-status').value='all';$('watched-sort').value='recent';$('watched-search').value='';watchedGroupMode='grouped';document.querySelector('#watched-main-tabs [data-main-filter="all"]')?.click();window.__sfSyncWatchedFilters();renderWatched();};
    document.querySelectorAll('#watched-main-tabs [data-main-filter]').forEach(b=>b.onclick=()=>{document.querySelectorAll('#watched-main-tabs [data-main-filter]').forEach(x=>x.classList.toggle('active',x===b));const v=b.dataset.mainFilter;$('watched-filter-status').value=v==='progress'?'in-progress':'all';$('watched-progress-section').open=v!=='finished';$('watched-sagas-section').open=v!=='finished';$('watched-finished-section').open=v==='finished';renderWatched();});
    $('watched-more-filters-btn').onclick=()=>{$('watched-more-filters').open=!$('watched-more-filters').open;};
    document.querySelectorAll('.watched-dropdown').forEach(sec=>sec.addEventListener('toggle',()=>{const st=sec.querySelector('.dropdown-state');if(st)st.textContent=sec.open?'⌄ Aperto':'› Chiuso';}));
    document.querySelectorAll('.modal-overlay > .modal-box > .modal-close').forEach(btn=>btn.closest('.modal-overlay').appendChild(btn)); document.querySelectorAll('#watched-group-toggle [data-group-mode]').forEach(b=>{b.classList.toggle('active',b.dataset.groupMode===watchedGroupMode);b.addEventListener('click',()=>{watchedGroupMode=b.dataset.groupMode;localStorage.setItem('sf_watched_group_mode',watchedGroupMode);document.querySelectorAll('.modal-overlay > .modal-box > .modal-close').forEach(btn=>btn.closest('.modal-overlay').appendChild(btn)); document.querySelectorAll('#watched-group-toggle [data-group-mode]').forEach(x=>x.classList.toggle('active',x===b));$('watched-sagas-wrap')?.classList.toggle('hidden',watchedGroupMode!=='grouped');window.__sfSyncWatchedFilters?.();renderWatched();});}); $('watched-filter-type').addEventListener('change', renderWatched);
    $('watched-search')?.addEventListener('input', renderWatched);
    $('watched-filter-status')?.addEventListener('change', renderWatched);
    $('watched-sort').addEventListener('change', renderWatched);
    $('watchlist-filter-type').addEventListener('change', renderWatchlist);
    $('calendar-filter-type')?.addEventListener('change', () => renderCalendar(false));
    $('calendar-filter-range')?.addEventListener('change', () => renderCalendar(false));
    $('calendar-filter-sort')?.addEventListener('change', () => renderCalendar(false));
    $('calendar-refresh')?.addEventListener('click', () => renderCalendar(true));

    // Modals close
    $('modal-detail')?.appendChild($('btn-close-detail')); $('btn-close-detail').addEventListener('click', closeDetail);
    $('modal-detail').addEventListener('click', (e) => { if (e.target === $('modal-detail')) closeDetail(); });
    $('btn-close-person').addEventListener('click', closePerson);
    $('modal-person').addEventListener('click', (e) => { if (e.target === $('modal-person')) closePerson(); });
    $('btn-open-settings').addEventListener('click', openSettings);
    $('btn-close-settings').addEventListener('click', closeSettings);
    $('modal-settings').addEventListener('click', (e) => { if (e.target === $('modal-settings')) closeSettings(); });

    // Recommend modal controls
    $('btn-open-recommend')?.addEventListener('click', openRecommend);
    $('btn-close-recommend')?.addEventListener('click', closeRecommend);
    $('modal-recommend')?.addEventListener('click', (e) => { if (e.target === $('modal-recommend')) closeRecommend(); });
    $('recommend-moods')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.recommend-mood[data-mood]');
      if (!btn) return;
      recommendState.mood = btn.dataset.mood;
      recommendState.seed = 1;
      loadRecommendations(true);
    });
    $('recommend-type')?.addEventListener('change', (e) => {
      recommendState.type = e.target.value;
      recommendState.seed = 1;
      loadRecommendations(true);
    });
    $('btn-recommend-shuffle')?.addEventListener('click', () => {
      recommendState.seed++;
      loadRecommendations(false);
    });

    // Person modal controls
    $('person-follow-btn').addEventListener('click', () => {
      const p = personState.data || personState.seed || { id: personState.id };
      const now = St.toggleFollow(p);
      updatePersonFollowBtn();
      updateNavCounts();
      toast(now ? `${p.name || 'Persona'} seguita` : `${p.name || 'Persona'} rimossa dai seguiti`);
      if (activeView === 'followed') renderFollowed();
    });
    $('person-bio-toggle').addEventListener('click', () => {
      personState.bioExpanded = !personState.bioExpanded;
      $('person-bio').classList.toggle('is-clamped', !personState.bioExpanded);
      $('person-bio-toggle').textContent = personState.bioExpanded ? 'Riduci' : 'Leggi tutto';
    });
    $('person-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      personState.tab = btn.dataset.tab;
      personState.visible = 24;
      renderPersonFilmo();
    });
    $('person-filter-year').addEventListener('change', (e) => { personState.year = e.target.value; personState.visible = 24; renderPersonFilmo(); });
    $('person-filter-genre').addEventListener('change', (e) => { personState.genre = e.target.value; personState.visible = 24; renderPersonFilmo(); });
    $('person-filter-role').addEventListener('change', (e) => { personState.role = e.target.value; personState.visible = 24; renderPersonFilmo(); });
    $('person-filter-sort').addEventListener('change', (e) => { personState.sort = e.target.value; personState.visible = 24; renderPersonFilmo(); });
    $('person-filter-reset').addEventListener('click', () => {
      personState.year = ''; personState.genre = ''; personState.role = 'all'; personState.sort = 'newest'; personState.visible = 24;
      $('person-filter-year').value = ''; $('person-filter-genre').value = ''; $('person-filter-role').value = 'all'; $('person-filter-sort').value = 'newest';
      renderPersonFilmo();
    });
    $('collab-input').addEventListener('input', (e) => {
      clearTimeout(collabTimer);
      collabTimer = setTimeout(() => searchCollabPeople(e.target.value), 300);
    });
    $('collab-clear').addEventListener('click', resetCollab);

    // Settings controls
    $('btn-save-key').addEventListener('click', () => {
      St.setApiKey($('setting-api-key').value);
      Api.clearCache();
      toast('Chiave API TMDB salvata');
      loadHome(true);
    });
    $('btn-reset-key').addEventListener('click', () => {
      St.setApiKey('');
      $('setting-api-key').value = '';
      Api.clearCache();
      toast('Chiave predefinita ripristinata');
      loadHome(true);
    });
    $('btn-export-data').addEventListener('click', () => {
      const blob = new Blob([St.exportAll()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `streamflix-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Backup JSON esportato');
    });
    $('input-import-data').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        St.importAll(await file.text());
        refreshAllViewsAfterSync();
        toast('Backup importato con successo');
      } catch {
        toast('Errore: file JSON non valido');
      } finally {
        e.target.value = '';
      }
    });

    // Cloud Sync controls
    const saveSyncInputs = () => {
      St.setSyncConfig({
        token: $('sync-github-token').value.trim(),
        gistId: $('sync-gist-id').value.trim()
      });
    };
    $('sync-github-token')?.addEventListener('input', () => { saveSyncInputs(); syncStatusUI(); });
    $('sync-gist-id')?.addEventListener('input', () => { saveSyncInputs(); syncStatusUI(); });
    $('sync-github-token')?.addEventListener('change', () => { saveSyncInputs(); syncStatusUI(); });
    $('sync-gist-id')?.addEventListener('change', () => { saveSyncInputs(); syncStatusUI(); });
    window.addEventListener('pagehide', () => {
      if (!$('modal-settings').classList.contains('hidden')) saveSyncInputs();
    });
    $('sync-auto-toggle')?.addEventListener('change', (e) => {
      St.setSyncConfig({ auto: e.target.checked });
      toast(e.target.checked ? 'Auto-sync cloud attivato' : 'Auto-sync cloud disattivato');
    });

    $('btn-sync-cloud-push')?.addEventListener('click', async () => {
      saveSyncInputs();
      try {
        toast('Invio dati al cloud…');
        await St.cloudSyncPush();
        syncStatusUI();
        toast('Dati salvati sul cloud!');
      } catch (err) {
        toast(err.message || 'Errore invio cloud');
      }
    });
    $('btn-sync-cloud-pull')?.addEventListener('click', async () => {
      saveSyncInputs();
      try {
        toast('Scaricamento dati dal cloud…');
        await St.cloudSyncPull();
        refreshAllViewsAfterSync();
        syncStatusUI();
        toast('Dati e Continua a riprodurre aggiornati!');
      } catch (err) {
        toast(err.message || 'Errore download cloud');
      }
    });
    $('btn-sync-cloud-now')?.addEventListener('click', async () => {
      saveSyncInputs();
      try {
        toast('Sincronizzazione cloud in corso…');
        await St.cloudSyncNow();
        refreshAllViewsAfterSync();
        syncStatusUI();
        toast('Sincronizzazione completata!');
      } catch (err) {
        toast(err.message || 'Errore sincronizzazione');
      }
    });

    // Near-real-time sync between devices via the shared Gist.
    let autoSyncTimer = null;
    let syncInFlight = false;
    let syncPending = false;
    const runRealtimeSync = async () => {
      const cfg = St.getSyncConfig();
      if (!cfg.auto || !cfg.token || document.hidden) return;
      if (syncInFlight) { syncPending = true; return; }
      syncInFlight = true;
      try {
        const snapshot = () => {
          try {
            const data = JSON.parse(St.exportAll());
            delete data.exportedAt;
            delete data.sync;
            delete data.apiKey;
            return JSON.stringify(data);
          } catch { return ''; }
        };
        const before = snapshot();
        await St.cloudSyncNow();
        const changed = snapshot() !== before;
        const busy = document.querySelector('.modal-overlay:not(.hidden), #sf-continue-time-modal')
          || window.SFPlayer?.externalActive;
        // Re-render only when remote data really changed and the user is not
        // interacting: polling must never rebuild Continua a riprodurre.
        if (changed && !busy) refreshAllViewsAfterSync();
        syncStatusUI();
      } catch {} finally {
        syncInFlight = false;
        if (syncPending) { syncPending = false; setTimeout(runRealtimeSync, 300); }
      }
    };
    St.setOnChange(() => {
      const cfg = St.getSyncConfig();
      if (!cfg.auto || !cfg.token) return;
      clearTimeout(autoSyncTimer);
      autoSyncTimer = setTimeout(runRealtimeSync, 800);
    });
    setInterval(runRealtimeSync, 120000); // sync check every 2 minutes
    window.addEventListener('focus', runRealtimeSync);
    window.addEventListener('online', runRealtimeSync);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) runRealtimeSync();
    });
    setTimeout(runRealtimeSync, 1200);

    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('modal-person').classList.contains('hidden')) closePerson();
      else if (!$('modal-detail').classList.contains('hidden')) closeDetail();
      else if ($('modal-recommend') && !$('modal-recommend').classList.contains('hidden')) closeRecommend();
      else if (!$('modal-settings').classList.contains('hidden')) closeSettings();
    });
  }


  // v33 onboarding, hash routing, focus trap
  document.addEventListener('DOMContentLoaded',()=>{try{
    if(!localStorage.getItem('sf_onboarding_done') && Object.keys(JSON.parse(localStorage.getItem('sf_tracker_v1')||'{}').ratings||{}).length<5){
      const b=document.createElement('div');b.className='onboarding-banner';b.innerHTML='<strong>Benvenuto in StreamFlix</strong><span>Segna 5 titoli che ami: i consigli diventeranno davvero per te.</span><button type="button">Ho capito</button>';
      b.querySelector('button').onclick=()=>{localStorage.setItem('sf_onboarding_done','1');b.remove();};document.body.appendChild(b);
    }
    document.addEventListener('keydown',e=>{
      if(e.key==='Tab'){const m=document.querySelector('.modal-overlay:not(.hidden)');if(!m)return;const f=[...m.querySelectorAll('button,a,input,select,textarea,[tabindex]')].filter(x=>!x.disabled&&x.offsetParent);if(!f.length)return;const first=f[0],last=f[f.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
    });
    window.addEventListener('hashchange',()=>{const s=location.hash.replace('#','');const btn=document.querySelector(`[data-section="${s}"]`);if(btn)btn.click();});
  }catch{}});
  document.addEventListener('DOMContentLoaded', init);
})(window);
