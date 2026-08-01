import { getCookies } from '#/lib/cookie';
import { os } from '@orpc/server';
import * as Sentry from '@sentry/cloudflare';
import { getRequestIP, getRequestUrl } from '@tanstack/react-start/server';
import type { Cookies } from 'cookie';

const sentryMiddleware = os.middleware(async ({ next }) => {
	try {
		return await next();
	} catch (error) {
		Sentry.captureException(error);
		throw error;
	}
});

export function getORPCRequestContextProps({
	request,
	responseHeaders,
}: {
	request: Request;
	responseHeaders?: Headers;
}) {
	return {
		requestUrl: getRequestUrl(),
		requestIp: getRequestIP() ?? '',
		cookies: getCookies(request.headers),
		headers: request.headers,
		responseHeaders,
	};
}

export type ORPCContext = {
	headers: Headers;
	responseHeaders?: Headers;
	requestUrl: URL;
	requestIp: string;
	cookies: Cookies;
};

export const procedure = os.$context<ORPCContext>().use(sentryMiddleware);
