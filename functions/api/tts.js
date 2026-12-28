/**
 * functions/api/tts.js — 小具云端语音合成代理（POST /api/tts）
 *
 * 用微软 Edge 朗读的免费神经语音 zh-CN-XiaoxiaoNeural（晓晓），
 * 经 WebSocket 连 speech.platform.bing.com，无需 key。
 * 这是非官方接口：微软改协议/封 IP 时会失效——前端收到非 200 会自动
 * 回退浏览器 speechSynthesis，不会哑巴。2026-12-29 本地实测可合成
 * （v1 token 已被微软拒绝，必须用 v2 Sec-MS-GEC，见下方算法）。
 * 线上 502 修复（同日）：Workers 出站握手不能带 Origin 头——本地 Node
 * 桥接带 chrome-extension Origin 能通，但 Cloudflare 出口带它被微软拒
 * （社区可跑的 Workers 实现 DIYgod/cloudflare-edge-tts 明确断言不发
 * Origin）。现按其做法：不发 Origin、补齐浏览器头、双端点依次尝试
 * （speech.platform.bing.com → api.msedgeservices.com）。
 * 响应头 x-tts-stage 标记走到哪一步（端点名/上游状态码），不含敏感信息，
 * 方便线上定位；错误正文仍是友好文案。
 * 防滥用：Origin 限本站、文本 ≤600 字、每 IP 每分钟 20 次。
 * 请求 { text } → 返回 audio/mpeg。
 */

