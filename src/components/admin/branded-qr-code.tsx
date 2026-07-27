import { Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { designPalette } from '#/lib/design-tokens';
import { m } from '#/paraglide/messages';

export function BrandedQrCode({
	value,
	name,
	size = 240,
	downloadable = true,
}: {
	value: string;
	name: string;
	size?: number;
	downloadable?: boolean;
}) {
	const container = useRef<HTMLDivElement>(null);
	const qrCode = useRef<{
		download: (options: { name: string; extension: 'png' }) => Promise<void>;
	} | null>(null);
	const [error, setError] = useState(false);

	useEffect(() => {
		let active = true;
		setError(false);
		void import('qr-code-styling')
			.then(({ default: QRCodeStyling }) => {
				if (!active || !container.current) return;
				const instance = new QRCodeStyling({
					width: size,
					height: size,
					type: 'svg',
					data: value,
					margin: 8,
					qrOptions: { errorCorrectionLevel: 'H' },
					image: '/favicon.svg',
					imageOptions: {
						crossOrigin: 'anonymous',
						margin: 5,
						imageSize: 0.32,
					},
					dotsOptions: {
						type: 'rounded',
						gradient: {
							type: 'linear',
							rotation: Math.PI / 4,
							colorStops: [
								{ offset: 0, color: designPalette.light.secondary },
								{ offset: 0.55, color: designPalette.light.primary },
								{ offset: 1, color: designPalette.light.success },
							],
						},
					},
					cornersSquareOptions: {
						type: 'extra-rounded',
						color: designPalette.light.secondary,
					},
					cornersDotOptions: {
						type: 'dot',
						color: designPalette.light.primary,
					},
					backgroundOptions: { color: designPalette.light.surface },
				});
				container.current.replaceChildren();
				instance.append(container.current);
				qrCode.current = instance;
			})
			.catch(() => setError(true));
		return () => {
			active = false;
			qrCode.current = null;
			container.current?.replaceChildren();
		};
	}, [size, value]);

	return (
		<div className="inline-flex flex-col items-center">
			<div
				className="grid overflow-hidden rounded-ui border border-ui-border bg-white p-3 shadow-sm"
				style={{ minHeight: size + 24, minWidth: size + 24 }}
			>
				<div ref={container} className="grid place-items-center" />
				{error && (
					<p className="m-auto max-w-44 text-center text-xs font-semibold text-accent">
						{m.unable_generate_qr()}
					</p>
				)}
			</div>
			{downloadable && !error && (
				<button
					type="button"
					onClick={() =>
						void qrCode.current?.download({
							name,
							extension: 'png',
						})
					}
					className="ui-button ui-button--secondary ui-button--small mt-3"
				>
					<Download size={14} /> {m.download_qr()}
				</button>
			)}
		</div>
	);
}
