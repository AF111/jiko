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
		.then(() => navigator.serviceWorker.ready)
		.catch((cause) => {
			console.warn('[Jiko] POS offline notice was not installed', cause);
		});
}
