const CACHE_NAME = 'jiko-pos-offline-notice-v1';
const OFFLINE_PAGE = '/offline.html';

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(CACHE_NAME).then((cache) => cache.add(OFFLINE_PAGE)),
	);
	self.skipWaiting();
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		Promise.all([
			self.clients.claim(),
			caches.keys().then((keys) =>
				Promise.all(
					keys
						.filter((key) => key.startsWith('jiko-pos-') && key !== CACHE_NAME)
						.map((key) => caches.delete(key)),
				),
			),
		]),
	);
});

// Never cache the POS application, API responses, or mutations. A navigation
// failure only receives the notice that explains the online requirement.
self.addEventListener('fetch', (event) => {
	const request = event.request;
	const url = new URL(request.url);
	if (
		request.method !== 'GET' ||
		url.origin !== self.location.origin ||
		request.mode !== 'navigate' ||
		!url.pathname.startsWith('/pos')
	)
		return;
	event.respondWith(
		fetch(request).catch(async () => {
			const cached = await caches.match(OFFLINE_PAGE);
			return cached ?? new Response('Internet connection required.', { status: 503 });
		}),
	);
});
