export const supportedImageMimeTypes = [
	'image/jpeg',
	'image/png',
	'image/webp',
	'image/avif',
] as const;

export type SupportedImageMimeType = (typeof supportedImageMimeTypes)[number];

function matches(bytes: Uint8Array, offset: number, expected: number[]) {
	return expected.every((value, index) => bytes[offset + index] === value);
}

function ascii(bytes: Uint8Array, start: number, length: number) {
	return String.fromCharCode(...bytes.slice(start, start + length));
}

export function detectSupportedImageMime(
	input: ArrayBuffer | Uint8Array,
): SupportedImageMimeType | null {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	if (matches(bytes, 0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
	if (matches(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
		return 'image/png';
	if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP')
		return 'image/webp';
	if (
		ascii(bytes, 4, 4) === 'ftyp' &&
		['avif', 'avis'].some((brand) =>
			ascii(bytes, 8, Math.min(24, Math.max(0, bytes.length - 8))).includes(
				brand,
			),
		)
	)
		return 'image/avif';
	return null;
}
