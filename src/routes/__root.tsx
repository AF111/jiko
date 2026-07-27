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
import { AppProvider } from '#/context/app-context';

interface MyRouterContext {
	queryClient: QueryClient;
}

const getThemeBootstrap = (theme: string) =>
	`(function(){try{var value='${theme}';var dark=value==='dark'||(value!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=dark?'dark':'light';document.documentElement.style.colorScheme=dark?'dark':'light'}catch(error){document.documentElement.dataset.theme='light'}})();`;

export const Route = createRootRouteWithContext<MyRouterContext>()({
	beforeLoad: async () => {
		// Other redirect strategies are possible; see
		// https://github.com/TanStack/router/tree/main/examples/react/i18n-paraglide#offline-redirect
		if (typeof document !== 'undefined') {
			document.documentElement.setAttribute('lang', getLocale());
		}
	},

	head: ({ loaderData }) => {
		return {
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
					content:
						loaderData?.theme === 'dark'
							? designPalette.dark.background
							: designPalette.light.background,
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
		};
	},
	loader: () => getRequestPresentation(),
	notFoundComponent: AppNotFoundPage,
	errorComponent: AppErrorPage,
	shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
	const { countryCode, theme, language } = Route.useLoaderData();

	return (
		<html lang={language} suppressHydrationWarning data-theme={theme}>
			<head>
				<ScriptOnce>{getThemeBootstrap(theme)}</ScriptOnce>
				<HeadContent />
			</head>
			<body>
				<AppProvider
					countryCode={countryCode}
					theme={theme}
					language={language}
				>
					{children}
					<GlobalReleaseFooter countryCode={countryCode} />
					<AppToaster />
				</AppProvider>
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
