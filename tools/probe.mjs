import { spawn } from 'node:child_process';
const PORT = 9334, CHROME = '/usr/bin/google-chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class CDP {
  constructor(u){this.ws=new WebSocket(u);this.id=0;this.pending=new Map();this.ready=new Promise((res,rej)=>{this.ws.onopen=res;this.ws.onerror=rej;});
    this.ws.onmessage=(ev)=>{const m=JSON.parse(ev.data);if(m.id&&this.pending.has(m.id)){const{resolve,reject}=this.pending.get(m.id);this.pending.delete(m.id);m.error?reject(new Error(m.error.message)):resolve(m.result);}};}
  send(method,params={},sessionId){const id=++this.id;const p={id,method,params};if(sessionId)p.sessionId=sessionId;return new Promise((resolve,reject)=>{this.pending.set(id,{resolve,reject});this.ws.send(JSON.stringify(p));});}
}
const proc = spawn(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,'--user-data-dir=/tmp/cdp-probe','--no-first-run','--hide-scrollbars','about:blank'],{stdio:'ignore'});
for(let i=0;i<80;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`);if(r.ok)break;}catch{}await sleep(150);}
const {webSocketDebuggerUrl}=await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
const cdp=new CDP(webSocketDebuggerUrl);await cdp.ready;
const {targetId}=await cdp.send('Target.createTarget',{url:'about:blank'});
const {sessionId}=await cdp.send('Target.attachToTarget',{targetId,flatten:true});
const send=(m,p)=>cdp.send(m,p,sessionId);
await send('Page.enable');await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
const url=process.argv[2]||'/';
const expr=process.argv[3]||`JSON.stringify([...document.querySelectorAll('main, .wrap, .page, .auth, .site__in, .nav, .tp, .split, .hero2, .strip, .track')].map(e=>({c:e.className,w:Math.round(e.getBoundingClientRect().width),l:Math.round(e.getBoundingClientRect().left),mw:getComputedStyle(e).maxWidth,pad:getComputedStyle(e).paddingLeft})))`;
await send('Page.navigate',{url:'http://localhost:5173'+url});
await sleep(1800);
const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true});
console.log(r.result.value);
proc.kill('SIGKILL');
