import { ORPCError, os } from '@orpc/server';
import {
	and,
	count,
	desc,
	eq,
	inArray,
	isNull,
	like,
	lt,
	or,
	sql,
} from 'drizzle-orm';
import { ulid } from 'ulidx';
import { z } from 'zod';
import { db } from '#/db';
import { users } from '#/db/auth-schema';
import {
	auditLogs,
	notificationReads,
	notifications,
	restaurants,
} from '#/db/schema';
import { auditMetadata } from '#/lib/audit-log.server';
import { notificationData } from '#/lib/notifications.server';
import {
	DEFAULT_PAGE_SIZE,
	MAX_PAGE_SIZE,
	toCursorPage,
} from '#/lib/pagination';
import { requireWorkspace } from '#/orpc/workspace';

type ORPCContext = { headers: Headers };
const procedure = os.$context<ORPCContext>();

function notificationWorkspace(headers: Headers) {
	return requireWorkspace(headers, {
		allowPosLocked: true,
		usePosActor: true,
	});
}

function assertActivityAccess(
	workspace: Awaited<ReturnType<typeof notificationWorkspace>>,
) {
	if (
		!workspace.permissions.includes('orders') &&
		!workspace.permissions.includes('pos')
	)
		throw new ORPCError('FORBIDDEN', {
			message: 'You do not have permission to view notifications',
		});
}

function selectedBranch(
	workspace: Awaited<ReturnType<typeof notificationWorkspace>>,
	branchId?: string,
) {
	const branch = branchId
		? workspace.branches.find((candidate) => candidate.id === branchId)
		: workspace.activeBranch;
	if (!branch)
		throw new ORPCError('NOT_FOUND', { message: 'Branch not found' });
	return branch;
}

