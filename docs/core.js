const ORIGIN_KEYS = ['origin_url', 'origin_img_url', 'original_url'];
const TOS_KEYS = ['tos_url', 'tos_img_url'];
const IMAGE_KEYS = [...ORIGIN_KEYS, 'url', 'src', 'image_url', 'img_url', ...TOS_KEYS];
const sourceCache = new WeakMap();
export function parseNested(value, depth = 0, active = new WeakSet()) {
  if (depth > 80) throw new Error('图片数据嵌套超过 80 层');
  if (typeof value === 'string') {
    const s = value.trim();
    if (/^[\[{\"]/.test(s)) {
      let parsed;
      try { parsed = JSON.parse(s); } catch { return value; }
      if (parsed !== value) return parseNested(parsed, depth + 1, active);
    }
    return value;
  }
  if (!value || typeof value !== 'object') return value;
  if (active.has(value)) throw new Error('图片数据存在循环引用');
  active.add(value);
  const result = Array.isArray(value)
    ? value.map(v => parseNested(v, depth + 1, active))
    : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, parseNested(v, depth + 1, active)]));
  active.delete(value);
  return result;
}
export function isImageUrl(value) {
  return typeof value === 'string' && /^(https?:\/\/|data:image\/|blob:)/i.test(value);
}
export function collectImages(input) {
  const out = [];
  function visit(value) {
    if (typeof value === 'string') {
      const parsed = parseNested(value);
      if (parsed !== value) visit(parsed);
      else if (isImageUrl(value)) out.push({url: value, alternateUrls: [], title: '', tag: '', source: ''});
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      const urls = IMAGE_KEYS.map(k => value[k]).filter(isImageUrl);
      if (urls.length) out.push({url: urls[0], alternateUrls: [...new Set(urls.slice(1))].filter(x => x !== urls[0]),
        originUrl: ORIGIN_KEYS.map(k => value[k]).find(isImageUrl) || null,
        tosUrl: TOS_KEYS.map(k => value[k]).find(isImageUrl) || null,
        title: String(value.img_title || value.title || value.caption || ''),
        tag: String(value.img_tag || value.tag || ''), source: String(value.img_source || value.source || ''),
        cacheUrl: value.local_url ?? value.cache_url ?? value.cached_url ?? null});
      else for (const [key, item] of Object.entries(value)) {
        if (!['websites', 'website', 'link', 'href', 'name', 'title', 'img_title', 'img_tag'].includes(key)) visit(item);
      }
    }
  }
  visit(input);
  return out;
}
export function sourceGroups(poi) {
  if (poi && typeof poi === 'object' && sourceCache.has(poi)) return sourceCache.get(poi);
  const field = Object.hasOwn(poi || {}, 'source_img_lists_map') ? poi.source_img_lists_map : (poi?.img_list_map ?? poi?.img_list ?? {});
  let parsed;
  try { parsed = parseNested(field); } catch (error) { return [{source: '原始来源', images: [], errors: [error.message]}]; }
  if (parsed == null) return [];
  const entries = parsed && !Array.isArray(parsed) && typeof parsed === 'object' && !IMAGE_KEYS.some(k => k in parsed)
    ? Object.entries(parsed) : [['未分组来源', parsed]];
  const groups = entries.map(([source, value]) => {
    const errors = [];
    function diagnose(v) {
      if (typeof v === 'string' && /^[\[{]/.test(v.trim())) errors.push('部分 JSON 字符串无法解析，可在原始 Case 中查看');
      else if (Array.isArray(v)) v.forEach(diagnose);
    }
    try { diagnose(value); return {source: source || '未命名来源', images: collectImages(value), errors}; }
    catch (error) { return {source: source || '未命名来源', images: [], errors: [error.message]}; }
  });
  if (poi && typeof poi === 'object') sourceCache.set(poi, groups);
  return groups;
}
export function resolvePoiImages(poi, input) {
  const aliases = new Map();
  for (const group of sourceGroups(poi)) for (const image of group.images) {
    for (const url of [image.url, ...(image.alternateUrls || [])]) {
      if (!aliases.has(url) || image.originUrl) aliases.set(url, image);
    }
  }
  return collectImages(input).map(image => {
    const source = aliases.get(image.url);
    return source ? {...image, ...source, title: image.title || source.title, tag: image.tag || source.tag,
      cacheUrl: image.cacheUrl || source.cacheUrl} : image;
  });
}
export const keyImages = poi => resolvePoiImages(poi, poi?.images);
export function coordinates(poi) {
  function number(v) {
    if (typeof v !== 'number' && typeof v !== 'string') return null;
    if (typeof v === 'string' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v.trim())) return null;
    const n = Number(v); return Number.isFinite(n) ? n : null;
  }
  const lat = number(poi?.latitude ?? poi?.lat ?? poi?.location?.latitude), lon = number(poi?.longitude ?? poi?.lon ?? poi?.lng ?? poi?.location?.longitude);
  return lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? {lat, lon} : null;
}
export function distanceMeters(main, other) {
  const p = coordinates(main), q = coordinates(other);
  if (!p || !q) return null;
  const rad = x => x * Math.PI / 180;
  const lat1 = rad(p.lat), lat2 = rad(q.lat), dLat = lat2 - lat1, dLon = rad(q.lon - p.lon);
  const a = Math.max(0, Math.min(1, Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2));
  return 6373.0 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1000;
}
export function formatDistance(main, other) {
  const d = distanceMeters(main, other);
  return d === null ? '距离不可计算' : '距主 POI ' + d.toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' m';
}
export function sameOriginCacheUrl(original, maps, origin) {
  for (const map of maps || []) {
    const entry = map?.[original];
    const path = typeof entry === 'string' ? entry : (entry?.local_url ?? entry?.cache_url ?? entry?.path ?? entry?.url);
    if (!path) continue;
    try {
      const url = new URL(path, origin), base = new URL(origin);
      if (url.origin === base.origin && /^https?:$/.test(url.protocol) && !url.username && !url.password) return url.href;
    } catch { /* Invalid mappings do not alter the original image URL. */ }
  }
  return null;
}

function googleMapsSearch(poi, placeId) {
  const text = value => typeof value === 'string' ? value.trim() : '';
  const name = text(poi?.displayName?.text) || text(poi?.name), address = text(poi?.address) || text(poi?.formattedAddress) || text(poi?.formatted_address);
  const coords = coordinates(poi);
  const query = [name, address].filter(Boolean).join(', ') || (coords ? coords.lat + ',' + coords.lon : '');
  if (!query && !placeId) return null;
  const params = new URLSearchParams({api: '1', query: query || placeId});
  if (placeId) params.set('query_place_id', placeId);
  return 'https://www.google.com/maps/search/?' + params;
}

// Preserve source/ID pairing, including multiple Google IDs on a fused POI.
export function googleSourceEntries(poi) {
  const ids = Array.isArray(poi?.third_id_list) ? poi.third_id_list : [];
  const sources = Array.isArray(poi?.third_id_source_list) ? poi.third_id_source_list : [];
  return ids.flatMap((id, index) => {
    const source = typeof sources[index] === 'string' ? sources[index].trim() : '';
    if (!/^google_api$/i.test(source) || typeof id !== 'string' || !id.trim()) return [];
    return [{index, source, id: id.trim(), url: googleMapsSearch(poi, id.trim())}];
  });
}

// Google ignores root-page ?ftid= links. Prefer precise source IDs.
export function googleLinks(poi, {allowSearchFallback = true, allowGoogleId = false} = {}) {
  const placeLinks = [...new Set(googleSourceEntries(poi).map(entry => entry.url))];
  if (placeLinks.length) return placeLinks;
  if (allowGoogleId && typeof poi?.id === 'string' && poi.id.trim()) {
    return [googleMapsSearch(poi, poi.id.trim())];
  }

  const text = value => typeof value === 'string' ? value.trim() : '';
  const links = [];
  for (const value of [poi?.googleMapsUri, poi?.google_url, poi?.google_maps_url, poi?.maps_url, poi?.websites, poi?.website].flat()) {
    if (typeof value !== 'string') continue;
    try {
      const url = new URL(value), host = url.hostname.toLowerCase();
      const google = /^(?:(?:www|maps)\.)?google\.(?:com|[a-z]{2,3})(?:\.[a-z]{2})?$/.test(host);
      const locationQuery = ['query', 'query_place_id', 'q', 'cid', 'ftid'].some(key => text(url.searchParams.get(key)));
      const path = url.pathname.replace(/\/+$/, '');
      const placePath = /^\/maps\/(?:place|search)\/.+/.test(path) || /^\/maps\/@[-+\d]/.test(path);
      const maps = (google && (placePath || (/^\/maps(?:\/search)?$/.test(path) && locationQuery) || (host.startsWith('maps.') && locationQuery)))
        || ((host === 'maps.app.goo.gl' || (host === 'goo.gl' && /^\/maps\//.test(url.pathname))) && path !== '');
      if (/^https?:$/.test(url.protocol) && !url.username && !url.password && maps && !links.includes(value)) links.push(value);
    } catch { /* Missing or malformed URLs retain an explicit empty state. */ }
  }
  if (links.length) return links;
  const search = allowSearchFallback ? googleMapsSearch(poi) : null;
  return search ? [search] : [];
}

// Source attribution must not infer a Google listing from a name or coordinates.
export const googleSourceLinks = poi => googleLinks(poi, {allowSearchFallback: false});
