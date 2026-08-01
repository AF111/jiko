export const imageVariantWidths = {
	items: [160, 320, 640],
	categories: [160, 320, 640],
	business: [128, 320, 640, 1280],
	expenses: [320, 640, 1280],
} as const;

export type ImageVariantScope = keyof typeof imageVariantWidths;

export const imageDefaultWidth = {
	items: 640,
	categories: 640,
	business: 640,
	expenses: 1280,
} as const satisfies Record<ImageVariantScope, number>;

export const imageUiSlots = {
	'item-thumbnail': { scope: 'items', width: 160, sizes: '48px' },
	'item-card': {
		scope: 'items',
		width: 320,
		sizes: '(min-width: 1280px) 240px, (min-width: 640px) 30vw, 50vw',
	},
	'item-menu': {
		scope: 'items',
		width: 640,
		sizes: '(min-width: 1280px) 22vw, (min-width: 640px) 45vw, 100vw',
	},
	'category-card': {
		scope: 'categories',
		width: 320,
		sizes: '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw',
	},
	'logo-small': { scope: 'business', width: 128, sizes: '64px' },
	'logo-medium': { scope: 'business', width: 320, sizes: '96px' },
	'cover-wide': { scope: 'business', width: 1280, sizes: '100vw' },
} as const;

export type ImageUiSlot = keyof typeof imageUiSlots;

const optimizedImagePattern =
	/^(.*\/(items|categories|business|expenses)\/[^/]+)\/\d+\.webp(?:\?.*)?$/;

export function responsiveImageSrcSet(url: string) {
	const match = optimizedImagePattern.exec(url);
	if (!match) return undefined;
	const [, prefix, scope] = match;
	return imageVariantWidths[scope as ImageVariantScope]
		.map((width) => `${prefix}/${width}.webp ${width}w`)
		.join(', ');
}

export function imageVariantUrl(url: string, width: number) {
	const match = optimizedImagePattern.exec(url);
	if (!match) return undefined;
	const [, prefix, scope] = match;
	if (
		!imageVariantWidths[scope as ImageVariantScope].some(
			(candidate) => candidate === width,
		)
	)
		return undefined;
	return `${prefix}/${width}.webp`;
}

export function imageUiSlotProps(url: string, slot: ImageUiSlot) {
	const preset = imageUiSlots[slot];
	return {
		src: imageVariantUrl(url, preset.width) ?? url,
		sizes: preset.sizes,
	};
}
