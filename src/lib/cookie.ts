import { getRequest } from '@tanstack/react-start/server';
import { parseCookie } from 'cookie';

type RequestSource = Request | Headers | (() => Request);

export function getCookies(request?: RequestSource) {
	let cookieValue: string | null;

	if (request instanceof Headers) {
		cookieValue = request.get('cookie');
	} else {
		const resolvedRequest =
			typeof request === 'function' ? request() : (request ?? getRequest());

		cookieValue = resolvedRequest.headers.get('cookie');
	}

	return parseCookie(cookieValue ?? '');
}
