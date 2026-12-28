(function (global) {
  'use strict';

  const FAVORITES_KEY = 'sf_live_favorites_v1';
  const LAST_CHANNEL_KEY = 'sf_live_last_channel_v1';
  const RAI = 'https://www.raiplay.it/dirette/';
  const MEDIASET = 'https://mediasetinfinity.mediaset.it/diretta';
  const LA7 = 'https://www.la7play.it/';
  const PLUTO = 'https://pluto.tv/it/live-tv/';

  const CHANNELS = [
    { id:'rai1', number:1, name:'Rai 1', category:'Nazionali', platform:'RaiPlay', url:RAI+'rai1', color:'#005baa', mark:'Rai 1' },
    { id:'rai2', number:2, name:'Rai 2', category:'Nazionali', platform:'RaiPlay', url:RAI+'rai2', color:'#c8102e', mark:'Rai 2' },
    { id:'rai3', number:3, name:'Rai 3', category:'Nazionali', platform:'RaiPlay', url:RAI+'rai3', color:'#009444', mark:'Rai 3' },
    { id:'rete4', number:4, name:'Rete 4', category:'Nazionali', platform:'Mediaset Infinity', url:MEDIASET, color:'#e87722', mark:'4' },
    { id:'canale5', number:5, name:'Canale 5', category:'Nazionali', platform:'Mediaset Infinity', url:MEDIASET, color:'#0067b9', mark:'5' },
    { id:'italia1', number:6, name:'Italia 1', category:'Nazionali', platform:'Mediaset Infinity', url:MEDIASET, color:'#00a19a', mark:'i1' },
    { id:'la7', number:7, name:'La7', category:'Nazionali', platform:'La7Play', url:LA7, color:'#be1423', mark:'La7' },
    { id:'20mediaset', number:20, name:'20 Mediaset', category:'Film & Serie', platform:'Mediaset Infinity', url:MEDIASET, color:'#222', mark:'20' },
    { id:'rai4', number:21, name:'Rai 4', category:'Film & Serie', platform:'RaiPlay', url:RAI+'rai4', color:'#6c2bd9', mark:'Rai 4' },
    { id:'iris', number:22, name:'Iris', category:'Film & Serie', platform:'Mediaset Infinity', url:MEDIASET, color:'#7b1e3b', mark:'Iris' },
    { id:'rai5', number:23, name:'Rai 5', category:'Documentari', platform:'RaiPlay', url:RAI+'rai5', color:'#007a87', mark:'Rai 5' },
    { id:'raimovie', number:24, name:'Rai Movie', category:'Film & Serie', platform:'RaiPlay', url:RAI+'raimovie', color:'#8e44ad', mark:'Movie' },
    { id:'raipremium', number:25, name:'Rai Premium', category:'Film & Serie', platform:'RaiPlay', url:RAI+'raipremium', color:'#b03a5b', mark:'Premium' },
    { id:'twentyseven', number:27, name:'27 Twentyseven', category:'Film & Serie', platform:'Mediaset Infinity', url:MEDIASET, color:'#444', mark:'27' },
    { id:'la7cinema', number:29, name:'La7 Cinema', category:'Film & Serie', platform:'La7Play', url:LA7, color:'#96203a', mark:'La7 C' },
    { id:'la5', number:30, name:'La5', category:'Intrattenimento', platform:'Mediaset Infinity', url:MEDIASET, color:'#d6336c', mark:'La5' },
    { id:'cine34', number:34, name:'Cine34', category:'Film & Serie', platform:'Mediaset Infinity', url:MEDIASET, color:'#d2691e', mark:'34' },
    { id:'focus', number:35, name:'Focus', category:'Documentari', platform:'Mediaset Infinity', url:MEDIASET, color:'#287233', mark:'Focus' },
    { id:'topcrime', number:39, name:'Top Crime', category:'Film & Serie', platform:'Mediaset Infinity', url:MEDIASET, color:'#20242c', mark:'Crime' },
    { id:'boing', number:40, name:'Boing', category:'Bambini & Ragazzi', platform:'Mediaset Infinity', url:MEDIASET, color:'#ff7a00', mark:'Boing' },
    { id:'cartoonito', number:41, name:'Cartoonito', category:'Bambini & Ragazzi', platform:'Mediaset Infinity', url:MEDIASET, color:'#00a6d6', mark:'Cartoonito' },
    { id:'raigulp', number:42, name:'Rai Gulp', category:'Bambini & Ragazzi', platform:'RaiPlay', url:RAI+'raigulp', color:'#f28c00', mark:'Gulp' },
    { id:'raiyoyo', number:43, name:'Rai Yoyo', category:'Bambini & Ragazzi', platform:'RaiPlay', url:RAI+'raiyoyo', color:'#7ac74f', mark:'Yoyo' },
    { id:'rainews24', number:48, name:'Rai News 24', category:'News & Notizie', platform:'RaiPlay', url:RAI+'rainews24', color:'#008080', mark:'News24' },
    { id:'italia2', number:49, name:'Italia 2', category:'Intrattenimento', platform:'Mediaset Infinity', url:MEDIASET, color:'#31572c', mark:'i2' },
    { id:'tgcom24', number:51, name:'Tgcom24', category:'News & Notizie', platform:'Mediaset Infinity', url:MEDIASET, color:'#174a7c', mark:'TG24' },
    { id:'raistoria', number:54, name:'Rai Storia', category:'Documentari', platform:'RaiPlay', url:RAI+'raistoria', color:'#8a6d3b', mark:'Storia' },
    { id:'mediasetextra', number:55, name:'Mediaset Extra', category:'Intrattenimento', platform:'Mediaset Infinity', url:MEDIASET, color:'#5b5bd6', mark:'Extra' },
    { id:'raisport', number:58, name:'Rai Sport', category:'Sport', platform:'RaiPlay', url:RAI+'raisport', color:'#00703c', mark:'Sport' },
    { id:'raiscuola', number:146, name:'Rai Scuola', category:'Documentari', platform:'RaiPlay', url:RAI+'raiscuola', color:'#38618c', mark:'Scuola' },
    { id:'rairadio2', number:202, name:'Rai Radio 2', category:'Musica & Radio', platform:'RaiPlay', url:RAI+'rairadio2', color:'#d90429', mark:'Radio2' },
    { id:'plutotv', number:'—', name:'Pluto TV', category:'Pluto TV', platform:'Pluto TV', url:PLUTO, color:'#5a2d91', mark:'Pluto' }
  ];

  const state = { query:'', category:'Tutte', quick:'all', initialized:false, playerChannelId:'', returnFocusId:'', previousBodyOverflow:'' };
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>\"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalize = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

  function favorites() {
    try { const v = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]'); return new Set(Array.isArray(v) ? v : []); }
    catch { return new Set(); }
  }
  function saveFavorites(set) { try { localStorage.setItem(FAVORITES_KEY, JSON.stringify([...set])); } catch {} }
  function lastChannel() { try { return localStorage.getItem(LAST_CHANNEL_KEY) || ''; } catch { return ''; } }
  function categories() { return ['Tutte', ...new Set(CHANNELS.map((c) => c.category))]; }
  function filtered() {
    const favs = favorites();
    const q = normalize(state.query);
    return CHANNELS.filter((ch) => {
      if (state.category !== 'Tutte' && ch.category !== state.category) return false;
      if (state.quick === 'favorites' && !favs.has(ch.id)) return false;
      // Tutti i canali elencati sono accessi live ufficiali: "In onda ora" non esclude nessuno.
      if (q) {
        const numeric = /^\d+$/.test(q);
        const matches = numeric
          ? String(ch.number) === q || normalize(ch.name).includes(q)
          : normalize(`${ch.number} ${ch.name} ${ch.category} ${ch.platform}`).includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }
  function fmt(ms) { return new Date(ms).toLocaleTimeString('it-IT', { hour:'2-digit', minute:'2-digit' }); }

  function renderControls() {
    const cats = categories();
    const select = $('live-category-select');
    if (select) {
      select.innerHTML = cats.map((cat) => {
        const n = cat === 'Tutte' ? CHANNELS.length : CHANNELS.filter((c) => c.category === cat).length;
        return `<option value="${esc(cat)}">${esc(cat)} (${n})</option>`;
      }).join('');
      select.value = state.category;
    }
    const chips = $('live-categories');
    if (chips) {
      chips.innerHTML = cats.map((cat) =>
        `<button type="button" class="live-cat-chip${cat === state.category ? ' active' : ''}" data-live-category="${esc(cat)}">${esc(cat)}</button>`
      ).join('');
    }
    document.querySelectorAll('[data-live-quick]').forEach((b) => b.classList.toggle('active', b.dataset.liveQuick === state.quick));
  }

  function render() {
    const grid = $('live-epg-grid');
    if (!grid) return;
    renderControls();
    const list = filtered();
    const favs = favorites();
    const last = lastChannel();
    const count = $('live-channel-count');
    if (count) count.textContent = `${list.length} ${list.length === 1 ? 'canale' : 'canali'}`;

    const now = Date.now();
    const windowStart = Math.floor((now - 30 * 60 * 1000) / (30 * 60 * 1000)) * (30 * 60 * 1000);
    const windowEnd = windowStart + 4 * 60 * 60 * 1000;
    const nowPct = Math.max(0, Math.min(100, ((now - windowStart) / (windowEnd - windowStart)) * 100));
    const slots = Array.from({ length:8 }, (_, i) => windowStart + i * 30 * 60 * 1000);

    let html = `<div class="live-epg-head"><div class="live-epg-corner">Canali (${list.length})</div><div class="live-epg-slots">` +
      slots.map((t) => `<span>${fmt(t)}</span>`).join('') +
      `<span class="live-now-badge" style="left:${nowPct}%">ORA</span></div></div>`;

    if (!list.length) {
      html += `<div class="live-empty"><strong>Nessun canale trovato</strong><span>Prova a cambiare ricerca, categoria o filtro Preferiti.</span></div>`;
    } else {
      html += list.map((ch) => {
        const fav = favs.has(ch.id);
        return `<div class="live-epg-row${last === ch.id ? ' is-last' : ''}" data-live-row="${esc(ch.id)}">
          <div class="live-channel-cell">
            <span class="live-channel-number">${esc(ch.number)}</span>
            <span class="live-channel-mark" style="background:${esc(ch.color)}">${esc(ch.mark)}</span>
            <button type="button" class="live-channel-link" data-live-open="${esc(ch.id)}" aria-haspopup="dialog" aria-label="Guarda ${esc(ch.name)} dentro StreamFlix">
              <strong>${esc(ch.name)}</strong><small>${esc(ch.category)} · ${esc(ch.platform)}${last === ch.id ? ' · Ultimo aperto' : ''}</small>
            </button>
            <button type="button" class="live-fav${fav ? ' active' : ''}" data-live-fav="${esc(ch.id)}" aria-pressed="${fav}" title="${fav ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti'}" aria-label="${fav ? 'Rimuovi' : 'Aggiungi'} ${esc(ch.name)} ${fav ? 'dai' : 'ai'} preferiti">${fav ? '★' : '☆'}</button>
          </div>
          <div class="live-track">
            <button type="button" class="live-program on-air" data-live-open="${esc(ch.id)}" aria-haspopup="dialog" aria-label="Guarda ${esc(ch.name)} dentro StreamFlix" title="Guarda ${esc(ch.name)} qui su ${esc(ch.platform)}">
              <strong>▶ Guarda qui · Diretta ufficiale</strong>
              <small>${esc(ch.platform)} · senza uscire da StreamFlix</small>
            </button>
            <span class="live-now-line" style="left:${nowPct}%" aria-hidden="true"></span>
          </div>
        </div>`;
      }).join('');
    }
    grid.innerHTML = html;
  }


  function openPlayer(channelId, trigger) {
    const ch = CHANNELS.find((item) => item.id === channelId);
    const modal = $('live-player-modal');
    const frame = $('live-player-frame');
    if (!ch || !modal || !frame) return false;

    state.playerChannelId = ch.id;
    state.returnFocusId = ch.id;
    try { localStorage.setItem(LAST_CHANNEL_KEY, ch.id); } catch {}

    const title = $('live-player-title');
    const platform = $('live-player-platform');
    const mark = $('live-player-mark');
    const external = $('live-player-external');
    const loading = $('live-player-loading');
    if (title) title.textContent = ch.name;
    if (platform) platform.textContent = `${ch.category} · ${ch.platform} · Diretta ufficiale`;
    if (mark) { mark.textContent = ch.mark; mark.style.background = ch.color; }
    if (external) {
      external.href = ch.url;
      external.setAttribute('aria-label', `Apri ${ch.name} fuori da StreamFlix su ${ch.platform}`);
    }
    if (loading) loading.hidden = false;

    frame.title = `Diretta ufficiale ${ch.name} su ${ch.platform}`;
    frame.src = ch.url;

    if (modal.hidden) {
      state.previousBodyOverflow = document.body.style.overflow || '';
      document.body.style.overflow = 'hidden';
      document.body.classList.add('live-player-open');
    }
    modal.hidden = false;
    render();
    $('live-player-close')?.focus({ preventScroll:true });
    return true;
  }

  function closePlayer() {
    const modal = $('live-player-modal');
    const frame = $('live-player-frame');
    if (!modal || modal.hidden) return false;

    // Rimuovere src ferma audio/video e scarica la pagina ufficiale.
    if (frame) frame.removeAttribute('src');
    modal.hidden = true;
    document.body.classList.remove('live-player-open');
    document.body.style.overflow = state.previousBodyOverflow || '';
    state.previousBodyOverflow = '';

    const returnId = state.returnFocusId;
    state.playerChannelId = '';
    state.returnFocusId = '';
    if (returnId) {
      document.querySelector(`[data-live-open="${CSS.escape(returnId)}"]`)?.focus({ preventScroll:true });
    }
    return true;
  }

  function init() {
    if (state.initialized) return;
    state.initialized = true;
    $('live-search-input')?.addEventListener('input', (e) => { state.query = e.target.value; render(); });
    $('live-category-select')?.addEventListener('change', (e) => { state.category = e.target.value; render(); });
    $('live-categories')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-live-category]'); if (!btn) return;
      state.category = btn.dataset.liveCategory; render();
      btn.scrollIntoView({ behavior:'smooth', inline:'center', block:'nearest' });
    });
    $('live-quick-filters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-live-quick]'); if (!btn) return;
      state.quick = btn.dataset.liveQuick; render();
    });
    $('live-cats-prev')?.addEventListener('click', () => $('live-categories')?.scrollBy({ left:-320, behavior:'smooth' }));
    $('live-cats-next')?.addEventListener('click', () => $('live-categories')?.scrollBy({ left:320, behavior:'smooth' }));
    $('live-epg-grid')?.addEventListener('click', (e) => {
      const favBtn = e.target.closest('[data-live-fav]');
      if (favBtn) {
        const favs = favorites();
        if (favs.has(favBtn.dataset.liveFav)) favs.delete(favBtn.dataset.liveFav); else favs.add(favBtn.dataset.liveFav);
        saveFavorites(favs); render(); return;
      }
      const open = e.target.closest('[data-live-open]');
      if (open) openPlayer(open.dataset.liveOpen, open);
    });
    $('live-player-close')?.addEventListener('click', closePlayer);
    $('live-player-modal')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget || e.target.closest('[data-live-player-close]')) closePlayer();
    });
    $('live-player-frame')?.addEventListener('load', () => {
      const loading = $('live-player-loading');
      if (loading && !$('live-player-modal')?.hidden) loading.hidden = true;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('live-player-modal')?.hidden) {
        e.preventDefault();
        closePlayer();
      }
    });
    setInterval(() => { if ($('view-livetv')?.classList.contains('active')) render(); }, 60 * 1000);
  }

  global.SFLiveTv = { channels: CHANNELS, init, render, openPlayer, closePlayer, _state: state, _filtered: filtered };
})(window);