// Sec-MS-GEC v2 token — ported from edge-tts 7.4.3 drm.py (MIT, rany2/edge-tts)
const TRUSTED_CLIENT_TOKEN='6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const WIN_EPOCH=11644473600;
const SHA256_INITIAL=[0x6A09E667,0xBB67AE85,0x3C6EF372,0xA54FF53A,0x510E527F,0x9B05688C,0x1F83D9AB,0x5BE0CD19];
const SHA256_STATE=[0xFD9FBEA2,0x91243CE7,0xBE499094,0xCD2E1E0A,0x6C006F49,0x04BD35AB,0xFEB0A7E4,0x03EFFBD2];
const SHA256_SCHEDULE=[0xEB24BF9E,0x1558691F,0xA0C09EE2,0x0CFA32BA,0xA622EE8C,0xD1DD9491,0xC0DD25A0,0xF9E70AB6,0xF0C31573,0x7058CE4E,0x7188E606,0x00E5AB33,0xD258B060,0x72766564];
const K=[0x428A2F98,0x71374491,0xB5C0FBCF,0xE9B5DBA5,0x3956C25B,0x59F111F1,0x923F82A4,0xAB1C5ED5,0xD807AA98,0x12835B01,0x243185BE,0x550C7DC3,0x72BE5D74,0x80DEB1FE,0x9BDC06A7,0xC19BF174,0xE49B69C1,0xEFBE4786,0x0FC19DC6,0x240CA1CC,0x2DE92C6F,0x4A7484AA,0x5CB0A9DC,0x76F988DA,0x983E5152,0xA831C66D,0xB00327C8,0xBF597FC7,0xC6E00BF3,0xD5A79147,0x06CA6351,0x14292967,0x27B70A85,0x2E1B2138,0x4D2C6DFC,0x53380D13,0x650A7354,0x766A0ABB,0x81C2C92E,0x92722C85,0xA2BFE8A1,0xA81A664B,0xC24B8B70,0xC76C51A3,0xD192E819,0xD6990624,0xF40E3585,0x106AA070,0x19A4C116,0x1E376C08,0x2748774C,0x34B0BCB5,0x391C0CB3,0x4ED8AA4A,0x5B9CCA4F,0x682E6FF3,0x748F82EE,0x78A5636F,0x84C87814,0x8CC70208,0x90BEFFFA,0xA4506CEB,0xBEF9A3F7,0xC67178F2];
const SHA256_ADJUSTMENT=0xC9DC06A7;
const BLOCK_K=K.slice(); BLOCK_K[14]=SHA256_ADJUSTMENT;
const SIGMA0_ADJ=0x059C0B80, SIGMA1_ADJ=0x000B92C0;
const CS64_COEF=[[0xE82E91B1,0xB32700D0],[0x44DE24C6,0x88DFF51D],[0x3BEB65BC,0x29514038],[0xC89C5933,0xB328CBDF],[0x8D1EC211,0xD405B4D5],[0x314EF5D5,0x26E55F3C],[0xE92491B1,0x607801C6],[0xF0A5B9D5,0x82B2C1FB],[0x06064CF3,0xFA51A3DA],[0xDA79FA60,0x207CC464],[0xBED20560,0x3C3C74F3],[0x89F9C9F8,0xD2D14B61],[0x35FA38C6,0xBB04A2C1],[0xCB49E3C6,0xC5626167]];
const CS64_FACTOR=0x82893933, CS64_ADJ0=0xF2F90B1A, CS64_ADJ1=0x0B1A0000;
const M=0xFFFFFFFF;
const u32=x=>x>>>0;
const add=(...xs)=>xs.reduce((a,b)=>(a+b)>>>0,0);
function rol16(v){v>>>=0;return ((v<<16)|(v>>>16))>>>0;}
function sigma0(v){return ((v>>>7)^(v<<25)^(v>>>18)^(v<<14)^(v>>>3))>>>0;}
function sigma1(v){return ((v>>>17)^(v<<15)^(v>>>19)^(v<<13)^(v>>>10))>>>0;}
function wordsLe4Even(data){
  const padded=data.slice();
  while(padded.length%4) padded.push(0);
  if(!padded.length) return [];
  const words=[];
  for(let i=0;i<padded.length;i+=4) words.push((padded[i]|(padded[i+1]<<8)|(padded[i+2]<<16)|(padded[i+3]<<24))>>>0);
  if(words.length%2) words.push(0);
  return words;
}
function sha256Rounds(state,words,firstRound=0){
  let [a,b,c,d,e,f,g,h]=state;
  const constants=firstRound===14?BLOCK_K:K;
  for(let i=firstRound;i<64;i++){
    const S1=((e>>>6)|(e<<26))^((e>>>11)|(e<<21))^((e>>>25)|(e<<7));
    const ch=(e&f)^(~e&g);
    const t1=add(h,S1>>>0,ch>>>0,constants[i],words[i]);
    const S0=((a>>>2)|(a<<30))^((a>>>13)|(a<<19))^((a>>>22)|(a<<10));
    const maj=(a&b)^(a&c)^(b&c);
    const t2=add(S0>>>0,maj>>>0);
    h=g;g=f;f=e;e=add(d,t1);d=c;c=b;b=a;a=add(t1,t2);
  }
  return [a,b,c,d,e,f,g,h];
}
function expandSchedule(words,firstWord=16){
  for(let i=firstWord;i<64;i++){
    const x=words[i-2],y=words[i-15];
    const s1=((x>>>17)^(x<<15)^(x>>>19)^(x<<13)^(x>>>10))>>>0;
    const s0=((y>>>7)^(y<<25)^(y>>>18)^(y<<14)^(y>>>3))>>>0;
    words.push(add(s1,words[i-7],s0,words[i-16]));
  }
}
function sha256Init(data){
  const words=new Array(14).fill(0);
  words.push(((data[0]<<16)|(data[1]<<8)|data[2])>>>0);
  words.push(((data[3]<<24)|(data[4]<<16)|(data[5]<<8)|data[6])>>>0);
  for(let i=16;i<30;i++){
    let v=SHA256_SCHEDULE[i-16];
    if(i-2>=14) v=add(v, i===16 ? (sigma1(words[i-2])^SIGMA1_ADJ)>>>0 : sigma1(words[i-2]));
    if(i-7>=14) v=add(v,words[i-7]);
    if(i-15>=14) v=add(v, i===29 ? (sigma0(words[i-15])^SIGMA0_ADJ)>>>0 : sigma0(words[i-15]));
    words.push(v);
  }
  words.push(add(sigma1(words[28]),words[23],sigma0(words[15]),words[14],SHA256_ADJUSTMENT,(0x100000000-K[14])>>>0));
  expandSchedule(words,31);
  const working=sha256Rounds(SHA256_STATE,words,14);
  return SHA256_INITIAL.map((x,i)=>add(x,working[i]));
}
function sha256Digest(data){
  const length=57+data.length;
  const padded=data.slice(7);
  padded.push(0x80);
  const zeros=((55-length)%64+64)%64;
  for(let i=0;i<zeros;i++) padded.push(0);
  const bitLen=length*8;
  for(let i=7;i>=0;i--) padded.push(Math.floor(bitLen/Math.pow(256,i))%256);
  let state=sha256Init(data.slice(0,7));
  for(let off=0;off<padded.length;off+=64){
    const words=[];
    for(let i=0;i<16;i++){const j=off+i*4;words.push(((padded[j]<<24)|(padded[j+1]<<16)|(padded[j+2]<<8)|padded[j+3])>>>0);}
    expandSchedule(words);
    const working=sha256Rounds(state,words);
    state=state.map((x,i)=>add(x,working[i]));
  }
  const out=[];
  for(const w of state) out.push((w>>>24)&255,(w>>>16)&255,(w>>>8)&255,w&255);
  return out;
}
function cs64Digest(data,digest){
  let keyA=(digest[0]|(digest[1]<<8)|(digest[2]<<16)|(digest[3]<<24))>>>0;
  let keyB=(digest[4]|(digest[5]<<8)|(digest[6]<<16)|(digest[7]<<24))>>>0;
  keyA=(keyA|1)>>>0; keyB=(keyB|1)>>>0;
  const factors=[Math.imul(keyA,CS64_FACTOR)>>>0,Math.imul(keyB,CS64_FACTOR)>>>0];
  const terms=CS64_COEF.map(([coef],i)=>Math.imul(coef,factors[i%2])>>>0);
  const offsets=CS64_COEF.map(([,off])=>off>>>0);
  const words=wordsLe4Even([0,...data]);
  words.forEach((word,index)=>{
    let term=Math.imul(word,index%2===0?keyA:keyB)>>>0;
    let offset=Math.imul(rol16(word),index%2===0?0xEF0569FB:0xC31713DB)>>>0;
    if(index===0){
      term=add(term,Math.imul(CS64_ADJ0,factors[0])>>>0);
      offset=add(offset,CS64_ADJ1);
    }
    terms.push(term);offsets.push(offset);
  });
  let swapAcc=0,swapLast=0,state=0,acc=0;
  for(let i=0;i<terms.length;i+=2){
    const x=terms[i],y=terms[i+1];
    let t=rol16(add(offsets[i],x));
    let q=Math.imul(t,0x76F50F34)>>>0;
    swapAcc=add(swapAcc,add(Math.imul(rol16(q),0xC3EFEA97)>>>0,q));
    t=rol16(add(offsets[i+1],y));
    q=Math.imul(t,0x1881CE3C)>>>0;
    swapLast=add(Math.imul(rol16(q),0x35BD1EC9)>>>0,q);
    swapAcc=add(swapAcc,swapLast);
    state=add(Math.imul(state,keyA)>>>0,x);
    state=Math.imul(rol16(state),0xCF98B111)>>>0;
    state=Math.imul(rol16(state),0x87085B9F)>>>0;
    state=Math.imul(rol16(state),0x12CEB96D)>>>0;
    state=Math.imul(rol16(state),0x257E1D83)>>>0;
    acc=add(acc,state);
    t=add(Math.imul(state,keyB)>>>0,y);
    t=Math.imul(rol16(t),0xA27416F5)>>>0;
    t=Math.imul(rol16(t),0xD38396FF)>>>0;
    state=Math.imul(rol16(Math.imul(rol16(t),0x7C932B89)>>>0),0xBFA49F69)>>>0;
    acc=add(acc,state);
  }
  return [(swapLast^state)>>>0,(swapAcc^acc)>>>0];
}
const hex=bytes=>bytes.map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
function secMsGecV2(unixSeconds){
  let ticks=(unixSeconds??Date.now()/1000)+WIN_EPOCH;
  ticks-=ticks%300;
  ticks*=1e7;
  const str=Math.round(ticks).toString()+TRUSTED_CLIENT_TOKEN;
  const data=[...str].map(c=>c.charCodeAt(0));
  const digest=sha256Digest(data);
  const [c0,c1]=cs64Digest(data,digest);
  const cs64Bytes=[c0&255,(c0>>>8)&255,(c0>>>16)&255,(c0>>>24)&255,c1&255,(c1>>>8)&255,(c1>>>16)&255,(c1>>>24)&255];
  return hex(cs64Bytes)+'-'+hex(digest);
}

