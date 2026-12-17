import {resolvePoiImages, keyImages, sourceGroups, coordinates, formatDistance, sameOriginCacheUrl, googleLinks, googleSourceLinks, googleSourceEntries} from './core.js?v=20261217-dedup';

const REPOSITORY = 'https://github.com/KM-github-source/poi-dedup-cases';
const DATA_BASE = new URL('./data/false-positive-independent/', import.meta.url);
const $ = id => document.getElementById(id);
const state = {index: [], filtered: [], shown: 0, selected: null, item: null, requestId: 0, manifest: null, cacheMap: {}, lightbox: null};
const worker = new Worker(new URL('./data-worker.js', import.meta.url), {type: 'module'});
const el = (tag, cls, text) => {const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node;};
const button = (text, cls = 'button') => {const b = el('button', cls, text); b.type = 'button'; return b;};
const empty = text => el('div', 'empty-state', text);
const poiName = poi => poi?.displayName?.text || poi?.name || '未提供名称';
const hasValue = value => value !== null && value !== undefined && value !== '' && (!Array.isArray(value) || value.length > 0);
function valueText(value) {return !hasValue(value) ? '未提供' : (Array.isArray(value) ? value.join(' · ') : (typeof value === 'object' ? JSON.stringify(value) : String(value)));}
function safeLink(href) {try {const url = new URL(href, location.href); return /^https?:$/.test(url.protocol) ? url.href : null;} catch {return null;}}
function link(href, text) {const a = el('a', '', text); const safe = safeLink(href); if (safe) a.href = safe; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a;}
function title(text, count) {const h = el('div', 'section-title'); h.append(el('h3', '', text)); if (count !== undefined) h.append(el('span', 'badge', String(count))); return h;}
function sectionHeading(text, description, count) {
  const header = el('header', 'group-heading'), heading = el('div', 'group-title');
  heading.append(el('h2', '', text)); if (count !== undefined) heading.append(el('span', 'badge', String(count)));
  header.append(heading, el('p', '', description)); return header;
}
function details(label, count, cls = 'source-details') {
  const node = el('details', cls), summary = el('summary', cls === 'candidate-details' ? 'candidate-summary' : 'source-summary');
  summary.append(el('span', '', label)); if (count !== undefined) summary.append(el('span', 'badge', String(count)));
  summary.append(el('span', 'disclosure', '+')); node.append(summary); return node;
}
async function imageFallback(image) {
  const item = state.item || {};
  const ownMap = image.cacheUrl ? {[image.url]: image.cacheUrl} : null;
  const cache = sameOriginCacheUrl(image.url, [ownMap, state.cacheMap, window.POI_IMAGE_CACHE, item.image_cache_map, item.binary_cache_map, item._image_cache_map, item.cache_map], location.href);
  if (cache && cache !== image.url) return cache;
  return null;
}
function loadImage(img, image, {loaded, failed, pending = () => {}}) {
  // The selected origin URL always gets the first attempt. TOS is selected only
  // when the image record has no origin; a real load error unlocks binary cache.
  const token = {}; img._poiLoadToken = token; let usedCache = false, cacheUrl = null, cacheRetried = false;
  img.onload = () => {if (img._poiLoadToken === token) loaded(usedCache);};
  img.onerror = async () => {
    if (img._poiLoadToken !== token) return;
    if (!usedCache) {
      usedCache = true; pending();
      let fallback = null; try {fallback = await imageFallback(image);} catch { /* Preserve the original link when a cache cannot be resolved. */ }
      if (img._poiLoadToken !== token) return;
      if (fallback) {cacheUrl = fallback; img.src = fallback; return;}
    } else if (cacheUrl && !cacheRetried) {
      cacheRetried = true; const retry = new URL(cacheUrl, location.href); retry.searchParams.set('retry', '1'); img.src = retry.href; return;
    }
    failed();
  };
  img.src = image.url;
}
function imageCard(image, images, index) {
  const figure = el('figure', 'image-card'), frame = button('', 'image-frame');
  frame.setAttribute('aria-label', '放大图片 ' + (image.title || image.tag || index + 1));
  const img = el('img'); img.alt = image.title || image.tag || 'POI 图片 ' + (index + 1); img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
  const placeholder = el('span', 'image-placeholder', '图片加载中');
  const status = el('span', 'image-status', '');
  loadImage(img, image, {
    loaded: cached => {placeholder.hidden = true; img.classList.add('loaded'); status.textContent = cached ? '原图失效 · 二进制缓存' : '';},
    pending: () => {status.textContent = '';},
    failed: () => {img.hidden = true; placeholder.hidden = false; placeholder.classList.add('image-error');
      placeholder.textContent = '图片加载失败'; status.textContent = '无法加载，请查看原图链接'; figure.classList.add('failed');}
  });
  frame.append(img, placeholder, el('span', 'zoom-hint', '放大'));
  frame.onclick = () => openLightbox(images, index);
  const caption = el('figcaption', 'image-caption');
  const label = image.title || image.tag || image.source || '图片 ' + (index + 1);
  caption.append(el('span', 'image-label', label), status);
  const actions = el('div', 'image-actions'); actions.append(link(image.url, '原图链接'));
  const copy = button('复制 URL', 'text-button'); copy.onclick = async () => {try {await navigator.clipboard.writeText(image.url); copy.textContent = '已复制';} catch {copy.textContent = '请打开原图链接复制';} setTimeout(() => copy.textContent = '复制 URL', 1800);};
  actions.append(copy); caption.append(actions); figure.append(frame, caption); return figure;
}
function gallery(images, label = '暂无图片', pageSize = 12) {
  const wrap = el('div', 'gallery-wrap'); if (!images.length) {wrap.append(empty(label)); return wrap;}
  const grid = el('div', 'image-grid'); let shown = 0;
  const more = button('', 'button load-more');
  function add() {
    const end = Math.min(shown + pageSize, images.length);
    for (; shown < end; shown++) grid.append(imageCard(images[shown], images, shown));
    more.textContent = '加载更多图片（' + shown + ' / ' + images.length + '）'; more.hidden = shown >= images.length;
  }
  more.onclick = add; wrap.append(grid, more); add(); return wrap;
}
function originalImages(poi) {
  const groups = sourceGroups(poi), total = groups.reduce((n, g) => n + g.images.length, 0);
  const outer = details('原始三方源全部图片', total), holder = el('div', 'source-content');
  outer.append(holder); let prepared = false;
  outer.addEventListener('toggle', () => {
    if (!outer.open || prepared) return; prepared = true;
    if (!groups.length) {holder.append(empty('暂无原始三方源图片')); return;}
    for (const group of groups) {
      const section = details(group.source, group.images.length), content = el('div', 'source-content'); section.append(content); let loaded = false;
      section.addEventListener('toggle', () => {
        if (!section.open || loaded) return; loaded = true;
        for (const error of group.errors || []) content.append(el('p', 'error-panel', error));
        content.append(gallery(group.images, '该来源暂无图片'));
      }); holder.append(section);
    }
  });
  return outer;
}
function metadata(poi, kind, casePoiId) {
  const grid = el('dl', 'poi-meta');
  const fields = [[casePoiId ? '配对 POI ID' : 'POI ID', casePoiId ?? poi?.id ?? poi?.poi_id], ['地址', poi?.address ?? poi?.formattedAddress ?? poi?.formatted_address],
    ['纬度', poi?.latitude ?? poi?.lat ?? poi?.location?.latitude], ['经度', poi?.longitude ?? poi?.lon ?? poi?.lng ?? poi?.location?.longitude],
    ['分类', poi?.tt_type_v4_name ?? poi?.type_str ?? poi?.google_types ?? poi?.types], ['分类编码', poi?.tt_type_v4],
    ['营业状态', poi?.businessStatus ?? poi?.business_status ?? poi?.open_status ?? poi?.status]];
  if (casePoiId && hasValue(poi?.poi_id) && poi.poi_id !== casePoiId) fields.push(['对象内原始 poi_id（与配对 ID 不一致）', poi.poi_id]);
  for (const [name, value] of fields) {const item = el('div', 'meta-item'); item.append(el('dt', '', name), el('dd', !hasValue(value) ? 'muted' : '', valueText(value))); grid.append(item);}
  const urls = kind === 'GOOGLE' ? googleLinks(poi, {allowGoogleId: true}) : (poi?.websites ?? poi?.website);
  const websites = (Array.isArray(urls) ? urls : [urls]).filter(x => typeof x === 'string' && safeLink(x));
  const item = el('div', 'meta-item meta-wide'); item.append(el('dt', '', kind === 'GOOGLE' ? 'Google 地图' : '网站'));
  const dd = el('dd'); if (websites.length) for (const [i, url] of websites.entries()) {if (i) dd.append(document.createTextNode(' · ')); dd.append(link(url, kind === 'GOOGLE' ? '打开 Google 地图' : '访问网站 ' + (i + 1)));} else dd.append(el('span', 'muted', '未提供')); item.append(dd); grid.append(item);
  const coords = coordinates(poi); if (coords) {const m = el('div', 'meta-item meta-wide'); m.append(el('dt', '', '地图位置')); const value = el('dd'); value.append(link('https://www.openstreetmap.org/?mlat=' + coords.lat + '&mlon=' + coords.lon + '#map=18/' + coords.lat + '/' + coords.lon, '在地图中查看')); m.append(value); grid.append(m);}
  return grid;
}
function thirdPartyMetadata(poi) {
  const disclosure = details('三方来源与 ID', undefined, 'third-party-details');
  const content = el('div', 'third-party-content');
  if (!hasValue(poi?.third_id_source_list) && !hasValue(poi?.third_id_list)) {
    content.append(empty('暂无三方来源和 ID'));
  } else {
    const list = value => Array.isArray(value) ? value : (hasValue(value) ? [value] : []);
    const sources = list(poi?.third_id_source_list), ids = list(poi?.third_id_list);
    const mapLinks = new Map(googleSourceEntries(poi).map(entry => [entry.index, entry.url]));
    const grid = el('dl', 'source-id-list');
    for (let i = 0; i < Math.max(sources.length, ids.length); i++) {
      const field = el('div', 'source-id-row'), value = el('dd');
      field.append(el('dt', '', hasValue(sources[i]) ? valueText(sources[i]) : '未提供来源'));
      value.append(el('span', !hasValue(ids[i]) ? 'muted' : 'source-id-value', valueText(ids[i])));
      if (mapLinks.has(i)) {const action = link(mapLinks.get(i), 'Google 地图'); action.className = 'source-google-link'; value.append(action);}
      field.append(value); grid.append(field);
    }
    content.append(grid);
  }
  disclosure.append(content); return disclosure;
}
function poiBody(poi, includeSame, kind, casePoiId) {
  const body = el('div', 'poi-body');
  if (kind === 'GOOGLE' || kind === 'CORR') {
    const urls = kind === 'GOOGLE' ? googleLinks(poi, {allowGoogleId: true}) : googleSourceLinks(poi), links = el('div', 'google-links');
    links.append(el('strong', '', kind === 'GOOGLE' ? 'Google 地图链接' : 'Google 情报源地图链接（' + urls.length + '）'));
    if (urls.length) for (const url of urls) links.append(link(url, url));
    else links.append(empty(kind === 'CORR' ? '未提供可定位的 Google 来源 ID 或地图链接' : '未提供 Google 链接'));
    body.append(links);
  }
  body.append(metadata(poi, kind, casePoiId), thirdPartyMetadata(poi));
  const images = keyImages(poi); body.append(title('关键图片', images.length)); const key = gallery(images, '暂无关键图片'); key.classList.add('key-gallery'); body.append(key);
  body.append(originalImages(poi));
  if (includeSame) {const same = resolvePoiImages(poi, poi?.same_img_list); body.append(title('相同图片 · same_img_list', same.length), gallery(same, '暂无相同图片'));}
  return body;
}
function candidateSection(label, items, main, kind, selection) {
  const section = el('section', 'candidate-section case-section ' + kind.toLowerCase() + '-section');
  section.append(sectionHeading(label, '点击名称展开 · 距离相对于本侧 POI', items.length));
  if (!items.length) {section.append(empty('暂无' + label)); return section;}
  for (const [index, poi] of items.entries()) {
    const detail = el('details', 'candidate-details'); detail.dataset.kind = kind;
    const summary = el('summary', 'candidate-summary'), heading = el('span', 'candidate-title');
    heading.append(el('span', 'candidate-kind', kind + ' ' + String(index + 1).padStart(2, '0')), el('span', 'candidate-name', poiName(poi)));
    const distance = el('span', 'distance-badge', formatDistance(main, poi)); if (!coordinates(main) || !coordinates(poi)) distance.classList.add('unavailable');
    const sourceIds = [poi?.id, ...googleSourceEntries(poi).map(entry => entry.id)];
    if (selection && selection.candidate_index === index && typeof selection.id === 'string' && sourceIds.includes(selection.id)) heading.append(el('span', 'selected-google', '已选 Google 情报'));
    summary.append(heading, distance);
    distance.textContent = distance.textContent.replace('距主 POI', '距本侧 POI');
    const googleUrls = kind === 'GOOGLE' ? googleLinks(poi, {allowGoogleId: true}) : googleSourceLinks(poi);
    if (kind === 'GOOGLE' || googleUrls.length) {
      const url = googleUrls[0];
      const action = url ? link(url, 'Google 地图') : el('span', 'google-link-missing', '未提供 Google 链接');
      if (url) {action.className = 'google-result-link'; action.setAttribute('aria-label', '在 Google 地图中查看 ' + (poiName(poi))); if (googleUrls.length > 1) action.title = '打开首个 Google 来源，展开候选查看全部 ' + googleUrls.length + ' 个地图链接'; action.addEventListener('click', event => event.stopPropagation());}
      summary.append(action);
    }
    summary.append(el('span', 'disclosure', '+'));
    const content = el('div', 'candidate-content'); detail.append(summary, content); let loaded = false;
    detail.addEventListener('toggle', () => {if (detail.open && !loaded) {loaded = true; content.append(poiBody(poi || {}, true, kind));}});
    section.append(detail);
  }
  return section;
}
function rawDisclosure(label, value, downloadable = false) {
  const raw = details(label, undefined, 'raw-json'); let initialized = false;
  raw.addEventListener('toggle', () => {
    if (!raw.open || initialized) return; initialized = true;
    if (downloadable) {
      const download = button('下载当前 Case JSON');
      download.onclick = () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], {type: 'application/json'}));
        const a = el('a'); a.href = url; a.download = value.aidp_item_id + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
      }; raw.append(download);
    }
    raw.append(el('pre', '', JSON.stringify(value, null, 2)));
  }); return raw;
}
function evaluationSummary(item) {
  const section = el('section', 'evaluation-section');
  section.append(sectionHeading('评估结果', '原始字段值 · POI 去重样本'));
  const grid = el('dl', 'evaluation-grid');
  const fields = [['error_type', item.error_type], ['target_label', item.target_label], ['source', item.source], ['metric_scope', item.metric_scope],
    ['is_consistent', item.llm_judgment?.parsed?.is_consistent], ['prob', item.llm_judgment?.prob]];
  for (const [label, value] of fields) {
    const row = el('div', 'meta-item'); row.append(el('dt', '', label), el('dd', label === 'error_type' ? 'evaluation-error' : '', valueText(value))); grid.append(row);
  }
  section.append(grid);
  const reason = el('div', 'judgment-reason'); reason.append(el('strong', '', 'reason'), el('p', '', valueText(item.llm_judgment?.parsed?.reason))); section.append(reason);
  const audit = {audited_status: item.audited_status, audited_desc: item.audited_desc, history: item.history,
    human_review_reason: item.human_review_reason, review_status: item.review_status, google_truth_selection: item.google_truth_selection,
    llm_judgment: {raw_output: item.llm_judgment?.raw_output, jev: item.llm_judgment?.jev}};
  section.append(rawDisclosure('审核记录与评估详情', audit)); return section;
}
function comparisonSide(poi, label, other, googles, selection, side, casePoiId) {
  const section = el('section', 'comparison-side case-section ' + (side === 'poi' ? 'main-section' : 'corr-section'));
  section.dataset.side = side;
  section.append(sectionHeading(label, side === 'poi' ? '基础信息、图片与本侧 Google 情报' : '对照地点、图片与本侧 Google 情报'));
  const card = el('div', 'poi-card'), header = el('div', 'poi-card-heading'); header.append(el('h3', '', poiName(poi)));
  if (side === 'corr_poi') {
    const distance = el('span', 'distance-badge pair-distance', formatDistance(other, poi));
    if (!coordinates(other) || !coordinates(poi)) distance.classList.add('unavailable'); header.append(distance);
  }
  card.append(header, poiBody(poi, true, 'CORR', casePoiId)); section.append(card);
  section.append(candidateSection('Google 情报', googles, poi, 'GOOGLE', selection)); return section;
}
function renderCase(item) {
  state.item = item;
  const main = item.poi || {}, peer = item.corr_poi || {};
  const googles = Array.isArray(item.googles) ? item.googles : [], corrs = Array.isArray(item.corr_googles) ? item.corr_googles : [];
  $('case-heading').textContent = (main.name || '主 POI') + ' / ' + (peer.name || '对照 POI');
  $('case-subtitle').textContent = 'Case ' + item.aidp_item_id + ' · ' + valueText(item.id) + ' / ' + valueText(item.corr_id);
  const position = state.index.findIndex(x => x.aidp_item_id === item.aidp_item_id);
  $('case-position').textContent = (position + 1).toLocaleString() + ' / ' + state.index.length.toLocaleString();
  $('prev-case').disabled = position <= 0; $('next-case').disabled = position >= state.index.length - 1;
  const fragment = document.createDocumentFragment(); fragment.append(evaluationSummary(item));
  const stats = el('div', 'stats-strip');
  for (const [value, label] of [[keyImages(main).length + keyImages(peer).length, '两侧关键图片'], [googles.length, '主 POI Google'], [corrs.length, '对照 POI Google']]) {
    const stat = el('div', 'stat-item'); stat.append(el('strong', '', String(value)), el('span', '', label)); stats.append(stat);
  } fragment.append(stats);
  const pair = el('div', 'comparison-grid');
  pair.append(comparisonSide(main, '主 POI', main, googles, item.google_truth_selection?.poi, 'poi', item.id),
    comparisonSide(peer, '对照 POI', main, corrs, item.google_truth_selection?.corr_poi, 'corr_poi', item.corr_id)); fragment.append(pair);
  const combined = {source_img_lists_map: {主POI: Object.values(main.source_img_lists_map || {}), 对照POI: Object.values(peer.source_img_lists_map || {})}};
  const same = resolvePoiImages(combined, item.same_img_list), sameSection = el('section', 'same-images-section');
  sameSection.append(sectionHeading('两 POI 相同图片', 'same_img_list · 原始图片链接完整保留', same.length), gallery(same, '暂无相同图片')); fragment.append(sameSection);
  fragment.append(rawDisclosure('完整原始 Case JSON', item, true));
  $('case-content').replaceChildren(fragment); $('case-content').hidden = false;
  document.title = (main.name || item.aidp_item_id) + ' · POI Pair Atlas';
}
function applyFilter() {
  const query = $('search-input').value.trim().toLocaleLowerCase();
  const label = $('label-filter').value;
  state.filtered = state.index.filter(x => (!label || x.target_label === label) && [x.aidp_item_id, x.name, x.corr_name, x.poi_id, x.corr_id].some(value => String(value || '').toLocaleLowerCase().includes(query)));
  state.shown = 0; $('case-list').replaceChildren(); $('search-count').textContent = state.filtered.length.toLocaleString() + ' 个 Case';
  if (!state.filtered.length) $('case-list').append(empty('没有匹配的 Case，试试名称或完整 ID'));
  appendList();
}
function appendList() {
  const end = Math.min(state.shown + 60, state.filtered.length), fragment = document.createDocumentFragment();
  for (; state.shown < end; state.shown++) {
    const row = state.filtered[state.shown], b = button('', 'case-item' + (row.aidp_item_id === state.selected ? ' active' : ''));
    b.dataset.aid = row.aidp_item_id; b.setAttribute('aria-current', row.aidp_item_id === state.selected ? 'true' : 'false');
    b.append(el('span', 'case-item-name', row.name || '未提供名称'), el('span', 'case-item-peer', row.corr_name || '对照 POI 未提供名称'), el('span', 'case-item-id', row.aidp_item_id));
    b.onclick = () => choose(row.aidp_item_id); fragment.append(b);
  }
  $('case-list').append(fragment); $('list-more').hidden = state.shown >= state.filtered.length;
  $('list-more').textContent = '加载更多 Case（' + state.shown + ' / ' + state.filtered.length + '）';
}
function choose(aid) {
  if (state.selected === aid && state.item?.aidp_item_id === aid) return;
  const row = state.index.find(x => x.aidp_item_id === aid);
  $('case-error').hidden = true;
  if (!row) { $('prev-case').disabled = true; $('next-case').disabled = true; state.selected = aid; state.item = null; state.requestId++; $('case-content').hidden = true; $('case-heading').textContent = '未找到 Case'; $('case-subtitle').textContent = 'Case ' + aid; $('case-error').textContent = '找不到 Case ' + aid + '。请在左侧搜索其他 ID。'; $('case-error').hidden = false; $('case-loading').hidden = true; return; }
  state.selected = aid; state.item = null; state.requestId++;
  if (location.hash.slice(1) !== aid) history.pushState(null, '', '#' + aid);
  for (const b of $('case-list').querySelectorAll('.case-item')) {const selected = b.dataset.aid === aid; b.classList.toggle('active', selected); b.setAttribute('aria-current', String(selected));}
  $('sidebar').classList.remove('mobile-open'); $('sidebar-toggle').setAttribute('aria-expanded', 'false');
  $('case-content').hidden = true; $('case-loading').hidden = false; $('load-progress').value = 0;
  $('load-message').textContent = '正在下载所需分片，随后校验并读取完整 Case…';
  $('case-heading').textContent = row.name || '加载 Case'; $('case-subtitle').textContent = 'Case ' + aid;
  const shard = state.manifest.shards.find(x => x.file === row.shard);
  if (!shard) {showCaseError('索引中的分片不存在'); return;}
  worker.postMessage({requestId: state.requestId, aid, shard: {...shard, url: new URL(shard.file, DATA_BASE).href}});
}
function showCaseError(message) {
  $('case-loading').hidden = true; $('case-error').replaceChildren(el('p', '', message));
  const retry = button('重新加载'); retry.onclick = () => {const aid = state.selected; state.selected = null; choose(aid);}; $('case-error').append(retry, link(REPOSITORY, '查看数据仓库')); $('case-error').hidden = false;
}
worker.onmessage = ({data}) => {
  if (data.requestId !== state.requestId) return;
  if (data.type === 'progress') { $('load-progress').value = Math.min(100, data.received / data.total * 100); $('load-message').textContent = '正在读取分片 ' + (data.received / 1048576).toFixed(1) + ' / ' + (data.total / 1048576).toFixed(1) + ' MiB'; }
  if (data.type === 'parsing') {$('load-progress').value = 100; $('load-message').textContent = 'SHA256 已通过，正在解压并提取 Case…';}
  if (data.type === 'case') {try {renderCase(data.item); $('case-loading').hidden = true;} catch (error) {showCaseError('Case 展示失败：' + error.message);}}
  if (data.type === 'error') showCaseError(data.message);
};
worker.onerror = () => showCaseError('数据解析线程启动失败，请刷新页面重试');

