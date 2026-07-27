import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectSupportedImageMime } from './image-file.ts';

describe('uploaded image signatures', () => {
	it('recognizes supported image containers by bytes', () => {
		assert.equal(
			detectSupportedImageMime(
				Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
			),
			'image/jpeg',
		);
		assert.equal(
			detectSupportedImageMime(
				Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
			),
			'image/png',
		);
		assert.equal(
			detectSupportedImageMime(new TextEncoder().encode('RIFF1234WEBPVP8 ')),
			'image/webp',
		);
		assert.equal(
			detectSupportedImageMime(
				new TextEncoder().encode('\0\0\0 ftypavif\0\0\0\0avif'),
			),
			'image/avif',
		);
	});

	it('rejects a script with a declared image MIME type', () => {
		assert.equal(
			detectSupportedImageMime(
				new TextEncoder().encode('<script>alert(1)</script>'),
			),
			null,
		);
	});
});
