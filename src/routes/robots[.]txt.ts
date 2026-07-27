import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/robots.txt')({
	server: {
		handlers: {
			GET: ({ request }) => {
				const origin = new URL(request.url).origin;
				return new Response(
					`User-agent: *\nAllow: /\nDisallow: /dashboard\nDisallow: /api/\nSitemap: ${origin}/sitemap.xml\n`,
					{
						headers: {
							'Content-Type': 'text/plain; charset=utf-8',
							'Cache-Control': 'public, max-age=3600',
						},
					},
				);
			},
		},
	},
});
