import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { normalizeCountryCode } from '#/lib/country';
import { getCookies } from '#/lib/cookie';

export const THEME_STORAGE_KEY = 'jiko-theme';
export const LANGUAGE_STORAGE_KEY = 'jiko-language';

type CloudflareRequest = Request & {
	cf?: {
		country?: unknown;
	};
};

export const getRequestPresentation = createServerFn({
	method: 'GET',
}).handler(() => {
	const request = getRequest() as CloudflareRequest;
	const cookies = getCookies(request);
	console.log({ cookies });
	let theme = cookies[THEME_STORAGE_KEY] || 'system';
	let language = cookies[LANGUAGE_STORAGE_KEY] || 'en';

	console.log({ theme });

	if (theme !== 'light' && theme !== 'dark' && theme !== 'system') {
		theme = 'system';
	}

	if (language !== 'en' && language !== 'so') {
		language = 'en';
	}

	return {
		countryCode: normalizeCountryCode(
			request.cf?.country ?? request.headers.get('cf-ipcountry'),
		),
		theme: theme as 'light' | 'dark' | 'system',
		language: language as 'en' | 'so',
	};
});
