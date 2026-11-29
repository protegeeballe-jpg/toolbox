'use strict';
/**
 * Toolbox server: serves the toolbox folder and powers YouTube -> MP3 (yt-dlp + ffmpeg).
 * Zero npm dependencies. Needs Node 18+, yt-dlp and ffmpeg on your PATH.
 * Run from the toolbox folder:  node server/server.js   then open  http://localhost:3000
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1';                 // local machine only
const MAX_SECONDS = 4200;                 // strict 70:00 cap
const MAX_JOBS = 2;
const PROBE_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_PROBE_CACHE_ENTRIES = 64;
const probeCache = new Map();
const pendingProbes = new Map();
const BITRATES = [128, 192, 256, 320];
const RATES = [44100, 48000];
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);
const ROOT = path.resolve(__dirname, '..');   // the toolbox folder
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

function serveStatic(res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (_) { rel = ''; }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(ROOT, '.' + rel);
  const parts = path.relative(ROOT, file).split(path.sep);
  const allowed = !rel.includes('\0') && file.startsWith(ROOT + path.sep) && MIME[path.extname(file)]
    && !parts.some((p) => p.startsWith('.')) && parts[0] !== 'server';   // no dotfiles, no server code
  if (!allowed) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}
let activeJobs = 0;

const json = (res, code, obj) => {
  if (res.headersSent) return res.destroy();
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
};

const lastLine = (s) => String(s || '').trim().split('\n').filter(Boolean).pop() || 'unknown error';
const clean = (s) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200);
function explainDownloadError(stderr) {
  const detail = String(stderr || '').trim();
  if (/(?:HTTP Error 404|404 Not Found)/i.test(detail)) {
    return 'YouTube returned HTTP 404 for its media stream. This can happen when yt-dlp is outdated or the temporary stream URL is no longer valid. Update yt-dlp, restart Toolbox, inspect the video again, and retry. For the standalone executable run: yt-dlp -U. For a Python installation run: python -m pip install -U "yt-dlp[default]".';
  }
  if (/(?:HTTP Error 403|403 Forbidden)/i.test(detail)) {
    return 'YouTube denied access to the media stream (HTTP 403). Update yt-dlp, restart Toolbox, inspect the video again, and retry. Some videos may also be restricted by region, age, or account access.';
  }
  return detail ? lastLine(detail) : 'yt-dlp could not retrieve the YouTube audio stream.';
}

function parseYouTubeUrl(raw) {
  try {
    const u = new URL(String(raw).trim());
    if (u.protocol !== 'https:' || u.username || u.password || !YT_HOSTS.has(u.hostname.toLowerCase())) return null;
    let id = '';
    if (u.hostname.toLowerCase() === 'youtu.be') {
      id = u.pathname.split('/').filter(Boolean)[0] || '';
    } else if (u.pathname === '/watch') {
      id = u.searchParams.get('v') || '';
    } else {
      const match = u.pathname.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
      id = match ? match[1] : '';
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    return 'https://www.youtube.com/watch?v=' + id;
  } catch (_) { return null; }
}

function run(cmd, args, timeout = 60000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        if (err.code === 'ENOENT') return reject(new Error(`${cmd} is not installed or not on your PATH.`));
        const detail = String(stderr || '').trim();
        return reject(new Error(detail ? lastLine(detail) : err.message));
      }
      resolve(stdout);
    });
  });
}

// Verify duration before downloading. Reuse a fresh lookup from /api/info
// during the user's immediately following conversion, and collapse simultaneous probes.
async function probe(url) {
  const now = Date.now();
  const cached = probeCache.get(url);
  if (cached && cached.expiresAt > now) return cached.meta;
  if (cached) probeCache.delete(url);

  if (pendingProbes.has(url)) return pendingProbes.get(url);

  const task = (async () => {
    const out = await run('yt-dlp', [
      '--dump-single-json', '--skip-download', '--no-playlist', '--no-warnings',
      '--socket-timeout', '20', '--retries', '2', '--extractor-retries', '2', '--', url
    ], 90000);
    const m = JSON.parse(out);
    if (m.is_live || m.live_status === 'is_live') throw Object.assign(new Error('Live streams cannot be converted.'), { status: 422 });
    if (typeof m.duration !== 'number' || m.duration <= 0) throw Object.assign(new Error('Could not read the video duration.'), { status: 422 });
    const meta = { id: m.id, title: m.title || m.id, uploader: m.uploader || m.channel || '', duration: m.duration, thumbnail: m.thumbnail || '' };

    probeCache.set(url, { meta, expiresAt: Date.now() + PROBE_CACHE_TTL_MS });
    if (probeCache.size > MAX_PROBE_CACHE_ENTRIES) {
      const oldestKey = probeCache.keys().next().value;
      if (oldestKey) probeCache.delete(oldestKey);
    }
    return meta;
  })();

  pendingProbes.set(url, task);
  try {
    return await task;
  } finally {
    pendingProbes.delete(url);
  }
}

async function handleInfo(res, params) {
  const url = parseYouTubeUrl(params.get('url'));
  if (!url) return json(res, 400, { error: 'Enter a valid https YouTube link.' });
  try {
    const meta = await probe(url);
    json(res, 200, { ...meta, maxSeconds: MAX_SECONDS, overLimit: meta.duration > MAX_SECONDS });
  } catch (e) { json(res, e.status || 502, { error: e.message }); }
}

async function handleConvert(req, res, params) {
  const url = parseYouTubeUrl(params.get('url'));
  const bitrate = Number(params.get('bitrate'));
  const rate = Number(params.get('sampleRate'));
  if (!url) return json(res, 400, { error: 'Enter a valid https YouTube link.' });
  if (!BITRATES.includes(bitrate) || !RATES.includes(rate)) return json(res, 400, { error: 'Unsupported bitrate or sample rate.' });
  if (activeJobs >= MAX_JOBS) return json(res, 429, { error: 'Two conversions are already running. Try again in a moment.' });

  activeJobs++;
  let slotFreed = false;
  const freeSlot = () => { if (!slotFreed) { slotFreed = true; activeJobs--; } };

  let meta;
  try { meta = await probe(url); } catch (e) { freeSlot(); return json(res, e.status || 502, { error: e.message }); }
  if (meta.duration > MAX_SECONDS) { freeSlot(); return json(res, 422, { error: `Video is ${Math.round(meta.duration)}s long; the limit is ${MAX_SECONDS}s (70:00).` }); }

  const tag = (k, v) => ['-metadata', `${k}=${clean(v)}`];
  const yt = spawn('yt-dlp', [
    '-f', 'bestaudio/best', '--no-playlist', '--no-warnings', '--no-progress',
    '--socket-timeout', '20', '--retries', '10', '--extractor-retries', '5',
    '--fragment-retries', '10', '--retry-sleep', 'http:1', '--retry-sleep', 'fragment:1',
    '--concurrent-fragments', '4',
    '-o', '-', '--', url
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  const ff = spawn('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-map', '0:a:0', '-map_metadata', '-1',
    '-vn', '-sn', '-dn', '-threads', '0', '-codec:a', 'libmp3lame', '-b:a', `${bitrate}k`, '-ar', String(rate),
    '-id3v2_version', '3', '-write_xing', '0',
    ...tag('title', params.get('title') || meta.title), ...tag('artist', params.get('artist') || meta.uploader),
    ...tag('album', params.get('album') || 'StudioNine MP3'), ...tag('genre', params.get('genre') || 'Audio'),
    '-f', 'mp3', 'pipe:1'
  ], { stdio: ['pipe', 'pipe', 'pipe'] });

  let started = false, finished = false, closed = 0, ytCode = null, ffCode = null, ytErr = '', ffErr = '';
  const kill = () => { try { yt.kill('SIGKILL'); } catch (_) {} try { ff.kill('SIGKILL'); } catch (_) {} };
  const fail = (code, msg) => { if (finished) return; finished = true; kill(); freeSlot(); json(res, code, { error: msg }); };

  yt.stdout.pipe(ff.stdin);
  ff.stdin.on('error', () => {});
  yt.stderr.on('data', (d) => { ytErr = (ytErr + d).slice(-2000); });
  ff.stderr.on('data', (d) => { ffErr = (ffErr + d).slice(-2000); });
  yt.on('error', (e) => fail(500, e.code === 'ENOENT' ? 'yt-dlp is not installed or not on your PATH.' : e.message));
  ff.on('error', (e) => fail(500, e.code === 'ENOENT' ? 'ffmpeg is not installed or not on your PATH.' : e.message));
  res.on('close', () => { if (!finished) { finished = true; kill(); } freeSlot(); });  // browser cancelled

  ff.stdout.once('data', (first) => {
    if (finished) return;
    started = true;
    const safe = (clean(params.get('title') || meta.title).replace(/[^A-Za-z0-9\-_ ]/g, '').trim().replace(/\s+/g, '_').slice(0, 48) || meta.id) + `_${bitrate}kbps.mp3`;
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Disposition': `attachment; filename="${safe}"`, 'Cache-Control': 'no-store' });
    res.write(first);
    ff.stdout.pipe(res, { end: false });
  });

  const settle = () => {
    if (++closed < 2 || finished) return;
    finished = true; freeSlot();
    const ok = ytCode === 0 && ffCode === 0;
    if (started) return ok ? res.end() : res.destroy();   // never hand over a silently truncated file
    json(res, 502, { error: ytCode !== 0 ? explainDownloadError(ytErr) : (String(ffErr).trim() ? lastLine(ffErr) : 'FFmpeg could not encode the audio stream. Check that FFmpeg includes libmp3lame.') });
  };
  yt.on('close', (c) => { ytCode = c; settle(); });
  ff.on('close', (c) => { ffCode = c; settle(); });
}

http.createServer((req, res) => {
  const host = String(req.headers.host || '').toLowerCase();
  if (host !== `localhost:${PORT}` && host !== `127.0.0.1:${PORT}`) { res.writeHead(403); return res.end('Forbidden'); }
  if (req.headers['sec-fetch-site'] === 'cross-site') { res.writeHead(403); return res.end('Forbidden'); }
  let u;
  try { u = new URL(req.url, `http://${host}`); } catch (_) { res.writeHead(400); return res.end('Bad request'); }
  if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
  if (u.pathname === '/api/info') return handleInfo(res, u.searchParams);
  if (u.pathname === '/api/convert') return handleConvert(req, res, u.searchParams);
  return serveStatic(res, u.pathname);
}).listen(PORT, HOST, async () => {
  console.log(`Toolbox running at http://localhost:${PORT}`);
  for (const [cmd, args] of [['yt-dlp', ['--version']], ['ffmpeg', ['-version']]]) {
    try {
      const version = String(await run(cmd, args, 10000)).split(/\r?\n/, 1)[0].trim();
      console.log(`  ✓ ${cmd}: ${version || 'available'}`);
    } catch (e) {
      console.error(`  x ${e.message}`);
    }
  }
  try {
    const enc = await run('ffmpeg', ['-hide_banner', '-encoders'], 10000);
    if (!enc.includes('libmp3lame')) console.error('  x ffmpeg was built without libmp3lame (MP3 encoder).');
  } catch (_) {}
});
