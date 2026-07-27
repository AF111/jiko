import { Languages } from 'lucide-react';
import { ChoiceMenu } from '#/components/admin/choice-menu';
import { m } from '#/paraglide/messages';
import { getLocale, locales, setLocale } from '#/paraglide/runtime';

export default function ParaglideLocaleSwitcher() {
	const currentLocale = getLocale();
	return (
		<ChoiceMenu
			label={m.language_label()}
			value={currentLocale}
			icon={<Languages aria-hidden="true" size={16} className="text-brand" />}
			options={locales.map((locale) => ({
				value: locale,
				label: locale === 'en' ? m.english() : m.somali(),
				shortLabel: locale,
			}))}
			onChange={(locale) => {
				setLocale(locale);
			}}
			compact
		/>
	);
}
