import { createServerFn } from '@tanstack/react-start';
import { turnstileSiteKey } from '#/lib/turnstile.server';

export const getTurnstileConfig = createServerFn({ method: 'GET' }).handler(
	() => ({
		siteKey: turnstileSiteKey(),
	}),
);
