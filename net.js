// Zwei-Spieler-Verbindung ohne Server:
// WebRTC-DataChannel, Verbindungsaufbau (SDP) per QR-Code oder Kopieren/Einfügen.
'use strict';
const SVNet = (() => {
  const ICE = {iceServers: navigator.onLine ? [{urls: 'stun:stun.l.google.com:19302'}] : []};

  /* ---------- Code: SDP komprimieren und als Text kodieren ---------- */
  const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function pipe(bytes, stream) {
    const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await out.arrayBuffer());
  }
  async function encode(kind, sdp) {
    const raw = new TextEncoder().encode(sdp);
    if ('CompressionStream' in self) return `SV1${kind}${b64u(await pipe(raw, new CompressionStream('deflate-raw')))}`;
    return `SV0${kind}${b64u(raw)}`;
  }
  async function decode(code, kind) {
    code = String(code || '').trim().replace(/\s+/g, '');
    const m = /^SV([01])([oa])([A-Za-z0-9_-]+)$/.exec(code);
    if (!m) throw new Error('Das ist kein gültiger Spiel-Code.');
    if (m[2] !== kind) throw new Error(kind === 'o' ? 'Das ist ein Antwort-Code – hier wird der Code des Erstellers gebraucht.' : 'Das ist ein Einladungs-Code – hier wird der Antwort-Code gebraucht.');
    let bytes = unb64u(m[3]);
    if (m[1] === '1') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    return new TextDecoder().decode(bytes);
  }

  /* ---------- Verbindung ---------- */
  function gathered(pc, ms = 3000) {
    return new Promise(res => {
      if (pc.iceGatheringState === 'complete') return res();
      const t = setTimeout(res, ms);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); }
      });
    });
  }
  class Peer {
    constructor(h) { this.h = h; this.pc = null; this.dc = null; this.open = false; }
    _setup() {
      this.close(true);
      const pc = this.pc = new RTCPeerConnection(ICE);
      pc.addEventListener('connectionstatechange', () => {
        if (pc === this.pc && ['failed', 'closed'].includes(pc.connectionState)) this._down();
      });
      return pc;
    }
    _bind(dc) {
      this.dc = dc;
      dc.onopen = () => { this.open = true; this.h.open?.(); };
      dc.onclose = () => this._down();
      dc.onmessage = e => {
        let msg;
        try { msg = JSON.parse(e.data); } catch (_) { return; }
        if (msg && typeof msg === 'object') this.h.message?.(msg);
      };
    }
    _down() { if (this.open) { this.open = false; this.h.close?.(); } }
    async host() {               // Ersteller: liefert Einladungs-Code
      const pc = this._setup();
      this._bind(pc.createDataChannel('schiffe', {ordered: true}));
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      return encode('o', pc.localDescription.sdp);
    }
    async accept(answerCode) {   // Ersteller: Antwort übernehmen
      const sdp = await decode(answerCode, 'a');
      await this.pc.setRemoteDescription({type: 'answer', sdp});
    }
    async join(offerCode) {      // Mitspieler: liefert Antwort-Code
      const sdp = await decode(offerCode, 'o');
      const pc = this._setup();
      pc.ondatachannel = e => this._bind(e.channel);
      await pc.setRemoteDescription({type: 'offer', sdp});
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      return encode('a', pc.localDescription.sdp);
    }
    send(msg) { if (this.open) try { this.dc.send(JSON.stringify(msg)); } catch (_) {} }
    close(silent) {
      const was = this.open;
      this.open = false;
      try { this.dc?.close(); } catch (_) {}
      try { this.pc?.close(); } catch (_) {}
      this.pc = this.dc = null;
      if (was && !silent) this.h.close?.();
    }
  }

  /* ---------- QR-Code anzeigen ---------- */
  function qrSvg(text) {
    const q = qrcode(0, 'L');
    q.addData(text, 'Byte');
    q.make();
    return q.createSvgTag({cellSize: 4, margin: 4, scalable: true});
  }

  /* ---------- QR-Code scannen (BarcodeDetector oder jsQR) ---------- */
  let jsQRLoad = null;
  function loadJsQR() {
    if (self.jsQR) return Promise.resolve();
    return jsQRLoad ??= new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'lib/jsQR.js'; s.onload = res; s.onerror = () => rej(new Error('Scanner konnte nicht geladen werden.'));
      document.head.append(s);
    });
  }
  async function scan(video, onCode) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Kamera nicht verfügbar (die App muss über HTTPS laufen).');
    const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}, audio: false});
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    await video.play();
    let detector = null;
    try {
      if ('BarcodeDetector' in self && (await BarcodeDetector.getSupportedFormats()).includes('qr_code'))
        detector = new BarcodeDetector({formats: ['qr_code']});
    } catch (_) {}
    if (!detector) await loadJsQR();
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d', {willReadFrequently: true});
    let live = true;
    const stop = () => { live = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; };
    const tick = async () => {
      if (!live) return;
      try {
        let text = null;
        if (video.readyState >= 2) {
          if (detector) {
            const r = await detector.detect(video);
            text = r[0]?.rawValue;
          } else {
            const w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 800 / Math.max(w, h));
            cv.width = w * k; cv.height = h * k;
            ctx.drawImage(video, 0, 0, cv.width, cv.height);
            text = jsQR(ctx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, {inversionAttempts: 'dontInvert'})?.data;
          }
        }
        if (text && /^SV[01][oa]/.test(text)) { stop(); onCode(text); return; }
      } catch (_) {}
      setTimeout(tick, 120);
    };
    tick();
    return stop;
  }

  const supported = () => 'RTCPeerConnection' in self;
  return {Peer, qrSvg, scan, supported};
})();
