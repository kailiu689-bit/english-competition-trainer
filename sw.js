
const CACHE = 'english-competition-' + "926bc1a94d383db7";
const FILES = ["./","./assets/index-iDMRrXJh.css","./assets/index-tHZZfNji.js","./index.html","./media/apple.webp","./media/bAudioImage-01.mp3","./media/bAudioImage-02.mp3","./media/bAudioImage-03.mp3","./media/bAudioImage-04.mp3","./media/bAudioReply-01.mp3","./media/bAudioReply-02.mp3","./media/bAudioReply-03.mp3","./media/bAudioReply-04.mp3","./media/bAudioReply-05.mp3","./media/bAudioWord-01.mp3","./media/bAudioWord-02.mp3","./media/bAudioWord-03.mp3","./media/bAudioWord-04.mp3","./media/bAudioWord-05.mp3","./media/bAudioWord-06.mp3","./media/bHotspot-01.mp3","./media/bHotspot-02.mp3","./media/bHotspot-03.mp3","./media/bHotspot-04.mp3","./media/ball.webp","./media/banana.webp","./media/basketball.webp","./media/bed.webp","./media/bike.webp","./media/book.webp","./media/bus.webp","./media/car.webp","./media/cat.webp","./media/chair.webp","./media/cloud.webp","./media/coat.webp","./media/dog.webp","./media/door.webp","./media/dress.webp","./media/fish.webp","./media/glove.webp","./media/hat.webp","./media/hospital.webp","./media/kite.webp","./media/leaf.webp","./media/library.webp","./media/pen.webp","./media/pencil.webp","./media/police-officer.webp","./media/sample.mp3","./media/scarf.webp","./media/scene-0.webp","./media/scene-1.webp","./media/scene-2.webp","./media/scene-3.webp","./media/school.webp","./media/shirt.webp","./media/shoe.webp","./media/shop.webp","./media/snow.webp","./media/snowman.webp","./media/sock.webp","./media/sun.webp","./media/train.webp","./media/umbrella.webp","./media/word-apple.mp3","./media/word-banana.mp3","./media/word-basketball.mp3","./media/word-bed.mp3","./media/word-bike.mp3","./media/word-book.mp3","./media/word-bus.mp3","./media/word-car.mp3","./media/word-cat.mp3","./media/word-chair.mp3","./media/word-clean.mp3","./media/word-cloud.mp3","./media/word-cloudy.mp3","./media/word-coat.mp3","./media/word-cook.mp3","./media/word-doctor.mp3","./media/word-dog.mp3","./media/word-door.mp3","./media/word-dress.mp3","./media/word-driver.mp3","./media/word-farmer.mp3","./media/word-fish.mp3","./media/word-football.mp3","./media/word-glove.mp3","./media/word-hat.mp3","./media/word-help.mp3","./media/word-hospital.mp3","./media/word-kite.mp3","./media/word-leaf.mp3","./media/word-library.mp3","./media/word-park.mp3","./media/word-pen.mp3","./media/word-pencil.mp3","./media/word-photo.mp3","./media/word-police-officer.mp3","./media/word-quiet.mp3","./media/word-rainy.mp3","./media/word-reading.mp3","./media/word-scarf.mp3","./media/word-school.mp3","./media/word-shirt.mp3","./media/word-shoe.mp3","./media/word-shop.mp3","./media/word-snow.mp3","./media/word-snowman.mp3","./media/word-sock.mp3","./media/word-story.mp3","./media/word-strong.mp3","./media/word-sun.mp3","./media/word-sunny.mp3","./media/word-sweater.mp3","./media/word-train.mp3","./media/word-umbrella.mp3","./media/word-weather.mp3","./media/word-windy.mp3"];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting())));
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
