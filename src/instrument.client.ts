import * as Sentry from '@sentry/tanstackstart-react';

Sentry.init({
	dsn: 'https://8f3238bf8a406c5a2d5a414ceaf2f09c@o4508331529207808.ingest.de.sentry.io/4511808730890320',

	dataCollection: {
		// To disable sending user data and HTTP bodies, uncomment the lines below. For more info visit:
		// https://docs.sentry.io/platforms/javascript/guides/tanstackstart-react/configuration/options/#dataCollection
		// userInfo: false,
		// httpBodies: [],
	},
	environment: __APP_ENV__,
	release: __SENTRY_RELEASE__,
});
