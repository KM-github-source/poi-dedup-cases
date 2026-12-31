'use strict';
const $ = id => document.getElementById(id);
const paths = {
  copy: 'M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM4 16H3V5a2 2 0 0 1 2-2h11v1',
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
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const modes={multimodal:'多模态',text:'纯文本',static:'规则直判'};
const branches={acc_rule:'住宿',non_acc_rule:'非住宿',google_truth_rule:'Google 匹配'};
const labels={all:'全部',multi:'多候选',same:'有同图'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const norm=v=>v.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
const title=x=>x.name||'未命名地点';
const dist=m=>m>=1000?(m/1000).toFixed(2)+' km':m.toFixed(m<1?2:1)+' m';
const key=p=>p.aidp_item_id.split('_')[1];
const lookup=g=>g.pairs.flatMap(p=>[p.aidp_item_id,p.corr_id,p.sides[0].source,p.sides[0].thirdId,...p.sides.flatMap(s=>[s.name,s.address]),...p.google.flat().flatMap(s=>[s.name,s.gid])]);
const selectionType=p=>p.usesGoogle?'adopted':p.supplemental!=null?'supplement':'skipped';
const sourceLabel=(side,index)=>(side?'B':'A')+(index+1);
const choiceFor=(p,i)=>{
  const ref=p.selected[i];
  return ref?p.google[ref.side][ref.index]:null;
};
let all=[], visible=[], group, pair, tab='poi', category='all', query='', mode='', timer;
let files={}, mediaStatus='', pending, thumbs={}, selected=[0,0,0], galleries=[], activeSide=0;
function notify(s){
  $('notice').textContent=s;
  $('notice').hidden=false;
  clearTimeout(timer);
  timer=setTimeout(()=>$('notice').hidden=true,2200);
}
function drawer(open){
  document.body.classList.toggle('open',open);
  $('menu').setAttribute('aria-expanded',String(open));
  $('shade').hidden=!open;
  if(open) $('search').focus();
}
function matches(p){
  return (!mode||p.mode===mode||selectionType(p)===mode)&&(!query||norm(lookup({pairs:[p]}).join(' ')).includes(query));
}
function row(g){
  const thumbnail=thumbs[g.id];
  return `<button class="case" data-id="${g.id}" aria-current="${group===g}">
      <span class="thumb">${thumbnail?`<img alt="" loading="lazy" src="data:image/webp;base64,${thumbnail}">`:icon('pin')}</span>
      <span class="description"><strong dir="auto">${esc(g.name)}</strong><span>${g.id}</span>
      <small>${g.total} 条记录<i></i>${g.unique} 个候选${g.same?' <b class="tiny">有同图</b>':''}</small></span>
    </button>`;
}
function renderList(){
  $('list').innerHTML=visible.map(row).join('')||'<div class="empty">没有匹配的案例<button class="reset">清空筛选</button></div>';
}
function reset(preferred){
  category='all';
  $('search').value=$('mode').value='';
  filter(preferred);
}
function filter(preferred){
  query=norm($('search').value.trim().replace(/^#/,''));
  mode=$('mode').value;
  const result=all.filter(g=>(!query||g.search.includes(query))&&g.pairs.some(matches));
  const fits=(g,v)=>v==='all'||(v==='multi'?g.unique>1:g.same);
  $('filters').innerHTML=Object.entries(labels).map(([v,name])=>
    `<button data-kind="${v}" aria-pressed="${v===category}">${name} <b>${result.filter(g=>fits(g,v)).length}</b></button>`
  ).join('');
  const order=$('order').value;
  visible=result.filter(g=>fits(g,category)).sort((a,b)=>
    ({hits:b.total-a.total,near:a.min-b.min,dist:b.max-a.max}[order]||a.order-b.order));
  $('num').textContent=`${visible.length} 个案例`;
  $('modeText').textContent=$('mode').selectedOptions[0].textContent;
  $('orderText').textContent=$('order').selectedOptions[0].textContent;
  $('export').disabled=!visible.length;
  renderList();
  const g=visible.find(g=>g.id===preferred?.split('_')[0])||visible[0];
  choose(g,preferred);
}
function choose(g,preferred){
  if($('viewer').open)$('viewer').close();
  if(group!==g){
    pending?.abort();
    for(const url of Object.values(files))URL.revokeObjectURL(url);
    files={}; mediaStatus=g?.media?'loading':'empty';
    group=g;
    if(group?.media) readMedia(group);
  }
  for(const el of $('list').querySelectorAll('.case')){
    const on=el.dataset.id===g?.id;
    el.setAttribute('aria-current',on);
    if(on)el.scrollIntoView({block:'nearest'});
  }
  pair=g?.pairs.find(p=>p.aidp_item_id===preferred)||g?.pairs.find(matches)||g?.pairs[0];
  render();
}
function move(n){
  const g=visible[visible.indexOf(group)+n];
  if(g)choose(g);
}
// Each pack holds only this case's public previews. The offsets refer to raw WebP bytes.
async function readMedia(g){
  const controller=new AbortController();
  pending=controller;
  try{
    const res=await fetch(`media/${g.media}.bin`,{signal:controller.signal});
    if(!res.ok)throw Error('load');
    const blob=await res.blob();
    if(controller!==pending||group!==g)return;
    const ranges=Object.entries(g.offsets);
    if(ranges.some(([, [start,size]])=>start+size>blob.size))throw Error('size');
    for(const [id,[start,size]] of ranges){
      files[id]=URL.createObjectURL(blob.slice(start,start+size,'image/webp'));
    }
    mediaStatus='ready';
  }catch(error){
    if(controller.signal.aborted||group!==g)return;
    mediaStatus='error';
  }
  if(group===g)renderContent();
}
function fact(symbol,k,v){
  return `<div class="fact"><span class="symbol">${icon(symbol)}</span><div><span>${k}</span><strong>${v}</strong></div></div>`;
}
function heading(g,p){
  const index=visible.indexOf(g);
  const counts=g.counts;
  const n=counts.Yes+(counts.No||0)+(counts.Uncertain||0);
  return `<div class="row heading">
    <div class="caseTitle"><div class="row"><span class="badge">误合并</span><span class="caseCode">Case ${g.id}</span></div>
    <h1 dir="auto">${esc(g.name)}</h1></div>
    <div class="toolbar"><button id="copy" aria-label="复制本条链接" title="复制本条链接">${icon('link')}<span>复制链接</span></button>
    <div class="navigator"><button class="square" id="prev" aria-label="上一个案例" ${index===0?'disabled':''}>${icon('prev')}</button>
    <span>${index+1} <em>/ ${visible.length}</em></span>
    <button class="square" id="next" aria-label="下一个案例" ${index===visible.length-1?'disabled':''}>${icon('next')}</button></div></div>
    </div>
    <section class="summary" aria-label="判定摘要">
      ${fact('person','评估真值','No <em>不合并</em>')}
      ${fact('judge','最终判定','Yes <em>合并</em>')}
      ${fact('ruler','两地距离',dist(p.distance))}
      ${fact('layers','判定方式',modes[p.mode])}
    </section>
    <div class="pickrow">
      <label for="pick" class="pickLabel">误判记录 <b>${counts.Yes}/${n}</b></label>
      <div class="picker">
        <select id="pick" aria-label="切换误判记录">${g.pairs.map((x,i)=>
          `<option value="${x.aidp_item_id}" ${x===p?'selected':''}>#${key(x)}　${esc(title(x.sides[1]))}　·　${dist(x.distance)}　·　${modes[x.mode]}　·　ID ${x.corr_id}</option>`).join('')}
        </select>
        ${icon('down')}
      </div>
      <div class="navigator smallnav">
        <button class="square" id="prevPair" title="上一条误判记录" aria-label="上一条误判记录" ${p===g.pairs[0]?'disabled':''}>${icon('prev')}</button>
        <span>${g.pairs.indexOf(p)+1} <em>/ ${g.total}</em></span>
        <button class="square" id="nextPair" title="下一条误判记录" aria-label="下一条误判记录" ${p===g.pairs[g.total-1]?'disabled':''}>${icon('next')}</button>
      </div>
    </div>`;
}
function truthSummary(p,i){
  const s=p.sides[i],id=i?p.corr_id:s.thirdId;
  const ref=p.selected[i],candidate=choiceFor(p,i);
  const state=ref?(i===p.supplemental?'supplement':'adopted'):'skipped';
  const labels={adopted:'已选中',supplement:'仅作补充',skipped:'未选中'};
  const reasons={
    separate_acc_rule:'住宿规则未触发真值匹配',
    no_google_only_side:'两侧均非仅有 Google 源，未触发匹配',
    incomplete_google_truth_pair:'缺少 Google 源 ID，未匹配到真值'
  };
  const usage=state==='supplement'?'仍比较原 POI':p.mode==='static'?'规则直判':'模型输入';
  const method=ref?.method==='matched_google_exact_name'?'名称匹配':'来源 ID 匹配';
  const slot=ref?sourceLabel(ref.side,ref.index):'';
  const label=i?'对比 POI ID':'主 POI 三方 ID';
  return `<section class="identity" aria-label="${label}与真值选择">
    <div class="idline">
      <span class="sideKey">${i?'B':'A'}</span><strong>${label}</strong>
      <button type="button" class="identifier" title="复制${label}" data-copyid="${esc(id)}" aria-label="复制${label} ${esc(id)}">
        ${i?'':`<span>${esc(s.source)}</span>`}<b>${esc(id)}</b>${icon('copy')}
      </button>
      ${i?'':'<small>内部 ID 未提供</small>'}
    </div>
    <div class="truthline">
      <span class="outcome ${state}">${labels[state]}</span>
      <span class="why">${ref?`${slot} · ${method} · ${usage}`:reasons[p.selectionReason]}</span>
      <button class="openSet" data-tab="google" data-set="${i}" aria-label="查看${i?'对比':'主'} POI 候选真值">候选真值 ${p.google[i].length}${icon('next')}</button>
    </div>
    ${ref?`<button class="chosen" data-tab="google" data-slot="${slot}" title="定位到候选 ${slot}">
      <span dir="auto">${esc(title(candidate))}</span><span class="placeId">${esc(candidate.gid)}</span>
    </button>`:''}
  </section>`;
}
function render(){
  selected=[0,0,0];
  $('detail').scrollTop=0;
  const id=pair?.aidp_item_id;
  history.replaceState(null,'',location.pathname+location.search+(id?'#'+id:''));
  if(!pair){
    $('detail').innerHTML='<div class="empty">没有匹配的案例<button class="reset">清空筛选</button></div>';
    return;
  }
  document.title=group.name+' · 周测误合并 | POI Case Atlas';
  $('detail').innerHTML=`<div class="inner">${heading(group,pair)}
    <div class="pair identities">${truthSummary(pair,0)}${truthSummary(pair,1)}</div>
    <div class="tabs" id="tabs" aria-label="切换视图"></div>
    <div id="panels"></div></div>`;
  renderContent();
}
function field(symbol,text){
  return text?`<div class="line">${icon(symbol)}<span dir="auto">${esc(text)}</span></div>`:'';
}
function coords(x){return x.coords?.map(n=>n.toFixed(6)).join(', ')}
function more(s,i){
  const names=['状态','营业状态','风险评级','是否存在'];
  const sources=Object.entries(s.sources);
  return `<details class="more"><summary>状态与图片来源 ${icon('down')}</summary>
    <dl>${s.status.map((v,i)=>`<div><dt>${names[i]}</dt><dd>${esc(v||'未知')}</dd></div>`).join('')}</dl>
    <div class="sources">${sources.map(([k,v])=>`<span>${esc(k)} <b>${v}</b></span>`).join('')||'未记录来源数量'}</div>
  </details>`;
}
function gallery(i){
  const {ids,n,caption,name}=galleries[i];
  const j=selected[i];
  const tag=`<span class="tag"><b>${i===2?'=':i?'B':'A'}</b>${caption}</span>`;
  const alt=!ids.length?(n?`${n} 张图片未公开`:'没有图片'):(mediaStatus==='error'?'图片加载失败':'正在加载图片…');
  if(!ids.length||!files[ids[j]])return `<div class="cover placeholder">${tag}${icon('photo')}${alt}
    ${ids.length&&mediaStatus==='error'?'<button class="retry reset">重试</button>':''}</div>`;
  return `<button class="cover" data-zoom="${i}" aria-label="放大${caption}">
    <img src="${files[ids[j]]}" alt="${esc(name)} · 第 ${j+1} 张">
    ${tag}<span class="enlarge">${icon('zoom')}</span><span class="pager">${icon('photo')}${j+1} / ${ids.length}</span></button>
    <div class="film">${ids.map((id,k)=>`<button aria-pressed="${k===j}" data-side="${i}" data-pic="${k}" aria-label="${caption}第 ${k+1} 张"><img src="${files[id]}" alt=""></button>`).join('')}</div>
    ${n!==ids.length?`<div class="withheld">原有 ${n} 张，当前可查看 ${ids.length} 张</div>`:''}`;
}
function side(i){
  const input=tab==='input';
  const s=pair.sides[i],choice=pair.selected[i];
  const matched=input&&pair.usesGoogle;
  const data=matched?pair.google[choice.side][choice.index]:s;
  const info=input?pair.inputs[i]:s.photos;
  const caption=(i?'对比':'主')+(matched?' Google 地点':' POI');
  galleries[i]={...info,name:title(data),caption};
  return `<article class="side">
    <div class="gallery" id="gallery${i}">${gallery(i)}</div>
    <div class="info">
      <h2 dir="auto">${esc(title(data))}</h2>
      ${field('pin',data.address||'未提供地址')}
      ${field('type',data.category||data.kind)}
      ${field('locate',coords(data))}
      ${matched?field('link',data.gid):''}
      ${matched?'':more(s,i)}
    </div></article>`;
}
function shared(epoch){
  const info=epoch?pair.inputs[2]:pair.same;
  galleries[2]={...info,caption:epoch?'共享输入':'相同关键图',name:group.name};
  if(!info.n)return `<div class="empty">${icon('photo')}本条记录没有相同关键图</div>`;
  return `<section class="shared">
    <h3>${epoch?'共享输入图片':'相同关键图'} <em>· ${info.n} 张</em></h3>
    <div class="gridpics">${info.ids.map((id,j)=>files[id]?`<button data-zoom="2" data-index="${j}" aria-label="放大第 ${j+1} 张"><img src="${files[id]}" alt="图片 ${j+1}"><span>${icon('zoom')}</span></button>`:'').join('')}</div>
    ${info.ids.length!==info.n?`<p class="withheld">其中 ${info.n-info.ids.length} 张未公开</p>`:''}
    ${info.ids.length&&mediaStatus==='error'?'<button class="retry reset">加载失败，重试</button>':info.ids.length&&mediaStatus==='loading'?'正在加载…':''}
  </section>`;
}
function candidates(side){
  const items=pair.google[side];
  return `<section class="candidates" id="set${side}" tabindex="-1"><h3>${side?'B · 对比 POI':'A · 主 POI'} 候选真值 <span>${items.length}</span></h3>
    ${items.map((c,i)=>{
      const targets=pair.selected.flatMap((s,j)=>s&&s.side===side&&s.index===i?[j]:[]);
      const slot=sourceLabel(side,i),extra=targets.includes(pair.supplemental);
      return `<div id="slot${slot}" tabindex="-1" class="candidate ${targets.length?(extra?'extra':'match'):''}"><span>${slot}</span>
       <div><strong dir="auto">${esc(title(c))}</strong>
       ${targets.map(j=>`<b>${j?'对比侧':'主侧'}${pair.supplemental===j?'仅作补充':'选中'}</b>`).join('')}
       <p dir="auto">${esc(c.address||'未提供地址')}</p>
       <small>${esc([c.kind,c.status,c.count+' 张关键图'].filter(Boolean).join(' · '))}</small>
       <p>${esc(coords(c))}</p><code class="gid">${esc(c.gid)}</code></div></div>`;
    }).join('')||'<div class="empty">此侧没有 Google 候选</div>'}</section>`;
}
function note(text){return `<div class="note">${icon('info')}<span>${text}</span></div>`}
function decision(){
  if(pair.mode==='static')return note('两侧匹配到同一个 Google Place ID，规则直接判定 Yes，未调用模型。');
  return `<div class="decision"><strong>模型返回</strong>${pair.decisions.map((d,i)=>
    `<span>Auto ${i?'No':'Yes'}　<b>${esc(d.answer)}</b> · 分值 ${d.score?.toFixed(4)??'—'}</span>`).join('')}<small>${branches[pair.branch]} · prob</small></div>`;
}
function renderContent(){
  if(!pair||!$('tabs'))return;
  galleries=[];
  const tabs={poi:'地点对比',same:`相同图片 <span>${pair.same.n}</span>`,input:'模型输入',google:`候选真值 <span>${pair.google.flat().length}</span>`};
  $('tabs').innerHTML=Object.entries(tabs).map(([v,t])=>`<button data-tab="${v}" aria-pressed="${v===tab}">${t}</button>`).join('');
  const isInput=tab==='input',isGoogle=tab==='google';
  let html='';
  if(pair.mode==='static')html+=decision();
  if(tab==='same')html+=shared(false);
  else if(isGoogle){
    html+=note('A、B 分别为主侧和对比侧的 Google 候选列表。两侧都能从任一列表中选取，标记对应实际选中的那一项。')+`<div class="pair">${candidates(0)}${candidates(1)}</div>`;
  }else if(isInput&&pair.mode==='static'){
    html+='<button class="see" data-tab="google">查看规则匹配的 Google 地点 →</button>';
  }else{
    if(isInput) html+=note(pair.mode==='text'?'本条使用纯文本判断，无图片输入。':(pair.usesGoogle?'本次使用匹配到的 Google 地点。':pair.supplemental!=null?'本次比较原始 POI，并用对比侧选中的 Google 地点补充文字信息。':'本次使用原始 POI 对。')+'下方只展示实际输入的图片。');
    html+=`<div class="pair">${side(0)}${side(1)}</div>`;
    if(isInput&&pair.inputs[2].n)html+=shared(true);
    if(pair.mode!=='static')html+=decision();
    if(!isInput)html+=`<div class="pair inlineCandidates">${candidates(0)}${candidates(1)}</div>`;
  }
  $('panels').innerHTML=html;
}

function showImage(side,step=0){
  const g=galleries[side];
  if(!g?.ids.length||mediaStatus!=='ready')return;
  activeSide=side;
  const n=g.ids.length;
  selected[side]=(selected[side]+step+n)%n;
  $('photoTitle').textContent=g.caption+' · '+g.name;
  $('full').src=files[g.ids[selected[side]]];
  $('full').alt=g.name;
  $('counter').textContent=`${selected[side]+1} / ${n}`;
  $('lastPic').disabled=$('nextPic').disabled=n===1;
  if(!$('viewer').open)$('viewer').showModal();
}
function repaint(i){
  const el=$('gallery'+i);
  if(el&&galleries[i]){
    el.innerHTML=gallery(i);
    el.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
}
function jump(n){
  const next=group.pairs[group.pairs.indexOf(pair)+n];
  if(next)choose(group,next.aidp_item_id);
}
async function share(){
  try{
    await navigator.clipboard.writeText(location.href);
    notify('已复制当前误判记录的链接');
  }catch{window.prompt('复制当前链接',location.href)}
}
function exportCSV(){
  const rows=[['case_id','aidp_item_id','corr_id','poi_name','corr_poi_name','ground_truth','final_answer','distance_m','inference_mode','same_img_count','link']];
  for(const g of visible)for(const p of g.pairs){
    if(!matches(p))continue;
    rows.push(["'"+g.id,"'"+p.aidp_item_id,"'"+p.corr_id,...p.sides.map(s=>s.name),'No',p.final_answer,p.distance,p.mode,p.same.n,
      location.origin+location.pathname+'#'+p.aidp_item_id]);
  }
  function cell(v){
    const s=String(v).replace(/"/g,'""');
    return '"'+(/^\s*[=+\-@]/.test(s)?"'":'')+s+'"';
  }
  const csv=rows.map(r=>r.map(cell).join(',')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
  a.download=`weekly_no_errors_${rows.length-1}.csv`;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2500);
}
$('detail').onchange=e=>{if(e.target.id==='pick')choose(group,e.target.value)};
$('detail').onclick=e=>{
  const el=e.target.closest('button');
  if(!el)return;
  const d=el.dataset;
  if(d.copyid){
    navigator.clipboard.writeText(d.copyid).then(()=>notify('已复制 ID')).catch(()=>window.prompt('复制 ID',d.copyid));
    return;
  }
  if(el.id==='copy')share();
  if(el.id==='prev')move(-1);
  if(el.id==='next')move(1);
  if(el.id==='prevPair')jump(-1);
  if(el.id==='nextPair')jump(1);
  if(el.classList.contains('retry')){
    mediaStatus='loading';renderContent();readMedia(group);return;
  }
  if(el.classList.contains('reset'))reset();
  if(d.tab){
    tab=d.tab;
    selected=[0,0,0];
    renderContent();
    const target=d.slot?$('slot'+d.slot):d.set!==undefined?$('set'+d.set):null;
    if(target){
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'nearest'});
    }
  }
  if(d.zoom!==undefined){
    if(d.index!==undefined)selected[2]=Number(d.index);
    showImage(Number(d.zoom));
  }
  if(d.pic!==undefined){
    selected[d.side]=Number(d.pic);repaint(Number(d.side));
    $('gallery'+d.side).querySelector('[aria-pressed=true]').focus({preventScroll:true});
  }
};
$('viewer').onclose=()=>repaint(activeSide);
$('lastPic').onclick=()=>showImage(activeSide,-1);
$('nextPic').onclick=()=>showImage(activeSide,1);
$('help').onclick=()=>$('guide').showModal();
$('menu').onclick=()=>drawer(true);
$('closeMenu').onclick=$('shade').onclick=()=>drawer(false);
$('export').onclick=exportCSV;
document.querySelectorAll('dialog').forEach(dialog=>{
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.onclick=e=>{
    if(e.target!==dialog)return;
    const rect=dialog.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dialog.close();
  };
});
$('list').onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  if(b.classList.contains('reset'))return reset();
  choose(visible.find(g=>g.id===b.dataset.id));drawer(false);
};
$('filters').onclick=e=>{
  const b=e.target.closest('button');
  if(b){category=b.dataset.kind;filter()}
};
$('search').oninput=$('order').onchange=$('mode').onchange=()=>filter();
$('search').onkeydown=e=>{if(e.key==='Enter'&&visible.length)drawer(false)};
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||$('guide').open)return;
  if(e.key==='Escape'){drawer(false);return}
  const step={ArrowLeft:-1,ArrowRight:1}[e.key];
  if(!step||['INPUT','SELECT'].includes(e.target.tagName))return;
  if($('viewer').open)showImage(activeSide,step);
  else if(!document.body.classList.contains('open'))move(step);
});
window.addEventListener('hashchange',()=>reset(location.hash.slice(1)));
window.matchMedia('(max-width:900px)').addEventListener('change',()=>drawer(false));
async function init(){
  const response=await fetch('cases.json?v=truth2');
  if(!response.ok)throw Error('数据读取失败');
  all=await response.json();
  all.forEach((g,i)=>{
    if(!/^\d+$/.test(g.id)||g.pairs.some(p=>p.final_answer!=='Yes'||!p.aidp_item_id.startsWith(g.id+'_')))throw Error('数据格式异常');
    g.name=title(g.pairs[0].sides[0]);g.order=i;
    g.unique=new Set(g.pairs.map(p=>p.corr_id)).size;
    g.total=g.pairs.length;g.same=g.pairs.some(p=>p.same.n);
    g.min=Math.min(...g.pairs.map(p=>p.distance));
    g.max=Math.max(...g.pairs.map(p=>p.distance));
    g.search=norm(lookup(g).join(' '));
  });
  filter(location.hash.slice(1));
  try{
    const res=await fetch('thumbs.json');
    if(res.ok){thumbs=await res.json();renderList()}
  }catch{/* Fallback icons preserve navigation. */}
}
init().catch(err=>{
  $('detail').innerHTML='<div class="empty">案例数据读取失败，请刷新重试。</div>';
  $('num').textContent='加载失败';console.error(err);
});
