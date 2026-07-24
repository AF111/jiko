import { useState } from 'react';
import type { LocalizedText } from '#/lib/localized-text';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

export function LocalizedTextField({
	label,
	value,
	onChange,
	multiline = false,
	maxLength,
	englishRequired = true,
}: {
	label: string;
	value: LocalizedText;
	onChange: (value: LocalizedText) => void;
	multiline?: boolean;
	maxLength?: number;
	englishRequired?: boolean;
}) {
	const [locale, setLocale] = useState<'en' | 'so'>(() =>
		getLocale() === 'so' ? 'so' : 'en',
	);
	const currentValue = locale === 'en' ? value.en : (value.so ?? '');

	const update = (nextValue: string) => {
		if (locale === 'en') {
			onChange({ ...value, en: nextValue });
			return;
		}
		if (nextValue) {
			onChange({ ...value, so: nextValue });
			return;
		}
		onChange({ en: value.en });
	};

	const controlClass =
		'mt-2 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm outline-none transition focus:border-brand focus:ring-3 focus:ring-brand/10';

	return (
		<div>
			<div className="flex items-center justify-between gap-3">
				<p className="text-sm font-semibold text-[#26322b]">{label}</p>
				<div className="flex rounded-lg bg-neutral-100 p-0.5">
					{(['en', 'so'] as const).map((option) => (
						<button
							key={option}
							type="button"
							onClick={() => setLocale(option)}
							className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
								locale === option
									? 'bg-white text-neutral-900 shadow-sm'
									: 'text-neutral-400 hover:text-neutral-700'
							}`}
						>
							{option === 'en' ? 'EN' : 'SO'}
						</button>
					))}
				</div>
			</div>
			{multiline ? (
				<textarea
					rows={4}
					maxLength={maxLength}
					value={currentValue}
					onChange={(event) => update(event.target.value)}
					placeholder={
						locale === 'en'
							? englishRequired
								? m.english_required()
								: m.english_optional()
							: m.somali_optional()
					}
					className={`${controlClass} py-3`}
				/>
			) : (
				<input
					maxLength={maxLength}
					value={currentValue}
					onChange={(event) => update(event.target.value)}
					placeholder={
						locale === 'en'
							? englishRequired
								? m.english_required()
								: m.english_optional()
							: m.somali_optional()
					}
					className={`${controlClass} h-11`}
				/>
			)}
			<p className="mt-1.5 text-xs text-neutral-400">
				{locale === 'en'
					? englishRequired
						? m.english_required()
						: m.english_optional()
					: m.translation_fallback_hint()}
			</p>
		</div>
	);
}
