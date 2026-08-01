import { decode } from 'blurhash';
import { useEffect, useRef } from 'react';

export function BlurHashPlaceholder({
	hash,
	className,
}: {
	hash?: string | null;
	className?: string;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		if (!hash) return;
		const canvas = canvasRef.current;
		const context = canvas?.getContext('2d');
		if (!canvas || !context) return;
		try {
			const pixels = decode(hash, canvas.width, canvas.height);
			const imagePixels = new Uint8ClampedArray(pixels.length);
			imagePixels.set(pixels);
			context.putImageData(
				new ImageData(imagePixels, canvas.width, canvas.height),
				0,
				0,
			);
		} catch {
			context.clearRect(0, 0, canvas.width, canvas.height);
		}
	}, [hash]);

	return (
		<canvas ref={canvasRef} width={32} height={24} className={className} />
	);
}
