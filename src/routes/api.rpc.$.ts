import '#/polyfill';

import { RPCHandler } from '@orpc/server/fetch';
import { createFileRoute } from '@tanstack/react-router';
import router from '#/orpc/router';
import { StrictGetMethodPlugin } from '@orpc/server/plugins';
import { getORPCRequestContextProps } from '#/orpc/server';

const handler = new RPCHandler(router, {
	plugins: [new StrictGetMethodPlugin()],
});

async function handle({ request }: { request: Request }) {
	const responseHeaders = new Headers();
	const { response } = await handler.handle(request, {
		prefix: '/api/rpc',
		context: getORPCRequestContextProps({ request, responseHeaders }),
	});

	if (!response) return new Response('Not Found', { status: 404 });
	const headers = new Headers(response.headers);
	for (const [name, value] of responseHeaders) headers.append(name, value);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

export const Route = createFileRoute('/api/rpc/$')({
	server: {
		handlers: {
			POST: handle,
			GET: handle,
			DELETE: handle,
			PATCH: handle,
			PUT: handle,
			HEAD: handle,
			OPTIONS: handle,
		},
	},
});
