(function (global) {
  'use strict';

  const AUTO_SERVERS = ['vixsrc', 'vidlink', 'vidsrc_to', 'vidsrc_me', 'twoembed', 'superembed'];
  const SERVER_LABELS = {
    auto: 'Automatica',
    vixsrc: 'VixSrc (ITA)',
    vidlink: 'VidLink Pro',
    vidsrc_me: 'VidSrc.me',
    vidsrc_to: 'VidSrc.to',
    twoembed: '2Embed',
    superembed: 'MultiEmbed'
  };

  function formatClock(totalSeconds) {
    const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  }

  function parseClock(text) {
    const clean = String(text || '').trim();
    if (!clean) return NaN;
    if (/^\d+$/.test(clean)) return Number(clean) * 60;
    const parts = clean.split(':').map((p) => Number(p.trim()));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return NaN;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return NaN;
  }

  function formatRuntime(mins) {
    const m = Number(mins) || 0;
    if (!m) return '';
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
  }

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    if (typeof global.sfToast === 'function') global.sfToast(msg);
  }

  const SERVER_PREF_KEY = 'sf_tracker_server_pref';
  const ACTIVE_SESSION_KEY = 'sf_active_session_v1';

  class TrackerPlayer {
    constructor() {
      this.overlay = $('player-overlay');
      this.iframe = $('player-iframe');
      this.loader = $('player-loader');
      this.loaderText = $('player-loader-text');
      this.btnNextSource = $('player-btn-next-source');
      this.btnLoaderExternal = $('player-btn-loader-external');
      this.btnExternal = $('player-btn-external');
      this.infoExternal = $('player-info-external');

      this.titleEl = $('player-title');
      this.subtitleEl = $('player-subtitle');
      this.ratingPill = $('player-rating-pill');
      this.serverSelect = $('player-server-select');

      this.btnBack = $('player-btn-back');
      this.btnFullscreen = $('player-btn-fullscreen');
      this.epNav = $('player-ep-nav');
      this.btnPrevEp = $('player-btn-prev-ep');
      this.btnNextEp = $('player-btn-next-ep');

      this.btnTime = $('player-btn-time');
      this.timeLabel = $('player-time-label');
      this.btnList = $('player-btn-list');
      this.btnSeen = $('player-btn-seen');
      this.btnInfo = $('player-btn-info');
      this.btnReload = $('player-btn-reload');

      this.infoDrawer = $('player-info-drawer');
      this.infoTitle = $('player-info-title');
      this.infoMeta = $('player-info-meta');
      this.infoOverview = $('player-info-overview');
      this.infoClose = $('player-info-close');
      this.infoTryNext = $('player-info-try-next-src');

      this.timePopover = $('player-time-popover');
      this.timeInput = $('player-time-input');
      this.timeApply = $('player-time-apply');
      this.timeClose = $('player-time-close');

      this.resumeToast = $('player-resume-toast');
      this.resumeText = $('player-resume-text');
      this.btnRestart = $('player-btn-restart');

      this.currentMedia = null;
      this.currentDetails = null;
      this.currentServer = localStorage.getItem(SERVER_PREF_KEY) || 'vixsrc';
      this.autoIndex = 0;
      this.targetResumeTime = 0;
      this.lastTracked = { currentTime: 0, duration: 0 };
      this.lastRealMessageAt = 0;
      this.lastStreamUrl = '';
      this.externalActive = false;
      this.externalPaused = false;
      this.sessionStartedAt = 0;
      this.sessionBaseTime = 0;
      this.lastReturnPromptAt = 0;
      this.timeTimer = null;
      this.loaderHintTimer = null;
      this.resumeHideTimer = null;
      this.detailsToken = 0;
      this.onCloseCallback = null;

      this.initListeners();
      this.restoreExternalSession();
    }

    saveActiveSession() {
      try {
        if (!this.externalActive || !this.currentMedia) {
          localStorage.removeItem(ACTIVE_SESSION_KEY);
          return;
        }
        localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify({
          media: this.currentMedia,
          duration: this.lastTracked.duration || 0,
          currentTime: this.lastTracked.currentTime || 0,
          baseTime: this.sessionBaseTime || 0,
          startedAt: this.sessionStartedAt || Date.now(),
          paused: Boolean(this.externalPaused),
          url: this.lastStreamUrl || ''
        }));
      } catch {}
    }

    restoreExternalSession() {
      try {
        const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
        if (!raw) return;
        const s = JSON.parse(raw);
        if (!s || !s.media || !s.media.id) return;
        // Ignore stale sessions older than 8 hours
        if (s.startedAt && Date.now() - Number(s.startedAt) > 8 * 60 * 60 * 1000) {
          localStorage.removeItem(ACTIVE_SESSION_KEY);
          return;
        }
        this.currentMedia = s.media;
        this.lastStreamUrl = s.url || this.buildServerUrl('vixsrc', s.media, s.currentTime || 0);
        this.externalActive = true;
        this.externalPaused = Boolean(s.paused);
        this.sessionBaseTime = Math.max(0, Number(s.baseTime) || Number(s.currentTime) || 0);
        this.sessionStartedAt = Number(s.startedAt) || Date.now();
        this.lastTracked = {
          currentTime: Math.max(0, Number(s.currentTime) || 0),
          duration: Math.max(0, Number(s.duration) || 0)
        };
        if (!this.externalPaused) {
          this.syncElapsedClock(false);
          this.startTracking();
        }
        this.fetchDetails(this.currentMedia);
        setTimeout(() => this.notifyExternalBar(), 80);
      } catch {}
    }

    notifyExternalBar() {
      if (typeof global.sfUpdateMiniBar === 'function') {
        global.sfUpdateMiniBar(this.externalActive ? this.getExternalState() : null);
      }
    }

    getExternalState() {
      if (!this.externalActive || !this.currentMedia) return null;
      return {
        media: this.currentMedia,
        currentTime: Math.max(0, Math.floor(Number(this.lastTracked.currentTime) || 0)),
        duration: Math.max(0, Math.floor(Number(this.lastTracked.duration) || 0)),
        paused: Boolean(this.externalPaused),
        url: this.lastStreamUrl || ''
      };
    }

    toggleExternalPause() {
      if (!this.externalActive || !this.currentMedia) return;
      if (this.externalPaused) {
        this.externalPaused = false;
        this.sessionBaseTime = Math.max(0, Number(this.lastTracked.currentTime) || 0);
        this.sessionStartedAt = Date.now();
        this.startTracking();
        showToast('Timer ripreso');
      } else {
        this.syncElapsedClock(false);
        this.externalPaused = true;
        clearInterval(this.timeTimer);
        this.timeTimer = null;
        this.persistProgress();
        showToast(`In pausa a ${formatClock(this.lastTracked.currentTime)}`);
      }
      this.saveActiveSession();
      this.notifyExternalBar();
      this.onCloseCallback?.();
    }

    markExternalFinished() {
      if (!this.currentMedia) return;
      const m = this.currentDetails || this.currentMedia;
      global.SFStorage.toggleWatched(m, this.currentMedia.type);
      if (!global.SFStorage.isWatched(this.currentMedia.id, this.currentMedia.type)) {
        global.SFStorage.toggleWatched(m, this.currentMedia.type);
      }
      global.SFStorage.removeContinueEntry(this.currentMedia.id, this.currentMedia.type);
      this.externalActive = false;
      this.externalPaused = false;
      this.stopTracking();
      this.saveActiveSession();
      this.notifyExternalBar();
      showToast(`${this.currentMedia.title} segnato come visto!`);
      this.onCloseCallback?.();
    }

    initListeners() {
      if (!this.overlay) return;

      this.btnBack?.addEventListener('click', () => this.close());
      this.serverSelect?.addEventListener('change', (e) => {
        this.currentServer = e.target.value;
        this.autoIndex = 0;
        localStorage.setItem(SERVER_PREF_KEY, this.currentServer);
        if (this.currentMedia) {
          this.targetResumeTime = this.lastTracked.currentTime || this.targetResumeTime;
          this.resolveAndPlay(this.currentMedia, this.currentServer);
        }
      });

      this.btnFullscreen?.addEventListener('click', () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else this.overlay?.requestFullscreen?.().catch(() => {});
      });

      this.btnPrevEp?.addEventListener('click', () => this.playPrevEpisode());
      this.btnNextEp?.addEventListener('click', () => this.playNextEpisode());
      this.btnNextSource?.addEventListener('click', () => this.switchToNextServer());
      this.infoTryNext?.addEventListener('click', () => this.switchToNextServer());
      const openExternal = () => this.openCurrentInNewTab();
      this.btnExternal?.addEventListener('click', openExternal);
      this.btnLoaderExternal?.addEventListener('click', openExternal);
      this.infoExternal?.addEventListener('click', openExternal);

      this.btnReload?.addEventListener('click', () => {
        if (!this.currentMedia) return;
        this.targetResumeTime = this.lastTracked.currentTime || this.targetResumeTime;
        if (this.currentServer === 'auto') this.switchToNextServer();
        else {
          this.resolveAndPlay(this.currentMedia, this.currentServer);
          showToast('Stream ricaricato');
        }
      });

      this.btnList?.addEventListener('click', () => {
        if (!this.currentMedia) return;
        const m = this.currentDetails || this.currentMedia;
        const added = global.SFStorage.toggleWatchlist(m, this.currentMedia.type);
        this.updateQuickButtons();
        showToast(added ? 'Aggiunto a Da vedere' : 'Rimosso da Da vedere');
        this.onCloseCallback?.();
      });

      this.btnSeen?.addEventListener('click', () => {
        if (!this.currentMedia) return;
        const m = this.currentDetails || this.currentMedia;
        const now = global.SFStorage.toggleWatched(m, this.currentMedia.type);
        if (now) global.SFStorage.removeContinueEntry(this.currentMedia.id, this.currentMedia.type);
        this.updateQuickButtons();
        showToast(now ? 'Segnato come visto!' : 'Rimosso da Già visti');
        this.onCloseCallback?.();
      });

      this.btnInfo?.addEventListener('click', () => {
        const opening = this.infoDrawer?.classList.contains('hidden');
        this.timePopover?.classList.add('hidden');
        this.infoDrawer?.classList.toggle('hidden');
        this.btnInfo.classList.toggle('active', Boolean(opening));
      });
      this.infoClose?.addEventListener('click', () => {
        this.infoDrawer?.classList.add('hidden');
        this.btnInfo?.classList.remove('active');
      });

      this.btnTime?.addEventListener('click', () => {
        const opening = this.timePopover?.classList.contains('hidden');
        this.infoDrawer?.classList.add('hidden');
        this.btnInfo?.classList.remove('active');
        this.timePopover?.classList.toggle('hidden');
        if (opening && this.timeInput) {
          this.timeInput.value = formatClock(this.lastTracked.currentTime || this.targetResumeTime);
          // No autofocus: keyboard opens only on user tap.
          this.timeInput.select();
        }
      });
      this.timeClose?.addEventListener('click', () => this.timePopover?.classList.add('hidden'));
      this.timePopover?.querySelectorAll('[data-seek-delta]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const delta = Number(btn.dataset.seekDelta) || 0;
          this.applyManualTime(Math.max(0, Math.floor((this.lastTracked.currentTime || this.targetResumeTime || 0) + delta)));
        });
      });
      this.timeApply?.addEventListener('click', () => {
        const sec = parseClock(this.timeInput?.value);
        if (!Number.isFinite(sec) || sec < 0) {
          showToast('Formato non valido (usa mm:ss o hh:mm:ss)');
          return;
        }
        this.applyManualTime(sec);
      });
      this.timeInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.timeApply?.click();
        }
      });

      this.btnRestart?.addEventListener('click', () => {
        this.hideResumeToast();
        this.applyManualTime(0);
      });

      global.addEventListener('message', (event) => {
        if (!this.currentMedia) return;
        if (!this.isOpen() && !this.externalActive) return;
        let data = event?.data;
        if (!data) return;
        if (typeof data === 'string') {
          try { data = JSON.parse(data); } catch { return; }
        }
        if (!data || typeof data !== 'object') return;
        if (data.type === 'MEDIA_DATA' && data.data) {
          const itemData = data.data[String(this.currentMedia.id)];
          const prog = itemData?.progress;
          if (prog && Number(prog.watched) >= 0) {
            this.lastRealMessageAt = Date.now();
            this.sessionBaseTime = Number(prog.watched) || 0;
            this.sessionStartedAt = Date.now();
            this.lastTracked = {
              currentTime: this.sessionBaseTime,
              duration: Number(prog.duration) || this.lastTracked.duration || 0
            };
            this.updateTimeBadge();
            this.persistProgress();
            this.onCloseCallback?.();
          }
        } else if (data.type === 'PLAYER_EVENT' && data.data && Number.isFinite(Number(data.data.currentTime))) {
          this.lastRealMessageAt = Date.now();
          this.sessionBaseTime = Math.max(0, Number(data.data.currentTime) || 0);
          this.sessionStartedAt = Date.now();
          this.lastTracked = {
            currentTime: this.sessionBaseTime,
            duration: Number(data.data.duration) || this.lastTracked.duration || 0
          };
          this.updateTimeBadge();
          this.persistProgress();
          this.onCloseCallback?.();
        }
      });

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && (this.isOpen() || this.externalActive) && this.currentMedia) {
          if (this.externalActive && !this.externalPaused) {
            this.syncElapsedClock(false);
            const elapsedSinceStart = Math.floor((Date.now() - this.sessionStartedAt) / 1000);
            if (elapsedSinceStart >= 60 && Date.now() - this.lastReturnPromptAt > 45000 && typeof global.sfShowReturnPrompt === 'function') {
              this.lastReturnPromptAt = Date.now();
              global.sfShowReturnPrompt(this.getExternalState());
            }
          } else {
            this.syncElapsedClock(false);
          }
          this.notifyExternalBar();
        }
      });

      global.addEventListener('keydown', (e) => {
        if (!this.isOpen()) return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          if (this.infoDrawer && !this.infoDrawer.classList.contains('hidden')) {
            this.infoDrawer.classList.add('hidden');
            this.btnInfo?.classList.remove('active');
            return;
          }
          if (this.timePopover && !this.timePopover.classList.contains('hidden')) {
            this.timePopover.classList.add('hidden');
            return;
          }
          this.close();
        } else if (e.key === 'f' || e.key === 'F') {
          e.preventDefault();
          this.btnFullscreen?.click();
        } else if (e.key === 'i' || e.key === 'I') {
          e.preventDefault();
          this.btnInfo?.click();
        }
      });
    }

    isOpen() {
      return Boolean(this.overlay && !this.overlay.classList.contains('hidden'));
    }

    updateTimeBadge() {
      if (this.timeLabel) this.timeLabel.textContent = formatClock(this.lastTracked.currentTime || this.targetResumeTime || 0);
    }

    applyManualTime(sec) {
      if (!this.currentMedia) return;
      const safe = Math.max(0, Math.floor(sec));
      this.targetResumeTime = safe;
      this.lastTracked.currentTime = safe;
      this.updateTimeBadge();
      this.persistProgress();
      this.timePopover?.classList.add('hidden');
      this.resolveAndPlay(this.currentMedia, this.currentServer);
      showToast(`Minuto impostato su ${formatClock(safe)}`);
    }

    updateQuickButtons() {
      if (!this.currentMedia) return;
      const inList = global.SFStorage.isInWatchlist(this.currentMedia.id, this.currentMedia.type);
      const isSeen = global.SFStorage.isWatched(this.currentMedia.id, this.currentMedia.type);
      if (this.btnList) {
        this.btnList.textContent = inList ? '✓' : '+';
        this.btnList.title = inList ? 'Rimuovi da Da vedere' : 'Aggiungi a Da vedere';
        this.btnList.classList.toggle('active', inList);
      }
      if (this.btnSeen) {
        this.btnSeen.title = isSeen ? 'Rimuovi da Già visti' : 'Segna come visto';
        this.btnSeen.classList.toggle('active-seen', isSeen);
      }
    }

    updateSubtitleMeta() {
      const m = this.currentMedia;
      if (!m || !this.subtitleEl) return;
      const d = this.currentDetails;
      const parts = [];
      if (m.type === 'tv') {
        parts.push(`S${m.season || 1}:E${m.episode || 1}${m.episodeTitle ? ' · ' + m.episodeTitle : ''}`);
      } else {
        parts.push('Film');
      }
      const year = String(d?.release_date || d?.first_air_date || m.release_date || '').slice(0, 4);
      if (year) parts.push(year);
      if (m.type === 'movie' && Number(d?.runtime) > 0) parts.push(formatRuntime(d.runtime));
      const genres = Array.isArray(d?.genres)
        ? d.genres.slice(0, 2).map((g) => g.name).filter(Boolean)
        : [];
      if (genres.length) parts.push(genres.join(', '));
      this.subtitleEl.textContent = parts.join(' · ');

      const vote = Number(d?.vote_average || m.vote_average || 0);
      if (this.ratingPill) {
        if (vote > 0) {
          this.ratingPill.textContent = `★ ${vote.toFixed(1)}`;
          this.ratingPill.classList.remove('hidden');
        } else {
          this.ratingPill.classList.add('hidden');
        }
      }

      if (this.infoTitle) this.infoTitle.textContent = m.title || 'Informazioni';
      if (this.infoMeta) this.infoMeta.textContent = parts.concat(vote > 0 ? [`★ ${vote.toFixed(1)}`] : []).join(' · ');
      if (this.infoOverview) {
        this.infoOverview.textContent = String(d?.overview || m.overview || '').trim() || 'Trama non disponibile.';
      }
    }

    showResumeToast(sec) {
      if (!this.resumeToast || !this.resumeText) return;
      this.resumeText.textContent = `Ripreso da ${formatClock(sec)}`;
      this.resumeToast.classList.remove('hidden');
      clearTimeout(this.resumeHideTimer);
      this.resumeHideTimer = setTimeout(() => this.hideResumeToast(), 7000);
    }

    hideResumeToast() {
      this.resumeToast?.classList.add('hidden');
    }

    buildServerUrl(server, media, resumeSec) {
      const id = media.id;
      const isTv = media.type === 'tv';
      const s = media.season || 1;
      const e = media.episode || 1;
      const sec = Math.floor(Number(resumeSec) || 0);
      if (server === 'vixsrc') {
        const t = sec > 10 ? `&startAt=${sec}` : '';
        return isTv ? `https://vixsrc.to/tv/${id}/${s}/${e}?lang=it${t}` : `https://vixsrc.to/movie/${id}?lang=it${t}`;
      }
      if (server === 'vidlink') {
        const t = sec > 10 ? `&startAt=${sec}&start=${sec}` : '';
        return isTv
          ? `https://vidlink.pro/tv/${id}/${s}/${e}?autoplay=true&player=jw&lang=it&ds_lang=it${t}`
          : `https://vidlink.pro/movie/${id}?autoplay=true&player=jw&lang=it&ds_lang=it${t}`;
      }
      if (server === 'vidsrc_me') {
        return isTv
          ? `https://vidsrc.me/embed/tv?tmdb=${id}&season=${s}&episode=${e}&ds_lang=it`
          : `https://vidsrc.me/embed/movie?tmdb=${id}&ds_lang=it`;
      }
      if (server === 'vidsrc_to') {
        return isTv
          ? `https://vidsrc.to/embed/tv/${id}/${s}/${e}?ds_lang=it`
          : `https://vidsrc.to/embed/movie/${id}?ds_lang=it`;
      }
      if (server === 'twoembed') {
        return isTv
          ? `https://www.2embed.cc/embedtv/${id}&s=${s}&e=${e}&lang=it`
          : `https://www.2embed.cc/embed/${id}?lang=it`;
      }
      return isTv
        ? `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}&lang=it`
        : `https://multiembed.mov/?video_id=${id}&tmdb=1&lang=it`;
    }

    openCurrentInNewTab() {
      if (!this.lastStreamUrl) return;
      global.open(this.lastStreamUrl, '_blank', 'noopener,noreferrer');
      showToast('Aperto in una nuova scheda');
    }

    showLoader(text, allowNext = false) {
      if (this.loaderText) this.loaderText.textContent = text;
      this.btnNextSource?.classList.add('hidden');
      this.btnLoaderExternal?.classList.add('hidden');
      this.loader?.classList.remove('hidden');
      clearTimeout(this.loaderHintTimer);
      if (allowNext) {
        this.loaderHintTimer = setTimeout(() => {
          if (this.loader && !this.loader.classList.contains('hidden')) {
            this.btnNextSource?.classList.remove('hidden');
            this.btnLoaderExternal?.classList.remove('hidden');
          }
        }, 2800);
      }
    }

    hideLoader() {
      clearTimeout(this.loaderHintTimer);
      this.btnNextSource?.classList.add('hidden');
      this.btnLoaderExternal?.classList.add('hidden');
      this.loader?.classList.add('hidden');
    }

    resolveAndPlay(media, requestedServer) {
      const isAuto = requestedServer === 'auto';
      const server = isAuto ? AUTO_SERVERS[this.autoIndex % AUTO_SERVERS.length] : requestedServer;
      const label = isAuto ? `Auto → ${SERVER_LABELS[server] || server}` : (SERVER_LABELS[server] || server);
      this.showLoader(`Caricamento stream (${label})...`, true);
      let url = this.buildServerUrl(server, media, this.targetResumeTime);
      if (this.targetResumeTime > 10 && !url.includes('#t=') && !url.includes('startAt=') && !url.includes('&start=')) {
        url += `#t=${Math.floor(this.targetResumeTime)}`;
      }
      this.lastStreamUrl = url;
      const shouldAutoOpenTab = server === 'vixsrc';
      if (shouldAutoOpenTab) {
        this.persistProgress();
        global.open(url, '_blank', 'noopener,noreferrer');
        showToast(`${media.title}: aperto su VixSrc (ITA)`);
        this.close();
        return;
      }
      if (this.iframe) {
        this.iframe.setAttribute('referrerpolicy', 'origin');
        this.iframe.setAttribute('allowfullscreen', '');
        this.iframe.setAttribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture');
        this.iframe.src = url;
        this.iframe.onload = () => this.hideLoader();
        this.iframe.onerror = () => {
          if (isAuto) this.switchToNextServer();
          else this.hideLoader();
        };
      }
      setTimeout(() => this.hideLoader(), 5500);
    }

    switchToNextServer() {
      if (!this.currentMedia) return;
      if (this.currentServer === 'auto') {
        this.autoIndex = (this.autoIndex + 1) % AUTO_SERVERS.length;
        showToast(`Auto: provo ${SERVER_LABELS[AUTO_SERVERS[this.autoIndex]]}`);
        this.targetResumeTime = this.lastTracked.currentTime || this.targetResumeTime;
        this.resolveAndPlay(this.currentMedia, 'auto');
      } else {
        const idx = AUTO_SERVERS.indexOf(this.currentServer);
        const next = AUTO_SERVERS[(idx + 1) % AUTO_SERVERS.length];
        this.currentServer = next;
        if (this.serverSelect) this.serverSelect.value = next;
        showToast(`Fonte cambiata in ${SERVER_LABELS[next]}`);
        this.targetResumeTime = this.lastTracked.currentTime || this.targetResumeTime;
        this.resolveAndPlay(this.currentMedia, next);
      }
    }

    persistProgress() {
      if (!this.currentMedia || !global.SFStorage) return;
      const m = this.currentMedia;
      const dur = Number(this.lastTracked.duration) || Number(this.currentDetails?.runtime || 0) * 60 || 0;
      const ct = Math.max(0, Number(this.lastTracked.currentTime) || 0);
      const pct = dur > 0 ? Math.min(100, Math.round((ct / dur) * 100)) : (ct > 10 ? 15 : 5);
      global.SFStorage.saveContinueEntry({
        id: m.id,
        type: m.type,
        title: m.title,
        poster_path: m.poster_path || '',
        backdrop_path: m.backdrop_path || '',
        release_date: m.release_date || this.currentDetails?.release_date || this.currentDetails?.first_air_date || '',
        vote_average: m.vote_average || this.currentDetails?.vote_average || 0,
        genre_ids: m.genre_ids || [],
        season: m.season || 1,
        episode: m.episode || 1,
        episodeTitle: m.episodeTitle || '',
        currentTime: ct,
        duration: dur,
        progress: pct
      });
    }

    syncElapsedClock(triggerUi = true) {
      if (!this.currentMedia || !this.sessionStartedAt || this.externalPaused) return;
      if (Date.now() - this.lastRealMessageAt <= 12000) return;
      const elapsedSec = Math.max(0, Math.floor((Date.now() - this.sessionStartedAt) / 1000));
      const maxDur = this.lastTracked.duration || Number(this.currentDetails?.runtime || 0) * 60 || 0;
      const next = this.sessionBaseTime + elapsedSec;
      this.lastTracked.currentTime = maxDur > 0 ? Math.min(maxDur, next) : next;
      if (maxDur > 0) this.lastTracked.duration = maxDur;
      this.updateTimeBadge();
      this.persistProgress();
      this.saveActiveSession();
      // Auto-move movies to "Già visti" when >= 92% watched
      if (this.currentMedia.type === 'movie' && maxDur > 300 && this.lastTracked.currentTime / maxDur >= 0.92) {
        this.markExternalFinished();
        return;
      }
      this.notifyExternalBar();
      if (triggerUi) this.onCloseCallback?.();
    }

    startTracking() {
      this.stopTracking();
      this.sessionBaseTime = Math.max(0, Number(this.lastTracked.currentTime) || 0);
      this.sessionStartedAt = Date.now();
      this.saveActiveSession();
      this.timeTimer = setInterval(() => {
        if ((!this.isOpen() && !this.externalActive) || !this.currentMedia || this.externalPaused) return;
        this.syncElapsedClock(true);
      }, 15000); // save progress every 15s, not continuously
    }

    stopTracking() {
      clearInterval(this.timeTimer);
      clearTimeout(this.loaderHintTimer);
      this.timeTimer = null;
      this.sessionStartedAt = 0;
    }

    stopExternalSession() {
      if (!this.externalActive) return;
      if (!this.externalPaused) this.syncElapsedClock(false);
      this.externalActive = false;
      this.externalPaused = false;
      this.stopTracking();
      this.saveActiveSession();
      this.notifyExternalBar();
      this.onCloseCallback?.();
    }

    async fetchDetails(media) {
      if (!global.SFTmdb?.getDetails) return;
      const token = ++this.detailsToken;
      try {
        const d = await global.SFTmdb.getDetails(media.type, media.id);
        if (token !== this.detailsToken || (!this.isOpen() && !this.externalActive)) return;
        this.currentDetails = d;
        if (media.type === 'movie' && Number(d?.runtime) > 0 && !this.lastTracked.duration) {
          this.lastTracked.duration = Number(d.runtime) * 60;
          this.persistProgress();
          this.onCloseCallback?.();
        }
        this.updateSubtitleMeta();
      } catch {}
    }

    async play(item, options = {}) {
      if (!this.overlay || !item) return;
      this.stopTracking();
      this.hideResumeToast();
      this.infoDrawer?.classList.add('hidden');
      this.timePopover?.classList.add('hidden');
      this.btnInfo?.classList.remove('active');

      const type = options.type || item.type || (item.media_type === 'tv' || (item.first_air_date && !item.release_date) ? 'tv' : 'movie');
      const id = Number(item.id || item.tmdbId);
      const saved = global.SFStorage.getContinueWatching().find((x) => Number(x.id) === id && x.type === type);

      const season = Number(options.season || (type === 'tv' && saved ? saved.season : 1)) || 1;
      const episode = Number(options.episode || (type === 'tv' && saved ? saved.episode : 1)) || 1;
      const sameEp = type !== 'tv' || (saved && Number(saved.season) === season && Number(saved.episode) === episode);
      const startTime = Number(options.currentTime) > 0
        ? Number(options.currentTime)
        : (sameEp && saved ? Number(saved.currentTime) || 0 : 0);
      const duration = Number(options.duration) || (sameEp && saved ? Number(saved.duration) || 0 : 0);

      this.currentMedia = {
        id,
        type,
        title: item.title || item.name || 'StreamFlix',
        poster_path: item.poster_path || item.poster || '',
        backdrop_path: item.backdrop_path || item.backdrop || '',
        release_date: item.release_date || item.first_air_date || '',
        vote_average: Number(item.vote_average) || 0,
        genre_ids: Array.isArray(item.genre_ids) ? item.genre_ids : [],
        overview: item.overview || '',
        season,
        episode,
        episodeTitle: options.episodeTitle || (sameEp && saved ? saved.episodeTitle : '') || ''
      };
      this.currentDetails = null;
      this.autoIndex = 0;
      this.lastRealMessageAt = 0;
      this.targetResumeTime = startTime;
      this.lastTracked = { currentTime: startTime, duration };

      if (this.serverSelect) this.serverSelect.value = this.currentServer;
      if (this.titleEl) this.titleEl.textContent = this.currentMedia.title;
      this.epNav?.classList.toggle('hidden', type !== 'tv');
      if (this.btnPrevEp) this.btnPrevEp.disabled = type === 'tv' && season <= 1 && episode <= 1;

      this.updateSubtitleMeta();
      this.updateQuickButtons();
      this.updateTimeBadge();

      // If VixSrc is chosen (default or via Auto index 0), open directly in a new tab
      // without showing the black player overlay, while still running startTracking() fallback
      // (+10s every 10s) and postMessage listeners so "Continua a riprodurre" keeps updating.
      const effectiveServer = this.currentServer === 'auto'
        ? AUTO_SERVERS[this.autoIndex % AUTO_SERVERS.length]
        : this.currentServer;
      if (effectiveServer === 'vixsrc') {
        let directUrl = this.buildServerUrl('vixsrc', this.currentMedia, this.targetResumeTime);
        if (this.targetResumeTime > 10 && !directUrl.includes('startAt=')) {
          directUrl += (directUrl.includes('?') ? '&' : '?') + `startAt=${Math.floor(this.targetResumeTime)}`;
        }
        this.lastStreamUrl = directUrl;
        this.externalActive = true;
        this.externalPaused = false;
        this.lastReturnPromptAt = Date.now();
        this.persistProgress();
        this.fetchDetails(this.currentMedia);
        this.startTracking();
        this.notifyExternalBar();
        this.overlay.classList.add('hidden');
        document.body.classList.remove('player-open');
        global.open(directUrl, '_blank', 'noopener,noreferrer');
        showToast(`${this.currentMedia.title}: aperto su VixSrc (ITA)`);
        this.onCloseCallback?.();
        return;
      }

      this.externalActive = false;
      this.overlay.classList.remove('hidden');
      document.body.classList.add('player-open');

      if (startTime > 10) this.showResumeToast(startTime);
      this.persistProgress();
      this.fetchDetails(this.currentMedia);
      this.resolveAndPlay(this.currentMedia, this.currentServer);
      this.startTracking();
    }

    async playPrevEpisode() {
      if (!this.currentMedia || this.currentMedia.type !== 'tv') return;
      const curS = this.currentMedia.season;
      const curE = this.currentMedia.episode;
      if (curS <= 1 && curE <= 1) return;
      let target = { season: curS, episode: curE - 1, episodeTitle: '' };
      try {
        if (curE > 1) {
          const sd = await global.SFTmdb.getSeason(this.currentMedia.id, curS);
          const ep = (sd?.episodes || []).find((x) => x.episode_number === curE - 1);
          if (ep) target = { season: curS, episode: ep.episode_number, episodeTitle: ep.name || '' };
        } else {
          const sd = await global.SFTmdb.getSeason(this.currentMedia.id, curS - 1);
          const eps = sd?.episodes || [];
          const last = eps[eps.length - 1];
          target = last
            ? { season: curS - 1, episode: last.episode_number, episodeTitle: last.name || '' }
            : { season: curS - 1, episode: 1, episodeTitle: '' };
        }
      } catch {}
      this.play(this.currentMedia, Object.assign({ type: 'tv', currentTime: 0 }, target));
    }

    async playNextEpisode() {
      if (!this.currentMedia || this.currentMedia.type !== 'tv') return;
      const curS = this.currentMedia.season;
      const curE = this.currentMedia.episode;
      let target = { season: curS, episode: curE + 1, episodeTitle: '' };
      try {
        const sd = await global.SFTmdb.getSeason(this.currentMedia.id, curS);
        const ep = (sd?.episodes || []).find((x) => x.episode_number === curE + 1);
        if (ep) {
          target = { season: curS, episode: ep.episode_number, episodeTitle: ep.name || '' };
        } else {
          const d = this.currentDetails || await global.SFTmdb.getDetails('tv', this.currentMedia.id);
          if (curS < (d?.number_of_seasons || 1)) {
            const ns = await global.SFTmdb.getSeason(this.currentMedia.id, curS + 1);
            const first = ns?.episodes?.[0];
            if (first) target = { season: curS + 1, episode: first.episode_number, episodeTitle: first.name || '' };
          }
        }
      } catch {}
      this.play(this.currentMedia, Object.assign({ type: 'tv', currentTime: 0 }, target));
    }

    close() {
      this.externalActive = false;
      this.persistProgress();
      this.stopTracking();
      this.hideResumeToast();
      this.infoDrawer?.classList.add('hidden');
      this.timePopover?.classList.add('hidden');
      this.btnInfo?.classList.remove('active');
      if (this.iframe) this.iframe.src = 'about:blank';
      this.overlay?.classList.add('hidden');
      document.body.classList.remove('player-open');
      this.currentMedia = null;
      this.currentDetails = null;
      this.onCloseCallback?.();
    }
  }

  global.SFPlayer = new TrackerPlayer();
})(window);