const TTS_VOICE = 'zh-CN-XiaoxiaoNeural';
const MAX_TEXT_CHARS = 600;
const UPSTREAM_TIMEOUT_MS = 10000; // 单端点上限，双端点串行最坏约 20s
const ALLOWED_HOSTS = new Set(['jushenzhineng.pages.dev', 'localhost', '127.0.0.1']);

const ipHits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (ipHits.get(ip) || []).filter((t) => now - t < 60_000);
  if (arr.length >= 20) { ipHits.set(ip, arr); return true; }
  arr.push(now);
  ipHits.set(ip, arr);
  if (ipHits.size > 5000) ipHits.clear();
  return false;
}

function originAllowed(request, env) {
  if (env && env.ALLOW_ANY_ORIGIN === '1') return true;
  const src = request.headers.get('Origin') || request.headers.get('Referer') || '';
  if (!src) return false;
  try {
    const host = new URL(src).hostname;
    return ALLOWED_HOSTS.has(host) || host.endsWith('.jushenzhineng.pages.dev');
  } catch { return false; }
}

function jsonError(status, msg, stage) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (stage) headers['x-tts-stage'] = stage;
  return new Response(JSON.stringify({ error: msg }), { status, headers });
}

function escapeXml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function uuidHex() {
  return crypto.randomUUID().replace(/-/g, '');
}

