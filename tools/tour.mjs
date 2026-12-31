import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SEG = process.argv[2] || '1';
const PORT = 9340 + Number(SEG);
const CHROME = '/usr/bin/google-chrome';
const BASE = 'http://localhost:5173';
const API = 'http://localhost:5000/api';
const FRAMES = `/tmp/vid/frames-${SEG}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    this.ready = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(m.error.message)) : resolve(m.result);
      } else if (m.method) {
        (this.handlers.get(m.method) || []).forEach((fn) => fn(m.params));
      }
    };
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const p = { id, method, params };
    if (sessionId) p.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(p));
    });
  }
}

async function login(email) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  });
  const data = await res.json();
  return data.token;
}

fs.rmSync(FRAMES, { recursive: true, force: true });
fs.mkdirSync(FRAMES, { recursive: true });
fs.mkdirSync('/tmp/vid', { recursive: true });

const proc = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdp-tour-${SEG}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb',
  '--disable-lcd-text', '--font-render-hinting=none', '--mute-audio', 'about:blank',
], { stdio: 'ignore' });

for (let i = 0; i < 100; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch {}
  await sleep(150);
}
const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
const cdp = new CDP(webSocketDebuggerUrl);
await cdp.ready;
const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
const send = (m, p) => cdp.send(m, p, sessionId);

let frameNo = 0;
const stamps = [];
cdp.on('Page.screencastFrame', async (p) => {
  const file = path.join(FRAMES, `${String(++frameNo).padStart(5, '0')}.jpg`);
  fs.writeFileSync(file, Buffer.from(p.data, 'base64'));
  stamps.push({ file, t: Date.now() });
  try { await send('Page.screencastFrameAck', { sessionId: p.sessionId }); } catch {}
});

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r.result?.value;
};

const goto = async (url, settle = 2200) => {
  await send('Page.navigate', { url: BASE + url });
  await sleep(settle);
};

const scrollBy = async (total, steps = 30, stepDelay = 260) => {
  const each = Math.round(total / steps);
  for (let i = 0; i < steps; i++) {
    await evaluate(`window.scrollBy({top:${each},behavior:'instant'})`);
    await sleep(stepDelay);
  }
};

const setToken = (token) => evaluate(`localStorage.setItem('sx_token','${token}')`);

const studentToken = await login('rohan@college.edu');
const adminToken = await login('admin@college.edu');
const feat = await (await fetch(`${API}/public/featured-teachers`)).json();
const skillId = feat.items?.[0]?.skill?._id;
const teacherId = feat.items?.[0]?.teacher?.id || feat.items?.[0]?.teacher?._id;

await send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: 1440, maxHeight: 900, everyNthFrame: 1 });

if (SEG === '1') {
  await goto('/', 3000);
  await sleep(10500);
  await scrollBy(1150, 26, 300);
  await sleep(2500);
  await scrollBy(500, 12, 320);
  await sleep(3000);
  await scrollBy(-1700, 26, 260);
  await sleep(2500);
} else if (SEG === '2') {
  await goto('/register', 2600);
  await sleep(4500);
  await evaluate(`document.querySelector('#name').focus()`);
  await send('Input.insertText', { text: 'Anshika Rai' });
  await sleep(1200);
  await evaluate(`document.querySelector('#email').focus()`);
  await send('Input.insertText', { text: 'anshika@college.edu' });
  await sleep(900);
  await evaluate(`document.querySelector('#password').focus()`);
  await send('Input.insertText', { text: 'password123' });
  await sleep(1500);
  await scrollBy(120, 4, 220);
  await sleep(1800);
  await goto('/login', 2400);
  await sleep(3000);
  await evaluate(`(() => { const s = document.querySelector('#role'); const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype,'value').set; setter.call(s,'student'); s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await sleep(1800);
  await evaluate(`document.querySelector('form button[type=submit]').click()`);
  await sleep(4200);
  await sleep(6000);
  await scrollBy(320, 8, 300);
  await sleep(2500);
} else if (SEG === '3') {
  await setToken(studentToken);
  await goto('/search', 2800);
  await sleep(4000);
  await scrollBy(420, 10, 300);
  await sleep(3000);
  await scrollBy(520, 12, 300);
  await sleep(2500);
  await goto(`/teachers/${teacherId}`, 2800);
  await sleep(5000);
  await scrollBy(320, 8, 300);
  await sleep(3000);
  await scrollBy(200, 5, 300);
  await sleep(2000);
} else if (SEG === '4') {
  await setToken(studentToken);
  await goto(`/book/${skillId}`, 3000);
  await sleep(3500);
  await evaluate(`document.querySelectorAll('.dates .date')[3].click()`);
  await sleep(2500);
  await evaluate(`(() => { const b=[...document.querySelectorAll('.slot2')].find(x=>!x.disabled); if(b) b.click(); })()`);
  await sleep(2200);
  await scrollBy(140, 4, 260);
  await sleep(1800);
  await evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().toLowerCase()==='continue'); if(b) b.click(); })()`);
  await sleep(4000);
  await sleep(3500);
  await scrollBy(160, 4, 260);
  await sleep(2000);
  await goto('/sessions', 2600);
  await sleep(4500);
  await scrollBy(220, 6, 280);
  await sleep(2500);
  await evaluate(`(() => { const a=[...document.querySelectorAll('a')].find(x=>x.textContent.trim().toLowerCase()==='details'); if(a) a.click(); })()`);
  await sleep(4000);
  await sleep(3000);
} else if (SEG === '5') {
  await setToken(studentToken);
  await goto('/profile', 2800);
  await sleep(4000);
  await scrollBy(520, 12, 300);
  await sleep(3000);
  await scrollBy(420, 10, 300);
  await sleep(2000);
  await setToken(adminToken);
  await goto('/admin', 3000);
  await sleep(5000);
  await scrollBy(220, 6, 280);
  await sleep(2500);
  await evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(x=>/audit/i.test(x.textContent)); if(b) b.click(); })()`);
  await sleep(4500);
  await scrollBy(240, 6, 280);
  await sleep(2500);
}

await sleep(600);
try { await send('Page.stopScreencast'); } catch {}
proc.kill('SIGKILL');

const list = [];
for (let i = 0; i < stamps.length; i++) {
  const dur = i === stamps.length - 1 ? 1.2 : Math.max(0.02, (stamps[i + 1].t - stamps[i].t) / 1000);
  list.push(`file '${stamps[i].file}'`);
  list.push(`duration ${dur.toFixed(3)}`);
}
list.push(`file '${stamps[stamps.length - 1].file}'`);
fs.writeFileSync(`/tmp/vid/list-${SEG}.txt`, list.join('\n'));
fs.writeFileSync(`/tmp/vid/meta-${SEG}.json`, JSON.stringify({ seg: SEG, frames: stamps.length, start: stamps[0]?.t, end: stamps[stamps.length - 1]?.t }));
console.log(`seg ${SEG}: ${stamps.length} frames`);
