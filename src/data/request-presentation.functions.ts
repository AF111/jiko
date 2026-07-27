import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { normalizeCountryCode } from '#/lib/country';

type CloudflareRequest = Request & {
	cf?: {
		country?: unknown;
	};
};

export const getRequestPresentation = createServerFn({
	method: 'GET',
}).handler(() => {
	const request = getRequest() as CloudflareRequest;
	return {
		countryCode: normalizeCountryCode(
			request.cf?.country ?? request.headers.get('cf-ipcountry'),
		),
	};
});
