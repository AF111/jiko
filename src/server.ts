import { env } from 'cloudflare:workers';
import handler, { createServerEntry } from '@tanstack/react-start/server-entry';
import { normalizeCountryCode } from '#/lib/country';
import { release } from '#/lib/release';
import { isAllowedRpcMethod, safeRequestLogPath } from '#/lib/request-log';
import { paraglideMiddleware } from '#/paraglide/server';
import { handleStagingAccess } from './env-access';
import { ORPCError } from '@orpc/client';

export default createServerEntry({
	async fetch(request) {
		const url = new URL(request.url);
		const apiKeyRequest = url.pathname.startsWith('/api/v1');
		const rpcRequest = url.pathname.startsWith('/api/rpc');
		const uploadRequest = url.pathname.startsWith('/api/upload');

		const stagingRes = await handleStagingAccess(request);
		if (stagingRes) {
			if (apiKeyRequest || rpcRequest || uploadRequest) {
				const error = new ORPCError(
					'Staging access is not allowed for API requests',
					{
						status: 403,
					},
				).toJSON();
				return Response.json(
					apiKeyRequest
						? error
						: rpcRequest
							? {
									json: error,
								}
							: {
									error: error,
								},
					{
						status: 403,
					},
				);
			}
			return stagingRes;
		}

		if (!isAllowedRpcMethod(url.pathname, request.method)) {
			return new Response('Method Not Allowed', {
				status: 405,
				headers: { Allow: 'POST' },
			});
		}

		const unsafeMethod = !['HEAD', 'OPTIONS'].includes(request.method);
		const browserCrossSite =
			request.headers.get('sec-fetch-site') === 'cross-site';
		const origin = request.headers.get('origin');
		const invalidOrigin = Boolean(origin) && origin !== url.origin;
		if (unsafeMethod && !apiKeyRequest && (browserCrossSite || invalidOrigin)) {
			return new Response('Cross-site request blocked', { status: 403 });
		}
		const country = normalizeCountryCode(
			(request as Request & { cf?: { country?: string } }).cf?.country ??
				request.headers.get('cf-ipcountry'),
		);
		const environment = env.APP_ENV || release.buildEnvironment;
		const logPath = safeRequestLogPath(url.pathname);
		console.info(
			`[Jiko] v${release.version} (${release.gitHash}) · ${environment} · ${request.method} ${logPath} · country=${country}`,
		);
		const response = await paraglideMiddleware(request, () =>
			handler.fetch(request),
		);
		const containsPrivateDisplayData =
			url.pathname.startsWith('/display/') || rpcRequest;
		if (!containsPrivateDisplayData) return response;
		const headers = new Headers(response.headers);
		headers.set('cache-control', 'no-store, private');
		headers.set('referrer-policy', 'no-referrer');
		headers.set('x-content-type-options', 'nosniff');
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		});
	},
});
