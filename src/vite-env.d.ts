/// <reference types="vite/client" />

declare module '*.wasm?module' {
	const wasmModule: WebAssembly.Module;
	export default wasmModule;
}

declare const __APP_ENV__: 'development' | 'staging' | 'production';
declare const __APP_VERSION__: string;
declare const __GIT_SHORT_HASH__: string;
declare const __BUILD_ENVIRONMENT__: string;
declare const __SENTRY_RELEASE__: string;
