// Sentry initialization should be imported first!
import './instrument.client';

import { StartClient } from '@tanstack/react-start/client';
import { StrictMode, startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';

startTransition(() => {
	hydrateRoot(
		document,
		<StrictMode>
			<StartClient />
		</StrictMode>,
	);
});

if (
	import.meta.env.PROD &&
	'serviceWorker' in navigator &&
	window.location.pathname.startsWith('/pos')
) {
	void navigator.serviceWorker
		.register('/pos-sw.js', { scope: '/' })
		.then(async (registration) => {
			await navigator.serviceWorker.ready;
			const cacheLoadedPos = () => {
				const assets = performance
					.getEntriesByType('resource')
					.map(({ name }) => name)
					.filter((value) => {
						const url = new URL(value);
						return (
							url.origin === window.location.origin &&
							url.pathname.startsWith('/assets/')
						);
					});
				registration.active?.postMessage({
					type: 'CACHE_POS',
					url: window.location.href,
					assets,
				});
			};
			cacheLoadedPos();
			window.setTimeout(cacheLoadedPos, 3_000);
		})
		.catch((cause) => {
			console.warn('[Jiko] POS offline shell was not installed', cause);
		});
}
