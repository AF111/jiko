const CACHE_NAME = 'jiko-pos-v1';
const POS_SHELL_KEY = '/__jiko-pos-shell';

const isPosDocument = (response) => {
	if (!response?.ok || response.type !== 'basic') return false;
	const url = new URL(response.url);
	return (
		url.origin === self.location.origin &&
		url.pathname.startsWith('/pos') &&
		(response.headers.get('content-type') || '').includes('text/html')
	);
};

const cachePosDocument = async (request, response) => {
	if (!isPosDocument(response)) return;
	const cache = await caches.open(CACHE_NAME);
	await Promise.all([
		cache.put(request, response.clone()),
		cache.put(POS_SHELL_KEY, response.clone()),
	]);
};

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
	event.waitUntil(
		Promise.all([
			self.clients.claim(),
			caches
				.keys()
				.then((keys) =>
					Promise.all(
						keys
							.filter((key) => key.startsWith('jiko-pos-') && key !== CACHE_NAME)
							.map((key) => caches.delete(key)),
					),
				),
		]),
	);
});

self.addEventListener('message', (event) => {
	if (event.data?.type !== 'CACHE_POS' || !event.data.url) return;
	const url = new URL(event.data.url);
	if (url.origin !== self.location.origin || !url.pathname.startsWith('/pos'))
		return;
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE_NAME);
			const assets = Array.isArray(event.data.assets)
				? event.data.assets.slice(0, 300)
				: [];
			await Promise.allSettled([
				fetch(url.href, { credentials: 'include' }).then((response) =>
					cachePosDocument(new Request(url.href), response),
				),
				...assets.map(async (value) => {
					const assetUrl = new URL(value);
					if (
						assetUrl.origin !== self.location.origin ||
						!assetUrl.pathname.startsWith('/assets/')
					)
						return;
					const request = new Request(assetUrl.href);
					const response = await fetch(request);
					if (response.ok && response.type === 'basic')
						await cache.put(request, response);
				}),
			]);
		})(),
	);
});

self.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	if (request.mode === 'navigate' && url.pathname.startsWith('/pos')) {
		event.respondWith(
			fetch(request)
				.then(async (response) => {
					await cachePosDocument(request, response);
					return response;
				})
				.catch(async () => {
					const cache = await caches.open(CACHE_NAME);
					return (
						(await cache.match(request)) ||
						(await cache.match(POS_SHELL_KEY)) ||
						new Response('Open the POS once while connected to enable offline mode.', {
							status: 503,
							headers: { 'Content-Type': 'text/plain; charset=utf-8' },
						})
					);
				}),
		);
		return;
	}

	if (['script', 'style', 'font', 'image'].includes(request.destination)) {
		event.respondWith(
			caches.match(request).then(
				(cached) =>
					cached ||
					fetch(request).then((response) => {
						if (response.ok && response.type === 'basic') {
							const clone = response.clone();
							void caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
						}
						return response;
					}),
			),
		);
	}
});
