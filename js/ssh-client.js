/* 最小 SSH 客户端（浏览器内，WebCrypto）：ecdh-sha2-nistp256 + aes256-gcm@openssh.com
   + 密码认证 + pty shell。传输层是 WebSocket 二进制帧 <-> Worker TCP 代理 <-> 目标 SSH。
   凭据只在本页内存会话中使用：不落盘、不发送给代理以外的任何地方（代理只转发密文字节）。
   主机密钥指纹通过 onHostKey 回调交给 UI 展示（TOFU 由用户核对）。 */
(function () {
  'use strict';
  var enc = new TextEncoder(), dec = new TextDecoder();

  function concat() {
    var n = 0, i; for (i = 0; i < arguments.length; i++) n += arguments[i].length;
    var out = new Uint8Array(n), o = 0;
    for (i = 0; i < arguments.length; i++) { out.set(arguments[i], o); o += arguments[i].length; }
    return out;
  }
  function u32(n) { var b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; }
  function sshStr(data) { if (typeof data === 'string') data = enc.encode(data); return concat(u32(data.length), data); }
  function mpint(bytes) {
    var i = 0; while (i < bytes.length - 1 && bytes[i] === 0) i++;
    var b = bytes.slice(i);
    if (b.length === 0 || (b.length === 1 && b[0] === 0)) return u32(0);
    if (b[0] & 0x80) b = concat(new Uint8Array([0]), b);
    return sshStr(b);
  }
  function Reader(buf) { this.b = buf; this.o = 0; }
  Reader.prototype.byte = function () { return this.b[this.o++]; };
  Reader.prototype.u32 = function () { var v = new DataView(this.b.buffer, this.b.byteOffset + this.o, 4).getUint32(0); this.o += 4; return v; };
  Reader.prototype.str = function () { var n = this.u32(); var v = this.b.slice(this.o, this.o + n); this.o += n; return v; };
  Reader.prototype.text = function () { return dec.decode(this.str()); };
  Reader.prototype.bool = function () { return this.byte() !== 0; };

  function sha256(data) { return crypto.subtle.digest('SHA-256', data).then(function (h) { return new Uint8Array(h); }); }
  function b64(bytes) { var s = ''; bytes.forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); }

  function SshClient(opts) {
    this.wsUrl = opts.wsUrl; this.host = opts.host; this.port = opts.port || 22;
    this.username = opts.username; this.password = opts.password;
    this.cols = opts.cols || 80; this.rows = opts.rows || 24;
    this.onData = opts.onData || function () {};
    this.onStatus = opts.onStatus || function () {};
    this.onHostKey = opts.onHostKey || function () {};
    this.onClose = opts.onClose || function () {};
    this.buf = new Uint8Array(0);
    this.seqOut = 0; this.seqIn = 0;
    this.encKey = null; this.decKey = null; this.ivOut = null; this.ivIn = null;
    this.sessionId = null; this.channel = null; this.remoteChannel = null;
    this.state = 'init'; this.kexInitPayload = null; this.serverVersion = '';
    this.clientVersion = 'SSH-2.0-EIHKLab_1.0';
  }

  SshClient.prototype.connect = function () {
    var self = this;
    this.onStatus('正在建立 WebSocket 到代理…');
    this.ws = new WebSocket(this.wsUrl);
    this.ws.binaryType = 'arraybuffer';
    this.ws.onopen = function () {
      self.onStatus('代理已连接，正在直连 ' + self.host + ':' + self.port + ' …');
      self.ws.send(JSON.stringify({ host: self.host, port: self.port }));
    };
    this.ws.onmessage = function (ev) {
      if (typeof ev.data === 'string') {
        var msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg.type === 'connected') { self.onStatus('TCP 已连通，开始 SSH 握手…'); self.sendRaw(enc.encode(self.clientVersion + '\r\n')); self.state = 'version'; }
        else if (msg.type === 'error') { self.fail('代理错误：' + msg.message); }
        return;
      }
      self.feed(new Uint8Array(ev.data));
    };
    this.ws.onclose = function () { if (self.state !== 'closed') { self.state = 'closed'; self.onClose(); } };
    this.ws.onerror = function () { self.fail('WebSocket 连接失败'); };
  };

  SshClient.prototype.fail = function (m) { this.onStatus(m); this.close(); };
  SshClient.prototype.close = function () {
    if (this.state === 'closed') return;
    this.state = 'closed';
    try { this.ws && this.ws.close(); } catch (e) {}
    this.password = null;
    this.onClose();
  };
  SshClient.prototype.sendRaw = function (bytes) { this.ws.send(bytes); };

  SshClient.prototype.feed = function (chunk) {
    this.buf = concat(this.buf, chunk);
    var self = this;
    /* 包处理严格串行：KEX 回复的异步派生密钥完成前，不能处理随后的 NEWKEYS */
    this.pumpChain = (this.pumpChain || Promise.resolve()).then(function pump() {
      if (self.state === 'version') {
        var idx = -1;
        for (var i = 0; i < self.buf.length; i++) if (self.buf[i] === 10) { idx = i; break; }
        if (idx < 0) return;
        var line = dec.decode(self.buf.slice(0, idx)).replace(/\r$/, '');
        self.buf = self.buf.slice(idx + 1);
        if (line.indexOf('SSH-') === 0) {
          self.serverVersion = line;
          self.state = 'kexinit';
          self.sendKexInit();
        }
        return pump();
      }
      return self.tryPacket().then(function (did) { if (did) return pump(); });
    }).catch(function (e) { self.fail('协议错误：' + (e && e.message || e)); });
  };

  SshClient.prototype.sendKexInit = function () {
    var cookie = crypto.getRandomValues(new Uint8Array(16));
    var lists = [
      'ecdh-sha2-nistp256',
      'ssh-ed25519,ecdsa-sha2-nistp256,rsa-sha2-256,rsa-sha2-512',
      'aes256-gcm@openssh.com', 'aes256-gcm@openssh.com',
      '', '', 'none', 'none', '', ''
    ];
    var payload = concat(new Uint8Array([20]), cookie,
      concat.apply(null, lists.map(sshStr)), new Uint8Array([0]), u32(0));
    this.kexInitPayload = payload;
    this.sendPacket(payload);
  };

  /* ---- 数据包层 ---- */
  SshClient.prototype.sendPacket = function (payload) {
    var self = this;
    var block = 16;
    /* AEAD(aes-gcm): 加密部分(packetLen)对齐16；明文: 含长度字段总长对齐16 */
    var base = this.encKey ? (1 + payload.length) : (4 + 1 + payload.length);
    var padLen = block - (base % block);
    if (padLen < 4) padLen += block;
    var packetLen = 1 + payload.length + padLen;
    var plain = concat(new Uint8Array([padLen]), payload, crypto.getRandomValues(new Uint8Array(padLen)));
    var lenBytes = u32(packetLen);
    this.seqOut++;
    if (!this.encKey) { this.sendRaw(concat(lenBytes, plain)); return Promise.resolve(); }
    var nonce = this.ivOut.slice();
    bumpNonce(this.ivOut);
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: lenBytes, tagLength: 128 }, this.encKey, plain)
      .then(function (ct) { self.sendRaw(concat(lenBytes, new Uint8Array(ct))); });
  };

  function bumpNonce(iv) { /* aes-gcm@openssh.com: 最后 64 位为调用计数器 */
    for (var i = 11; i >= 4; i--) { iv[i] = (iv[i] + 1) & 0xff; if (iv[i] !== 0) break; }
  }

  SshClient.prototype.tryPacket = function () {
    var self = this;
    if (this.buf.length < 4) return Promise.resolve(false);
    var packetLen = new DataView(this.buf.buffer, this.buf.byteOffset, 4).getUint32(0);
    if (packetLen < 5 || packetLen > 1048576) return Promise.reject(new Error('包长异常 ' + packetLen));
    var total = 4 + packetLen + (this.decKey ? 16 : 0);
    if (this.buf.length < total) return Promise.resolve(false);
    var lenBytes = this.buf.slice(0, 4);
    var body = this.buf.slice(4, total);
    this.buf = this.buf.slice(total);
    this.seqIn++;
    var plainP;
    if (this.decKey) {
      var nonce = this.ivIn.slice(); bumpNonce(this.ivIn);
      plainP = crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: lenBytes, tagLength: 128 }, this.decKey, body)
        .then(function (pt) { return new Uint8Array(pt); });
    } else plainP = Promise.resolve(body);
    return plainP.then(function (plain) {
      var padLen = plain[0];
      var payload = plain.slice(1, plain.length - padLen);
      return self.handlePayload(payload).then(function () { return true; });
    });
  };

  SshClient.prototype.handlePayload = function (payload) {
    var type = payload[0], self = this;
    if (type === 20) return this.handleKexInit(payload);
    if (type === 31) return this.handleKexReply(payload);
    if (type === 21) { /* NEWKEYS: 之后入站加密 */
      this.decKey = this.pendingDecKey; this.ivIn = this.pendingIvIn;
      this.onStatus('加密通道已建立，正在认证…');
      return this.sendPacket(concat(new Uint8Array([5]), sshStr('ssh-userauth')));
    }
    if (type === 6) { /* service accept */
      return this.sendPacket(concat(new Uint8Array([50]), sshStr(this.username), sshStr('ssh-connection'),
        sshStr('password'), new Uint8Array([0]), sshStr(this.password)));
    }
    if (type === 52) { /* auth success */
      this.password = null;
      this.onStatus('认证成功，打开 shell…');
      this.channel = 0;
      return this.sendPacket(concat(new Uint8Array([90]), sshStr('session'), u32(0), u32(1048576), u32(32768)));
    }
    if (type === 51) { var r = new Reader(payload); r.byte(); var methods = r.text(); this.fail('认证失败（服务器支持：' + methods + '）。检查用户名/密码。'); return Promise.resolve(); }
    if (type === 53) { var r2 = new Reader(payload); r2.byte(); this.onData(enc.encode(r2.text())); return Promise.resolve(); }
    if (type === 91) { /* channel open confirm */
      var r3 = new Reader(payload); r3.byte(); r3.u32(); this.remoteChannel = r3.u32();
      var modes = new Uint8Array([0]);
      return this.sendPacket(concat(new Uint8Array([98]), u32(this.remoteChannel), sshStr('pty-req'),
        new Uint8Array([1]), sshStr('xterm-256color'), u32(this.cols), u32(this.rows), u32(0), u32(0), sshStr(modes)));
    }
    if (type === 99) { /* request success: pty 后发 shell */
      if (!this.shellSent) {
        this.shellSent = true;
        return this.sendPacket(concat(new Uint8Array([98]), u32(this.remoteChannel), sshStr('shell'), new Uint8Array([1])));
      }
      this.onStatus('已连接 ' + this.username + '@' + this.host);
      this.state = 'shell';
      return Promise.resolve();
    }
    if (type === 100) { this.fail('服务器拒绝了 shell 请求'); return Promise.resolve(); }
    if (type === 94 || type === 95) {
      var r4 = new Reader(payload); r4.byte(); r4.u32(); if (type === 95) r4.u32();
      this.onData(r4.str());
      return Promise.resolve();
    }
    if (type === 96 || type === 97) { this.onStatus('远程会话已结束'); this.close(); return Promise.resolve(); }
    if (type === 1) { var r5 = new Reader(payload); r5.byte(); r5.u32(); this.fail('服务器断开：' + r5.text()); return Promise.resolve(); }
    if (type === 80) { /* global request: 回失败 */ var r6 = new Reader(payload); r6.byte(); r6.text(); if (r6.bool()) return this.sendPacket(new Uint8Array([82])); return Promise.resolve(); }
    return Promise.resolve(); /* ignore/debug/unimplemented 等忽略 */
  };

  SshClient.prototype.handleKexInit = function (payload) {
    this.serverKexInit = payload;
    var self = this;
    return crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']).then(function (kp) {
      self.ecdh = kp;
      return crypto.subtle.exportKey('raw', kp.publicKey);
    }).then(function (raw) {
      self.qc = new Uint8Array(raw);
      return self.sendPacket(concat(new Uint8Array([30]), sshStr(self.qc)));
    });
  };

  SshClient.prototype.handleKexReply = function (payload) {
    var r = new Reader(payload); r.byte();
    var hostKeyBlob = r.str(), qs = r.str(), sigBlob = r.str();
    var self = this;
    return crypto.subtle.importKey('raw', qs, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
      .then(function (pub) { return crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, self.ecdh.privateKey, 256); })
      .then(function (bits) {
        self.sharedK = new Uint8Array(bits);
        var Hdata = concat(
          sshStr(self.clientVersion), sshStr(self.serverVersion),
          sshStr(self.kexInitPayload), sshStr(self.serverKexInit),
          sshStr(hostKeyBlob), sshStr(self.qc), sshStr(qs), mpint(self.sharedK));
        return sha256(Hdata);
      })
      .then(function (H) {
        self.sessionId = H;
        return self.verifyHostKey(hostKeyBlob, sigBlob, H).then(function () {
          return sha256(hostKeyBlob);
        });
      })
      .then(function (fp) {
        self.onHostKey('SHA256:' + b64(fp).replace(/=+$/, ''));
        return self.deriveKeys();
      })
      .then(function () {
        return self.sendPacket(new Uint8Array([21]));
      })
      .then(function () {
        self.encKey = self.pendingEncKey; self.ivOut = self.pendingIvOut;
      });
  };

  SshClient.prototype.deriveKeys = function () {
    var self = this, H = this.sessionId, K = mpint(this.sharedK);
    function kdf(letter, need) {
      return sha256(concat(K, H, enc.encode(letter), H)).then(function (first) {
        if (first.length >= need) return first.slice(0, need);
        return sha256(concat(K, H, first)).then(function (second) {
          return concat(first, second).slice(0, need);
        });
      });
    }
    return Promise.all([kdf('A', 12), kdf('B', 12), kdf('C', 32), kdf('D', 32)]).then(function (v) {
      self.pendingIvOut = v[0]; self.pendingIvIn = v[1];
      return Promise.all([
        crypto.subtle.importKey('raw', v[2], { name: 'AES-GCM' }, false, ['encrypt']),
        crypto.subtle.importKey('raw', v[3], { name: 'AES-GCM' }, false, ['decrypt'])
      ]);
    }).then(function (keys) { self.pendingEncKey = keys[0]; self.pendingDecKey = keys[1]; });
  };

  SshClient.prototype.verifyHostKey = function (blob, sigBlob, H) {
    var r = new Reader(blob), type = r.text();
    var sr = new Reader(sigBlob), sigType = sr.text(), sig = sr.str();
    var algo, keyData;
    if (type === 'ssh-ed25519') {
      algo = { name: 'Ed25519' };
      return crypto.subtle.importKey('raw', r.str(), algo, false, ['verify'])
        .then(function (k) { return crypto.subtle.verify(algo, k, sig, H); })
        .then(check);
    }
    if (type === 'ecdsa-sha2-nistp256') {
      r.text(); keyData = r.str();
      algo = { name: 'ECDSA', namedCurve: 'P-256' };
      /* SSH 签名是 mpint r || mpint s，转 raw r||s */
      var sigr = new Reader(sig), rb = sigr.str(), sb = sigr.str();
      function pad32(b) { var i = 0; while (i < b.length - 1 && b[i] === 0) i++; b = b.slice(i); var out = new Uint8Array(32); out.set(b.slice(-32), 32 - Math.min(32, b.length)); return out; }
      var rawSig = concat(pad32(rb), pad32(sb));
      return crypto.subtle.importKey('raw', keyData, algo, false, ['verify'])
        .then(function (k) { return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, rawSig, H); })
        .then(check);
    }
    if (type === 'ssh-rsa') {
      var e = r.str(), n = r.str();
      function b64url(b) { return b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
      var jwk = { kty: 'RSA', n: b64url(n), e: b64url(e), alg: sigType === 'rsa-sha2-512' ? 'RS512' : 'RS256', ext: true };
      var hash = sigType === 'rsa-sha2-512' ? 'SHA-512' : 'SHA-256';
      return crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: hash }, false, ['verify'])
        .then(function (k) { return crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, k, sig, H); })
        .then(check);
    }
    return Promise.reject(new Error('不支持的主机密钥类型 ' + type));
    function check(ok) { if (!ok) throw new Error('主机密钥签名验证失败，连接中止'); }
  };

  SshClient.prototype.write = function (data) {
    if (this.remoteChannel === null || this.state === 'closed') return;
    if (typeof data === 'string') data = enc.encode(data);
    this.sendPacket(concat(new Uint8Array([94]), u32(this.remoteChannel), sshStr(data)));
  };
  SshClient.prototype.resize = function (cols, rows) {
    this.cols = cols; this.rows = rows;
    if (this.remoteChannel === null || !this.shellSent) return;
    this.sendPacket(concat(new Uint8Array([98]), u32(this.remoteChannel), sshStr('window-change'),
      new Uint8Array([0]), u32(cols), u32(rows), u32(0), u32(0)));
  };

  window.EihkSshClient = SshClient;
})();
