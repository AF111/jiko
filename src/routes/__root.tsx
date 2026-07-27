import { TanStackDevtools } from '@tanstack/react-devtools';
import type { QueryClient } from '@tanstack/react-query';
import {
	createRootRouteWithContext,
	HeadContent,
	ScriptOnce,
	Scripts,
} from '@tanstack/react-router';
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools';
import {
	AppErrorPage,
	AppNotFoundPage,
	AppToaster,
} from '#/components/system/app-error-pages';
import { GlobalReleaseFooter } from '#/components/system/global-release-footer';
import { getRequestPresentation } from '#/data/request-presentation.functions';
import { designPalette } from '#/lib/design-tokens';
import { getLocale } from '#/paraglide/runtime';
import TanStackQueryDevtools from '../integrations/tanstack-query/devtools';
import appCss from '../styles.css?url';

interface MyRouterContext {
	queryClient: QueryClient;
}

const themeBootstrap = `(function(){try{var value=localStorage.getItem('jiko-theme');var dark=value==='dark'||(value!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=dark?'dark':'light';document.documentElement.style.colorScheme=dark?'dark':'light'}catch(error){document.documentElement.dataset.theme='light'}})();`;

export const Route = createRootRouteWithContext<MyRouterContext>()({
	beforeLoad: async () => {
		// Other redirect strategies are possible; see
		// https://github.com/TanStack/router/tree/main/examples/react/i18n-paraglide#offline-redirect
		if (typeof document !== 'undefined') {
			document.documentElement.setAttribute('lang', getLocale());
		}
	},

	head: () => ({
		meta: [
			{
				charSet: 'utf-8',
			},
			{
				name: 'viewport',
				content: 'width=device-width, initial-scale=1',
			},
			{
				title: 'Jiko',
			},
			{
				name: 'description',
				content: 'Modern restaurant operations, built Somali-first.',
			},
			{
				name: 'theme-color',
				content: designPalette.light.background,
			},
		],
		links: [
			{
				rel: 'stylesheet',
				href: appCss,
			},
			{
				rel: 'icon',
				type: 'image/svg+xml',
				href: '/favicon.svg',
			},
		],
	}),
	loader: () => getRequestPresentation(),
	notFoundComponent: AppNotFoundPage,
	errorComponent: AppErrorPage,
	shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
	const { countryCode } = Route.useLoaderData();

	return (
		<html lang={getLocale()} suppressHydrationWarning>
			<head>
				<ScriptOnce>{themeBootstrap}</ScriptOnce>
				<HeadContent />
			</head>
			<body>
				{children}
				<GlobalReleaseFooter countryCode={countryCode} />
				<AppToaster />
				<TanStackDevtools
					config={{
						position: 'bottom-right',
					}}
					plugins={[
						{
							name: 'Tanstack Router',
							render: <TanStackRouterDevtoolsPanel />,
						},
						TanStackQueryDevtools,
					]}
				/>
				<Scripts />
			</body>
		</html>
	);
}
