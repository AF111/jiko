import { env } from 'cloudflare:workers';
import { createFileRoute } from '@tanstack/react-router';

async function image({
	request,
	params,
}: {
	request: Request;
	params: { _splat?: string };
}) {
	const url = new URL(request.url);

	if (__APP_ENV__ === 'production') {
		// redirect public images routed internally to public production R2 address.
		const pathname = url.pathname.replace('/api/images', '');
		return Response.redirect(
			`${env.R2_PUBLIC_URL}${pathname.startsWith('/') ? pathname : `/${pathname}`}`,
		);
	}

	// other environment images are not meant for public.

	const key = params._splat;
	if (!key || key.includes('..'))
		return new Response('Not found', { status: 404 });
	const runtime = env as unknown as { JIKO_PUBLIC_BUCKET?: R2Bucket };
	if (!runtime.JIKO_PUBLIC_BUCKET)
		return new Response('Image storage is not configured', { status: 503 });
	let object: R2ObjectBody | null;
	try {
		object = await runtime.JIKO_PUBLIC_BUCKET.get(key);
	} catch (cause) {
		console.error('R2 image read failed', { key, cause });
		return new Response('Unable to load image', { status: 502 });
	}
	if (!object) return new Response('Not found', { status: 404 });
	const headers = new Headers();
	object.writeHttpMetadata(headers);
	headers.set('etag', object.httpEtag);
	headers.set('cache-control', 'public, max-age=31536000, immutable');
	headers.set('x-content-type-options', 'nosniff');
	return new Response(object.body, { headers });
}

export const Route = createFileRoute('/api/images/$')({
	server: { handlers: { GET: image } },
});
