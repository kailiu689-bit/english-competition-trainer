import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const dir=process.argv[2]??'dist';
const files = (await readdir(dir, { recursive:true, withFileTypes:true }))
  .filter(d=>d.isFile() && /\.(html|css|js|mp3|png|webp)$/.test(d.name))
  .map(d=>d.parentPath.slice(dir.length)+'/'+d.name).map(p=>'./'+p.replace(/^\//,'')).sort();
const hash = createHash('sha256');
for (const file of files) hash.update(await readFile(dir+'/'+file));
await writeFile(dir+'/sw.js', `
const CACHE = 'english-competition-' + ${JSON.stringify(hash.digest('hex').slice(0,16))};
const FILES = ${JSON.stringify(['./', ...files])};
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES.map(file => new Request(file, { cache:'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k.startsWith('english-competition-')).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  const url = new URL(event.request.url);
  if (url.pathname.endsWith('/sw.js')) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(event.request, { ignoreSearch:true, ignoreVary:true });
    if (event.request.mode === 'navigate') {
      return fetch(event.request, { cache:'no-cache' }).catch(() => cached ?? cache.match('./'));
    }
    const range = event.request.headers.get('Range');
    if (!cached) return fetch(event.request);
    if (!range || !url.pathname.endsWith('.mp3')) return cached;
    const blob = await cached.blob();
    const match = /^bytes=(\\d+)-(\\d*)$/.exec(range);
    if (!match) return new Response(null, { status:416, headers:{ 'Content-Range':'bytes */'+blob.size } });
    const start = Number(match[1]);
    const end = Math.min(match[2] ? Number(match[2]) : blob.size-1, blob.size-1);
    if (start > end) return new Response(null, { status:416, headers:{ 'Content-Range':'bytes */'+blob.size } });
    return new Response(blob.slice(start,end+1), { status:206, headers:{
      'Content-Type':'audio/mpeg','Content-Range':'bytes '+start+'-'+end+'/'+blob.size,
      'Accept-Ranges':'bytes','Content-Length':String(end-start+1)
    } });
  }));
});
`);
