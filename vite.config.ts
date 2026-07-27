import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cloudflare } from '@cloudflare/vite-plugin';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import { devtools } from '@tanstack/devtools-vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { sentryTanstackStart } from '@sentry/tanstackstart-react/vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';

const packageJson = JSON.parse(
	readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version: string };

function gitShortHash() {
	const ciHash =
		process.env.GIT_COMMIT_SHA ??
		process.env.CF_PAGES_COMMIT_SHA ??
		process.env.COMMIT_SHA;
	if (ciHash) return ciHash.slice(0, 7);
	try {
		return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
			encoding: 'utf8',
		}).trim();
	} catch (cause) {
		// Restricted build runners can report EPERM after Git has returned
		// stdout. Preserve that valid value instead of losing release identity.
		const stdout = (cause as { stdout?: string | Uint8Array }).stdout;
		if (stdout) {
			const value =
				typeof stdout === 'string' ? stdout : new TextDecoder().decode(stdout);
			if (value.trim()) return value.trim().slice(0, 7);
		}
		return 'unknown';
	}
}

const config = defineConfig(({ mode }) => {
	const environment =
		(process.env.APP_ENV as string) ??
		process.env.ENVIRONMENT ??
		(mode === 'production' ? 'production' : 'development');

	return {
		define: {
			__APP_ENV__: JSON.stringify(environment),
			__APP_VERSION__: JSON.stringify(packageJson.version),
			__GIT_SHORT_HASH__: JSON.stringify(gitShortHash()),
			__BUILD_ENVIRONMENT__: JSON.stringify(environment),
		},
		build: {
			sourcemap: 'hidden',
		},
		resolve: { tsconfigPaths: true },
		plugins: [
			devtools({ removeDevtoolsOnBuild: true }),
			paraglideVitePlugin({
				project: './project.inlang',
				outdir: './src/paraglide',
				strategy: ['cookie', 'preferredLanguage', 'baseLocale'],
				cookieName: 'jiko-language',
				cookieDomain:
					environment === 'development'
						? 'localhost'
						: `${environment === 'staging' ? 'staging' : 'www'}.jiko.so`,
				localStorageKey: 'jiko-language',
				cookieMaxAge: 60 * 60 * 24 * 365, // 1 year
			}),
			cloudflare({ viteEnvironment: { name: 'ssr' } }),
			tailwindcss(),
			tanstackStart(),
			sentryTanstackStart({
				org: 'crx-mb',
				project: 'jiko',
				authToken: process.env.SENTRY_AUTH_TOKEN,
			}),
			viteReact(),
			sentryVitePlugin({
				authToken: process.env.SENTRY_AUTH_TOKEN,
				org: 'crx-mb',
				project: 'fikrad-web',
				sourcemaps: {
					// As you're enabling client source maps, you probably want to delete them after they're uploaded to Sentry.
					// Set the appropriate glob pattern for your output folder - some glob examples below:
					// filesToDeleteAfterUpload: [
					// 	'./**/*.map',
					// 	'.*/**/public/**/*.map',
					// 	'./dist/**/client/**/*.map',
					// ],
				},
			}),
		],
	};
});

export default config;
