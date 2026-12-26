(function (global) {
  'use strict';

  const STORAGE_KEY = 'sf_tracker_v1';
  const SYNC_STORAGE_KEY = 'sf_sync_config_v1';
  const SYNC_BASE_KEY = 'sf_sync_base_v1';

  const defaultState = () => ({
    apiKey: '',
    watched: {},          // key: "movie_123" -> { id, type, title, poster_path, backdrop_path, release_date, vote_average, genre_ids, watchedAt }
    watchlist: {},        // key: "movie_123" -> { id, type, title, poster_path, backdrop_path, release_date, vote_average, genre_ids, addedAt }
    continueWatching: {}, // key: "movie_123" -> { id, type, title, poster_path, backdrop_path, season, episode, episodeTitle, currentTime, duration, progress, updatedAt }
    ratings: {},          // key: "movie_123" -> 1..10
    feedback: {}, notInterested: {},
    notes: {},            // key: "movie_123" -> string
    followed: {},         // id: "123" -> { id, name, profile_path, role, followedAt }
    syncMeta: { ratings: {}, feedback: {}, notes: {}, deleted: {} },
    sync: {
      token: '',
      gistId: '',
      auto: false,
      lastAt: 0
    }
  });

  let state = load();
  let onChangeHandler = null;
  let suppressNotify = false;

  function load() {
    const base = defaultState();
    let parsed = {};
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) parsed = JSON.parse(raw) || {};
    } catch { parsed = {}; }
    if (!parsed || typeof parsed !== 'object') parsed = {};
    let dedicatedSync = {};
    try {
      const syncRaw = localStorage.getItem(SYNC_STORAGE_KEY);
      if (syncRaw) dedicatedSync = JSON.parse(syncRaw) || {};
    } catch { dedicatedSync = {}; }
    if (!dedicatedSync || typeof dedicatedSync !== 'object') dedicatedSync = {};
    return Object.assign(base, parsed, {
      continueWatching: parsed.continueWatching && typeof parsed.continueWatching === 'object' ? parsed.continueWatching : {}, notInterested: parsed.notInterested && typeof parsed.notInterested === 'object' ? parsed.notInterested : {},
      syncMeta: parsed.syncMeta && typeof parsed.syncMeta === 'object' ? Object.assign({ ratings: {}, feedback: {}, notes: {}, deleted: {} }, parsed.syncMeta) : { ratings: {}, feedback: {}, notes: {}, deleted: {} },
      sync: Object.assign(base.sync,
        parsed.sync && typeof parsed.sync === 'object' ? parsed.sync : {},
        dedicatedSync)
    });
  }

  const matchCache = new Map();
  function save(notify = true) {
    matchCache.clear();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(state.sync || {}));
    } catch {}
    if (notify && !suppressNotify && typeof onChangeHandler === 'function') {
      onChangeHandler();
    }
  }

  function meta() {
    if (!state.syncMeta || typeof state.syncMeta !== 'object') state.syncMeta = { ratings: {}, feedback: {}, notes: {}, deleted: {} };
    for (const k of ['ratings','feedback','notes','deleted']) if (!state.syncMeta[k]) state.syncMeta[k] = {};
    return state.syncMeta;
  }
  function touchScalar(kind, key) { meta()[kind][key] = Date.now(); }
  function tombstone(kind, key) { meta().deleted[`${kind}:${key}`] = Date.now(); }
  function clearTombstone(kind, key) { delete meta().deleted[`${kind}:${key}`]; }

  function itemKey(id, type) {
    return `${type === 'tv' ? 'tv' : 'movie'}_${Number(id)}`;
  }

  function compactItem(item, type) {
    const t = type || (item.media_type === 'tv' || item.type === 'tv' || (item.first_air_date && !item.release_date) ? 'tv' : 'movie');
    return {
      id: Number(item.id),
      type: t,
      media_type: t,
      title: item.title || item.name || item.original_title || item.original_name || 'Senza titolo',
      poster_path: item.poster_path || '',
      backdrop_path: item.backdrop_path || '',
      release_date: item.release_date || item.first_air_date || '',
      vote_average: Number(item.vote_average) || 0,
      vote_count: Number(item.vote_count) || 0,
      genre_ids: Array.isArray(item.genre_ids)
        ? item.genre_ids.map(Number).filter(Boolean)
        : Array.isArray(item.genres)
          ? item.genres.map((g) => Number(g.id)).filter(Boolean)
          : []
    };
  }

  function isWatched(id, type) {
    return Boolean(state.watched[itemKey(id, type)]);
  }

  function toggleWatched(item, type) {
    const c = compactItem(item, type);
    const k = itemKey(c.id, c.type);
    if (state.watched[k]) {
      delete state.watched[k];
      tombstone('watched', k);
      save();
      return false;
    }
    clearTombstone('watched', k);
    state.watched[k] = Object.assign(c, { watchedAt: Date.now() });
    // Automatically remove from "Da vedere" when marked as watched
    if (state.watchlist[k]) { delete state.watchlist[k]; tombstone('watchlist', k); }
    if (state.continueWatching[k]) { delete state.continueWatching[k]; tombstone('continueWatching', k); }
    save();
    return true;
  }

  function getWatched() {
    return Object.values(state.watched);
  }

  function getContinueWatching() {
    return Object.values(state.continueWatching || {}).sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  }

  function saveContinueEntry(entry) {
    if (!entry || (!entry.id && !entry.tmdbId)) return;
    const id = Number(entry.tmdbId || entry.id);
    const t = entry.type === 'tv' ? 'tv' : 'movie';
    const k = itemKey(id, t);
    const prev = state.continueWatching[k] || {};
    clearTombstone('continueWatching', k);
    state.continueWatching[k] = Object.assign(prev, compactItem(Object.assign({}, entry, { id, type: t }), t), {
      season: Number(entry.season) || prev.season || 1,
      episode: Number(entry.episode) || prev.episode || 1,
      episodeTitle: entry.episodeTitle || prev.episodeTitle || '',
      watchedEpisodes: Array.isArray(entry.watchedEpisodes) ? entry.watchedEpisodes : (prev.watchedEpisodes || []),
      currentTime: Math.max(0, Number(entry.currentTime) || 0),
      duration: Math.max(0, Number(entry.duration) || Number(prev.duration) || 0),
      progress: Math.min(100, Math.max(0, Number(entry.progress) || 0)),
      updatedAt: Number(entry.updatedAt) || Date.now()
    });
    if (state.watchlist[k]) { delete state.watchlist[k]; tombstone('watchlist', k); }
    if (state.watched[k]) { delete state.watched[k]; tombstone('watched', k); }
    save();
  }

  function removeContinueEntry(id, type) {
    const k = itemKey(id, type);
    if (state.continueWatching && state.continueWatching[k]) {
      delete state.continueWatching[k];
      tombstone('continueWatching', k);
      save();
      return true;
    }
    return false;
  }

  function isInWatchlist(id, type) {
    return Boolean(state.watchlist[itemKey(id, type)]);
  }

  function toggleWatchlist(item, type) {
    const c = compactItem(item, type);
    const k = itemKey(c.id, c.type);
    if (state.watchlist[k]) {
      delete state.watchlist[k];
      tombstone('watchlist', k);
      save();
      return false;
    }
    if (state.watched[k] || state.continueWatching[k]) return false;
    clearTombstone('watchlist', k);
    state.watchlist[k] = Object.assign(c, { addedAt: Date.now() });
    save();
    return true;
  }

  function getWatchlist() {
    return Object.values(state.watchlist);
  }


  const tokens=v=>new Set(String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(x=>x.length>3));
  function setNotInterested(item,type,reason='title'){const c=compactItem(item,type);const k=itemKey(c.id,c.type);if(!state.notInterested)state.notInterested={};clearTombstone('notInterested',k);state.notInterested[k]=Object.assign(c,{overview:String(item.overview||'').slice(0,600),original_language:item.original_language||'',collectionId:item.belongs_to_collection?.id||item.collectionId||null,reason,updatedAt:Date.now(),expiresAt:reason==='moment'?Date.now()+30*86400000:0});state.feedback[k]='dislike';touchScalar('feedback',k);save();return state.notInterested[k];}
  function removeNotInterested(id,type){const k=itemKey(id,type);if(state.notInterested?.[k]){delete state.notInterested[k];tombstone('notInterested',k);}if(state.feedback[k]==='dislike'){delete state.feedback[k];tombstone('feedback',k);}save();}
  function getNotInterested(){return Object.values(state.notInterested||{}).filter(x=>!x.expiresAt||x.expiresAt>Date.now());}
  function isNotInterested(id,type){const x=state.notInterested?.[itemKey(id,type)];return Boolean(x&&(!x.expiresAt||x.expiresAt>Date.now()));}
  function notInterestedPenalty(item){const type=item.media_type||item.type||(item.first_air_date?'tv':'movie');if(isNotInterested(item.id,type)||getFeedback(item.id,type)==='dislike')return 100;let total=0;const gs=new Set((item.genre_ids||item.genres?.map(g=>g.id)||[]).map(unifyGenre));const ts=tokens(item.overview);for(const x of getNotInterested()){if(x.reason==='moment')continue;if(item.belongs_to_collection?.id&&Number(item.belongs_to_collection.id)===Number(x.collectionId))return 90;const xg=new Set((x.genre_ids||[]).map(unifyGenre));const inter=[...gs].filter(g=>xg.has(g)).length;const jac=inter/Math.max(1,new Set([...gs,...xg]).size);const xt=tokens(x.overview);const ti=[...ts].filter(t=>xt.has(t)).length;const tov=ti/Math.max(1,Math.min(ts.size,xt.size));let pen=jac*38+tov*28+(item.original_language&&item.original_language===x.original_language?4:0);if(x.reason==='genre')pen*=1.5;if(x.reason==='similar')pen*=1.25;total+=pen;}return Math.min(75,total);}
  function getRating(id, type) {
    const v = Number(state.ratings[itemKey(id, type)]);
    return v >= 1 && v <= 10 ? v : 0;
  }

  function setRating(item, type, score) {
    const c = compactItem(item, type);
    const k = itemKey(c.id, c.type);
    const s = Number(score);
    touchScalar('ratings', k);
    if (!s || s < 1) {
      delete state.ratings[k];
      tombstone('ratings', k);
    } else {
      clearTombstone('ratings', k);
      state.ratings[k] = Math.min(10, Math.round(s));
      // Rating a title also marks it as watched if not already
      if (!state.watched[k]) {
        state.watched[k] = Object.assign(c, { watchedAt: Date.now() });
        if (state.watchlist[k]) { delete state.watchlist[k]; tombstone('watchlist', k); }
      }
    }
    save();
    return state.ratings[k] || 0;
  }

  function getFeedback(id, type) {
    return state.feedback[itemKey(id, type)] || null;
  }

  function setFeedback(item, type, value) {
    const c = compactItem(item, type);
    const k = itemKey(c.id, c.type);
    touchScalar('feedback', k);
    if (!value) { delete state.feedback[k]; tombstone('feedback', k); }
    else { clearTombstone('feedback', k); state.feedback[k] = value; }
    save();
    return state.feedback[k] || null;
  }

  function getNote(id, type) {
    return state.notes[itemKey(id, type)] || '';
  }

  function setNote(id, type, text) {
    const k = itemKey(id, type);
    const trimmed = String(text || '').trim();
    touchScalar('notes', k);
    if (!trimmed) { delete state.notes[k]; tombstone('notes', k); }
    else { clearTombstone('notes', k); state.notes[k] = trimmed; }
    save();
  }

  function isFollowed(personId) {
    return Boolean(state.followed[String(personId)]);
  }

  function toggleFollow(person) {
    const id = String(person.id);
    if (state.followed[id]) {
      delete state.followed[id];
      tombstone('followed', id);
      save();
      return false;
    }
    clearTombstone('followed', id);
    state.followed[id] = {
      id: Number(person.id),
      name: person.name || 'Sconosciuto',
      profile_path: person.profile_path || '',
      role: person.known_for_department || person.role || '',
      followedAt: Date.now()
    };
    save();
    return true;
  }

  function getFollowed() {
    return Object.values(state.followed).sort((a, b) => (b.followedAt || 0) - (a.followedAt || 0));
  }

  function getApiKey() {
    return String(state.apiKey || '').trim();
  }

  function setApiKey(key) {
    state.apiKey = String(key || '').trim();
    save();
  }

  function exportAll() {
    const clean = JSON.parse(JSON.stringify(state));
    delete clean.apiKey;
    if (clean.sync) { delete clean.sync.token; delete clean.sync.gistId; }
    return JSON.stringify(Object.assign({ exportedAt: new Date().toISOString() }, clean), null, 2);
  }

  function importAll(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') throw new Error('File non valido');
    state = Object.assign(defaultState(), {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : state.apiKey,
      watched: parsed.watched && typeof parsed.watched === 'object' ? parsed.watched : {},
      watchlist: parsed.watchlist && typeof parsed.watchlist === 'object' ? parsed.watchlist : {},
      continueWatching: parsed.continueWatching && typeof parsed.continueWatching === 'object' ? parsed.continueWatching : {}, notInterested: parsed.notInterested && typeof parsed.notInterested === 'object' ? parsed.notInterested : {},
      syncMeta: parsed.syncMeta && typeof parsed.syncMeta === 'object' ? Object.assign({ ratings: {}, feedback: {}, notes: {}, deleted: {} }, parsed.syncMeta) : { ratings: {}, feedback: {}, notes: {}, deleted: {} },
      ratings: parsed.ratings && typeof parsed.ratings === 'object' ? parsed.ratings : {},
      feedback: parsed.feedback && typeof parsed.feedback === 'object' ? parsed.feedback : {},
      notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
      followed: parsed.followed && typeof parsed.followed === 'object' ? parsed.followed : {}, notInterested: parsed.notInterested && typeof parsed.notInterested === 'object' ? parsed.notInterested : {},
      syncMeta: parsed.syncMeta && typeof parsed.syncMeta === 'object' ? parsed.syncMeta : { ratings: {}, feedback: {}, notes: {}, deleted: {} },
      sync: Object.assign(defaultState().sync, state.sync)
    });
    save();
  }

  // ==================== CLOUD SYNC (GitHub Gist - compatible with StreamFlix Desktop) ====================
  function getSyncConfig() {
    return Object.assign({ token: '', gistId: '', auto: false, lastAt: 0 }, state.sync || {});
  }

  function setSyncConfig(patch) {
    state.sync = Object.assign(getSyncConfig(), patch || {});
    save(false);
  }

  function setOnChange(fn) {
    onChangeHandler = typeof fn === 'function' ? fn : null;
  }

  const SYNC_COLLECTIONS = ['watched','watchlist','continueWatching','ratings','feedback','notes','followed','notInterested'];
  function trackerSnapshot() {
    const out = {};
    for (const k of SYNC_COLLECTIONS) out[k] = JSON.parse(JSON.stringify(state[k] || {}));
    out.syncMeta = JSON.parse(JSON.stringify(meta()));
    return out;
  }
  function loadSyncBase() {
    try { return JSON.parse(localStorage.getItem(SYNC_BASE_KEY) || 'null'); } catch { return null; }
  }
  function saveSyncBase(snapshot) {
    try { localStorage.setItem(SYNC_BASE_KEY, JSON.stringify(snapshot || trackerSnapshot())); } catch {}
  }
  const stableValue = (v) => Array.isArray(v) ? `[${v.map(stableValue).join(',')}]`
    : v && typeof v === 'object'
      ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableValue(v[k])}`).join(',')}}`
      : JSON.stringify(v);
  function itemTimestamp(kind, key, value, snapshot) {
    if (value && typeof value === 'object') {
      return Number(value.updatedAt || value.watchedAt || value.addedAt || value.followedAt) || 0;
    }
    return Number(snapshot?.syncMeta?.[kind]?.[key]) || 0;
  }
  // Definitive three-way merge: base = last state both sides agreed on.
  // local unchanged -> take remote; remote unchanged -> keep local;
  // both changed -> newer timestamp / tombstone wins. Never blind-overwrite.
  function threeWayMerge(remoteTracker) {
    const base = loadSyncBase();
    if (!base || !remoteTracker) return false;
    const local = trackerSnapshot();
    for (const kind of SYNC_COLLECTIONS) {
      const keys = new Set([
        ...Object.keys(base[kind] || {}),
        ...Object.keys(local[kind] || {}),
        ...Object.keys(remoteTracker[kind] || {})
      ]);
      const out = {};
      for (const key of keys) {
        const b = base[kind]?.[key];
        const l = local[kind]?.[key];
        const rem = remoteTracker[kind]?.[key];
        const localChanged = stableValue(l) !== stableValue(b);
        const remoteChanged = stableValue(rem) !== stableValue(b);
        let winner;
        if (!localChanged) winner = rem;
        else if (!remoteChanged) winner = l;
        else if (stableValue(l) === stableValue(rem)) winner = l;
        else {
          const lt = Math.max(itemTimestamp(kind, key, l, local), Number(local.syncMeta?.deleted?.[`${kind}:${key}`]) || 0);
          const rt = Math.max(itemTimestamp(kind, key, rem, remoteTracker), Number(remoteTracker.syncMeta?.deleted?.[`${kind}:${key}`]) || 0);
          winner = rt > lt ? rem : l;
        }
        if (winner !== undefined) out[key] = JSON.parse(JSON.stringify(winner));
      }
      state[kind] = out;
    }
    // merge meta by max timestamp
    const mergedMeta = { ratings: {}, feedback: {}, notes: {}, deleted: {} };
    for (const kind of Object.keys(mergedMeta)) {
      const keys = new Set([
        ...Object.keys(local.syncMeta?.[kind] || {}),
        ...Object.keys(remoteTracker.syncMeta?.[kind] || {})
      ]);
      for (const k of keys) {
        mergedMeta[kind][k] = Math.max(
          Number(local.syncMeta?.[kind]?.[k]) || 0,
          Number(remoteTracker.syncMeta?.[kind]?.[k]) || 0
        );
      }
    }
    state.syncMeta = mergedMeta;
    suppressNotify = true;
    try { save(false); } finally { suppressNotify = false; }
    return true;
  }

  function mergeTimestampedMap(target, source, tsField) {
    const out = Object.assign({}, target || {});
    for (const [k, item] of Object.entries(source || {})) {
      if (!item || typeof item !== 'object') continue;
      const prev = out[k];
      if (!prev || (Number(item[tsField]) || 0) > (Number(prev[tsField]) || 0)) {
        out[k] = Object.assign({}, prev || {}, item);
      }
    }
    return out;
  }

  function mergeFromRemotePayload(parsed) {
    if (!parsed || typeof parsed !== 'object') throw new Error('Contenuto sync non valido.');

    // 1. Merge Tracker native state (if present)
    const tr = parsed.trackerState && typeof parsed.trackerState === 'object' ? parsed.trackerState : null;
    if (tr && threeWayMerge(tr)) { /* three-way merge applied */ }
    else if (tr) {
      state.watched = mergeTimestampedMap(state.watched, tr.watched, 'watchedAt');
      state.watchlist = mergeTimestampedMap(state.watchlist, tr.watchlist, 'addedAt');
      state.continueWatching = mergeTimestampedMap(state.continueWatching, tr.continueWatching, 'updatedAt');
      state.followed = mergeTimestampedMap(state.followed, tr.followed, 'followedAt'); state.notInterested = mergeTimestampedMap(state.notInterested, tr.notInterested, 'updatedAt');
      const remoteMeta = tr.syncMeta && typeof tr.syncMeta === 'object' ? tr.syncMeta : {};
      for (const [kind, map] of [['ratings', tr.ratings], ['feedback', tr.feedback], ['notes', tr.notes]]) {
        for (const [k, v] of Object.entries(map || {})) {
          const remoteTs = Number(remoteMeta[kind]?.[k]) || 0;
          const localTs = Number(meta()[kind][k]) || 0;
          if (remoteTs > localTs) {
            state[kind][k] = v;
            meta()[kind][k] = remoteTs;
            clearTombstone(kind, k);
          }
        }
        for (const [k, ts] of Object.entries(meta()[kind])) {
          if (!(k in (map || {})) && (Number(remoteMeta[kind]?.[k]) || 0) > (Number(ts) || 0)) {
            delete state[kind][k];
            meta()[kind][k] = Number(remoteMeta[kind][k]);
          }
        }
      }
      for (const [compound, ts] of Object.entries(remoteMeta.deleted || {})) {
        const localTs = Number(meta().deleted[compound]) || 0;
        if ((Number(ts) || 0) > localTs) meta().deleted[compound] = Number(ts);
      }
      for (const [compound, ts] of Object.entries(meta().deleted)) {
        const sep = compound.indexOf(':');
        const kind = compound.slice(0, sep);
        const key = compound.slice(sep + 1);
        const map = state[kind];
        if (!map || !map[key]) continue;
        const itemTs = Number(map[key].watchedAt || map[key].addedAt || map[key].updatedAt || map[key].followedAt || meta()[kind]?.[key]) || 0;
        if ((Number(ts) || 0) >= itemTs) delete map[key];
      }
    }

    // 2. Also merge StreamFlix Desktop/Browser profilesState (so PC .exe and Tracker stay 100% synced!)
    const prof = !tr && parsed.profilesState && Array.isArray(parsed.profilesState.profiles)
      ? (parsed.profilesState.profiles.find((p) => p.id === parsed.profilesState.activeProfileId) || parsed.profilesState.profiles[0])
      : null;

    if (prof) {
      for (const f of prof.finished || []) {
        if (!f || !f.id) continue;
        const c = compactItem(f, f.type);
        const k = itemKey(c.id, c.type);
        const prev = state.watched[k];
        if (!prev || (Number(f.finishedAt) || 0) > (Number(prev.watchedAt) || 0)) {
          state.watched[k] = Object.assign(prev || {}, c, { watchedAt: Number(f.finishedAt) || Date.now() });
        }
      }
      for (const m of prof.myList || []) {
        if (!m || !m.id) continue;
        const c = compactItem(m, m.type);
        const k = itemKey(c.id, c.type);
        const prev = state.watchlist[k];
        if (!prev || (Number(m.addedAt) || 0) > (Number(prev.addedAt) || 0)) {
          state.watchlist[k] = Object.assign(prev || {}, c, { addedAt: Number(m.addedAt) || Date.now() });
        }
      }
      for (const h of prof.history || []) {
        if (!h || (!h.tmdbId && !h.id)) continue;
        const id = Number(h.tmdbId || h.id);
        const c = compactItem(Object.assign({}, h, {
          id,
          poster_path: h.poster_path || h.poster || '',
          backdrop_path: h.backdrop_path || h.backdrop || ''
        }), h.type);
        const k = itemKey(c.id, c.type);
        const prev = state.continueWatching[k];
        const ts = Number(h.updatedAt) || 0;
        if (!prev || ts > (Number(prev.updatedAt) || 0)) {
          state.continueWatching[k] = Object.assign(prev || {}, c, {
            season: Number(h.season) || 1,
            episode: Number(h.episode) || 1,
            episodeTitle: h.episodeTitle || '',
            currentTime: Math.max(0, Number(h.currentTime) || 0),
            duration: Math.max(0, Number(h.duration) || 0),
            progress: Math.min(100, Math.max(0, Number(h.progress) || 0)),
            updatedAt: ts || Date.now()
          });
        }
      }
      for (const fb of prof.feedback || []) {
        if (!fb || !fb.id || (fb.sentiment !== 'like' && fb.sentiment !== 'dislike')) continue;
        state.feedback[itemKey(fb.id, fb.type)] = fb.sentiment;
      }
      for (const p of prof.followedPeople || []) {
        if (!p || !p.id) continue;
        const id = String(p.id);
        const prev = state.followed[id];
        if (!prev || (Number(p.followedAt) || 0) > (Number(prev.followedAt) || 0)) {
          state.followed[id] = {
            id: Number(p.id),
            name: p.name || 'Sconosciuto',
            profile_path: p.profile_path || '',
            role: p.role || '',
            followedAt: Number(p.followedAt) || Date.now()
          };
        }
      }
    }

    suppressNotify = true;
    try { save(false); } finally { suppressNotify = false; }
  }

  function buildUpdatedPayload(existingRemote) {
    const base = existingRemote && typeof existingRemote === 'object' ? Object.assign({}, existingRemote) : {};
    base.app = base.app || 'streamflix-tracker';
    base.version = base.version || '1.8.1';
    base.syncedAt = new Date().toISOString();
    base.trackerState = {
      watched: state.watched,
      watchlist: state.watchlist,
      continueWatching: state.continueWatching,
      ratings: state.ratings,
      feedback: state.feedback,
      notes: state.notes,
      followed: state.followed,
      syncMeta: meta()
    };

    // Keep Desktop/Browser profilesState in sync too (non-destructive merge into active profile)
    if (base.profilesState && Array.isArray(base.profilesState.profiles) && base.profilesState.profiles.length > 0) {
      const prof = base.profilesState.profiles.find((p) => p.id === base.profilesState.activeProfileId) || base.profilesState.profiles[0];
      if (prof) {
        const listMerge = (arr, mapItems, keyFn, tsFn) => {
          const m = new Map();
          for (const x of [...(arr || []), ...mapItems]) {
            if (!x) continue;
            const k = keyFn(x);
            const prev = m.get(k);
            if (!prev || (Number(tsFn(x)) || 0) >= (Number(tsFn(prev)) || 0)) m.set(k, Object.assign({}, prev || {}, x));
          }
          return Array.from(m.values()).sort((a, b) => (Number(tsFn(b)) || 0) - (Number(tsFn(a)) || 0));
        };
        prof.finished = listMerge(
          prof.finished,
          getWatched().map((w) => Object.assign({}, w, { finishedAt: w.watchedAt || Date.now() })),
          (x) => `${x.type || 'movie'}_${x.id}`,
          (x) => x.finishedAt || 0
        );
        prof.myList = listMerge(
          prof.myList,
          getWatchlist().map((w) => Object.assign({}, w, { addedAt: w.addedAt || Date.now() })),
          (x) => `${x.type || 'movie'}_${x.id}`,
          (x) => x.addedAt || 0
        );
        prof.history = listMerge(
          prof.history,
          getContinueWatching().map((h) => ({
            id: h.id,
            tmdbId: h.id,
            type: h.type || 'movie',
            title: h.title,
            poster: h.poster_path || '',
            backdrop: h.backdrop_path || '',
            season: h.season || 1,
            episode: h.episode || 1,
            episodeTitle: h.episodeTitle || '',
            genre_ids: h.genre_ids || [],
            vote_average: h.vote_average || 0,
            release_date: h.release_date || '',
            currentTime: h.currentTime || 0,
            duration: h.duration || 0,
            progress: h.progress || 0,
            updatedAt: h.updatedAt || Date.now()
          })),
          (x) => `${x.type || 'movie'}_${x.tmdbId || x.id}`,
          (x) => x.updatedAt || 0
        );
        prof.followedPeople = listMerge(
          prof.followedPeople,
          getFollowed(),
          (x) => String(x.id),
          (x) => x.followedAt || 0
        );
      }
    }
    return base;
  }

  function countPayloadItems(parsed) {
    if (!parsed || typeof parsed !== 'object') return 0;
    let total = 0;
    const profs = parsed.profilesState && Array.isArray(parsed.profilesState.profiles) ? parsed.profilesState.profiles : [];
    for (const p of profs) {
      total += (Array.isArray(p.finished) ? p.finished.length : 0);
      total += (Array.isArray(p.myList) ? p.myList.length : 0);
      total += (Array.isArray(p.history) ? p.history.length : 0);
      total += (Array.isArray(p.feedback) ? p.feedback.length : 0);
      total += (Array.isArray(p.followedPeople) ? p.followedPeople.length : 0);
    }
    const tr = parsed.trackerState && typeof parsed.trackerState === 'object' ? parsed.trackerState : null;
    if (tr) {
      total += Object.keys(tr.watched || {}).length;
      total += Object.keys(tr.watchlist || {}).length;
      total += Object.keys(tr.continueWatching || {}).length;
      total += Object.keys(tr.ratings || {}).length;
      total += Object.keys(tr.followed || {}).length;
    }
    return total;
  }

  async function discoverExistingGist(token) {
    const resp = await fetch('https://api.github.com/gists?per_page=30', {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json'
      }
    });
    if (!resp.ok) {
      throw new Error(resp.status === 401 ? 'Token GitHub non valido o scaduto.' : `Errore GitHub Gist (HTTP ${resp.status}).`);
    }
    const list = await resp.json();
    const candidates = (Array.isArray(list) ? list : []).filter((g) => g && g.files && g.files['streamflix-sync.json']);
    if (!candidates.length) return null;
    let bestId = candidates[0].id;
    let bestScore = -1;
    let bestObj = null;
    for (const c of candidates) {
      try {
        const dResp = await fetch(`https://api.github.com/gists/${encodeURIComponent(c.id)}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json'
          }
        });
        if (!dResp.ok) continue;
        const dData = await dResp.json();
        const content = dData?.files?.['streamflix-sync.json']?.content;
        if (!content) continue;
        const obj = JSON.parse(content);
        const score = Date.parse(c.updated_at || '') || countPayloadItems(obj);
        if (score > bestScore) {
          bestScore = score;
          bestId = c.id;
          bestObj = obj;
        }
      } catch {}
    }
    if (bestId) setSyncConfig({ gistId: bestId });
    return bestObj ? { id: bestId, payload: bestObj } : null;
  }

  async function fetchRemoteGist() {
    let { token, gistId } = getSyncConfig();
    if (!token) throw new Error('Inserisci prima un GitHub Token con permesso gist.');
    if (!gistId) {
      const found = await discoverExistingGist(token);
      if (found) return found.payload;
      throw new Error('Nessun Gist StreamFlix trovato sul tuo account.');
    }
    const resp = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json'
      }
    });
    if (!resp.ok) {
      throw new Error(resp.status === 404 ? 'Gist ID non trovato.' : resp.status === 401 ? 'Token GitHub non valido o scaduto.' : `Errore GitHub Gist (HTTP ${resp.status}).`);
    }
    const data = await resp.json();
    const file = data?.files?.['streamflix-sync.json'];
    if (!file?.content) throw new Error('File streamflix-sync.json assente nel Gist.');
    return JSON.parse(file.content);
  }

  async function cloudSyncPull() {
    const remote = await fetchRemoteGist();
    mergeFromRemotePayload(remote);
    saveSyncBase(remote.trackerState || trackerSnapshot());
    setSyncConfig({ lastAt: Date.now() });
    return { gistId: getSyncConfig().gistId, lastAt: state.sync.lastAt };
  }

  async function cloudSyncPush(existingRemote = null) {
    let { token, gistId } = getSyncConfig();
    if (!token) throw new Error('Inserisci prima un GitHub Token con permesso gist.');
    let remoteObj = existingRemote;
    if (!remoteObj && !gistId) {
      try {
        const found = await discoverExistingGist(token);
        if (found) {
          gistId = found.id;
          remoteObj = found.payload;
        }
      } catch {}
    } else if (!remoteObj && gistId) { remoteObj = await fetchRemoteGist(); mergeFromRemotePayload(remoteObj); }
    const payload = buildUpdatedPayload(remoteObj);
    const stable = (v) => Array.isArray(v) ? `[${v.map(stable).join(',')}]`
      : v && typeof v === 'object'
        ? `{${Object.keys(v).filter((k) => k !== 'syncedAt').sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
        : JSON.stringify(v);
    if (remoteObj && gistId && stable(payload) === stable(remoteObj)) {
      saveSyncBase();
      setSyncConfig({ lastAt: Date.now() });
      return { gistId, lastAt: state.sync.lastAt, unchanged: true };
    }
    const url = gistId ? `https://api.github.com/gists/${encodeURIComponent(gistId)}` : 'https://api.github.com/gists';
    const resp = await fetch(url, {
      method: gistId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        description: 'StreamFlix Multi-Device Sync Data',
        public: false,
        files: {
          'streamflix-sync.json': { content: JSON.stringify(payload, null, 2) }
        }
      })
    });
    if (!resp.ok) {
      throw new Error(resp.status === 401 ? 'Token GitHub non valido o scaduto.' : `Errore GitHub Gist (HTTP ${resp.status}).`);
    }
    const data = await resp.json();
    saveSyncBase();
    setSyncConfig({ gistId: data?.id || gistId, lastAt: Date.now() });
    return { gistId: state.sync.gistId, lastAt: state.sync.lastAt };
  }

  async function cloudSyncNow() {
    let { token, gistId } = getSyncConfig();
    if (!token) throw new Error('Inserisci prima un GitHub Token con permesso gist.');
    let remote = null;
    if (!gistId) {
      const found = await discoverExistingGist(token);
      if (found) {
        gistId = found.id;
        remote = found.payload;
        mergeFromRemotePayload(remote);
      }
    } else {
      remote = await fetchRemoteGist();
      mergeFromRemotePayload(remote);
    }
    return await cloudSyncPush(remote);
  }

  // Lightweight taste match computed from watched, ratings, feedback & watchlist
  function computeMatch(item) {
    const cacheKey = `${item.media_type || item.type || ''}:${item.id || ''}`;
    if (item.id && matchCache.has(cacheKey)) return matchCache.get(cacheKey);
    const result = computeMatchUncached(item);
    if (item.id) matchCache.set(cacheKey, result);
    return result;
  }
  const GENRE_UNIFY={10759:28,10765:878,10762:10751,10763:99,10764:99,10766:18,10767:99,10768:10752};
  const unifyGenre=g=>GENRE_UNIFY[Number(g)]||Number(g);
  function matchInfo(item){
    const ratings=Object.values(state.ratings||{}).map(Number).filter(Boolean);
    const mean=ratings.length?ratings.reduce((a,b)=>a+b,0)/ratings.length:6.5;
    const scores=new Map(); let evidence=0;
    const apply=(entry,w)=>{const gs=[...new Set((entry.genre_ids||[]).map(unifyGenre))]; if(!gs.length)return; const each=w/Math.sqrt(gs.length); gs.forEach(g=>scores.set(g,(scores.get(g)||0)+each));};
    for(const w of getWatched()){const k=itemKey(w.id,w.type);const r=Number(state.ratings[k])||0;const fb=state.feedback[k];let weight=r?(r-mean)*0.55:0.2;if(fb==='like')weight+=1.2;if(fb==='dislike')weight=-2.4;const ageDays=Math.max(0,(Date.now()-(Number(w.watchedAt)||Date.now()))/86400000);weight*=Math.pow(0.5,ageDays/720);apply(w,weight);if(r||fb)evidence++;}
    for(const wl of getWatchlist())apply(wl,0.3);
    const vote=Number(item.vote_average)||6.5; const vc=Number(item.vote_count)||0;
    const quality=Math.max(0,Math.min(1,((vote-4.5)/4.5)*(0.55+0.45*Math.min(1,Math.log10(vc+1)/4))));
    const gids=[...new Set((Array.isArray(item.genre_ids)?item.genre_ids:Array.isArray(item.genres)?item.genres.map(g=>g.id):[]).map(unifyGenre))];
    const maxW=Math.max(1,...[...scores.values()].map(Math.abs));
    let aff=0,neg=0; for(const g of gids){const v=(scores.get(g)||0)/maxW; if(v>0)aff+=v;else neg+=-v;}
    const gPos=gids.length?Math.min(1,aff/Math.sqrt(gids.length)):0.25;
    const gNeg=gids.length?Math.min(1,neg/gids.length):0;
    const personal=evidence>=3;
    const raw=personal?Math.max(0,Math.min(1,0.62*gPos+0.30*quality+0.08-0.5*gNeg)):quality;
    const penalty=notInterestedPenalty(item);const score=Math.round((personal?42:50)+raw*(personal?57:48)-penalty*0.45);
    return {score:Math.max(5,Math.min(99,score)),notInterestedPenalty:Math.round(penalty),personal,confidence:evidence>=15?'alta':evidence>=5?'media':'bassa',evidence,quality:Math.round(quality*100)};
  }
  function computeMatchUncached(item){return matchInfo(item).score;}

  global.SFStorage = {
    itemKey,
    compactItem,
    isWatched,
    toggleWatched,
    getWatched,
    getContinueWatching,
    saveContinueEntry,
    removeContinueEntry,
    isInWatchlist,
    toggleWatchlist,
    getWatchlist,
    getRating,
    setRating,
    getFeedback,
    setFeedback,setNotInterested,removeNotInterested,getNotInterested,isNotInterested,notInterestedPenalty,
    getNote,
    setNote,
    isFollowed,
    toggleFollow,
    getFollowed,
    getApiKey,
    setApiKey,
    exportAll,
    importAll,
    getSyncConfig,
    setSyncConfig,
    setOnChange,
    cloudSyncPull,
    cloudSyncPush,
    cloudSyncNow,
    computeMatch,
    matchInfo,
    getTitleState:(id,type)=>{const k=itemKey(id,type);return state.continueWatching[k]?"Sto guardando":state.watched[k]?"Finito":state.watchlist[k]?"Da vedere":"Non salvato";}
  };
})(window);
