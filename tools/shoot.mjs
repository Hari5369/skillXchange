import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = Number(process.env.CDP_PORT || 9333);
const CHROME = '/usr/bin/google-chrome';
const BASE = 'http://localhost:5173';
const API = 'http://localhost:5000/api';
const OUT = '/downloads/sx-src/d8-studysphere/screenshots/app';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      }
    };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
}

async function launch() {
  const proc = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, '--user-data-dir=/tmp/cdp-sx-app',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars',
    '--force-color-profile=srgb', '--disable-lcd-text', '--font-render-hinting=none',
    '--mute-audio', 'about:blank',
  ], { stdio: 'ignore' });
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return { proc, info: await r.json() };
    } catch { /* wait */ }
    await sleep(150);
  }
  throw new Error('chrome did not start');
}

async function login(email) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  });
  const data = await res.json();
  if (!data.token) throw new Error(`login failed for ${email}: ${JSON.stringify(data)}`);
  return data.token;
}

const feat = await (await fetch(`${API}/public/featured-teachers`)).json();
const first = feat.items?.[0];
const teacherId = first?.teacher?.id || first?.teacher?._id;
const skillId = first?.skill?._id;

const studentToken = await login('rohan@college.edu');
const adminToken = await login('admin@college.edu');

const SCREENS = [
  { name: '01-landing', url: '/', auth: null },
  { name: '02-signup', url: '/register', auth: null },
  { name: '03-signin', url: '/login', auth: null },
  { name: '04-dashboard', url: '/dashboard', auth: 'student' },
  { name: '05-find-a-mentor', url: '/search', auth: 'student' },
  { name: '06-teacher-profile', url: `/teachers/${teacherId}`, auth: 'student' },
  { name: '07-booking', url: `/book/${skillId}`, auth: 'student' },
  { name: '08-sessions', url: '/sessions', auth: 'student' },
  { name: '09-profile', url: '/profile', auth: 'student' },
  { name: '10-admin', url: '/admin', auth: 'admin' },
];

const SIZES = [
  { tag: '1440x900', width: 1440, height: 900 },
  { tag: '390x844', width: 390, height: 844 },
];

fs.mkdirSync(OUT, { recursive: true });
const { proc } = await launch();
const report = [];
try {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const cdp = new CDP(webSocketDebuggerUrl);
  await cdp.ready;
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p) => cdp.send(m, p, sessionId);

  await send('Page.enable');
  await send('Runtime.enable');

  for (const size of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: size.width, height: size.height, deviceScaleFactor: 2, mobile: false,
    });

    for (const screen of SCREENS) {
      await send('Page.navigate', { url: `${BASE}/` });
      await sleep(400);
      await send('Runtime.evaluate', {
        expression: screen.auth
          ? `localStorage.setItem('sx_token', '${screen.auth === 'admin' ? adminToken : studentToken}')`
          : `localStorage.removeItem('sx_token')`,
      });
      await send('Page.navigate', { url: `${BASE}${screen.url}` });
      await sleep(screen.auth ? 1600 : 1200);

      const m = await send('Runtime.evaluate', {
        expression: `JSON.stringify({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,sh:document.documentElement.scrollHeight,ih:window.innerHeight,path:location.pathname,fonts:document.fonts.check('900 48px "Source Serif 4"'),wide:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>document.documentElement.clientWidth+2).slice(0,6).map(e=>(typeof e.className==='string'?e.className.slice(0,32):'')+'@'+Math.round(e.getBoundingClientRect().right))})`,
        returnByValue: true,
      });
      const metrics = JSON.parse(m.result.value);

      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, `${screen.name}-${size.tag}.png`), Buffer.from(data, 'base64'));
      report.push({ screen: screen.name, size: size.tag, ...metrics });
      console.log(screen.name, size.tag, JSON.stringify(metrics));
    }
  }
} finally {
  proc.kill('SIGKILL');
}

fs.writeFileSync('/tmp/shoot-report.json', JSON.stringify(report, null, 2));
console.log('done', report.length, 'shots');
