import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/sitemap.xml')({
	server: {
		handlers: {
			GET: ({ request }) => {
				const origin = new URL(request.url).origin;
				const urls = ['/', '/privacy', '/terms'];
				const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
	.map(
		(path) =>
			`  <url><loc>${origin}${path}</loc><changefreq>${path === '/' ? 'weekly' : 'monthly'}</changefreq></url>`,
	)
	.join('\n')}
</urlset>`;
				return new Response(sitemap, {
					headers: {
						'Content-Type': 'application/xml; charset=utf-8',
						'Cache-Control': 'public, max-age=3600',
					},
				});
			},
		},
	},
});