function openLightbox(images, index) {state.lightbox = {images, index}; updateLightbox(); if (!$('lightbox').open) $('lightbox').showModal();}
function updateLightbox() {
  const {images, index} = state.lightbox, image = images[index], img = $('lightbox-image');
  $('lightbox-title').textContent = image.title || image.tag || '图片预览'; $('lightbox-count').textContent = (index + 1) + ' / ' + images.length;
  $('lightbox-original').href = image.url; $('lightbox-error').hidden = true; img.hidden = false;
  img.referrerPolicy = 'no-referrer'; img.alt = image.title || image.tag || '放大图片';
  loadImage(img, image, {loaded: cached => {$('lightbox-error').hidden = true; $('lightbox-title').textContent = (image.title || image.tag || '图片预览') + (cached ? ' · 二进制缓存' : '');},
    failed: () => {$('lightbox-error').hidden = false; img.hidden = true;}});
  $('lightbox-prev').disabled = index === 0; $('lightbox-next').disabled = index === images.length - 1;
}
$('lightbox-close').onclick = () => $('lightbox').close();
$('lightbox-prev').onclick = () => {if (state.lightbox.index > 0) {state.lightbox.index--; updateLightbox();}};
$('lightbox-next').onclick = () => {if (state.lightbox.index < state.lightbox.images.length - 1) {state.lightbox.index++; updateLightbox();}};
$('lightbox').onclick = event => {if (event.target === $('lightbox')) $('lightbox').close();};
document.addEventListener('keydown', event => {if (!$('lightbox').open) return; if (event.key === 'ArrowLeft') $('lightbox-prev').click(); if (event.key === 'ArrowRight') $('lightbox-next').click();});
$('search-input').addEventListener('input', applyFilter); $('label-filter').addEventListener('change', applyFilter); $('list-more').onclick = appendList;
$('prev-case').onclick = () => {const i = state.index.findIndex(x => x.aidp_item_id === state.selected); if (i > 0) choose(state.index[i - 1].aidp_item_id);};
$('next-case').onclick = () => {const i = state.index.findIndex(x => x.aidp_item_id === state.selected); if (i >= 0 && i < state.index.length - 1) choose(state.index[i + 1].aidp_item_id);};
$('copy-link').onclick = async () => {try {await navigator.clipboard.writeText(location.href); $('copy-link').textContent = '链接已复制';} catch {$('copy-link').textContent = '请复制浏览器地址';} setTimeout(() => $('copy-link').textContent = '复制 Case 链接', 2000);};
$('sidebar-toggle').onclick = () => {const open = $('sidebar').classList.toggle('mobile-open'); $('sidebar-toggle').setAttribute('aria-expanded', String(open));};
window.addEventListener('hashchange', () => {try {const aid = decodeURIComponent(location.hash.slice(1)); if (aid) choose(aid);} catch {showCaseError('URL 中的 Case ID 格式无效');}});

