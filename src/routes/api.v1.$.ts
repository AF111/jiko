import '#/polyfill';

import { OpenAPIHandler } from '@orpc/openapi/fetch';
import { OpenAPIReferencePlugin } from '@orpc/openapi/plugins';
import { ZodToJsonSchemaConverter } from '@orpc/zod/zod4';
import { createFileRoute } from '@tanstack/react-router';
import { publicApiRouter } from '#/orpc/router/public-api';
import { getORPCRequestContextProps } from '#/orpc/server';

const handler = new OpenAPIHandler(publicApiRouter, {
	plugins: [
		new OpenAPIReferencePlugin({
			docsPath: '/docs',
			specPath: '/openapi.json',
			schemaConverters: [new ZodToJsonSchemaConverter()],
			specGenerateOptions: {
				info: {
					title: 'Jiko Restaurant API',
					version: '1.0.0',
					description: 'Manage restaurant data using a scoped API key.',
				},
				security: [{ apiKey: [], branchId: [] }],
				components: {
					securitySchemes: {
						apiKey: {
							type: 'apiKey',
							in: 'header',
							name: 'x-api-key',
							description: 'A scoped key created in Restaurant settings.',
						},
						branchId: {
							type: 'apiKey',
							in: 'header',
							name: 'branch-id',
							description:
								'The required location ID for this request. The API key must be assigned to this location.',
						},
					},
				},
			},
		}),
	],
});

async function handle({ request }: { request: Request }) {
	const { response } = await handler.handle(request, {
		prefix: '/api/v1',
		context: getORPCRequestContextProps({ request }),
	});

	return response ?? new Response('Not Found', { status: 404 });
}

export const Route = createFileRoute('/api/v1/$')({
	server: {
		handlers: {
			HEAD: handle,
			GET: handle,
			POST: handle,
			PUT: handle,
			PATCH: handle,
			DELETE: handle,
		},
	},
});
