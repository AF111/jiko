import { createRouterClient } from '@orpc/server';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import {
	getRequestHeaders,
	getRequestIP,
	getRequestUrl,
} from '@tanstack/react-start/server';
import { createIsomorphicFn } from '@tanstack/react-start';

import type { RouterClient } from '@orpc/server';

import router from '#/orpc/router';
import { getCookies } from '#/lib/cookie';

const getORPCClient = createIsomorphicFn()
	.server(() =>
		createRouterClient(router, {
			context: () => {
				const headers = getRequestHeaders();
				return {
					headers,
					requestUrl: getRequestUrl(),
					requestIp: getRequestIP() ?? '',
					cookies: getCookies(headers),
				};
			},
		}),
	)
	.client((): RouterClient<typeof router> => {
		const link = new RPCLink({
			url: `${window.location.origin}/api/rpc`,
		});
		return createORPCClient(link);
	});

export const client: RouterClient<typeof router> = getORPCClient();

export const orpc = createTanstackQueryUtils(client);
