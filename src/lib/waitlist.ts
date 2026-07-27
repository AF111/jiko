import { z } from 'zod';

export const waitlistEmailSchema = z
	.string()
	.trim()
	.toLowerCase()
	.email()
	.max(254);

export function waitlistInitials(email: string) {
	const localPart = email.split('@')[0] ?? '';
	const parts = localPart.split(/[._+-]+/).filter(Boolean);
	if (parts.length > 1) {
		return parts
			.slice(0, 2)
			.map((part) => part[0])
			.join('')
			.toUpperCase();
	}
	return localPart.slice(0, 2).toUpperCase() || 'J';
}
