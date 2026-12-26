(function (global) {
  'use strict';

  const DEFAULT_API_KEY = 'adc5047f27e588c9347087931a696cf4';
  const BASE = 'https://api.themoviedb.org/3';
  const IMG = 'https://image.tmdb.org/t/p';
  const CACHE_PREFIX = 'sf_tmdb_c3_';
  const DEFAULT_TTL = 6 * 60 * 60 * 1000;   // 6 ore
  const LONG_TTL = 24 * 60 * 60 * 1000;     // 24 ore
  const mem = new Map();

  const GENRE_NAMES = {
    28: 'Azione', 12: 'Avventura', 16: 'Animazione', 35: 'Commedia',
    80: 'Crime', 99: 'Documentario', 18: 'Dramma', 10751: 'Famiglia',
    14: 'Fantasy', 36: 'Storia', 27: 'Horror', 10402: 'Musica',
    9648: 'Mistero', 10749: 'Romantico', 878: 'Fantascienza',
    10770: 'Film TV', 53: 'Thriller', 10752: 'Guerra', 37: 'Western',
    10759: 'Azione & Avventura', 10762: 'Bambini', 10763: 'News',
    10764: 'Reality', 10765: 'Sci-Fi & Fantasy', 10766: 'Soap',
    10767: 'Talk', 10768: 'Guerra & Politica'
  };

  function apiKey() {
    return (global.SFStorage && global.SFStorage.getApiKey()) || DEFAULT_API_KEY;
  }

  function imgUrl(path, size = 'w342') {
    if (!path) return '';
    return `${IMG}/${size}${path.startsWith('/') ? path : '/' + path}`;
  }

  function cacheKeyFor(endpoint, params) {
    const qs = new URLSearchParams(Object.assign({ language: 'it-IT' }, params));
    qs.delete('api_key');
    return CACHE_PREFIX + endpoint + '?' + qs.toString();
  }

  function readStorageCache(key, ttl) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (!entry || !entry.t || Date.now() - entry.t > ttl) {
        localStorage.removeItem(key);
        return null;
      }
      return entry.d;
    } catch {
      return null;
    }
  }

  function writeStorageCache(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify({ t: Date.now(), d: data }));
    } catch {
      // Quota full: prune oldest TMDB cache entries
      try {
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(CACHE_PREFIX)) keys.push(k);
        }
        keys.slice(0, Math.ceil(keys.length / 2)).forEach((k) => localStorage.removeItem(k));
        localStorage.setItem(key, JSON.stringify({ t: Date.now(), d: data }));
      } catch {}
    }
  }

  function clearCache() {
    mem.clear();
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(CACHE_PREFIX)) keys.push(k);
      }
      keys.forEach((k) => localStorage.removeItem(k));
    } catch {}
  }

  async function request(endpoint, params = {}, opts = {}) {
    const ttl = typeof opts === 'number' ? opts : (opts.ttl || DEFAULT_TTL);
    const signal = opts && typeof opts === 'object' ? opts.signal : undefined;
    const useCache = !signal;

    const qs = new URLSearchParams(Object.assign({ api_key: apiKey(), language: 'it-IT' }, params));
    const url = `${BASE}${endpoint}?${qs.toString()}`;
    const cKey = cacheKeyFor(endpoint, params);

    if (useCache) {
      if (mem.has(url)) return mem.get(url);
      const disk = readStorageCache(cKey, ttl);
      if (disk !== null) {
        const resolved = Promise.resolve(disk);
        mem.set(url, resolved);
        return disk;
      }
    }

    const p = fetch(url, signal ? { signal } : undefined).then((r) => {
      if (!r.ok) throw new Error(`TMDB HTTP ${r.status}`);
      return r.json();
    }).then((data) => {
      if (useCache) writeStorageCache(cKey, data);
      return data;
    });

    if (useCache) {
      mem.set(url, p);
      p.catch(() => mem.delete(url));
    }
    return p;
  }

  async function getDetails(type, id) {
    const append = type === 'tv' ? 'credits,aggregate_credits,similar,recommendations' : 'credits,similar,recommendations';
    const data = await request(`/${type}/${id}`, { append_to_response: append }, LONG_TTL);
    if (data && !String(data.overview || '').trim()) {
      try {
        const en = await request(`/${type}/${id}`, { language: 'en-US' }, LONG_TTL);
        if (en && String(en.overview || '').trim()) data.overview = en.overview;
      } catch {}
    }
    return data;
  }

  async function getLogoUrl(type, id) {
    try {
      const data = await request(`/${type}/${id}/images`, { include_image_language: 'it,en,null' }, LONG_TTL);
      const logos = Array.isArray(data?.logos) ? data.logos : [];
      if (!logos.length) return '';
      const pick =
        logos.find((l) => l.iso_639_1 === 'it') ||
        logos.find((l) => l.iso_639_1 === 'en') ||
        logos.find((l) => !l.iso_639_1) ||
        logos[0];
      return pick && pick.file_path ? imgUrl(pick.file_path, 'w500') : '';
    } catch {
      return '';
    }
  }

  async function translateBioToItalian(text, personId) {
    const clean = String(text || '').trim();
    if (!clean) return '';
    const cacheKey = `sf_bio_it_${personId}_${clean.length}_${clean.slice(0, 40)}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) return cached;
    } catch {}
    const chunks = [];
    let rest = clean;
    while (rest.length > 450) {
      let cut = rest.lastIndexOf('. ', 450);
      if (cut < 200) cut = rest.lastIndexOf(' ', 450);
      if (cut < 200) cut = 450;
      chunks.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) chunks.push(rest);
    const out = [];
    for (const chunk of chunks) {
      const url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(chunk) + '&langpair=en|it';
      let translated = '';
      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error('Traduzione non disponibile');
        const data = await resp.json();
        translated = String(data?.responseData?.translatedText || '').trim();
        if (/QUERY LENGTH LIMIT|INVALID|ERROR/i.test(translated)) translated = '';
      } catch {}
      if (!translated) {
        const gUrl = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=it&dt=t&q=' + encodeURIComponent(chunk);
        const gResp = await fetch(gUrl);
        if (!gResp.ok) throw new Error('Traduzione non disponibile');
        const gData = await gResp.json();
        translated = (Array.isArray(gData?.[0]) ? gData[0].map((part) => part?.[0] || '').join('') : '').trim();
      }
      if (!translated) throw new Error('Traduzione vuota');
      out.push(translated);
    }
    const result = out.join(' ')
      .replace(/\bdirettore cinematografico\b/gi, 'regista')
      .replace(/\bsceneggiatore e direttore\b/gi, 'sceneggiatore e regista');
    try { localStorage.setItem(cacheKey, result); } catch {}
    return result;
  }

  async function getPerson(id) {
    const data = await request(`/person/${id}`, { append_to_response: 'combined_credits' }, LONG_TTL);
    if (data && !String(data.biography || '').trim()) {
      try {
        const en = await request(`/person/${id}`, { language: 'en-US' }, LONG_TTL);
        if (en && String(en.biography || '').trim()) {
          data._bioOriginal = en.biography;
          try {
            data.biography = await translateBioToItalian(en.biography, id);
            data._bioTranslated = true;
          } catch {
            data.biography = en.biography;
            data._bioEn = true;
          }
        }
      } catch {}
    }
    return data;
  }

  global.SFTmdb = {
    GENRE_NAMES,
    imgUrl,
    request,
    clearCache,
    getTrending: () => request('/trending/all/week', { page: 1 }, DEFAULT_TTL),
    getTopRatedMovies: () => request('/movie/top_rated', { page: 1 }, LONG_TTL),
    getPopularTv: () => request('/tv/popular', { page: 1 }, DEFAULT_TTL),
    getNowPlayingMovies: (page = 1) => request('/movie/now_playing', { page, region: 'IT' }, DEFAULT_TTL),
    getUpcomingMovies: (page = 1) => request('/movie/upcoming', { page, region: 'IT' }, DEFAULT_TTL),
    getOnTheAirTv: (page = 1) => request('/tv/on_the_air', { page }, DEFAULT_TTL),
    getRecommendations: (type, id) => request(`/${type}/${id}/recommendations`, { page: 1 }, LONG_TTL),
    getCollection: (id) => request(`/collection/${id}`, {}, LONG_TTL),
    getSeason: (tvId, season) => request(`/tv/${tvId}/season/${season}`, {}, DEFAULT_TTL),
    getLogoUrl,
    getDetails,
    getPerson,
    searchMulti: (query, page = 1, signal = undefined) =>
      request('/search/multi', { query, page, include_adult: 'false' }, { ttl: DEFAULT_TTL, signal }),
    discover: (type, params = {}) => request(`/discover/${type}`, params, DEFAULT_TTL),
    getWatchProviders: (type, id) => request(`/${type}/${id}/watch/providers`, {}, DEFAULT_TTL)
  };
})(window);