async function start() {
  try {
    const mr = await fetch(new URL('manifest.json', DATA_BASE));
    if (!mr.ok) throw new Error('数据清单暂时无法读取（HTTP ' + mr.status + '）');
    state.manifest = await mr.json();
    if (state.manifest.index !== 'index.json') throw new Error('数据索引路径无效');
    const ir = await fetch(new URL(state.manifest.index, DATA_BASE));
    if (!ir.ok) throw new Error('索引暂时无法读取（HTTP ' + ir.status + '）');
    const indexBytes = await ir.arrayBuffer();
    if (state.manifest.index_sha256) {
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', indexBytes))].map(n => n.toString(16).padStart(2, '0')).join('');
      if (hash !== state.manifest.index_sha256) throw new Error('数据索引 SHA256 校验失败');
    }
    state.index = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(indexBytes));
    if (!state.index.length || state.index.length !== state.manifest.total_records || new Set(state.index.map(x => x.aidp_item_id)).size !== state.index.length || !state.index.every(x => typeof x.aidp_item_id === 'string')) throw new Error('数据索引完整性校验失败');
    $('dataset-status').textContent = state.index.length.toLocaleString() + ' 个 Case · ' + state.manifest.shards.length + ' 个分片';
    $('header-stat').textContent = state.index.length.toLocaleString() + ' 个 Case'; applyFilter();
    let requested; try {requested = decodeURIComponent(location.hash.slice(1));} catch {throw new Error('URL 中的 Case ID 格式无效');}
    choose(requested || state.index[0].aidp_item_id);
  } catch (error) {$('dataset-status').textContent = '数据加载失败'; showCaseError(error.message);}
}
start();
