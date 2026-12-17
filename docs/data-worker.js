const compressedCache = new Map();
let generation = 0;

// A streaming top-level object extractor retains only the selected full Case,
// rather than materializing a 100+ MiB shard and thousands of image metadata.
export async function extractCase(stream, wanted) {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let state = 'start', inString = false, escape = false, keyText = '', key = '', depth = 0;
  let recording = false, chunks = [], doneCase = null;
  function scan(text) {
    let segment = recording ? 0 : -1;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (state === 'value') {
        if (inString) {
          if (escape) escape = false;
          else if (c === '\\') escape = true;
          else if (c === '"') inString = false;
        } else if (c === '"') inString = true;
        else if (c === '{' || c === '[') depth++;
        else if (c === '}' || c === ']') {
          depth--;
          if (depth === 0) {
            if (recording) {
              chunks.push(text.slice(segment, i + 1));
              doneCase = JSON.parse(chunks.join(''));
              return;
            }
            state = 'separator';
          }
        }
      } else if (state === 'key') {
        keyText += c;
        if (escape) escape = false;
        else if (c === '\\') escape = true;
        else if (c === '"') { key = JSON.parse(keyText); state = 'colon'; }
      } else if (/\s/.test(c)) continue;
      else if (state === 'start') { if (c !== '{') throw new Error('分片必须是 JSON 对象'); state = 'key-start'; }
      else if (state === 'key-start') {
        if (c === '}') {state = 'end'; continue;}
        if (c !== '"') throw new Error('分片键格式错误');
        keyText = '"'; state = 'key'; escape = false;
      } else if (state === 'colon') {
        if (c !== ':') throw new Error('分片分隔符错误'); state = 'value-start';
      } else if (state === 'value-start') {
        if (c !== '{') throw new Error('Case 必须是完整对象');
        depth = 1; inString = false; state = 'value';
        recording = key === wanted;
        if (recording) {segment = i; chunks = [];}
      } else if (state === 'separator') {
        if (c === ',') state = 'key-start';
        else if (c === '}') state = 'end';
        else throw new Error('分片对象结构错误');
      }
    }
    if (recording && segment >= 0) chunks.push(text.slice(segment));
  }
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) {scan(decoder.decode()); break;}
      scan(decoder.decode(value, {stream: true}));
      if (doneCase) {await reader.cancel(); return doneCase;}
    }
  } finally { reader.releaseLock(); }
  if (doneCase) return doneCase;
  throw new Error('该分片中未找到 Case：' + wanted);
}

async function fetchShard(info, requestId) {
  if (compressedCache.has(info.file)) {
    const value = compressedCache.get(info.file); compressedCache.delete(info.file); compressedCache.set(info.file, value);
    return value;
  }
  if (!/^shard-\d{3}\.json\.gz$/.test(info.file) || !/^[a-f0-9]{64}$/.test(info.sha256)) throw new Error('分片元数据格式无效');
  const url = new URL(info.url, self.location.href);
  const base = new URL('./data/false-positive-independent/', self.location.href);
  if (url.origin !== base.origin || url.href !== new URL(info.file, base).href) throw new Error('分片路径无效');
  const response = await fetch(url);
  if (!response.ok) throw new Error('分片下载失败（HTTP ' + response.status + '），请重试');
  const reader = response.body.getReader(); let parts = [], size = 0;
  while (true) {
    const {value, done} = await reader.read(); if (done) break;
    parts.push(value); size += value.byteLength;
    if (size > info.compressed_bytes || size > 40 * 1048576) {await reader.cancel(); throw new Error('分片大小超出声明范围');}
    self.postMessage({type: 'progress', requestId, received: size, total: info.compressed_bytes});
  }
  if (size !== info.compressed_bytes) throw new Error('分片大小不一致，未展示数据');
  const bytes = new Uint8Array(size); let offset = 0;
  for (const part of parts) {bytes.set(part, offset); offset += part.byteLength;}
  parts = null;
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
  if (hash !== info.sha256) throw new Error('分片 SHA256 校验失败，未展示数据');
  compressedCache.set(info.file, bytes);
  while (compressedCache.size > 2) compressedCache.delete(compressedCache.keys().next().value);
  return bytes;
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && !('document' in self)) {
  self.onmessage = async ({data}) => {
    const {requestId, aid, shard} = data; generation = requestId;
    try {
      if (typeof DecompressionStream !== 'function') throw new Error('当前浏览器不支持 gzip 解压，请使用新版 Chrome、Edge、Firefox 或 Safari');
      const bytes = await fetchShard(shard, requestId);
      if (requestId !== generation) return;
      self.postMessage({type: 'parsing', requestId});
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const item = await extractCase(stream, aid);
      if (requestId !== generation) return;
      if (typeof item.aidp_item_id !== 'string' || item.aidp_item_id !== aid) throw new Error('Case ID 校验失败');
      self.postMessage({type: 'case', requestId, item});
    } catch (error) { if (requestId === generation) self.postMessage({type: 'error', requestId, message: error.message}); }
  };
}
