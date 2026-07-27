import { z } from 'zod';

export const storefrontStyles = ['showcase', 'market'] as const;
export const storefrontStyleSchema = z.enum(storefrontStyles);
export type StorefrontStyle = z.infer<typeof storefrontStyleSchema>;

export function normalizeStorefrontStyle(value: unknown): StorefrontStyle {
	return storefrontStyleSchema.safeParse(value).data ?? 'showcase';
}
