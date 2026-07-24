import { z } from 'zod';

export type LocalizedText = {
	en: string;
	so?: string;
};

export const localizedTextSchema = z.object({
	en: z.string(),
	so: z.string().optional(),
});

export function localizedTextInput(
	maxLength: number,
	options: { englishRequired?: boolean } = {},
) {
	const english = z.string().trim().max(maxLength);
	return z.object({
		en: options.englishRequired === false ? english : english.min(1),
		so: z.string().trim().max(maxLength).optional(),
	});
}

export function localizedText(
	value: LocalizedText,
	locale: 'en' | 'so',
): string {
	return locale === 'so' && value.so?.trim() ? value.so : value.en;
}

export function englishText(value: LocalizedText): string {
	return value.en;
}
