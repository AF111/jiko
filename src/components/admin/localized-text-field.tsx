import { useEffect, useId, useState } from 'react';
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
	id,
	error,
	hint,
	onBlur,
}: {
	label: string;
	value: LocalizedText;
	onChange: (value: LocalizedText) => void;
	multiline?: boolean;
	maxLength?: number;
	englishRequired?: boolean;
	id?: string;
	error?: string | null;
	hint?: string;
	onBlur?: () => void;
}) {
	const generatedId = useId();
	const [locale, setLocale] = useState<'en' | 'so'>(() =>
		getLocale() === 'so' ? 'so' : 'en',
	);
	const currentValue = locale === 'en' ? value.en : (value.so ?? '');
	const controlId = `${id ?? `localized-${generatedId}`}-${locale}`;
	const feedbackId = `${id ?? `localized-${generatedId}`}-feedback`;
	const feedback =
		error ||
		hint ||
		(locale === 'en'
			? englishRequired
				? m.english_required()
				: m.english_optional()
			: m.translation_fallback_hint());

	useEffect(() => {
		if (error && englishRequired && !value.en.trim()) setLocale('en');
	}, [englishRequired, error, value.en]);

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

	return (
		<div>
			<div className="flex items-center justify-between gap-3">
				<label
					htmlFor={controlId}
					className="text-sm font-semibold text-foreground"
				>
					{label}
				</label>
				<div className="flex rounded-ui border border-ui-border bg-surface-muted p-1">
					{(['en', 'so'] as const).map((option) => (
						<button
							key={option}
							type="button"
							onClick={() => setLocale(option)}
							className={`min-h-6 rounded-ui px-2 text-xs font-bold transition ${
								locale === option
									? 'bg-surface text-foreground shadow-sm'
									: 'text-muted hover:text-foreground'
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
					id={controlId}
					name={id}
					maxLength={maxLength}
					value={currentValue}
					onBlur={onBlur}
					onChange={(event) => update(event.target.value)}
					aria-invalid={Boolean(error)}
					aria-describedby={feedbackId}
					placeholder={
						locale === 'en'
							? englishRequired
								? m.english_required()
								: m.english_optional()
							: m.somali_optional()
					}
					className="ui-control mt-2 min-h-24 resize-y py-3"
				/>
			) : (
				<input
					id={controlId}
					name={id}
					maxLength={maxLength}
					value={currentValue}
					onBlur={onBlur}
					onChange={(event) => update(event.target.value)}
					aria-invalid={Boolean(error)}
					aria-describedby={feedbackId}
					placeholder={
						locale === 'en'
							? englishRequired
								? m.english_required()
								: m.english_optional()
							: m.somali_optional()
					}
					className="ui-control mt-2"
				/>
			)}
			<p
				id={feedbackId}
				role={error ? 'alert' : undefined}
				aria-live={error ? 'polite' : undefined}
				data-error={Boolean(error)}
				className="ui-field-feedback"
				title={feedback}
			>
				{feedback}
			</p>
		</div>
	);
}
