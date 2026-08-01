import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectSupportedImageMime } from './image-file.ts';
import { ImageUploadError, storeTenantImage } from './image-storage.server.ts';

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

describe('tenant image storage', () => {
	it('stores a verified image under the tenant and scope', async () => {
		const writes = [];
		const bucket = {
			list: async () => ({ objects: [], truncated: false }),
			put: async (...args) => {
				writes.push(args);
			},
		};
		const file = new File(
			[Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
			'menu.png',
			{ type: 'image/png' },
		);

		const result = await storeTenantImage({
			bucket,
			file,
			optimizeImage: async () => ({
				width: 800,
				height: 600,
				defaultWidth: 640,
				variants: [
					{
						width: 320,
						height: 240,
						contents: Uint8Array.from([1, 2]).buffer,
					},
					{
						width: 640,
						height: 480,
						contents: Uint8Array.from([3, 4, 5]).buffer,
					},
				],
			}),
			ownerId: 'user-1',
			requestUrl: 'http://localhost:3000/api/v1/images',
			restaurantId: 'restaurant-1',
			scope: 'items',
		});

		assert.match(result.key, /^restaurant-1\/items\/[^/]+\/640\.webp$/);
		assert.equal(result.url, `http://localhost:3000/api/images/${result.key}`);
		assert.match(
			result.originalKey,
			/^restaurant-1\/items\/[^/]+\/original\.png$/,
		);
		assert.equal(result.contentType, 'image/png');
		assert.equal(result.size, file.size);
		assert.equal(result.variants.length, 2);
		assert.equal(writes.length, 3);
		assert.equal(writes[0][0], result.originalKey);
		assert.equal(writes[2][0], result.key);
		assert.equal(writes[2][2].httpMetadata.contentType, 'image/webp');
		assert.equal(writes[2][2].customMetadata.originalKey, result.originalKey);
	});

	it('rejects a file whose bytes do not match its declared MIME type', async () => {
		const file = new File(['not an image'], 'menu.png', {
			type: 'image/png',
		});

		await assert.rejects(
			storeTenantImage({
				bucket: {
					list: async () => ({ objects: [], truncated: false }),
					put: async () => {},
				},
				file,
				optimizeImage: async () => {
					throw new Error('must not be called');
				},
				ownerId: 'user-1',
				requestUrl: 'http://localhost:3000/api/v1/images',
				restaurantId: 'restaurant-1',
				scope: 'items',
			}),
			(error) =>
				error instanceof ImageUploadError &&
				error.code === 'BAD_REQUEST' &&
				error.status === 400,
		);
	});
});
