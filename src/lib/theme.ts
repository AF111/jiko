import { designPalette } from './design-tokens';

export const DARK_THEME_MEDIA_QUERY = '(prefers-color-scheme: dark)';

export type ThemePreference = 'system' | 'light' | 'dark';

export function getPreferredTheme(
	preference: ThemePreference,
): 'light' | 'dark' {
	const dark =
		preference === 'dark' ||
		(preference === 'system' &&
			window.matchMedia(DARK_THEME_MEDIA_QUERY).matches);
	return dark ? 'dark' : 'light';
}

export function applyTheme(preference: ThemePreference) {
	const theme = getPreferredTheme(preference);
	document.documentElement.dataset.theme = theme;
	document.documentElement.style.colorScheme = theme;
	document
		.querySelector('meta[name="theme-color"]')
		?.setAttribute(
			'content',
			theme === 'dark'
				? designPalette.dark.background
				: designPalette.light.background,
		);
}
