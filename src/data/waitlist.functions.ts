import { createServerFn } from '@tanstack/react-start';
import { count, desc } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '#/db';
import { waitlistEntries } from '#/db/schema';
import { waitlistEmailSchema, waitlistInitials } from '#/lib/waitlist';

const waitlistInput = z.object({
	email: waitlistEmailSchema,
});

async function waitlistSocialProof() {
	const [totalRows, latestRows] = await Promise.all([
		db.select({ value: count() }).from(waitlistEntries),
		db
			.select({
				id: waitlistEntries.id,
				email: waitlistEntries.email,
				createdAt: waitlistEntries.createdAt,
			})
			.from(waitlistEntries)
			.orderBy(desc(waitlistEntries.createdAt))
			.limit(5),
	]);

	return {
		count: totalRows[0]?.value ?? 0,
		latest: latestRows.map((entry) => {
			const initials = waitlistInitials(entry.email);
			return {
				key: entry.id.slice(-8),
				initials,
				avatarSeed: initials,
				joinedAt: entry.createdAt.toISOString(),
			};
		}),
	};
}

export const getWaitlistSocialProof = createServerFn({ method: 'GET' }).handler(
	waitlistSocialProof,
);

export const joinWaitlist = createServerFn({ method: 'POST' })
	.validator(waitlistInput)
	.handler(async ({ data }) => {
		await db
			.insert(waitlistEntries)
			.values({ email: data.email })
			.onConflictDoNothing({ target: waitlistEntries.email });

		return { success: true, proof: await waitlistSocialProof() };
	});
