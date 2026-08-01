import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	imageUiSlotProps,
	imageVariantUrl,
	responsiveImageSrcSet,
} from './image-variants.ts';

describe('responsive image URLs', () => {
	it('builds a srcset for optimized item uploads', () => {
		assert.equal(
			responsiveImageSrcSet(
				'https://cdn.jiko.so/restaurant/items/family-id/640.webp',
			),
			[
				'https://cdn.jiko.so/restaurant/items/family-id/160.webp 160w',
				'https://cdn.jiko.so/restaurant/items/family-id/320.webp 320w',
				'https://cdn.jiko.so/restaurant/items/family-id/640.webp 640w',
			].join(', '),
		);
	});

	it('leaves legacy and external image URLs unchanged', () => {
		assert.equal(
			responsiveImageSrcSet(
				'https://cdn.jiko.so/restaurant/items/legacy-image.jpg',
			),
			undefined,
		);
	});

	it('selects a specific optimized variant for image backdrops', () => {
		assert.equal(
			imageVariantUrl(
				'https://cdn.jiko.so/restaurant/items/family-id/640.webp',
				160,
			),
			'https://cdn.jiko.so/restaurant/items/family-id/160.webp',
		);
		assert.equal(
			imageVariantUrl(
				'https://cdn.jiko.so/restaurant/items/family-id/640.webp',
				1280,
			),
			undefined,
		);
	});

	it('maps UI slots to a supported variant and browser size hint', () => {
		assert.deepEqual(
			imageUiSlotProps(
				'https://cdn.jiko.so/restaurant/items/family-id/640.webp',
				'item-thumbnail',
			),
			{
				src: 'https://cdn.jiko.so/restaurant/items/family-id/160.webp',
				sizes: '48px',
			},
		);
	});
});
