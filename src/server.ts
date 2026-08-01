import { ORPCError } from '@orpc/server';
import handler from '@tanstack/react-start/server-entry';
import { env } from 'cloudflare:workers';

import { normalizeCountryCode } from '#/lib/country';
import { release } from '#/lib/release';
import { isAllowedRpcMethod, safeRequestLogPath } from '#/lib/request-log';
import { paraglideMiddleware } from '#/paraglide/server';
import { ORPCInstrumentation } from '@orpc/otel';

import { handleStagingAccess } from './env-access';

import * as Sentry from '@sentry/cloudflare';
import { wrapFetchWithSentry } from '@sentry/tanstackstart-react';

export default Sentry.withSentry(
	() => ({
		dsn: 'https://8f3238bf8a406c5a2d5a414ceaf2f09c@o4508331529207808.ingest.de.sentry.io/4511808730890320',

		dataCollection: {
			// To disable sending user data and HTTP bodies, uncomment the lines below. For more info visit:
			// https://docs.sentry.io/platforms/javascript/guides/cloudflare/configuration/options/#dataCollection
			// userInfo: false,
			// httpBodies: [],
		},
		environment: __APP_ENV__,
		release: __SENTRY_RELEASE__,
		openTelemetryInstrumentations: [new ORPCInstrumentation()],
	}),
	wrapFetchWithSentry({
		async fetch(request) {
			const url = new URL(request.url);

			const apiKeyRequest = url.pathname.startsWith('/api/v1');
			const rpcRequest = url.pathname.startsWith('/api/rpc');
			const uploadRequest = url.pathname.startsWith('/api/upload');
			const imageRequest = url.pathname.startsWith('/api/images');

			const apiRequest =
				apiKeyRequest || rpcRequest || uploadRequest || imageRequest;

			const stagingAccess = handleStagingAccess(request);

			if (stagingAccess.kind === 'configuration-error') {
				return stagingAccess.response;
			}

			if (stagingAccess.kind === 'redirect') {
				return stagingAccess.response;
			}

			if (stagingAccess.kind === 'denied') {
				if (apiRequest) {
					return stagingApiDeniedResponse({
						apiKeyRequest,
						rpcRequest,
						imageRequest,
					});
				}

				return stagingAccess.response;
			}

			if (url.pathname.startsWith('/_serverFn')) {
				return await paraglideMiddleware(request, () => handler.fetch(request));
			}

			if (!isAllowedRpcMethod(url.pathname, request.method)) {
				return new Response('Method Not Allowed', {
					status: 405,
					headers: {
						Allow: 'POST',
					},
				});
			}

			/*
			 * GET, HEAD and OPTIONS are safe methods.
			 *
			 * Your previous condition omitted GET, so cross-site links and
			 * navigations could be blocked unexpectedly.
			 */
			const unsafeMethod = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);

			const browserCrossSite =
				request.headers.get('sec-fetch-site') === 'cross-site';

			const origin = request.headers.get('origin');
			const invalidOrigin = origin !== null && origin !== url.origin;

			if (
				unsafeMethod &&
				!apiKeyRequest &&
				(browserCrossSite || invalidOrigin)
			) {
				return new Response('Cross-site request blocked', {
					status: 403,
				});
			}

			const country = normalizeCountryCode(
				(
					request as Request & {
						cf?: { country?: string };
					}
				).cf?.country ?? request.headers.get('cf-ipcountry'),
			);

			const environment = env.APP_ENV || release.buildEnvironment;

			const logPath = safeRequestLogPath(url.pathname);

			console.info(
				`[Jiko] v${release.version} (${release.gitHash}) · ` +
					`${environment} · ${request.method} ${logPath} · ` +
					`country=${country}`,
			);

			const response = await paraglideMiddleware(request, () =>
				handler.fetch(request),
			);

			const containsPrivateDisplayData =
				url.pathname.startsWith('/display/') || rpcRequest;

			if (!containsPrivateDisplayData) {
				return response;
			}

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
	}),
);

const ENDPOINT_NOT_ALLOWED = 'You are not allowed to access this endpoint.';

function stagingApiDeniedResponse({
	apiKeyRequest,
	rpcRequest,
	imageRequest,
}: {
	apiKeyRequest: boolean;
	rpcRequest: boolean;
	imageRequest: boolean;
}): Response {
	if (imageRequest) {
		return new Response(ENDPOINT_NOT_ALLOWED, {
			status: 403,
			headers: {
				'Cache-Control': 'no-store, private',
			},
		});
	}

	const error = new ORPCError('FORBIDDEN', {
		status: 403,
		message: ENDPOINT_NOT_ALLOWED,
	}).toJSON();

	const body = apiKeyRequest ? error : rpcRequest ? { json: error } : { error };

	return Response.json(body, {
		status: 403,
		headers: {
			'Cache-Control': 'no-store, private',
		},
	});
}
