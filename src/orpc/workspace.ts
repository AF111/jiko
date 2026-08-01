import { ORPCError } from '@orpc/server';
import { and, asc, eq, isNull, or } from 'drizzle-orm';
import { auth } from '#/auth/auth';
import { db } from '#/db';
import { users } from '#/db/auth-schema';
import {
	restaurantMemberBranches,
	restaurantMembers,
	restaurants,
} from '#/db/schema';
import {
	type Permission,
	permissionsForRole,
	staffCanAccessBranch,
	type StaffRole,
} from '#/lib/business-rules';

export const POS_SESSION_LOCKED_MESSAGE =
	'This session is locked to the POS. Enter your PIN at the POS to restore backoffice access.';
export const NO_BRANCH_ACCESS_MESSAGE =
	'No location access has been assigned to this user';

export async function getAuthenticatedSession(headers: Headers) {
	const session = await auth.api.getSession({ headers });
	if (!session?.user)
		throw new ORPCError('UNAUTHORIZED', {
			message: 'Sign in to continue',
		});
	return session;
}

export async function requireUser(headers: Headers) {
	const session = await getAuthenticatedSession(headers);
	if (session.session.posLocked)
		throw new ORPCError('FORBIDDEN', {
			message: POS_SESSION_LOCKED_MESSAGE,
		});
	return session.user;
}

async function resolveWorkspaceIdentity(userId: string) {
	let membership: typeof restaurantMembers.$inferSelect | undefined;
	let business = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.ownerId, userId),
			isNull(restaurants.parentRestaurantId),
		),
	});
	let role: StaffRole = 'super_admin';
	if (!business) {
		membership = await db.query.restaurantMembers.findFirst({
			where: eq(restaurantMembers.userId, userId),
		});
		if (membership) {
			business = await db.query.restaurants.findFirst({
				where: and(
					eq(restaurants.id, membership.restaurantId),
					isNull(restaurants.parentRestaurantId),
				),
			});
			role = membership.role;
		}
	}
	return { business, membership, role };
}

async function accessibleBranches(
	business: typeof restaurants.$inferSelect,
	membership?: typeof restaurantMembers.$inferSelect,
) {
	const allBranches = await db
		.select()
		.from(restaurants)
		.where(
			or(
				eq(restaurants.id, business.id),
				eq(restaurants.parentRestaurantId, business.id),
			),
		)
		.orderBy(asc(restaurants.name));
	if (!membership || membership.allBranches) return allBranches;
	const assignments = await db
		.select({ restaurantId: restaurantMemberBranches.restaurantId })
		.from(restaurantMemberBranches)
		.where(eq(restaurantMemberBranches.memberId, membership.id));
	const assignedIds = assignments.map((row) => row.restaurantId);
	return allBranches.filter((branch) =>
		staffCanAccessBranch(false, assignedIds, branch.id),
	);
}

export async function requireWorkspace(
	headers: Headers,
	options: {
		allowPosLocked?: boolean;
		ignorePosActor?: boolean;
		usePosActor?: boolean;
	} = {},
) {
	const session = await getAuthenticatedSession(headers);
	const authenticatedUser = session.user;
	const authenticatedIdentity = await resolveWorkspaceIdentity(
		authenticatedUser.id,
	);
	const { business } = authenticatedIdentity;
	if (!business)
		throw new ORPCError('BAD_REQUEST', {
			message: 'Create your restaurant first',
		});

	if (session.session.posLocked && !options.allowPosLocked) {
		throw new ORPCError('FORBIDDEN', {
			message: POS_SESSION_LOCKED_MESSAGE,
		});
	}

	let user = authenticatedUser;
	let membership = authenticatedIdentity.membership;
	let role = authenticatedIdentity.role;
	let posOperatorAuthenticated = false;
	if (
		session.session.posActorUserId &&
		(session.session.posLocked || options.usePosActor) &&
		!options.ignorePosActor
	) {
		const actor = await db.query.users.findFirst({
			where: eq(users.id, session.session.posActorUserId),
		});
		const actorMembership = actor
			? await db.query.restaurantMembers.findFirst({
					where: and(
						eq(restaurantMembers.userId, actor.id),
						eq(restaurantMembers.restaurantId, business.id),
					),
				})
			: null;
		const actorOwnsBusiness = actor?.id === business.ownerId;
		if (actor && (actorMembership || actorOwnsBusiness)) {
			user = actor;
			membership = actorMembership ?? undefined;
			role = 'cashier';
			posOperatorAuthenticated = true;
		} else {
			role = 'cashier';
		}
	} else if (session.session.posLocked) {
		role = 'cashier';
	}

	const allBranches = (await accessibleBranches(business, membership)).map(
		(branch) => ({
			...branch,
			timeZone: business.timeZone,
			timeFormat: business.timeFormat,
		}),
	);
	const branches = allBranches.filter((branch) => !branch.disabledAt);
	if (!branches.length)
		throw new ORPCError('FORBIDDEN', {
			message: NO_BRANCH_ACCESS_MESSAGE,
		});
	const authenticatedUserRecord = await db.query.users.findFirst({
		where: eq(users.id, authenticatedUser.id),
	});
	const primaryBranch =
		branches.find((branch) => branch.isPrimary) ?? branches[0];
	if (!primaryBranch)
		throw new ORPCError('BAD_REQUEST', {
			message: 'Create a branch first',
		});
	const activeBranch =
		branches.find(
			(branch) => branch.id === authenticatedUserRecord?.lastAccessBranchId,
		) ?? primaryBranch;
	return {
		user,
		authenticatedUser,
		membership,
		business,
		allBranches,
		branches,
		primaryBranch,
		activeBranch,
		role,
		permissions: permissionsForRole(role),
		session: session.session,
		posLocked: Boolean(session.session.posLocked),
		posOperatorAuthenticated,
	};
}

export async function requirePermission(
	headers: Headers,
	permission: Permission,
) {
	const workspace = await requireWorkspace(headers, {
		allowPosLocked: permission === 'pos',
		usePosActor: permission === 'pos',
	});
	if (!workspace.permissions.includes(permission))
		throw new ORPCError('FORBIDDEN', {
			message: 'You do not have permission to perform this action',
		});
	return workspace;
}

export async function requireBranch(
	headers: Headers,
	permission: Permission,
	branchId?: string,
) {
	const workspace = await requirePermission(headers, permission);
	const branch = branchId
		? workspace.branches.find((candidate) => candidate.id === branchId)
		: workspace.activeBranch;
	if (!branch)
		throw new ORPCError('NOT_FOUND', {
			message: 'Branch not found',
		});
	return { ...workspace, branch };
}
