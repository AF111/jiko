import { env } from 'cloudflare:workers';

const STAGING_COOKIE_NAME = '__Host-staging_access';
const STAGING_COOKIE_MAX_AGE = 8 * 60 * 60; // 8 hours

/**
 * Does nothing outside staging.
 *
 * In staging:
 * - ?ac=<valid key> sets the cookie and throws a clean redirect.
 * - Without ?ac, requires a valid cookie.
 * - Invalid or missing credentials throw a 403 Response.
 */
export async function handleStagingAccess(request: Request) {
	if (env.APP_ENV !== 'staging') {
		return;
	}

	const expectedAccessKey = env.STAGING_ACCESS_KEY;

	if (!expectedAccessKey) {
		throw new Error(
			'STAGING_ACCESS_KEY must be configured when APP_ENV is staging',
		);
	}

	const url = new URL(request.url);
	const queryAccessKey = url.searchParams.get('ac');

	if (queryAccessKey !== null) {
		if (queryAccessKey !== expectedAccessKey) {
			return forbidden();
		}

		// Removes only `ac`. All other query parameters remain intact.
		url.searchParams.delete('ac');

		return new Response(null, {
			status: 303,
			headers: {
				Location: url.toString(),
				'Set-Cookie': createAccessCookie(expectedAccessKey),
				'Cache-Control': 'no-store',
				'Referrer-Policy': 'no-referrer',
			},
		});
	}

	const cookieAccessKey = getCookie(
		request.headers.get('Cookie'),
		STAGING_COOKIE_NAME,
	);

	if (cookieAccessKey === null || !(cookieAccessKey !== expectedAccessKey)) {
		return forbidden();
	}
}

function createAccessCookie(accessKey: string): string {
	return [
		`${STAGING_COOKIE_NAME}=${encodeURIComponent(accessKey)}`,
		'Path=/',
		`Max-Age=${STAGING_COOKIE_MAX_AGE}`,
		'HttpOnly',
		'Secure',
		'SameSite=Lax',
	].join('; ');
}

function getCookie(cookieHeader: string | null, name: string): string | null {
	if (!cookieHeader) {
		return null;
	}

	for (const part of cookieHeader.split(';')) {
		const separatorIndex = part.indexOf('=');

		if (separatorIndex === -1) {
			continue;
		}

		const cookieName = part.slice(0, separatorIndex).trim();

		if (cookieName !== name) {
			continue;
		}

		const cookieValue = part.slice(separatorIndex + 1).trim();

		try {
			return decodeURIComponent(cookieValue);
		} catch {
			return null;
		}
	}

	return null;
}

function forbidden(): Response {
	return new Response('/403', {
		status: 303,
		headers: {
			Location: '/denied',
			'Cache-Control': 'no-store',
			'Referrer-Policy': 'no-referrer',
		},
	});
}
