
const CACHE = 'english-competition-' + "1be5e3c6d075b9cf";
const FILES = ["./","./assets/index-B-CdpG_k.js","./assets/index-D4StZVA8.css","./index.html","./media/bAudioImage-01.mp3","./media/bAudioImage-02.mp3","./media/bAudioImage-03.mp3","./media/bAudioImage-04.mp3","./media/bAudioReply-01.mp3","./media/bAudioReply-02.mp3","./media/bAudioReply-03.mp3","./media/bAudioReply-04.mp3","./media/bAudioReply-05.mp3","./media/bAudioWord-01.mp3","./media/bAudioWord-02.mp3","./media/bAudioWord-03.mp3","./media/bAudioWord-04.mp3","./media/bAudioWord-05.mp3","./media/bAudioWord-06.mp3","./media/bHotspot-01.mp3","./media/bHotspot-02.mp3","./media/bHotspot-03.mp3","./media/bHotspot-04.mp3","./media/ball.png","./media/bike.png","./media/book.png","./media/bus.png","./media/car.png","./media/cloud.png","./media/coat.png","./media/hat.png","./media/hospital.png","./media/kite.png","./media/library.png","./media/pencil.png","./media/sample.mp3","./media/scarf.png","./media/school.png","./media/shirt.png","./media/shoe.png","./media/shop.png","./media/snow.png","./media/snowman.png","./media/sock.png","./media/sun.png","./media/train.png","./media/umbrella.png","./media/word-cloudy.mp3","./media/word-cook.mp3","./media/word-doctor.mp3","./media/word-driver.mp3","./media/word-farmer.mp3","./media/word-library.mp3","./media/word-rainy.mp3","./media/word-story.mp3","./media/word-strong.mp3","./media/word-sweater.mp3","./media/word-windy.mp3"];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES))));
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k.startsWith('english-competition-')).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  const url = new URL(event.request.url);
  if (url.pathname.endsWith('/sw.js')) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(event.request, { ignoreSearch:true, ignoreVary:true });
    const range = event.request.headers.get('Range');
    if (!cached) return fetch(event.request);
    if (!range || !url.pathname.endsWith('.mp3')) return cached;
    const blob = await cached.blob();
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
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
