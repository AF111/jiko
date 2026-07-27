export function imagePublicBase(
	requestUrl: string,
	configuredBase?: string | null,
) {
	const url = new URL(requestUrl);
	const isLocal =
		url.hostname === 'localhost' ||
		url.hostname === '127.0.0.1' ||
		url.hostname === '::1' ||
		url.hostname.endsWith('.local');
	const normalizedBase = configuredBase?.replace(/\/$/, '');
	return !isLocal &&
		normalizedBase &&
		!normalizedBase.includes('images.example.com')
		? normalizedBase
		: `${url.origin}/api/images`;
}
