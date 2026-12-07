(() => {
  // Unpacks assets.data (style.css, app.js, images, sounds and the
  // single-file games) into blob URLs, and runs the calculator cover page.
  const KEY = [84,247,69,177];
  const DATA_FILES = ["assets.data","assets-2.data"];
  const BASE = window.__XT_BASE__ || '';

  const vfs = {};
  let ready = false;
  let mountRequested = false;
  let loadError = null;
  let resolveReady;

  window.__XT_READY__ = new Promise((r) => { resolveReady = r; });
  window.__XT_GET__ = (p) => {
    if (!p) return '';
    return vfs[String(p).replace(/^\.?\/+/, '')] || p;
  };
  window.__XT_TEXT__ = async (p) => {
    await window.__XT_READY__;
    const url = vfs[p];
    if (!url) throw new Error(p + ' is not in the package');
    return (await fetch(url)).text();
  };

  function unxor(bytes) {
    const k32 = (KEY[0] | (KEY[1] << 8) | (KEY[2] << 16) | (KEY[3] << 24)) >>> 0;
    const whole = bytes.byteOffset % 4 === 0 ? bytes.length >> 2 : 0;
    if (whole) {
      const u32 = new Uint32Array(bytes.buffer, bytes.byteOffset, whole);
      for (let i = 0; i < whole; i++) u32[i] ^= k32;
    }
    for (let i = whole * 4; i < bytes.length; i++) bytes[i] ^= KEY[i & 3];
    return bytes;
  }

  function unpack(buffer) {
    const bytes = new Uint8Array(buffer);
    if (bytes[0] !== 0x58 || bytes[1] !== 0x54 || bytes[2] !== 0x41 || bytes[3] !== 0x4C) {
      throw new Error('bad package');
    }
    const listLen = ((bytes[4] << 24) | (bytes[5] << 16) | (bytes[6] << 8) | bytes[7]) >>> 0;
    const list = JSON.parse(new TextDecoder().decode(unxor(bytes.subarray(8, 8 + listLen))));
    const body = unxor(bytes.subarray(8 + listLen));
    for (const [name, [offset, size, type]] of Object.entries(list)) {
      vfs[name] = URL.createObjectURL(new Blob([body.subarray(offset, offset + size)], { type }));
    }
    ready = true;
    resolveReady(vfs);
    if (mountRequested) mount();
  }

  async function download() {
    const parts = await Promise.all(DATA_FILES.map(async (name) => {
      const r = await fetch(BASE + name);
      if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
      return new Uint8Array(await r.arrayBuffer());
    }));
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all.buffer;
  }

  download().then(unpack).catch((err) => {
    loadError = err;
    console.error(err);
    const loader = document.getElementById('xt-loader');
    if (loader) loader.textContent = 'Could not load: ' + err.message;
  });

  function mount() {
    const loader = document.getElementById('xt-loader');
    if (loader) loader.remove();
    if (!document.querySelector('link[data-xt]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.dataset.xt = '';
      link.href = vfs['style.css'];
      document.head.appendChild(link);
    }
    if (!document.querySelector('script[data-xt]')) {
      const s = document.createElement('script');
      s.dataset.xt = '';
      s.src = vfs['app.js'];
      document.body.appendChild(s);
    }
  }

  function requestMount() {
    mountRequested = true;
    if (ready) { mount(); return; }
    let loader = document.getElementById('xt-loader');
    if (!loader) {
      loader = document.createElement('div');
      loader.id = 'xt-loader';
      loader.style.cssText = 'position:fixed;inset:0;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;font:14px sans-serif;z-index:999999;';
      loader.textContent = loadError ? 'Could not load: ' + loadError.message : 'Loading...';
      document.body.appendChild(loader);
    }
  }

  /* ---- calculator cover: typing 1245 opens the site ---- */
  let display = null;
  let value = '0';
  let previous = null;
  let op = null;
  let fresh = false;
  let typed = '';
  let unlocked = false;

  function unlock() {
    if (unlocked) return;
    unlocked = true;
    const cover = document.getElementById('disguise-view');
    if (cover) cover.remove();
    document.title = 'X.T-A-L';
    const app = document.getElementById('main-app');
    if (app) app.style.display = '';
    requestMount();
  }

  function show() {
    if (display) display.value = value;
    if (value === '1245' || typed.endsWith('1245')) unlock();
  }

  function digit(d) {
    typed = (typed + d).slice(-10);
    if (value === '0' || fresh) { value = d; fresh = false; } else value += d;
    show();
  }

  function clear() {
    value = '0'; previous = null; op = null; fresh = false;
    show();
  }

  function compute() {
    if (previous === null || !op) return;
    const cur = parseFloat(value);
    let res = 0;
    if (op === '+') res = previous + cur;
    else if (op === '-') res = previous - cur;
    else if (op === '*') res = previous * cur;
    else if (op === '/') res = cur !== 0 ? previous / cur : 0;
    else if (op === '%') res = previous % cur;
    value = String(res); previous = null; op = null; fresh = true;
    show();
  }

  function operator(o) {
    if (op && previous !== null && !fresh) compute();
    previous = parseFloat(value); op = o; fresh = true;
  }

  function dot() {
    if (!value.includes('.')) { value += '.'; show(); }
  }

  function initCalculator() {
    display = document.getElementById('calc-display');
    if (!display) return;
    document.querySelectorAll('.calc-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.val;
        if (!v) return;
        if (v >= '0' && v <= '9') digit(v);
        else if (v === '.') dot();
        else if (v === 'C' || v === 'CE') clear();
        else if (v === '=') compute();
        else if (v === '+/-') { value = String(-parseFloat(value) || 0); show(); }
        else operator(v);
      });
    });
    window.addEventListener('keydown', (e) => {
      if (unlocked) return;
      if (e.key >= '0' && e.key <= '9') digit(e.key);
      else if (e.key === '.') dot();
      else if (e.key === 'Enter' || e.key === '=') compute();
      else if (e.key === 'Escape' || e.key === 'c' || e.key === 'C') clear();
      else if (['+', '-', '*', '/'].includes(e.key)) operator(e.key);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCalculator);
  else initCalculator();
})();