// 两个上游端点依次尝试：bing 旧端点（社区 Workers 实现实测可跑）优先，
// msedgeservices 新端点兜底（Edge 现行入口，token 参数名不同）。
// 注意：握手绝不能带 Origin 头（见文件头注释），其余尽量模拟 Edge 浏览器。
const EDGE_VERSION = '143.0.3650.75';
const EDGE_MAJOR = EDGE_VERSION.split('.')[0];
const UPSTREAMS = [
  {
    name: 'bing',
    host: 'speech.platform.bing.com',
    url: () => 'https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1'
      + `?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}`
      + `&ConnectionId=${uuidHex()}`
      + `&Sec-MS-GEC=${secMsGecV2()}`
      + `&Sec-MS-GEC-Version=2-${EDGE_VERSION}`,
  },
  {
    name: 'msedge',
    host: 'api.msedgeservices.com',
    url: () => 'https://api.msedgeservices.com/tts/cognitiveservices/websocket/v1'
      + `?Ocp-Apim-Subscription-Key=${TRUSTED_CLIENT_TOKEN}`
      + `&ConnectionId=${uuidHex()}`
      + `&Sec-MS-GEC=${secMsGecV2()}`
      + `&Sec-MS-GEC-Version=2-${EDGE_VERSION}`,
  },
];

function upstreamHeaders(host) {
  return {
    Upgrade: 'websocket',
    'Sec-WebSocket-Version': '13',
    Authority: host,
    'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${EDGE_MAJOR}.0.0.0 Safari/537.36 Edg/${EDGE_MAJOR}.0.0.0`,
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br, zstd',
    'Sec-CH-UA': `" Not;A Brand";v="99", "Microsoft Edge";v="${EDGE_MAJOR}", "Chromium";v="${EDGE_MAJOR}"`,
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': '"Windows"',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'websocket',
    'Sec-Fetch-Site': 'cross-site',
    Pragma: 'no-cache',
    'Cache-Control': 'no-cache',
    Cookie: `muid=${uuidHex().toUpperCase()};`,
  };
}

