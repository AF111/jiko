import { Laptop, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ChoiceMenu } from '#/components/admin/choice-menu';
import { designPalette } from '#/lib/design-tokens';
import { m } from '#/paraglide/messages';

export type ThemePreference = 'system' | 'light' | 'dark';

const themeStorageKey = 'jiko-theme';
const darkMediaQuery = '(prefers-color-scheme: dark)';

function storedTheme(): ThemePreference {
	const value = window.localStorage.getItem(themeStorageKey);
	return value === 'light' || value === 'dark' ? value : 'system';
}

function applyTheme(preference: ThemePreference) {
	const dark =
		preference === 'dark' ||
		(preference === 'system' && window.matchMedia(darkMediaQuery).matches);
	document.documentElement.dataset.theme = dark ? 'dark' : 'light';
	document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
	document
		.querySelector('meta[name="theme-color"]')
		?.setAttribute(
			'content',
			dark ? designPalette.dark.background : designPalette.light.background,
		);
}

export function ThemeSwitcher() {
	const [preference, setPreference] = useState<ThemePreference>('system');

	useEffect(() => {
		const current = storedTheme();
		setPreference(current);
		applyTheme(current);
	}, []);

	useEffect(() => {
		const media = window.matchMedia(darkMediaQuery);
		const updateSystemTheme = () => {
			if (preference === 'system') applyTheme('system');
		};
		media.addEventListener('change', updateSystemTheme);
		return () => media.removeEventListener('change', updateSystemTheme);
	}, [preference]);

	return (
		<ChoiceMenu
			label={m.theme_label()}
			value={preference}
			icon={
				preference === 'dark' ? (
					<Moon aria-hidden="true" size={16} className="text-brand" />
				) : preference === 'light' ? (
					<Sun aria-hidden="true" size={16} className="text-brand" />
				) : (
					<Laptop aria-hidden="true" size={16} className="text-brand" />
				)
			}
			options={[
				{
					value: 'system',
					label: m.theme_system(),
					icon: <Laptop aria-hidden="true" size={16} />,
				},
				{
					value: 'light',
					label: m.theme_light(),
					icon: <Sun aria-hidden="true" size={16} />,
				},
				{
					value: 'dark',
					label: m.theme_dark(),
					icon: <Moon aria-hidden="true" size={16} />,
				},
			]}
			onChange={(nextPreference) => {
				setPreference(nextPreference);
				window.localStorage.setItem(themeStorageKey, nextPreference);
				applyTheme(nextPreference);
			}}
			compact
		/>
	);
}
