// Renders brag/index.html frame by frame through headless Edge (CDP), then encodes with ffmpeg.
//
//   node brag/render.mjs                    → brag/slambook-then-now.mp4 (1920×1080, 30fps)
//   node brag/render.mjs --stills 3,10,20   → brag/stills/t-3.png … (quick look at moments)
//
// Every frame is drawn by the page's own seek(t), so the output is deterministic.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const FPS = 30;
const W = 1920;
const H = 1080;
const args = process.argv.slice(2);
const stillsArg = args.includes('--stills') ? args[args.indexOf('--stills') + 1] : null;

// Static server for the page, its fonts and screenshots.
const TYPES = { '.html': 'text/html', '.png': 'image/png', '.woff2': 'font/woff2', '.mjs': 'text/javascript' };
const server = http.createServer((req, res) => {
  const file = path.join(DIR, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const pageUrl = `http://127.0.0.1:${server.address().port}/index.html`;

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p));
const port = 9400 + Math.floor(Math.random() * 400);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'brag-edge-'));
const proc = spawn(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 60 && !targets; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { await sleep(250); }
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
};

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: pageUrl });
for (let i = 0; i < 80; i++) { if (await evaluate('typeof window.ready === "object"')) break; await sleep(100); }
await evaluate('window.ready');
await evaluate(`document.fonts.check('40px Pixelify') && document.fonts.check('italic 40px Whisper')`).then((ok) => { if (!ok) throw new Error('fonts did not load'); });
const duration = await evaluate('window.DURATION');

async function frameAt(t, out, format = 'png') {
  await evaluate(`seek(${t}); new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
  const shot = await send('Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality: 94 } : {}) });
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
}

try {
  if (stillsArg) {
    const dir = path.join(DIR, 'stills');
    fs.mkdirSync(dir, { recursive: true });
    for (const t of stillsArg.split(',').map(Number)) {
      await frameAt(t, path.join(dir, `t-${t}.png`));
      console.log('still', t);
    }
  } else {
    const frames = fs.mkdtempSync(path.join(os.tmpdir(), 'brag-frames-'));
    const total = Math.round(duration * FPS);
    const started = Date.now();
    for (let i = 0; i < total; i++) {
      await frameAt(i / FPS, path.join(frames, `${String(i).padStart(5, '0')}.jpg`), 'jpeg');
      if (i % 150 === 0) console.log(`frame ${i}/${total} · ${((Date.now() - started) / 1000).toFixed(0)}s`);
    }
    const out = path.join(DIR, 'slambook-then-now.mp4');
    const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, '%05d.jpg'),
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-vf', 'scale=out_range=tv,format=yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
    if (ff.status !== 0) throw new Error('ffmpeg failed');
    fs.rmSync(frames, { recursive: true, force: true });
    console.log('wrote', out);
  }
} finally {
  ws.close();
  proc.kill();
  server.close();
}
process.exit(0);
