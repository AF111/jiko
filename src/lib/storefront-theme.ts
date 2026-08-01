import type { CSSProperties } from 'react';
import { z } from 'zod';

export const DEFAULT_STOREFRONT_BRAND_COLOR = '#6B5B95';
export const DEFAULT_STOREFRONT_ACCENT_COLOR = '#FF6E61';

export const storefrontColorSchema = z
	.string()
	.trim()
	.regex(/^#[0-9a-f]{6}$/i, 'Use a six-digit hex color such as #6B5B95')
	.transform((value) => value.toUpperCase());

export function normalizeStorefrontColor(value: unknown, fallback: string) {
	return storefrontColorSchema.safeParse(value).data ?? fallback;
}

export function storefrontThemeStyle(theme: {
	brandColor: string;
	accentColor: string;
}) {
	const brand = normalizeStorefrontColor(
		theme.brandColor,
		DEFAULT_STOREFRONT_BRAND_COLOR,
	);
	const accent = normalizeStorefrontColor(
		theme.accentColor,
		DEFAULT_STOREFRONT_ACCENT_COLOR,
	);
	return {
		'--primary': accent,
		'--secondary': brand,
		'--ui-interactive': brand,
		'--ui-interactive-hover': `color-mix(in srgb, ${brand} 82%, black)`,
		'--ui-accent': accent,
		'--ui-focus': brand,
		'--ui-info': `color-mix(in srgb, ${brand} 70%, #93A9D2)`,
		'--ui-info-tint': `color-mix(in srgb, ${brand} 14%, var(--ui-surface))`,
		'--ui-danger-tint': `color-mix(in srgb, ${accent} 12%, var(--ui-surface))`,
	} as CSSProperties;
}
