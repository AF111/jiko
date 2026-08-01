import { env } from 'cloudflare:workers';
import { parseCookie, stringifySetCookie } from 'cookie';

const ACCESS_QUERY_PARAM = 'ac';
const DENIED_PATH = '/denied';

const STAGING_COOKIE_NAME = '__Host-staging_access';
const STAGING_COOKIE_MAX_AGE = 30 * 3 * 24 * 60 * 60; // 3 months

const NO_STORE_HEADERS = {
	'Cache-Control': 'no-store, private',
	'Referrer-Policy': 'no-referrer',
	'X-Robots-Tag': 'noindex, nofollow',
} as const;

export type StagingAccessResult =
	| { kind: 'continue' }
	| { kind: 'redirect'; response: Response }
	| { kind: 'denied'; response: Response }
	| { kind: 'configuration-error'; response: Response };

/**
 * Checks access to the staging environment.
 *
 * This function does not call the TanStack handler. It only decides whether
 * the caller should continue or return the supplied response.
 */
export function handleStagingAccess(request: Request): StagingAccessResult {
	if (env.APP_ENV !== 'staging') {
		return { kind: 'continue' };
	}

	const stagingEnv = env as typeof env & {
		STAGING_ACCESS_KEY_SECRET?: string;
	};
	const expectedAccessKey =
		stagingEnv.STAGING_ACCESS_KEY_SECRET ?? env.STAGING_ACCESS_KEY;

	if (!expectedAccessKey) {
		console.error(
			'STAGING_ACCESS_KEY_SECRET is missing while APP_ENV is staging',
		);

		return {
			kind: 'configuration-error',
			response: new Response('Staging access is not configured', {
				status: 503,
				headers: NO_STORE_HEADERS,
			}),
		};
	}

	const url = new URL(request.url);
	const isDeniedPage = url.pathname === DENIED_PATH;

	/*
	 * getAll() rejects ambiguous URLs such as:
	 *
	 *   ?ac=valid&ac=invalid
	 */
	const queryAccessKeys = url.searchParams.getAll(ACCESS_QUERY_PARAM);
	const hasQueryAccessKey = queryAccessKeys.length > 0;

	if (hasQueryAccessKey) {
		const queryAccessKeyIsValid =
			queryAccessKeys.length === 1 && queryAccessKeys[0] === expectedAccessKey;

		/*
		 * Removes every `ac` parameter while retaining all other parameters.
		 *
		 * Example:
		 *   ?page=2&ac=secret&filter=open
		 * becomes:
		 *   ?page=2&filter=open
		 */
		url.searchParams.delete(ACCESS_QUERY_PARAM);

		if (!queryAccessKeyIsValid) {
			return {
				kind: 'denied',
				response: isDeniedPage ? redirect(url) : redirectToDenied(url),
			};
		}

		if (isDeniedPage) {
			url.pathname = '/';
		}

		return {
			kind: 'redirect',
			response: redirect(url, expectedAccessKey),
		};
	}

	const cookies = parseCookie(request.headers.get('cookie') ?? '');

	const cookieAccessKey = cookies[STAGING_COOKIE_NAME];
	const cookieIsValid = cookieAccessKey === expectedAccessKey;

	if (cookieIsValid) {
		if (isDeniedPage) {
			url.pathname = '/';

			return {
				kind: 'redirect',
				response: redirect(url),
			};
		}

		return { kind: 'continue' };
	}

	/*
	 * The denied page must remain accessible without the cookie so the React
	 * route can render.
	 */
	if (isDeniedPage) {
		return { kind: 'continue' };
	}

	return {
		kind: 'denied',
		response: redirectToDenied(url),
	};
}

function redirectToDenied(currentUrl: URL): Response {
	const deniedUrl = new URL(currentUrl);

	deniedUrl.pathname = DENIED_PATH;
	deniedUrl.search = '';

	return redirect(deniedUrl);
}

function redirect(url: URL, accessKey?: string): Response {
	const headers = new Headers({
		Location: url.toString(),
		...NO_STORE_HEADERS,
	});

	if (accessKey !== undefined) {
		headers.append('Set-Cookie', createStagingCookie(accessKey));
	}

	return new Response(null, {
		status: 303,
		headers,
	});
}

function createStagingCookie(accessKey: string): string {
	return stringifySetCookie({
		name: STAGING_COOKIE_NAME,
		value: accessKey,
		path: '/',
		maxAge: STAGING_COOKIE_MAX_AGE,
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
	});
}