class StageError extends Error {
  constructor(stage) { super(stage); this.stage = stage; }
}

async function synthesizeVia(upstream, text) {
  let resp;
  try {
    resp = await fetch(upstream.url(), { headers: upstreamHeaders(upstream.host) });
  } catch {
    throw new StageError(`${upstream.name}:fetch-fail`);
  }
  const ws = resp.webSocket;
  // 握手被拒时微软回普通 HTTP（403/200），resp.webSocket 为空——把状态码带进 stage
  if (!ws) throw new StageError(`${upstream.name}:http-${resp.status}`);
  ws.accept();
  try { ws.binaryType = 'arraybuffer'; } catch { /* 运行时不支持则保持默认 */ }
  const chunks = [];
  let total = 0;
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new StageError(`${upstream.name}:timeout`)), UPSTREAM_TIMEOUT_MS);
    ws.addEventListener('message', async (ev) => {
      if (typeof ev.data === 'string') {
        if (ev.data.includes('Path:turn.end')) { clearTimeout(timer); resolve(); }
        return;
      }
      const raw = ev.data instanceof ArrayBuffer ? ev.data
        : ArrayBuffer.isView(ev.data) ? ev.data.buffer.slice(ev.data.byteOffset, ev.data.byteOffset + ev.data.byteLength)
        : await ev.data.arrayBuffer(); // Blob 兜底
      const buf = new Uint8Array(raw);
      if (buf.length < 2) return;
      const headerLen = (buf[0] << 8) | buf[1];
      const audio = buf.subarray(2 + headerLen);
      chunks.push(audio);
      total += audio.length;
    });
    ws.addEventListener('close', () => { clearTimeout(timer); resolve(); });
    ws.addEventListener('error', () => { clearTimeout(timer); reject(new StageError(`${upstream.name}:ws-error`)); });
  });
  const ts = new Date().toISOString();
  ws.send(`X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n`
    + '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}');
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='zh-CN'>`
    + `<voice name='${TTS_VOICE}'><prosody pitch='+0Hz' rate='+0%' volume='+0%'>${escapeXml(text)}</prosody></voice></speak>`;
  ws.send(`X-RequestId:${uuidHex()}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${ts}Z\r\nPath:ssml\r\n\r\n${ssml}`);
  try {
    await done;
  } finally {
    try { ws.close(); } catch { /* 已关 */ }
  }
  if (!total) throw new StageError(`${upstream.name}:empty`);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

async function synthesize(text) {
  const stages = [];
  for (const upstream of UPSTREAMS) {
    try {
      const audio = await synthesizeVia(upstream, text);
      return { audio, stage: `${upstream.name}:ok` };
    } catch (err) {
      stages.push(err instanceof StageError ? err.stage : `${upstream.name}:error`);
    }
  }
  throw new StageError(stages.join(','));
}

export async function onRequestPost({ request, env }) {
  if (!originAllowed(request, env || {})) return jsonError(403, '请在平台页面里使用。');
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (rateLimited(ip)) return jsonError(429, '太快了，稍等一下。');
  let body;
  try { body = await request.json(); } catch { return jsonError(400, '请求格式不对。'); }
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) return jsonError(400, '没有要读的文字。');
  if (text.length > MAX_TEXT_CHARS) return jsonError(400, `文字太长，控制在 ${MAX_TEXT_CHARS} 字以内。`);
  try {
    const { audio, stage } = await synthesize(text);
    return new Response(audio, {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'x-tts-stage': stage },
    });
  } catch (err) {
    const stage = err instanceof StageError ? err.stage : 'error';
    console.error('tts upstream failed:', stage);
    return jsonError(502, '云端语音暂时不可用。', stage);
  }
}
