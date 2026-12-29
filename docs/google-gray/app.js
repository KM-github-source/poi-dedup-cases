'use strict';
const $ = id => document.getElementById(id);
const paths = {
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM16 16l6 6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5M12 7.5v.1',
  link: 'M9 15l6-6M9.5 6.5l2-2a5.7 5.7 0 0 1 8 8l-3 3a5.7 5.7 0 0 1-7.5.5m5.5 1.5-2 2a5.7 5.7 0 1 1-8-8l3-3a5.7 5.7 0 0 1 7.5-.5',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  type: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2C6 7 6 17 12 22 18 17 18 7 12 2Z',
  locate: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 2v4m0 12v4M2 12h4m12 0h4M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z',
  external: 'M7 17 18 6M7 6h11v11',
  sort: 'M6 3v18l-4-4m4 4 4-4m8 4V3l4 4m-4-4-4 4',
  filter: 'M3 7h5m5 0h8M3 17h10m5 0h3M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', down:'m6 9 6 6 6-6',
  menu: 'M3 5h18M3 12h18M3 19h18', close: 'M5 5l14 14M19 5 5 19',
  zoom: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  photo: 'M2 4h20v16H2zM2 17l5-5 5 5 5-6 5 6M10 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  judge: 'M5 8h14q2 0 2 2v8q0 2-2 2H5q-2 0-2-2v-8q0-2 2-2ZM12 8V3H9M8 13v2m8-2v2M1 12v4m22-4v4',
  person: 'M15 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM3 21v-2a6 6 0 0 1 6-6h3m2 5 3 3 5-6',
  ruler: 'M2 16 16 2l6 6L8 22zM6 12l3 3m1-7 2 2m2-6 3 3',
  layers: 'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
};
function icon(name) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
}
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
const modes = {multimodal:'多模态', static:'规则直判', text:'纯文本'};
const errors = {Yes:'误合并', No:'漏合并'};
const label = answer => answer === 'Yes' ? '同一地点' : '不同地点';
const truth = r => r.audited_status === '1' ? 'Yes' : 'No';
const img = id => `media/${id}.webp`;
const name = side => side.name || '未命名地点';
const originalImages = r => [...new Set(r.sides.flatMap(s => s.photos))];
const metres = m => m >= 1000 ? (m/1000).toFixed(2)+' km' : m.toFixed(m < 1 ? 2 : 1)+' m';
const escapeHTML = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const pill = r => `<span class="pill ${r.final_answer}">${errors[r.final_answer]}</span>`;
const normal = s => s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
let all = [], visible = [], current = null, filter = '', tab = 'original';
let photos = [], indices = [0,0], focusSide = 0, noticeTimer;
function notify(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $('notice').hidden = true, 2300);
}
function drawer(open) {
  document.body.classList.toggle('open', open);
  $('shade').hidden = !open;
  $('menu').setAttribute('aria-expanded', open);
  if (open) $('search').focus();
}
function listRow(r) {
  const pic = originalImages(r)[0];
  return `<button class="case" data-id="${r.id}" aria-current="${r===current}">
    <span class="thumb">${pic?`<img src="${img(pic)}" loading="lazy" alt="">`:icon('photo')}</span>
    <span class="description"><strong dir="auto">${escapeHTML(name(r.sides[0]))}</strong>
      <span dir="auto">${escapeHTML(name(r.sides[1]))}</span>
      <small>#${r.id}<i></i>${metres(r.distance)}${pill(r)}</small>
    </span></button>`;
}
function filterList(preferred, writeHash=true) {
  const q = normal($('search').value.trim());
  const mode = $('mode').value;
  const byMode = all.filter(r => (!mode || mode === r.mode) &&
    (!q || (q.startsWith('#') ? r.id === q.slice(1) : r.search.includes(q))));
  $('filters').innerHTML = ['', 'Yes', 'No'].map(key => {
    const count = key ? byMode.filter(r => r.final_answer===key).length : byMode.length;
    return `<button data-kind="${key}" aria-pressed="${key===filter}">${errors[key] || '全部'} <b>${count}</b></button>`;
  }).join('');
  const order = $('order').value;
  visible = byMode.filter(r => !filter || r.final_answer === filter).sort((a,b) => {
    const cmp = {id:0, photo:b.photoTotal-a.photoTotal, near:a.distance-b.distance, far:b.distance-a.distance};
    return cmp[order] || Number(a.id)-Number(b.id);
  });
  $('num').textContent = `共 ${visible.length} 条`;
  $('modeText').textContent = modes[mode] || '全部判定方式';
  $('orderText').textContent = $('order').selectedOptions[0].textContent;
  $('export').disabled = !visible.length;
  current = visible.find(r => r.id === preferred) || visible[0] || null;
  $('list').innerHTML = visible.map(listRow).join('') || '<div class="empty">没有匹配的案例<button class="reset">清除筛选</button></div>';
  choose(current,writeHash);
}
function choose(r, writeHash=true) {
  current = r;
  if (writeHash) history.replaceState(null,'', location.pathname + location.search + (r ? '#'+r.id : ''));
  for (const el of $('list').querySelectorAll('.case')) {
    const active = el.dataset.id === r?.id;
    el.setAttribute('aria-current',active);
    if(active) el.scrollIntoView({block:'nearest'});
  }
  document.title = (r ? `#${r.id} ${errors[r.final_answer]}` : '误判复盘') + ' · Google Gray | POI Atlas';
  render();
}
function move(n) {
  const next = visible[visible.indexOf(current)+n];
  if (next) choose(next);
}
function reset(preferred) {
  filter = ''; $('search').value = ''; $('mode').value = '';
  filterList(preferred);
}
function maps(s,compact=false) {
  const query = new URLSearchParams({api:'1',query:s.coords?.join(',') || s.name});
  if (s.gid) query.set('query_place_id',s.gid);
  return `<a class="maps" href="https://www.google.com/maps/search/?${escapeHTML(query)}" target="_blank" rel="noopener noreferrer" aria-label="在 Google 地图中打开 ${escapeHTML(s.name)}">${compact?'':'Google 地图'}${icon('external')}</a>`;
}
function fact(symbol,key,value) {
  return `<div class="fact"><span class="symbol">${icon(symbol)}</span><div><span>${key}</span><strong>${value}</strong></div></div>`;
}
function summary(r) {
  const i = visible.indexOf(r);
  const answer = val => `${label(val)} <em>${val}</em>`;
  return `<div class="row heading">
      <h1>案例 <span>#${r.id}</span></h1>${pill(r)}
      <button id="copy" title="复制案例链接" aria-label="复制案例链接">${icon('link')}<span>复制链接</span></button>
      <div class="navigator"><button class="square" id="prev" aria-label="上一条" ${i===0?'disabled':''}>${icon('prev')}</button>
        <span>${i+1} <em>/ ${visible.length}</em></span>
        <button class="square" id="next" aria-label="下一条" ${i===visible.length-1?'disabled':''}>${icon('next')}</button>
      </div>
    </div>
    <section class="summary" aria-label="判定摘要">
      ${fact('judge','最终判定',answer(r.final_answer))}
      ${fact('person','人审结果 · 标签 '+r.audited_status,answer(truth(r)))}
      ${fact('ruler','原始 POI 间距',metres(r.distance))}
      ${fact('layers','判定方式',modes[r.mode])}
    </section>`;
}
function picView(i) {
  const {ids,total,caption} = photos[i];
  const index = indices[i];
  const tag = `<span class="tag"><b>${i?'B':'A'}</b>${caption}</span>`;
  const empty = total ? '此侧 '+total+' 张图片未公开' : '此侧没有图片';
  if (!ids.length) return `<div class="cover placeholder">${tag}${icon('photo')}${empty}</div>`;
  return `<button class="cover" data-zoom="${i}" aria-label="放大${caption}图片">
    <img src="${img(ids[index])}" alt="${escapeHTML(photos[i].title)} · 第 ${index+1} 张">
    ${tag}<span class="enlarge">${icon('zoom')}</span>
    <span class="pager">${icon('photo')}${index+1} / ${ids.length}</span></button>
    <div class="film">${ids.map((id,j) =>
      `<button aria-pressed="${index===j}" data-side="${i}" data-pic="${j}" aria-label="${caption}第 ${j+1} 张"><img src="${img(id)}" loading="lazy" alt=""></button>`
    ).join('')}${total>ids.length ? `<small>共 ${total} 张，公开 ${ids.length} 张</small>`:''}</div>`;
}
function detailLine(symbol, value) {
  return value ? `<div class="line">${icon(symbol)}<span dir="auto">${escapeHTML(value)}</span></div>` : '';
}
function sideCard(r,i) {
  const s = r.sides[i];
  const candidate = tab==='google';
  const input = tab==='input';
  const useGoogle = candidate || (input && r.pair==='google_truth_pair');
  const item = useGoogle ? s.selected : s;
  const caption = (i?'对比':'主') + (useGoogle?' Google 地点':' POI');
  if(!item) return `<article class="side"><div class="cover placeholder"><span class="tag"><b>${i?'B':'A'}</b>${caption}</span>${icon('pin')}此侧未匹配到 Google 地点</div></article>`;
  const show = !input || r.mode === 'multimodal';
  photos[i] = {title:name(item),caption,ids:input?s.inputs:item.photos,total:input?s.inputCount:(candidate?item.n:s.photoCount)};
  const source = item.source==='corr_googles' ? 'B 侧候选' : 'A 侧候选';
  const match = item.match==='matched_google_exact_name' ? '名称完全一致' : 'Google ID 一致';
  const coordinates = item.coords?.map(c=>c.toFixed(6)).join(', ');
  return `<article class="side">
    ${show?`<div class="gallery" id="gallery${i}">${picView(i)}</div>`:`<div class="textTag"><b>${i?'B':'A'}</b>${caption}</div>`}
    <div class="info">
      <h2 dir="auto">${escapeHTML(name(item))}</h2>
      ${detailLine('pin',item.address || '地址未提供')}
      ${detailLine('type',item.type || item.kind)}
      ${detailLine('locate',coordinates)}
      ${useGoogle ? detailLine('link',source+' · '+match) : detailLine('globe',s.sources.join(' · '))}
      ${useGoogle ? `<code class="gid">${escapeHTML(item.gid)}</code>`:''}
      <div class="mapRow">${maps(item)}</div>
    </div></article>`;
}
function candidates(s,i) {
  return `<section class="candidates"><h3>${i?'B':'A'} 侧候选 <span>${s.candidates.length}</span></h3>
    ${s.candidates.map((c,j) => {
      const matched = s.selected?.gid===c.gid;
      return `<div class="candidate ${matched?'match':''}"><span>${j+1}</span>
        <div><strong dir="auto">${escapeHTML(name(c))}</strong>${matched?'<b>已匹配</b>':''}
          <p dir="auto">${escapeHTML(c.address || '地址未提供')}</p>
          <small>${escapeHTML(c.kind || '未提供类目')} · ${c.n} 张图片</small>
          <code class="gid">${escapeHTML(c.gid)}</code></div>${maps(c,true)}</div>`;
    }).join('')}</section>`;
}
function decision(r) {
  if (r.mode==='static') return `<div class="note">${icon('info')}<span>两侧选中了同一 Google Place ID，规则直接判定为 Yes，未调用模型。</span></div>`;
  return `<div class="decision"><strong>模型返回</strong>
    ${r.decisions.map((d,i)=>`<span>Auto ${i?'No':'Yes'} <b>${escapeHTML(d.answer)}</b> · 分值 ${d.score?.toFixed(4) ?? '—'}</span>`).join('')}
    <small>分值取自 prob</small></div>`;
}
function render() {
  const r = current;
  $('detail').scrollTop = 0;
  if (!r) {
    $('detail').innerHTML = '<div class="empty">没有匹配的案例<button class="reset">清除筛选</button></div>';
    return;
  }
  indices = [0,0]; photos = [];
  const count = r.sides.reduce((total,s)=>total+s.candidates.length,0);
  const tabs = {original:'原始 POI',input:'模型输入',google:'Google 候选'};
  const buttons = Object.entries(tabs).map(([key,text]) =>
    `<button data-tab="${key}" aria-pressed="${tab===key}">${text}${key==='google'?`<span>${count}</span>`:''}</button>`).join('');
  let note = '';
  if (tab==='input' && r.mode!=='static') {
    const origin = r.pair === 'google_truth_pair' ? '两侧匹配到的 Google 地点' : '两侧原始 POI';
    note = r.mode==='text' ? '本条只使用文本判断，没有输入图片。' :
      `模型使用${origin}，下方展示实际输入的图片。${r.sharedInputCount ? '两侧另有 '+r.sharedInputCount+' 张共享输入图。':''}`;
  } else if (tab==='google' && r.mode!=='static') {
    note = r.pair === 'google_truth_pair' ? '模型使用下方两个匹配到的 Google 地点。' : '本次判断使用原始 POI，下方为 Google 匹配情况。';
  }
  const staticInput = tab==='input' && r.mode==='static';
  $('detail').innerHTML = `<div class="inner">${summary(r)}
    <div class="tabs" aria-label="切换案例视图">${buttons}</div>
    ${r.mode==='static'?decision(r):''}
    ${note?`<div class="note">${icon('info')}<span>${note}</span></div>`:''}
    ${staticInput?`<button class="see" data-tab="google">查看触发规则的 Google 地点 ${icon('next')}</button>`:
      `<div class="pair">${sideCard(r,0)}${sideCard(r,1)}</div>`}
    ${tab==='google'?`<div class="pair">${r.sides.map(candidates).join('')}</div>`:''}
    ${r.mode!=='static' && tab!=='google'?decision(r):''}
  </div>`;
}
function zoom(side, step=0) {
  focusSide = side;
  const {title,caption,ids} = photos[side];
  const n = ids.length;
  indices[side] = (indices[side]+step+n)%n;
  $('photoTitle').textContent = caption + '  ·  ' + title;
  $('full').src = img(ids[indices[side]]);
  $('full').alt = title;
  $('counter').textContent = `${indices[side]+1} / ${n}`;
  $('lastPic').disabled = $('nextPic').disabled = n<2;
  if (!$('viewer').open) $('viewer').showModal();
}
function updateGallery(i) {
  const gallery = $('gallery'+i);
  if (!gallery || !photos[i]) return;
  gallery.innerHTML = picView(i);
  gallery.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
async function share() {
  try {
    await navigator.clipboard.writeText(location.href);
    notify('已复制案例链接');
  } catch {
    window.prompt('请复制案例链接',location.href);
  }
}
function exportCSV() {
  const data = [['aidp_item_id','poi_name','corr_poi_name','final_answer','audited_status','error_type','distance_m','inference_mode','case_url']];
  for (const r of visible) {
    data.push([r.id,...r.sides.map(s=>s.name),r.final_answer,r.audited_status,errors[r.final_answer],
      r.distance.toFixed(2),r.mode, location.origin+location.pathname+'#'+r.id]);
  }
  function quoted(value) {
    const s = String(value).replace(/"/g,'""');
    return '"' + (/^\s*[=+\-@]/.test(s) ? "'" : '') + s + '"';
  }
  const text = data.map(row=>row.map(quoted).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff'+text], {type:'text/csv;charset=utf-8'}));
  a.download = `google_gray_errors_${visible.length}.csv`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
$('detail').addEventListener('click',event => {
  const el = event.target.closest('button');
  if(!el) return;
  const d = el.dataset;
  if(el.id==='prev') move(-1);
  if(el.id==='next') move(1);
  if(el.id==='copy') share();
  if(el.classList.contains('reset')) reset();
  if(d.tab) { tab = d.tab; render(); }
  if(d.zoom!==undefined) zoom(Number(d.zoom));
  if(d.pic!==undefined) {
    indices[Number(d.side)] = Number(d.pic);
    updateGallery(Number(d.side));
    $('gallery'+d.side).querySelector('[aria-pressed=true]').focus({preventScroll:true});
  }
});
$('viewer').onclose = () => updateGallery(focusSide);
$('lastPic').onclick = () => zoom(focusSide,-1);
$('nextPic').onclick = () => zoom(focusSide,1);
$('help').onclick = () => $('guide').showModal();
$('export').onclick = exportCSV;
$('menu').onclick = () => drawer(true);
$('shade').onclick = $('closeMenu').onclick = () => drawer(false);
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target!==dialog) return;
    const rect = dialog.getBoundingClientRect();
    if(event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom) dialog.close();
  };
});
$('filters').onclick = event => {
  const button = event.target.closest('button');
  if (button) { filter = button.dataset.kind; filterList(); }
};
$('list').onclick = event => {
  const el = event.target.closest('button');
  if (!el) return;
  if (el.classList.contains('reset')) return reset();
  choose(visible.find(r=>r.id===el.dataset.id));
  drawer(false);
};
$('search').oninput = $('order').onchange = $('mode').onchange = () => filterList();
document.addEventListener('keydown',event => {
  if(event.ctrlKey || event.altKey || event.metaKey || $('guide').open) return;
  if(event.key==='Escape') { drawer(false); return; }
  const step = {ArrowRight:1,ArrowLeft:-1}[event.key];
  if(!step || ['INPUT','SELECT'].includes(event.target.tagName)) return;
  if($('viewer').open) zoom(focusSide,step);
  else if (!document.body.classList.contains('open')) move(step);
});
window.addEventListener('hashchange',() => {
  if ($('viewer').open) $('viewer').close();
  reset(location.hash.slice(1));
});
window.matchMedia('(max-width: 900px)').addEventListener('change',()=>drawer(false));
async function init() {
  const response = await fetch('cases.json');
  if (!response.ok) throw Error('数据加载失败');
  all = await response.json();
  for (const r of all) {
    if (!/^\d+$/.test(r.id) || !errors[r.final_answer] || truth(r)===r.final_answer) throw Error('数据校验失败');
    r.photoTotal = originalImages(r).length;
    r.search = normal([r.id,...r.sides.flatMap(s=>[s,...s.candidates].flatMap(c=>[c.name,c.address,c.gid]))].join(' '));
  }
  filterList(location.hash.slice(1));
}
init().catch(err => {
  $('detail').innerHTML = '<div class="empty">无法加载案例，请刷新页面重试。</div>';
  $('num').textContent = '加载失败';
  console.error(err);
});
