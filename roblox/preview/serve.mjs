import http from 'http'; import fs from 'fs'; import path from 'path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '../..');
http.createServer((q, s) => {
  if (q.method === 'POST' && q.url === '/save') { const chunks = []; q.on('data', (c) => chunks.push(c)); q.on('end', () => { fs.writeFileSync(path.join(root, 'roblox/preview/thumb_raw.png'), Buffer.concat(chunks)); s.writeHead(200); s.end('saved'); }); return; }
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.startsWith('/roblox/preview/') || p.startsWith('/node_modules/')) {} else p = '/roblox/preview' + (p === '/' ? '/index.html' : p);
  const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  const t = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json' }[path.extname(f)] || 'application/octet-stream';
  s.writeHead(200, { 'Content-Type': t }); fs.createReadStream(f).pipe(s);
}).listen(8790, '127.0.0.1', () => console.log('ok 8790'));