const pollNotifications = procedure
	.input(
		z.object({
			branchId: z.string().min(1).optional(),
			limit: z.number().int().min(1).max(50).default(20),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await notificationWorkspace(context.headers);
		assertActivityAccess(workspace);
		const branch = selectedBranch(workspace, input.branchId);
		const scope = and(
			eq(notifications.restaurantId, workspace.business.id),
			or(eq(notifications.branchId, branch.id), isNull(notifications.branchId)),
		);
		const [rows, unreadRows, unreadOrderRows] = await Promise.all([
			db
				.select({
					notification: notifications,
					readAt: notificationReads.readAt,
				})
				.from(notifications)
				.leftJoin(
					notificationReads,
					and(
						eq(notificationReads.notificationId, notifications.id),
						eq(notificationReads.userId, workspace.user.id),
					),
				)
				.where(scope)
				.orderBy(desc(notifications.id))
				.limit(input.limit),
			db
				.select({ value: count() })
				.from(notifications)
				.leftJoin(
					notificationReads,
					and(
						eq(notificationReads.notificationId, notifications.id),
						eq(notificationReads.userId, workspace.user.id),
					),
				)
				.where(and(scope, isNull(notificationReads.id))),
			db
				.select({ value: count() })
				.from(notifications)
				.leftJoin(
					notificationReads,
					and(
						eq(notificationReads.notificationId, notifications.id),
						eq(notificationReads.userId, workspace.user.id),
					),
				)
				.where(
					and(
						scope,
						eq(notifications.type, 'order.created'),
						isNull(notificationReads.id),
					),
				),
		]);
		return {
			branchId: branch.id,
			unreadCount: unreadRows[0]?.value ?? 0,
			unreadOrderCount: unreadOrderRows[0]?.value ?? 0,
			items: rows.map(({ notification, readAt }) => ({
				...notification,
				data: notificationData(notification.data),
				readAt,
			})),
		};
	});

const markNotificationsRead = procedure
	.input(
		z.object({
			branchId: z.string().min(1).optional(),
			notificationIds: z.array(z.string().min(1)).max(100).optional(),
			orderNotificationsOnly: z.boolean().default(false),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await notificationWorkspace(context.headers);
		assertActivityAccess(workspace);
		const branch = selectedBranch(workspace, input.branchId);
		const filters = [
			eq(notifications.restaurantId, workspace.business.id),
			or(eq(notifications.branchId, branch.id), isNull(notifications.branchId)),
		];
		if (input.notificationIds?.length)
			filters.push(inArray(notifications.id, input.notificationIds));
		if (input.orderNotificationsOnly)
			filters.push(eq(notifications.type, 'order.created'));
		const rows = await db
			.select({ id: notifications.id })
			.from(notifications)
			.leftJoin(
				notificationReads,
				and(
					eq(notificationReads.notificationId, notifications.id),
					eq(notificationReads.userId, workspace.user.id),
				),
			)
			.where(and(...filters, isNull(notificationReads.id)))
			.orderBy(desc(notifications.id))
			.limit(100);
		if (rows.length)
			await db
				.insert(notificationReads)
				.values(
					rows.map((notification) => ({
						id: ulid(),
						notificationId: notification.id,
						userId: workspace.user.id,
					})),
				)
				.onConflictDoNothing();
		return { marked: rows.length };
	});

const auditInput = z.object({
	cursor: z.string().min(1).optional(),
	limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
	search: z.string().trim().max(100).default(''),
	branchId: z.string().min(1).optional(),
});

const listAuditLogs = procedure
	.input(auditInput)
	.handler(async ({ context, input }) => {
		const workspace = await requireWorkspace(context.headers);
		if (!['sales_manager', 'admin', 'super_admin'].includes(workspace.role))
			throw new ORPCError('FORBIDDEN', {
				message: 'You do not have permission to view the audit log',
			});
		const branchIds = workspace.branches.map((branch) => branch.id);
		if (
			input.branchId &&
			!branchIds.some((branchId) => branchId === input.branchId)
		)
			throw new ORPCError('NOT_FOUND', { message: 'Branch not found' });
		const branchScope = input.branchId
			? or(eq(auditLogs.branchId, input.branchId), isNull(auditLogs.branchId))
			: or(inArray(auditLogs.branchId, branchIds), isNull(auditLogs.branchId));
		const query = input.search.toLowerCase();
		const searchScope = query
			? or(
					like(sql`lower(${auditLogs.action})`, `%${query}%`),
					like(sql`lower(${auditLogs.entityType})`, `%${query}%`),
					like(sql`lower(coalesce(${users.name}, ''))`, `%${query}%`),
				)
			: undefined;
		const scope = and(
			eq(auditLogs.restaurantId, workspace.business.id),
			branchScope,
			input.cursor ? lt(auditLogs.id, input.cursor) : undefined,
			searchScope,
		);
		const countScope = and(
			eq(auditLogs.restaurantId, workspace.business.id),
			branchScope,
			searchScope,
		);
		const [rows, totalRows] = await Promise.all([
			db
				.select({
					log: auditLogs,
					actorName: users.name,
					branchName: restaurants.name,
				})
				.from(auditLogs)
				.leftJoin(users, eq(users.id, auditLogs.actorUserId))
				.leftJoin(restaurants, eq(restaurants.id, auditLogs.branchId))
				.where(scope)
				.orderBy(desc(auditLogs.id))
				.limit(input.limit + 1),
			db
				.select({ value: count() })
				.from(auditLogs)
				.leftJoin(users, eq(users.id, auditLogs.actorUserId))
				.where(countScope),
		]);
		return toCursorPage(
			rows.map(({ log, ...joined }) => ({
				...log,
				...joined,
				metadata: auditMetadata(log.metadata),
			})),
			input.limit,
			totalRows[0]?.value ?? 0,
			(row) => row.id,
		);
	});

export const activityRouter = {
	pollNotifications,
	markNotificationsRead,
	listAuditLogs,
	test: procedure.route({ method: 'GET' }).handler(async () => {
		return { ok: true };
	}),
};
