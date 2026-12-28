/* WebSSH 字节代理：WebSocket <-> TCP 直通管道。
   SSH 协议与加密全部在浏览器端完成，本函数只转发密文字节：
   看不到用户名/密码/命令内容，不落盘、不打日志。
   安全：Origin 限制本站；目标仅公网地址（内网/保留段拒绝，防 SSRF；
   连家里机器人请用公网 IP/域名映射或隧道，见编程实验室说明）；
   单连接时长上限 30 分钟，空闲 5 分钟断开。 */
import { connect } from 'cloudflare:sockets';

const ALLOWED_ORIGINS = [
  'https://jushenzhineng.pages.dev',
];
const MAX_MS = 30 * 60 * 1000;
const IDLE_MS = 5 * 60 * 1000;

function isPrivateHost(host) {
  const h = String(host).toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  if (h.includes(':')) return true; /* v1 不接受 IPv6 字面量 */
  return false;
}

export async function onRequest(context) {
  const { request } = context;
  const origin = request.headers.get('Origin') || '';
  const okOrigin = ALLOWED_ORIGINS.includes(origin) ||
    /^https:\/\/[a-z0-9-]+\.jushenzhineng\.pages\.dev$/.test(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (!okOrigin) return new Response('forbidden origin', { status: 403 });
  if (request.headers.get('Upgrade') !== 'websocket') {
    return new Response('websocket required', { status: 426 });
  }

  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  server.binaryType = 'arraybuffer';

  let socket = null, writer = null, started = false;
  const born = Date.now();
  let idleTimer = null, hardTimer = null;

  function cleanup() {
    clearTimeout(idleTimer); clearTimeout(hardTimer);
    try { writer && writer.releaseLock(); } catch (e) {}
    try { socket && socket.close(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  function armIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(cleanup, IDLE_MS);
  }
  hardTimer = setTimeout(cleanup, MAX_MS);
  armIdle();

  server.addEventListener('message', async (ev) => {
    armIdle();
    if (!started) {
      /* 首帧：JSON {host, port} */
      let target;
      try { target = JSON.parse(typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data)); }
      catch (e) { server.send(JSON.stringify({ type: 'error', message: '首帧格式错误' })); cleanup(); return; }
      const host = String(target.host || '').trim();
      const port = Number(target.port || 22);
      if (!host || !/^[a-zA-Z0-9.\-]+$/.test(host) || !(port >= 1 && port <= 65535)) {
        server.send(JSON.stringify({ type: 'error', message: '主机或端口不合法' })); cleanup(); return;
      }
      if (isPrivateHost(host)) {
        server.send(JSON.stringify({ type: 'error', message: '出于安全，代理不连内网地址。连家里/公司机器人请用公网 IP、域名端口映射或隧道地址。' }));
        cleanup(); return;
      }
      started = true;
      try {
        socket = connect({ hostname: host, port });
        writer = socket.writable.getWriter();
        server.send(JSON.stringify({ type: 'connected' }));
        const reader = socket.readable.getReader();
        (async () => {
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              armIdle();
              server.send(value);
            }
          } catch (e) { /* 对端断开 */ }
          cleanup();
        })();
      } catch (e) {
        server.send(JSON.stringify({ type: 'error', message: 'TCP 连接失败：' + (e && e.message || e) }));
        cleanup();
      }
      return;
    }
    /* 后续帧：原始字节直通 */
    if (writer) {
      const data = typeof ev.data === 'string' ? new TextEncoder().encode(ev.data) : new Uint8Array(ev.data);
      try { await writer.write(data); } catch (e) { cleanup(); }
    }
  });
  server.addEventListener('close', cleanup);
  server.addEventListener('error', cleanup);

  return new Response(null, { status: 101, webSocket: client });
}
