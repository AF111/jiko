export const release = {
	version: __APP_VERSION__,
	gitHash: __GIT_SHORT_HASH__,
	buildEnvironment: __BUILD_ENVIRONMENT__,
} as const;

export function releaseLabel() {
	return `v${release.version} · ${release.gitHash}`;
}
