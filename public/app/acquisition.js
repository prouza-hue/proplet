(function(global) {
  'use strict';
  const KEY = 'proplet-acquisition-v1';
  const TTL = 7 * 86400000;
  const FIELDS = {utm_source:'source', utm_campaign:'campaign', utm_content:'ad', utm_term:'adset'};
  // Untagged URLs (including reloads and OAuth callbacks) keep the last paid
  // touch. An explicit but unrecognised campaign must never inherit it.
  function landing(url) {
    try {
      const params = new URL(url).searchParams;
      const tags = [...params.keys()].map(k => k.toLowerCase()).filter(k => k.startsWith('utm_') || k === 'fbclid');
      if (!tags.length) return undefined;
      if (new Set(tags).size !== tags.length) return null;
      if (!['facebook','instagram','fb','ig'].includes(params.get('utm_source')) || params.get('utm_medium') !== 'paid_social') return null;
      const values = {};
      for (const [param, field] of Object.entries(FIELDS)) {
        const value = params.get(param) || '';
        if (field !== 'source' && !/^\d{5,30}$/.test(value)) return null;
        values[field] = value;
      }
      return values;
    } catch {return null;}
  }
  function parse(url) {return landing(url) ?? null;}
  function create({storage, url, allowed, now = Date.now}) {
    let incoming = landing(url);
    // Revoking and opting back in on the same page must not re-read the old ad.
    // Initial expiry can still be followed by consent on a fresh landing.
    function clear({keepLanding = false} = {}) {
      if (!keepLanding) incoming = null;
      try {storage.removeItem(KEY);} catch {}
    }
    function headers() {
      if (global?.document?.prerendering) return {};
      // Marketing attribution is opt-in; never persist full URLs or fbclid.
      if (!allowed() || incoming === null) {clear({keepLanding:true}); return {};}
      let row;
      try {row = JSON.parse(storage.getItem(KEY) || 'null');} catch {}
      if (incoming && (!row || JSON.stringify(row.values) !== JSON.stringify(incoming))) {
        row = {at:now(), values:incoming};
        try {storage.setItem(KEY, JSON.stringify(row));} catch {}
      }
      if (!row || !Number.isFinite(row.at) || row.at > now() || now() - row.at >= TTL) return {};
      const v = row.values;
      if (!v || !['facebook','instagram','fb','ig'].includes(v.source) || !['campaign','ad','adset'].every(k => /^\d{5,30}$/.test(v[k] || ''))) return {};
      return Object.fromEntries(Object.entries(v).map(([k,value]) => [`X-Proplet-Acquisition-${k}`,value]));
    }
    function filterHeaders(captured = {}) {
      if (allowed()) return {...captured};
      headers(); // Clear stored attribution after consent withdrawal.
      return Object.fromEntries(Object.entries(captured).filter(([key]) => !key.toLowerCase().startsWith('x-proplet-acquisition-')));
    }
    return {headers, filterHeaders, clear};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {create, parse, KEY};
  if (!global?.document) return;
  let storage;
  try {storage = global.sessionStorage;} catch {storage = {getItem(){},setItem(){},removeItem(){}};}
  global.PropletAcquisition = create({storage, url:global.location.href,
    allowed:() => global.PropletMarketing?.consented() === true && global.location.hostname === 'hrajproplet.cz' && global.PROPLET_RUNTIME_ENV !== 'preview' && !global.PROPLET_RUNTIME_META?.gen5CandidatePreview});
})(typeof window !== 'undefined' ? window : null);
