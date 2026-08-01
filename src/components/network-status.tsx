import { Wifi, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { m } from '#/paraglide/messages';

export function NetworkStatus({ hasConnectionError = false }) {
	const [browserOnline, setBrowserOnline] = useState(true);

	useEffect(() => {
		const update = () => setBrowserOnline(window.navigator.onLine);
		update();
		window.addEventListener('online', update);
		window.addEventListener('offline', update);
		return () => {
			window.removeEventListener('online', update);
			window.removeEventListener('offline', update);
		};
	}, []);

	const connected = browserOnline && !hasConnectionError;
	const Icon = connected ? Wifi : WifiOff;

	return (
		<output
			className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-xs font-bold ${
				connected
					? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-300'
					: 'border-rose-400/20 bg-rose-400/10 text-rose-300'
			}`}
			aria-live="polite"
		>
			<Icon size={14} aria-hidden="true" />
			{connected ? m.connected() : m.connection_lost()}
		</output>
	);
}
