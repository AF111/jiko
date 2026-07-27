import { createRouter as createTanStackRouter } from '@tanstack/react-router';
import { routeTree } from './routeTree.gen';

import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';
import { getContext } from './integrations/tanstack-query/root-provider';

import * as Sentry from '@sentry/tanstackstart-react';

export function getRouter() {
	const context = getContext();

	const router = createTanStackRouter({
		routeTree,
		context,
		scrollRestoration: true,
		defaultPreload: 'intent',
		defaultPreloadStaleTime: 0,
	});

	if (!router.isServer) {
		Sentry.init({
			dsn: 'https://8f3238bf8a406c5a2d5a414ceaf2f09c@o4508331529207808.ingest.de.sentry.io/4511808730890320',
			dataCollection: {
				// To disable sending user data and HTTP bodies, uncomment the lines below. For more info visit:
				// https://docs.sentry.io/platforms/javascript/guides/tanstackstart-react/configuration/options/#dataCollection
				// userInfo: false,
				// httpBodies: [],
			},
			integrations: [],
			environment: __APP_ENV__,
		});
	}

	setupRouterSsrQueryIntegration({ router, queryClient: context.queryClient });

	return router;
}

declare module '@tanstack/react-router' {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
