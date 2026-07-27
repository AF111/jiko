import { Laptop, Moon, Sun } from 'lucide-react';
import { useEffect } from 'react';
import { ChoiceMenu } from '#/components/admin/choice-menu';
import { m } from '#/paraglide/messages';
import { useAppContext } from '#/context/app-context';
import { applyTheme, DARK_THEME_MEDIA_QUERY } from '#/lib/theme';

export function ThemeSwitcher() {
	const { theme, changeTheme } = useAppContext();

	useEffect(() => {
		applyTheme(theme);
	}, [theme]);

	useEffect(() => {
		const media = window.matchMedia(DARK_THEME_MEDIA_QUERY);
		const updateSystemTheme = () => {
			if (theme === 'system') applyTheme('system');
		};
		media.addEventListener('change', updateSystemTheme);
		return () => media.removeEventListener('change', updateSystemTheme);
	}, [theme]);

	return (
		<ChoiceMenu
			label={m.theme_label()}
			value={theme}
			icon={
				theme === 'dark' ? (
					<Moon aria-hidden="true" size={16} className="text-brand" />
				) : theme === 'light' ? (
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
				changeTheme(nextPreference);
			}}
			compact
		/>
	);
}
