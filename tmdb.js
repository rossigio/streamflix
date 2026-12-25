(function (global) {
  'use strict';

  const DEFAULT_API_KEY = 'adc5047f27e588c9347087931a696cf4';
  const BASE = 'https://api.themoviedb.org/3';
  const IMG = 'https://image.tmdb.org/t/p';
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

  function imgUrl(path, size = 'w500') {
    if (!path) return '';
    return `${IMG}/${size}${path.startsWith('/') ? path : '/' + path}`;
  }

  async function request(endpoint, params = {}) {
    const qs = new URLSearchParams(Object.assign({ api_key: apiKey(), language: 'it-IT' }, params));
    const url = `${BASE}${endpoint}?${qs.toString()}`;
    if (mem.has(url)) return mem.get(url);
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`TMDB HTTP ${r.status}`);
      return r.json();
    });
    mem.set(url, p);
    p.catch(() => mem.delete(url));
    return p;
  }

  async function getDetails(type, id) {
    const append = type === 'tv' ? 'credits,aggregate_credits,similar,recommendations' : 'credits,similar,recommendations';
    const data = await request(`/${type}/${id}`, { append_to_response: append });
    if (data && !String(data.overview || '').trim()) {
      try {
        const en = await request(`/${type}/${id}`, { language: 'en-US' });
        if (en && String(en.overview || '').trim()) data.overview = en.overview;
      } catch {}
    }
    return data;
  }

  async function getPerson(id) {
    const data = await request(`/person/${id}`, { append_to_response: 'combined_credits' });
    if (data && !String(data.biography || '').trim()) {
      try {
        const en = await request(`/person/${id}`, { language: 'en-US' });
        if (en && String(en.biography || '').trim()) {
          data.biography = en.biography;
          data._bioEn = true;
        }
      } catch {}
    }
    return data;
  }

  global.SFTmdb = {
    GENRE_NAMES,
    imgUrl,
    request,
    clearCache: () => mem.clear(),
    getTrending: () => request('/trending/all/week', { page: 1 }),
    getTopRatedMovies: () => request('/movie/top_rated', { page: 1 }),
    getPopularTv: () => request('/tv/popular', { page: 1 }),
    getRecommendations: (type, id) => request(`/${type}/${id}/recommendations`, { page: 1 }),
    getCollection: (id) => request(`/collection/${id}`),
    getSeason: (tvId, season) => request(`/tv/${tvId}/season/${season}`),
    getDetails,
    getPerson,
    searchMulti: (query, page = 1) => request('/search/multi', { query, page, include_adult: 'false' }),
    discover: (type, params = {}) => request(`/discover/${type}`, params)
  };
})(window);
