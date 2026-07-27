import { ORPCError, os } from '@orpc/server';
import { asc, eq } from 'drizzle-orm';
import { ulid } from 'ulidx';
import { z } from 'zod';
import { db } from '#/db';
import { restaurantHelpChannels } from '#/db/schema';
import { writeAuditLogBestEffort } from '#/lib/audit-log.server';
import {
	helpChannelHref,
	normalizeHelpChannelValue,
	restaurantHelpChannelTypes,
} from '#/lib/help-channels';
import { requirePermission } from '#/orpc/workspace';

type ORPCContext = { headers: Headers };
const procedure = os.$context<ORPCContext>();

function assertBusinessWideSettingsAccess(
	membership: { allBranches: boolean } | null | undefined,
) {
	if (membership && !membership.allBranches)
		throw new ORPCError('FORBIDDEN', {
			message:
				'This setting affects every location and requires access to all locations',
		});
}

const helpChannelInput = z.object({
	id: z.string().min(1).nullable().optional(),
	type: z.enum(restaurantHelpChannelTypes),
	label: z.string().trim().max(60),
	value: z.string().trim().min(1).max(40),
	message: z.string().trim().max(300),
	enabled: z.boolean(),
});

const helpChannels = procedure.handler(async ({ context }) => {
	const { business, membership } = await requirePermission(
		context.headers,
		'settings',
	);
	assertBusinessWideSettingsAccess(membership);
	const channels = await db
		.select()
		.from(restaurantHelpChannels)
		.where(eq(restaurantHelpChannels.restaurantId, business.id))
		.orderBy(
			asc(restaurantHelpChannels.sortOrder),
			asc(restaurantHelpChannels.id),
		);
	return {
		restaurantId: business.id,
		channels: channels.map((channel) => ({
			...channel,
			href: helpChannelHref(channel),
		})),
	};
});

const updateHelpChannels = procedure
	.input(z.object({ channels: z.array(helpChannelInput).max(20) }))
	.handler(async ({ context, input }) => {
		const { business, membership, user } = await requirePermission(
			context.headers,
			'settings',
		);
		assertBusinessWideSettingsAccess(membership);
		const normalized = input.channels.map((channel, sortOrder) => {
			try {
				return {
					id: ulid(),
					restaurantId: business.id,
					type: channel.type,
					label: channel.label,
					value: normalizeHelpChannelValue(channel.value),
					message: channel.type === 'whatsapp' ? channel.message : '',
					enabled: channel.enabled,
					sortOrder,
				};
			} catch (cause) {
				throw new ORPCError('BAD_REQUEST', {
					message:
						cause instanceof Error
							? cause.message
							: 'Enter a valid support number',
				});
			}
		});
		const keys = new Set<string>();
		for (const channel of normalized) {
			const key = `${channel.type}:${channel.value.replace(/\D/g, '')}`;
			if (keys.has(key))
				throw new ORPCError('BAD_REQUEST', {
					message: 'The same support number cannot be added twice',
				});
			keys.add(key);
		}

		const removeExisting = db
			.delete(restaurantHelpChannels)
			.where(eq(restaurantHelpChannels.restaurantId, business.id));
		if (normalized.length) {
			await db.batch([
				removeExisting,
				db.insert(restaurantHelpChannels).values(normalized),
			]);
		} else {
			await removeExisting;
		}
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'restaurant.help_channels.updated',
			entityType: 'restaurant',
			entityId: business.id,
			metadata: {
				channelCount: normalized.length,
				phoneCount: normalized.filter((channel) => channel.type === 'phone')
					.length,
				whatsappCount: normalized.filter(
					(channel) => channel.type === 'whatsapp',
				).length,
			},
			headers: context.headers,
		});
		return { restaurantId: business.id, count: normalized.length };
	});

export const settingsRouter = {
	helpChannels,
	updateHelpChannels,
};
