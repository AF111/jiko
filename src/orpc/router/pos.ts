import { env } from 'cloudflare:workers';
import { ORPCError } from '@orpc/server';
import {
	and,
	asc,
	count,
	desc,
	eq,
	exists,
	inArray,
	isNotNull,
	isNull,
	lt,
	lte,
	ne,
	notInArray,
	or,
	sql,
	sum,
	type SQL,
} from 'drizzle-orm';
import { isValid as isValidUlid, ulid } from 'ulidx';
import { z } from 'zod';
import { db } from '#/db';
import { sessions, users } from '#/db/auth-schema';
import {
	categories,
	customerBalanceTransactions,
	customers,
	dailyOrderSequences,
	diningFloors,
	diningTables,
	discountBranches,
	discounts,
	displayLoginAttempts,
	displaySessions,
	displayTokens,
	itemBranches,
	itemCategories,
	items,
	ledgerEntries,
	ledgerTransactions,
	orderLineModifiers,
	orderLineRefunds,
	orderLines,
	orderPayments,
	orderRefunds,
	orders,
	paymentIntents,
	posDeviceActivationAttempts,
	posDeviceRegistrations,
	posRegisterReconciliations,
	posRegisterSessions,
	posTerminals,
	restaurantMemberBranches,
	restaurantMembers,
	restaurants,
	variantGroups,
	variants,
} from '#/db/schema';
import {
	configuredItemPricing,
	includedTaxAmount,
	isOrderFulfilled,
	itemRefundAllocation,
	loyaltyAward,
	nextCashierKitchenState,
	nextOrderWorkflowState,
	orderDateUtc,
	orderReference,
	partialRefundState,
	posOrderTotals,
	type RegisterMovement,
	registerReconciliation,
	refundCreditCustomerId,
	resolvedPaymentAllocations,
	staffCanAccessBranch,
	toMinorUnits,
} from '#/lib/business-rules';
import { orderFinancialSummary } from '#/lib/reporting';
import { writeAuditLogBestEffort } from '#/lib/audit-log.server';
import { isStockConstraintFailure } from '#/lib/db-errors';
import {
	customerHasOrders,
	deleteCustomerRecord,
} from '#/lib/customer-management.server';
import {
	assertUniqueCustomerIdentity,
	customerIdentityValues,
	throwCustomerIdentityConstraint,
} from '#/lib/customer-identity.server';
import {
	createDisplayPassword,
	createDisplayToken,
	decryptDisplayPassword,
	decryptDisplayToken,
	displayTokenPrefix,
	encryptDisplayPassword,
	encryptDisplayToken,
	hashDisplayPassword,
	hashDisplayToken,
	verifyDisplayPassword,
} from '#/lib/display-token';
import {
	decryptTerminalActivationCode,
	encryptTerminalActivationCode,
} from '#/lib/terminal-activation-code';
import {
	nextTerminalCode,
	parseTerminalDeviceInfo,
} from '#/lib/terminal-device-info';
import {
	createDisplaySession,
	requireDisplaySession,
} from '#/lib/display-session.server';
import { keyedHash, randomNumericCode } from '#/lib/customer-session.server';
import { guardedInventoryDeduction } from '#/lib/inventory.server';
import { createNotification } from '#/lib/notifications.server';
import {
	DEFAULT_PAGE_SIZE,
	MAX_PAGE_SIZE,
	toCursorPage,
} from '#/lib/pagination';
import {
	paymentAccountSnapshot,
	paymentGatewayRegistry,
} from '#/lib/payment-gateways';
import {
	effectivePaymentMethods,
	paymentConfigurationsForMethod,
} from '#/lib/payment-settings.server';
import {
	encodePosOfflineValue,
	isReplicatedPosOrderCreationTimeConflict,
	isSamePosOfflineOrderBasePayload,
	isValidPosOfflineOrderTimestamps,
	isValidTerminalOrderIdentity,
	posCustomerReplicaDocumentSchema,
	posOfflineOrderPayloadSchema,
	posOfflineWorkflowPlan,
	posOfflineWorkflowStateForOrder,
	posOfflineWorkflowStateFromPreview,
	posOrderReplicaDocumentSchema,
	posReplicationCustomerRowSchema,
	posReplicationOrderRowSchema,
	shouldSettleReplicatedPosOrder,
	terminalOrderReference,
	terminalOrderSequence,
	type PosCustomerReplicaDocument,
	type PosOfflineOrderPayload,
	type PosOfflineWorkflowState,
	type PosOrderReplicaDocument,
} from '#/lib/pos-offline';
import {
	requireBranch,
	requirePermission,
	requireWorkspace,
} from '#/orpc/workspace';
import {
	clearTerminalDeviceCookie,
	currentTerminalDeviceRegistration,
	issueTerminalDeviceRegistration,
	requireTerminalDeviceRegistration,
	setTerminalDeviceCookie,
} from '#/lib/terminal-device.server';

import { procedure, type ORPCContext } from '../server';

const branchInput = z.object({ branchId: z.string().min(1).optional() });
const terminalCodeSchema = z.string().trim().min(1).max(20);
const terminalNameSchema = z.string().trim().min(1).max(80);
const activationCodeSchema = z.string().trim().min(1).max(128);
const terminalClientMetadataSchema = z.object({
	timezone: z.string().trim().max(100).optional(),
	language: z.string().trim().max(40).optional(),
	screenWidth: z.number().int().positive().max(20_000).optional(),
	screenHeight: z.number().int().positive().max(20_000).optional(),
	pixelRatio: z.number().positive().max(20).optional(),
	touchPoints: z.number().int().nonnegative().max(100).optional(),
});
const ACTIVATION_CODE_MILLISECONDS = 24 * 60 * 60 * 1_000;
const ACTIVE_TERMINAL_ORDER_STATUSES = [
	'held',
	'open',
	'settling',
	'completed',
] as const;

function activationError(
	code:
		| 'INVALID_OR_EXPIRED_ACTIVATION_CODE'
		| 'ACTIVATION_CODE_ALREADY_USED'
		| 'TERMINAL_DISABLED'
		| 'TERMINAL_ALREADY_ASSIGNED',
	message: string,
) {
	return new ORPCError(
		code === 'TERMINAL_DISABLED' ? 'FORBIDDEN' : 'BAD_REQUEST',
		{ message, data: { code } },
	);
}

async function createTerminalActivationCode() {
	for (let attempt = 0; attempt < 5; attempt += 1) {
		const value = randomNumericCode(12);
		const hash = await keyedHash(value);
		const existing = await db.query.posTerminals.findFirst({
			where: eq(posTerminals.activationCodeHash, hash),
			columns: { id: true },
		});
		if (!existing) return { value, hash };
	}
	throw new ORPCError('INTERNAL_SERVER_ERROR', {
		message: 'Unable to generate an activation code',
	});
}

function terminalActivationEncryptionSecret() {
	const secret = env.BETTER_AUTH_SECRET;
	if (!secret)
		throw new ORPCError('INTERNAL_SERVER_ERROR', {
			message: 'Terminal activation codes are not configured',
		});
	return secret;
}
const sessionInput = branchInput.extend({
	sessionId: z.string().min(1),
});
const posPinSchema = z
	.string()
	.regex(/^\d{4,8}$/, 'Enter a PIN containing between 4 and 8 digits');
const paymentMethodSchema = z
	.string()
	.trim()
	.min(1)
	.max(64)
	.regex(/^[a-z][a-z0-9_]*$/);
type PosPaymentMethod = z.infer<typeof paymentMethodSchema>;
const paymentAllocationSchema = z.object({
	method: paymentMethodSchema,
	paymentAccountId: z.string().min(1).nullable().default(null),
	amount: z.number().min(0).max(10_000_000),
});
const orderTypeSchema = z.enum(['dine_in', 'takeaway', 'delivery']);
const customerInputFields = {
	name: z.string().trim().min(1).max(100),
	email: z.string().trim().email().or(z.literal('')),
	phone: z.string().trim().max(40),
	notes: z.string().trim().max(500),
};
const hasCustomerContact = (value: { email: string; phone: string }) =>
	Boolean(value.email.trim() || value.phone.trim());

const cartLineSchema = z.object({
	itemId: z.string().min(1),
	quantity: z.number().int().min(1).max(99),
	variantIds: z.array(z.string()).max(30).default([]),
	priceOverride: z.number().min(0).max(100000).nullable().default(null),
	notes: z.string().trim().max(300).default(''),
});

const saveOrderInput = z.object({
	branchId: z.string().min(1),
	sessionId: z.string().min(1).optional(),
	orderId: z.string().min(1).optional(),
	action: z.enum(['hold', 'send', 'pay']),
	type: orderTypeSchema,
	alias: z.string().trim().max(40).default(''),
	customerId: z.string().min(1).nullable().default(null),
	floorId: z.string().min(1).nullable().default(null),
	tableId: z.string().min(1).nullable().default(null),
	notes: z.string().trim().max(500).default(''),
	kitchenNotes: z.string().trim().max(500).default(''),
	discountCode: z.string().trim().max(30).default(''),
	payments: z.array(paymentAllocationSchema).max(50).default([]),
	lines: z.array(cartLineSchema).min(1).max(100),
});

async function availablePosPaymentMethods(
	rootRestaurantId: string,
	branchId: string,
) {
	const effective = await effectivePaymentMethods(rootRestaurantId, branchId);
	return effective.flatMap((method) =>
		paymentConfigurationsForMethod(method).flatMap((candidate) => {
			const resolved = paymentGatewayRegistry.resolve(
				[candidate.configuration],
				'pos',
			)[0];
			if (!resolved?.available) return [];
			return [
				{
					key: candidate.accountId
						? `${resolved.provider}:${candidate.accountId}`
						: resolved.provider,
					method: resolved.provider,
					label: resolved.label,
					kind: resolved.kind,
					settlement: resolved.settlement,
					paymentConfigurationId: candidate.configurationId,
					paymentAccountId: candidate.accountId,
					accountLabel: candidate.accountLabel,
					paymentAccountSnapshot: paymentAccountSnapshot(
						candidate.configuration,
					),
				},
			];
		}),
	);
}

async function requireAvailablePosPaymentMethods(
	rootRestaurantId: string,
	branchId: string,
	allocations: ReadonlyArray<{
		method: PosPaymentMethod;
		paymentAccountId?: string | null;
	}>,
) {
	if (!allocations.length) return;
	const available = await availablePosPaymentMethods(
		rootRestaurantId,
		branchId,
	);
	const availableIds = new Set(available.map((method) => method.key));
	const unavailable = [
		...new Set(
			allocations
				.map((allocation) => ({
					key: allocation.paymentAccountId
						? `${allocation.method}:${allocation.paymentAccountId}`
						: allocation.method,
					method: allocation.method,
				}))
				.filter(({ key }) => !availableIds.has(key))
				.map(({ method }) => method),
		),
	];
	if (!unavailable.length) return;
	throw new ORPCError('BAD_REQUEST', {
		message: `${unavailable
			.map((method) => paymentMethodLabel(method))
			.join(', ')} ${
			unavailable.length === 1 ? 'is' : 'are'
		} disabled or not configured for this location`,
	});
}

function paymentMethodLabel(method: string) {
	const labels: Record<string, string> = {
		cash: 'Cash',
		evc_plus: 'EVC Plus',
		edahab: 'eDahab',
		customer_credit: 'Account credit',
	};
	return labels[method] ?? method;
}

function paymentClearingAccountCode(
	provider: string,
	paymentAccountId?: string | null,
) {
	if (provider === 'cash') return 'CASH';
	if (provider === 'customer_credit') return 'CUSTOMER_CREDIT_LIABILITY';
	return `PAYMENT_CLEARING:${provider}:${paymentAccountId ?? 'default'}`;
}

async function requireOpenRegister(
	branch: typeof restaurants.$inferSelect,
	userId: string,
	sessionId?: string,
) {
	const session = await db.query.posRegisterSessions.findFirst({
		where: and(
			eq(posRegisterSessions.restaurantId, branch.id),
			eq(posRegisterSessions.openedById, userId),
			eq(posRegisterSessions.status, 'open'),
			sessionId ? eq(posRegisterSessions.id, sessionId) : undefined,
		),
	});
	if (!session) throw new Error('Open the cash register before taking orders');
	return session ?? null;
}

async function requireClosableRegister(
	branch: typeof restaurants.$inferSelect,
	userId: string,
	sessionId: string,
) {
	const session = await db.query.posRegisterSessions.findFirst({
		where: and(
			eq(posRegisterSessions.id, sessionId),
			eq(posRegisterSessions.restaurantId, branch.id),
			eq(posRegisterSessions.openedById, userId),
			eq(posRegisterSessions.status, 'open'),
		),
	});
	if (!session)
		throw new ORPCError('NOT_FOUND', {
			message: 'This register session is already closed or unavailable',
		});
	return session;
}

async function requirePosOperator(headers: Headers, branchId?: string) {
	const workspace = await requireBranch(headers, 'pos', branchId);
	const registration = await requireTerminalDeviceRegistration({ headers });
	if (
		registration.terminal.restaurantId !== workspace.business.id ||
		registration.terminal.branchId !== workspace.branch.id
	)
		throw new ORPCError('FORBIDDEN', {
			message: 'This terminal is not assigned to the selected location',
		});
	if (!workspace.posOperatorAuthenticated)
		throw new ORPCError('FORBIDDEN', {
			message: 'Select a staff member and enter their PIN to use the register',
		});
	return { ...workspace, terminalRegistration: registration };
}

async function sessionMovements(sessionId: string) {
	const movements = await db
		.select({
			method: orderPayments.method,
			paymentConfigurationId: orderPayments.paymentConfigurationId,
			paymentAccountId: orderPayments.paymentAccountId,
			paymentAccountSnapshot: orderPayments.paymentAccountSnapshot,
			kind: orderPayments.kind,
			amount: orderPayments.amount,
		})
		.from(orderPayments)
		.where(
			and(
				eq(orderPayments.registerSessionId, sessionId),
				ne(orderPayments.method, 'customer_credit'),
			),
		);
	return movements.map(
		(movement): RegisterMovement => ({
			...movement,
			reconciliationKey: movement.paymentAccountId
				? `${movement.method}:${movement.paymentAccountId}`
				: movement.method,
			label:
				movement.paymentAccountSnapshot?.accountLabel ??
				{
					cash: 'Cash',
					evc_plus: 'EVC Plus',
					edahab: 'eDahab',
				}[movement.method] ??
				movement.method,
		}),
	);
}

async function nextOrderNumber(restaurantId: string, orderDate: string) {
	const rows = await db
		.insert(dailyOrderSequences)
		.values({
			id: ulid(),
			restaurantId,
			orderDate,
			lastNumber: 1,
		})
		.onConflictDoUpdate({
			target: [dailyOrderSequences.restaurantId, dailyOrderSequences.orderDate],
			set: {
				lastNumber: sql`${dailyOrderSequences.lastNumber} + 1`,
			},
		})
		.returning({ value: dailyOrderSequences.lastNumber });
	return rows[0]?.value ?? 1;
}

async function latestTerminalOrderSequence(
	terminalId: string,
	terminalCode: string,
	orderDate: string,
) {
	const rows = await db
		.select({ orderRef: orders.orderRef })
		.from(orders)
		.where(
			and(
				eq(orders.terminalId, terminalId),
				eq(orders.orderDate, orderDate),
				isNotNull(orders.orderRef),
			),
		);
	return rows.reduce(
		(latest, row) =>
			Math.max(
				latest,
				terminalOrderSequence(row.orderRef, orderDate, terminalCode) ?? 0,
			),
		0,
	);
}

async function orderBundles(orderRows: Array<typeof orders.$inferSelect>) {
	if (!orderRows.length) return [];
	const orderIds = orderRows.map((order) => order.id);
	const customerIds = [
		...new Set(
			orderRows.flatMap((order) =>
				order.customerId ? [order.customerId] : [],
			),
		),
	];
	const floorIds = [
		...new Set(
			orderRows.flatMap((order) => (order.floorId ? [order.floorId] : [])),
		),
	];
	const tableIds = [
		...new Set(
			orderRows.flatMap((order) => (order.tableId ? [order.tableId] : [])),
		),
	];
	const cashierIds = [
		...new Set(
			orderRows.flatMap((order) => (order.cashierId ? [order.cashierId] : [])),
		),
	];
	const customerRows = customerIds.length
		? await db
				.select()
				.from(customers)
				.where(inArray(customers.id, customerIds))
		: [];
	const floorRows = floorIds.length
		? await db
				.select()
				.from(diningFloors)
				.where(inArray(diningFloors.id, floorIds))
		: [];
	const tableRows = tableIds.length
		? await db
				.select()
				.from(diningTables)
				.where(inArray(diningTables.id, tableIds))
		: [];
	const cashierRows = cashierIds.length
		? await db
				.select({ id: users.id, name: users.name })
				.from(users)
				.where(inArray(users.id, cashierIds))
		: [];
	const allLineRows = await db
		.select({ line: orderLines, itemSlug: items.slug })
		.from(orderLines)
		.leftJoin(items, eq(items.id, orderLines.itemId))
		.where(inArray(orderLines.orderId, orderIds));
	const allModifiers = allLineRows.length
		? await db
				.select({ modifier: orderLineModifiers })
				.from(orderLineModifiers)
				.innerJoin(
					orderLines,
					eq(orderLines.id, orderLineModifiers.orderLineId),
				)
				.where(inArray(orderLines.orderId, orderIds))
				.then((rows) => rows.map(({ modifier }) => modifier))
		: [];
	const allPayments = await db
		.select()
		.from(orderPayments)
		.where(inArray(orderPayments.orderId, orderIds))
		.orderBy(asc(orderPayments.createdAt));
	const allLineRefundRows = allLineRows.length
		? await db
				.select({ refund: orderLineRefunds })
				.from(orderLineRefunds)
				.innerJoin(orderLines, eq(orderLines.id, orderLineRefunds.orderLineId))
				.where(inArray(orderLines.orderId, orderIds))
				.then((rows) => rows.map(({ refund }) => refund))
		: [];
	const allRefundRows = await db
		.select()
		.from(orderRefunds)
		.where(inArray(orderRefunds.orderId, orderIds))
		.orderBy(desc(orderRefunds.createdAt));
	const pendingIntentOrderIds = orderRows
		.filter((order) => order.paymentStatus === 'awaiting_payment')
		.map((order) => order.id);
	const pendingIntents = pendingIntentOrderIds.length
		? await db
				.select()
				.from(paymentIntents)
				.where(
					and(
						inArray(paymentIntents.orderId, pendingIntentOrderIds),
						eq(paymentIntents.status, 'pending'),
					),
				)
		: [];
	const refundCashierIds = [
		...new Set(allRefundRows.map((refund) => refund.cashierId)),
	];
	const refundCashiers = refundCashierIds.length
		? await db
				.select({ id: users.id, name: users.name })
				.from(users)
				.where(inArray(users.id, refundCashierIds))
		: [];
	return orderRows.map((order) => {
		const lines = allLineRows
			.filter(({ line }) => line.orderId === order.id)
			.map(({ line, itemSlug }) => ({ ...line, itemSlug }));
		const lineRefundRows = allLineRefundRows.filter((refund) =>
			lines.some((line) => line.id === refund.orderLineId),
		);
		const refundRows = allRefundRows.filter(
			(refund) => refund.orderId === order.id,
		);
		const pendingIntent = pendingIntents.find(
			(intent) => intent.orderId === order.id,
		);
		return {
			...order,
			customer:
				customerRows.find((customer) => customer.id === order.customerId) ??
				null,
			floor: floorRows.find((floor) => floor.id === order.floorId) ?? null,
			table: tableRows.find((table) => table.id === order.tableId) ?? null,
			cashier:
				cashierRows.find((cashier) => cashier.id === order.cashierId) ?? null,
			lines: lines.map((line) => ({
				...line,
				refundedQuantity: lineRefundRows
					.filter((refund) => refund.orderLineId === line.id)
					.reduce((total, refund) => total + refund.quantity, 0),
				refundedAmount: lineRefundRows
					.filter((refund) => refund.orderLineId === line.id)
					.reduce((total, refund) => total + refund.amount, 0),
				modifiers: allModifiers.filter(
					(modifier) => modifier.orderLineId === line.id,
				),
			})),
			payments: allPayments.filter((payment) => payment.orderId === order.id),
			pendingPayment: pendingIntent
				? {
						provider: pendingIntent.provider,
						paymentAccountId: pendingIntent.paymentAccountId,
						providerLabel:
							pendingIntent.paymentAccountSnapshot?.providerLabel ??
							pendingIntent.instruction.label ??
							paymentMethodLabel(pendingIntent.provider),
						accountLabel:
							pendingIntent.paymentAccountSnapshot?.accountLabel ??
							(pendingIntent.instruction.type === 'ussd'
								? pendingIntent.instruction.accountLabel
								: null),
						accountType:
							pendingIntent.paymentAccountSnapshot?.accountType ??
							(pendingIntent.instruction.type === 'ussd'
								? pendingIntent.instruction.accountType
								: null),
						accountIdentifier:
							pendingIntent.paymentAccountSnapshot?.accountIdentifier ??
							(pendingIntent.instruction.type === 'ussd'
								? pendingIntent.instruction.accountIdentifier
								: null),
						amount: pendingIntent.amount,
						reference: pendingIntent.reference,
						expiresAt: pendingIntent.expiresAt,
					}
				: null,
			refunds: refundRows.map((refund) => ({
				...refund,
				cashier:
					refundCashiers.find((cashier) => cashier.id === refund.cashierId) ??
					null,
				lines: lineRefundRows.filter((line) => line.refundId === refund.id),
			})),
		};
	});
}

async function orderBundle(order: typeof orders.$inferSelect) {
	const [bundle] = await orderBundles([order]);
	if (!bundle) throw new Error('Order could not be loaded');
	return bundle;
}

async function orderBundlesInBatches(
	orderRows: Array<typeof orders.$inferSelect>,
) {
	const bundles: Awaited<ReturnType<typeof orderBundle>>[] = [];
	for (let offset = 0; offset < orderRows.length; offset += 50)
		bundles.push(...(await orderBundles(orderRows.slice(offset, offset + 50))));
	return bundles;
}

function customerReplicaDocument(
	customer: typeof customers.$inferSelect,
	hasOrders: boolean,
	serverUpdatedAt = Date.now(),
): PosCustomerReplicaDocument {
	return {
		id: customer.id,
		restaurantId: customer.restaurantId,
		accountId: customer.accountId,
		createdByUserId: customer.createdByUserId,
		name: customer.name,
		email: customer.email,
		phone: customer.phone,
		phoneKey: customer.phoneKey,
		emailKey: customer.emailKey,
		notes: customer.notes,
		orderCount: customer.orderCount,
		totalSpentInCents: customer.totalSpentInCents,
		creditBalance: customer.creditBalance,
		loyaltyPoints: customer.loyaltyPoints,
		lifetimeLoyaltyPoints: customer.lifetimeLoyaltyPoints,
		status: customer.status,
		bannedAt: customer.bannedAt?.getTime() ?? null,
		bannedByUserId: customer.bannedByUserId,
		createdAt: customer.createdAt.getTime(),
		serverUpdatedAt,
		hasOrders,
		syncStatus: 'synced',
	};
}

async function orderReplicaDocument(
	order: typeof orders.$inferSelect,
	terminalCode: string,
	providedBundle?: Awaited<ReturnType<typeof orderBundle>>,
): Promise<PosOrderReplicaDocument | null> {
	const sequence = terminalOrderSequence(
		order.orderRef,
		order.orderDate,
		terminalCode,
	);
	if (!order.orderRef || !sequence) return null;
	const bundle = providedBundle ?? (await orderBundle(order));
	const payload = posOfflineOrderPayloadSchema.parse({
		branchId: order.restaurantId,
		sessionId: order.registerSessionId ?? undefined,
		action:
			order.status === 'held'
				? 'hold'
				: order.paymentStatus === 'paid'
					? 'pay'
					: 'send',
		type: order.type,
		alias: order.alias ?? '',
		customerId: order.customerId,
		floorId: order.floorId,
		tableId: order.tableId,
		notes: order.notes,
		kitchenNotes: order.kitchenNotes,
		discountCode: '',
		payments: bundle.payments.map((payment) => ({
			method: payment.method,
			paymentAccountId: payment.paymentAccountId,
			amount: payment.amount / 100,
		})),
		workflowOperations: [],
		lines: bundle.lines.map((line) => ({
			itemId: line.itemId,
			quantity: line.quantity,
			variantIds: line.modifiers.flatMap((modifier) =>
				modifier.variantId ? [modifier.variantId] : [],
			),
			priceOverride:
				line.priceOverride === null ? null : line.priceOverride / 100,
			notes: line.notes,
		})),
	});
	return {
		id: order.id,
		branchId: order.restaurantId,
		terminalCode,
		orderDate: order.orderDate,
		sequence,
		orderRef: order.orderRef,
		createdAt: order.createdAt.getTime(),
		updatedAt: order.updatedAt.getTime(),
		serverUpdatedAt: order.updatedAt.getTime(),
		syncStatus: 'synced',
		payload: encodePosOfflineValue(payload),
		preview: encodePosOfflineValue(bundle),
	};
}

function sameReplicatedCustomerState(
	customer: typeof customers.$inferSelect,
	document: PosCustomerReplicaDocument,
) {
	return (
		customer.name === document.name &&
		customer.email === document.email &&
		customer.phone === document.phone &&
		customer.notes === document.notes &&
		customer.status === document.status &&
		(customer.bannedAt?.getTime() ?? null) === document.bannedAt
	);
}

async function kitchenOrderBundle(order: typeof orders.$inferSelect) {
	const bundle = await orderBundle(order);
	return {
		id: bundle.id,
		orderNumber: bundle.orderNumber,
		orderRef: orderReference(bundle.orderRef, bundle.id),
		alias: bundle.alias,
		source: bundle.source,
		type: bundle.type,
		kitchenStatus: bundle.kitchenStatus,
		kitchenNotes: bundle.kitchenNotes,
		sentAt: bundle.sentAt,
		createdAt: bundle.createdAt,
		floor: bundle.floor
			? { id: bundle.floor.id, name: bundle.floor.name }
			: null,
		table: bundle.table
			? { id: bundle.table.id, name: bundle.table.name }
			: null,
		cashier: bundle.cashier,
		lines: bundle.lines.map((line) => ({
			id: line.id,
			itemName: line.itemName,
			quantity: line.quantity,
			notes: line.notes,
			modifiers: line.modifiers.map((modifier) => ({
				id: modifier.id,
				groupName: modifier.groupName,
				variantName: modifier.variantName,
			})),
		})),
	};
}

async function kitchenOrdersForBranch(branch: typeof restaurants.$inferSelect) {
	const rows = await db
		.select()
		.from(orders)
		.where(
			and(
				eq(orders.restaurantId, branch.id),
				isNotNull(orders.kitchenStatus),
				or(isNull(orders.scheduledFor), lte(orders.scheduledFor, new Date())),
				notInArray(orders.status, ['held', 'settling', 'served', 'cancelled']),
				ne(orders.paymentStatus, 'refunded'),
			),
		)
		.orderBy(asc(orders.sentAt), asc(orders.createdAt));
	const bundled = [];
	for (const row of rows) bundled.push(await kitchenOrderBundle(row));
	return bundled;
}

async function resolveOrderLines(
	branchId: string,
	inputLines: z.infer<typeof cartLineSchema>[],
) {
	const itemIds = [...new Set(inputLines.map((line) => line.itemId))];
	const itemRows = await db
		.select()
		.from(items)
		.where(inArray(items.id, itemIds));
	const assignments = await db
		.select()
		.from(itemBranches)
		.where(
			and(
				eq(itemBranches.restaurantId, branchId),
				inArray(itemBranches.itemId, itemIds),
			),
		);
	const variantRows = await db
		.select()
		.from(variants)
		.where(
			inArray(variants.id, [
				...new Set(inputLines.flatMap((line) => line.variantIds)),
			]),
		);
	const groupRows = await db
		.select()
		.from(variantGroups)
		.where(inArray(variantGroups.itemId, itemIds));
	const itemMap = new Map(itemRows.map((item) => [item.id, item]));
	const assignmentMap = new Map(
		assignments.map((assignment) => [assignment.itemId, assignment]),
	);
	const variantMap = new Map(
		variantRows.map((variant) => [variant.id, variant]),
	);
	const groupMap = new Map(groupRows.map((group) => [group.id, group]));
	const requestedStock = new Map<string, number>();
	const resolved = inputLines.map((line) => {
		const item = itemMap.get(line.itemId);
		const assignment = assignmentMap.get(line.itemId);
		if (
			!item ||
			!assignment ||
			!item.isAvailable ||
			!assignment.isAvailable ||
			!item.isVisible
		)
			throw new Error('One or more items are unavailable at this branch');
		if (item.isOutOfStock) throw new Error(`${item.name.en} is out of stock`);
		const selected = line.variantIds.map((id) => {
			const variant = variantMap.get(id);
			if (
				!variant ||
				variant.itemId !== item.id ||
				!variant.isAvailable ||
				!groupMap.has(variant.groupId)
			)
				throw new Error(`An option for ${item.name.en} is unavailable`);
			return variant;
		});
		const byGroup = new Map<string, number>();
		for (const variant of selected)
			byGroup.set(variant.groupId, (byGroup.get(variant.groupId) ?? 0) + 1);
		for (const [groupId, quantity] of byGroup) {
			const group = groupMap.get(groupId);
			if (!group) throw new Error('Option group not found');
			if (group.displayType !== 'checkboxes' && quantity > 1)
				throw new Error(`Choose only one option from ${group.name.en}`);
		}
		const configuredPricing = configuredItemPricing(
			item.costPrice,
			item.salePrice,
			selected,
		);
		const priceOverride =
			line.priceOverride === null ? null : toMinorUnits(line.priceOverride);
		if (priceOverride !== null && !item.adjustablePrice)
			throw new Error(`${item.name.en} does not allow price overrides`);
		if (priceOverride !== null && priceOverride < configuredPricing.costPrice)
			throw new Error(
				`${item.name.en} price cannot be below its resolved cost of $${(configuredPricing.costPrice / 100).toFixed(2)}`,
			);
		const unitPrice = priceOverride ?? configuredPricing.salePrice;
		requestedStock.set(
			item.id,
			(requestedStock.get(item.id) ?? 0) + line.quantity,
		);
		return {
			id: ulid(),
			item,
			assignment,
			quantity: line.quantity,
			basePrice: item.salePrice,
			resolvedCostPrice: configuredPricing.costPrice,
			unitPrice,
			priceOverride,
			notes: line.notes,
			lineTotal: unitPrice * line.quantity,
			selected,
		};
	});
	for (const line of resolved) {
		const needed = requestedStock.get(line.item.id) ?? 0;
		if (line.assignment.trackInventory && line.assignment.stock < needed)
			throw new Error(
				`Only ${line.assignment.stock} ${line.item.name.en} left`,
			);
	}
	return { resolved, requestedStock, groupMap };
}

async function resolveDiscount(
	businessId: string,
	branchId: string,
	code: string,
) {
	if (!code) return null;
	const discount = await db.query.discounts.findFirst({
		where: and(
			eq(discounts.restaurantId, businessId),
			eq(discounts.code, code.toUpperCase()),
			eq(discounts.isActive, true),
			or(
				eq(discounts.allBranches, true),
				exists(
					db
						.select({ id: discountBranches.id })
						.from(discountBranches)
						.where(
							and(
								eq(discountBranches.discountId, discounts.id),
								eq(discountBranches.restaurantId, branchId),
							),
						),
				),
			),
		),
	});
	if (!discount)
		throw new Error(
			'Discount code is invalid, inactive, or unavailable at this location',
		);
	return discount;
}

async function recordPayments({
	order,
	cashierId,
	registerSessionId,
	allocations,
	dispatchKitchen = false,
}: {
	order: typeof orders.$inferSelect;
	cashierId: string;
	registerSessionId: string | null;
	allocations: Array<{
		method: z.infer<typeof paymentMethodSchema>;
		amount: number;
		paymentAccountId?: string | null;
	}>;
	dispatchKitchen?: boolean;
}) {
	if (
		order.paymentStatus !== 'unpaid' &&
		order.paymentStatus !== 'awaiting_payment'
	)
		throw new Error('Order is already paid');
	if (!allocations.length) throw new Error('Add at least one payment method');
	const costRows = await db
		.select({
			value: sum(sql<number>`${orderLines.unitCost} * ${orderLines.quantity}`),
		})
		.from(orderLines)
		.where(eq(orderLines.orderId, order.id));
	const customer = order.customerId
		? await db.query.customers.findFirst({
				where: eq(customers.id, order.customerId),
			})
		: null;
	const branch = await db.query.restaurants.findFirst({
		where: eq(restaurants.id, order.restaurantId),
	});
	const pendingIntent = await db.query.paymentIntents.findFirst({
		where: and(
			eq(paymentIntents.orderId, order.id),
			eq(paymentIntents.status, 'pending'),
		),
	});
	const creditUsed = allocations
		.filter((allocation) => allocation.method === 'customer_credit')
		.reduce((total, allocation) => total + allocation.amount, 0);
	if (creditUsed && !customer)
		throw new Error('Attach a customer before using customer credit');
	if (customer && creditUsed > customer.creditBalance)
		throw new Error('Customer credit balance is too low');
	const business = branch?.parentRestaurantId
		? await db.query.restaurants.findFirst({
				where: eq(restaurants.id, branch.parentRestaurantId),
			})
		: branch;
	if (!branch || !business) throw new Error('Restaurant not found');
	if (order.paymentStatus === 'awaiting_payment' && !pendingIntent)
		throw new ORPCError('CONFLICT', {
			message: 'The pending payment instruction could not be found',
		});
	const availableDestinations = pendingIntent
		? []
		: await availablePosPaymentMethods(business.id, branch.id);
	const paymentDestinations = allocations.map((allocation) => {
		if (pendingIntent) {
			if (
				allocations.length !== 1 ||
				allocation.method !== pendingIntent.provider ||
				allocation.paymentAccountId !== pendingIntent.paymentAccountId ||
				allocation.amount !== pendingIntent.amount
			)
				throw new ORPCError('BAD_REQUEST', {
					message:
						'Confirm the exact provider, receiving account, and amount from the pending payment instruction',
				});
			return {
				paymentConfigurationId: pendingIntent.paymentConfigurationId,
				paymentAccountId: pendingIntent.paymentAccountId,
				paymentAccountSnapshot: pendingIntent.paymentAccountSnapshot,
			};
		}
		const destination = availableDestinations.find(
			(candidate) =>
				candidate.method === allocation.method &&
				candidate.paymentAccountId === (allocation.paymentAccountId ?? null),
		);
		if (!destination)
			throw new ORPCError('BAD_REQUEST', {
				message: 'This payment account is unavailable at this location',
			});
		return destination;
	});
	const loyalty =
		customer && business?.loyaltyEnabled
			? loyaltyAward({
					currentPoints: customer.loyaltyPoints,
					pointsPerOrder: business.loyaltyPointsPerOrder,
					// Earning and redemption are separate actions. Customers choose
					// when to exchange accumulated points from their account.
					redemptionEnabled: false,
					redemptionThreshold: business.loyaltyRedemptionThreshold,
					rewardCredit: business.loyaltyRewardCredit,
				})
			: null;
	const costOfGoodsSold = Number(costRows[0]?.value ?? 0);
	const transactionId = ulid();
	const settledAt = new Date();
	const settledKitchenStatus = dispatchKitchen
		? ('to_cook' as const)
		: order.kitchenStatus;
	const settledStatus = isOrderFulfilled('paid', settledKitchenStatus)
		? ('completed' as const)
		: ('open' as const);
	const paymentMethod =
		allocations.length === 1 ? allocations[0]?.method : ('split' as const);
	const accountingEntries = [
		...allocations.map((allocation) => ({
			id: ulid(),
			transactionId,
			accountCode: paymentClearingAccountCode(
				allocation.method,
				allocation.paymentAccountId,
			),
			debit: allocation.amount,
			credit: 0,
		})),
		{
			id: ulid(),
			transactionId,
			accountCode: 'SALES_REVENUE',
			debit: 0,
			credit: order.total - order.taxAmount,
		},
	];
	if (order.taxAmount)
		accountingEntries.push({
			id: ulid(),
			transactionId,
			accountCode: 'TAX_PAYABLE',
			debit: 0,
			credit: order.taxAmount,
		});
	if (loyalty?.rewardCreditAwarded) {
		accountingEntries.push(
			{
				id: ulid(),
				transactionId,
				accountCode: 'LOYALTY_EXPENSE',
				debit: loyalty.rewardCreditAwarded,
				credit: 0,
			},
			{
				id: ulid(),
				transactionId,
				accountCode: 'CUSTOMER_CREDIT_LIABILITY',
				debit: 0,
				credit: loyalty.rewardCreditAwarded,
			},
		);
	}
	if (costOfGoodsSold) {
		accountingEntries.push(
			{
				id: ulid(),
				transactionId,
				accountCode: 'COST_OF_GOODS_SOLD',
				debit: costOfGoodsSold,
				credit: 0,
			},
			{
				id: ulid(),
				transactionId,
				accountCode: 'INVENTORY_ASSET',
				debit: 0,
				credit: costOfGoodsSold,
			},
		);
	}
	const balanceTransactions =
		customer && loyalty
			? [
					...(creditUsed
						? [
								{
									id: ulid(),
									restaurantId: customer.restaurantId,
									customerId: customer.id,
									orderId: order.id,
									createdById: cashierId,
									kind: 'credit_spend' as const,
									creditAmount: -creditUsed,
									pointsAmount: 0,
									note: `Used on ${orderReference(order.orderRef, order.id)}`,
								},
							]
						: []),
					...(loyalty.earnedPoints
						? [
								{
									id: ulid(),
									restaurantId: customer.restaurantId,
									customerId: customer.id,
									orderId: order.id,
									createdById: cashierId,
									kind: 'loyalty_earned' as const,
									creditAmount: 0,
									pointsAmount: loyalty.earnedPoints,
									note: `Earned on ${orderReference(order.orderRef, order.id)}`,
								},
							]
						: []),
					...(loyalty.rewardCreditAwarded
						? [
								{
									id: ulid(),
									restaurantId: customer.restaurantId,
									customerId: customer.id,
									orderId: order.id,
									createdById: cashierId,
									kind: 'loyalty_bonus' as const,
									creditAmount: loyalty.rewardCreditAwarded,
									pointsAmount:
										-loyalty.redemptionsEarned *
										Math.max(1, business?.loyaltyRedemptionThreshold ?? 100),
									note: 'Automatic loyalty points redemption',
								},
							]
						: []),
				]
			: customer && creditUsed
				? [
						{
							id: ulid(),
							restaurantId: customer.restaurantId,
							customerId: customer.id,
							orderId: order.id,
							createdById: cashierId,
							kind: 'credit_spend' as const,
							creditAmount: -creditUsed,
							pointsAmount: 0,
							note: `Used on ${orderReference(order.orderRef, order.id)}`,
						},
					]
				: [];
	const settlementStateMatches = and(
		eq(orders.status, order.status),
		eq(orders.paymentStatus, order.paymentStatus),
		eq(orders.inventoryCommitted, order.inventoryCommitted),
		eq(orders.updatedAt, order.updatedAt),
		registerSessionId
			? exists(
					db
						.select({ id: posRegisterSessions.id })
						.from(posRegisterSessions)
						.where(
							and(
								eq(posRegisterSessions.id, registerSessionId),
								eq(posRegisterSessions.restaurantId, order.restaurantId),
								eq(posRegisterSessions.openedById, cashierId),
								eq(posRegisterSessions.status, 'open'),
							),
						),
				)
			: undefined,
	);
	try {
		await db.batch([
			db.insert(orderPayments).values(
				allocations.map((allocation, index) => ({
					id: ulid(),
					orderId: order.id,
					restaurantId: order.restaurantId,
					cashierId,
					registerSessionId,
					paymentConfigurationId:
						paymentDestinations[index]?.paymentConfigurationId ?? null,
					paymentAccountId:
						paymentDestinations[index]?.paymentAccountId ?? null,
					paymentAccountSnapshot:
						paymentDestinations[index]?.paymentAccountSnapshot ?? null,
					method: allocation.method,
					amount: allocation.amount,
				})),
			),
			db.insert(ledgerTransactions).values({
				id: transactionId,
				restaurantId: order.restaurantId,
				orderId: order.id,
				description: `POS sale ${orderReference(order.orderRef, order.id)}`,
				createdById: cashierId,
			}),
			db.insert(ledgerEntries).values(accountingEntries),
			db
				.update(orders)
				.set({
					paymentStatus: 'paid',
					paymentMethod,
					paidAt: settledAt,
					// A stale financial write must fail the whole D1 batch instead
					// of silently inserting payments while updating zero orders.
					status: sql<
						typeof settledStatus
					>`case when ${settlementStateMatches} then ${settledStatus} else null end`,
					kitchenStatus: settledKitchenStatus,
					inventoryCommitted: dispatchKitchen || order.inventoryCommitted,
					sentAt: dispatchKitchen
						? (order.scheduledFor ?? settledAt)
						: order.sentAt,
					completedAt: settledStatus === 'completed' ? settledAt : null,
					updatedAt: settledAt,
				})
				.where(
					and(
						eq(orders.id, order.id),
						eq(orders.restaurantId, order.restaurantId),
					),
				),
			db
				.update(paymentIntents)
				.set({
					status: 'confirmed',
					confirmedAt: settledAt,
					updatedAt: settledAt,
				})
				.where(
					and(
						pendingIntent
							? eq(paymentIntents.id, pendingIntent.id)
							: eq(paymentIntents.orderId, order.id),
						eq(paymentIntents.status, 'pending'),
					),
				),
			...(customer
				? [
						db
							.update(customers)
							.set({
								orderCount: sql`${customers.orderCount} + 1`,
								totalSpentInCents: sql`${customers.totalSpentInCents} + ${order.total}`,
								// D1 executes a batch transactionally. Re-check the
								// available balance inside that transaction so two
								// concurrent orders cannot spend the same credit.
								creditBalance: sql<number>`case when ${customers.creditBalance} >= ${creditUsed} then ${customers.creditBalance} - ${creditUsed} + ${loyalty?.rewardCreditAwarded ?? 0} else null end`,
								loyaltyPoints: sql`${customers.loyaltyPoints} + ${loyalty?.earnedPoints ?? 0} - ${(loyalty?.redemptionsEarned ?? 0) * Math.max(1, business?.loyaltyRedemptionThreshold ?? 100)}`,
								lifetimeLoyaltyPoints: sql`${customers.lifetimeLoyaltyPoints} + ${loyalty?.earnedPoints ?? 0}`,
							})
							.where(eq(customers.id, customer.id)),
					]
				: []),
			...(balanceTransactions.length
				? [db.insert(customerBalanceTransactions).values(balanceTransactions)]
				: []),
		]);
	} catch (cause) {
		if (registerSessionId) {
			const latestRegister = await db.query.posRegisterSessions.findFirst({
				where: and(
					eq(posRegisterSessions.id, registerSessionId),
					eq(posRegisterSessions.restaurantId, order.restaurantId),
				),
			});
			if (!latestRegister || latestRegister.status !== 'open')
				throw new ORPCError('CONFLICT', {
					message:
						'This register is closing or already closed. Reopen a register before taking payment',
				});
		}
		if (customer && creditUsed) {
			const latestCustomer = await db.query.customers.findFirst({
				where: eq(customers.id, customer.id),
			});
			if (!latestCustomer || latestCustomer.creditBalance < creditUsed)
				throw new ORPCError('BAD_REQUEST', {
					message: 'Customer credit balance is too low',
				});
		}
		throw cause;
	}
	const settledOrder = await db.query.orders.findFirst({
		where: and(
			eq(orders.id, order.id),
			eq(orders.restaurantId, order.restaurantId),
			eq(orders.paymentStatus, 'paid'),
		),
		columns: { id: true },
	});
	if (!settledOrder)
		throw new ORPCError('INTERNAL_SERVER_ERROR', {
			message: 'Payment records were not committed to the order',
		});
}

export const deviceRegistration = procedure.handler(async ({ context }) => {
	const workspace = await requireWorkspace(context.headers, {
		allowPosLocked: true,
		ignorePosActor: true,
	});
	const registration = await currentTerminalDeviceRegistration(context);
	if (!registration.registered)
		return {
			...registration,
			business: {
				id: workspace.business.id,
				name: workspace.business.name,
				logoUrl: workspace.business.logoUrl,
			},
		};
	if (registration.terminal.restaurantId !== workspace.business.id) {
		clearTerminalDeviceCookie(context);
		return {
			registered: false as const,
			reason: 'invalid' as const,
			business: {
				id: workspace.business.id,
				name: workspace.business.name,
				logoUrl: workspace.business.logoUrl,
			},
		};
	}
	return registration;
});

export const activateDeviceRegistration = procedure
	.input(
		z.object({
			activationCode: activationCodeSchema,
			device: terminalClientMetadataSchema.default({}),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requireWorkspace(context.headers, {
			allowPosLocked: true,
			ignorePosActor: true,
		});
		const ipHash = await keyedHash(displayRequestIp(context.headers));
		const cutoff = new Date(Date.now() - 15 * 60 * 1_000);
		await db
			.delete(posDeviceActivationAttempts)
			.where(lt(posDeviceActivationAttempts.attemptedAt, cutoff));
		const recent = await db
			.select({ value: count() })
			.from(posDeviceActivationAttempts)
			.where(eq(posDeviceActivationAttempts.ipHash, ipHash));
		if ((recent[0]?.value ?? 0) >= 10)
			throw new ORPCError('TOO_MANY_REQUESTS', {
				message: 'Too many attempts. Try again in 15 minutes',
			});

		const activationCodeHash = await keyedHash(input.activationCode);
		const terminal = await db.query.posTerminals.findFirst({
			where: eq(posTerminals.activationCodeHash, activationCodeHash),
		});
		if (
			!terminal ||
			terminal.deletedAt ||
			terminal.restaurantId !== workspace.business.id
		) {
			await db.insert(posDeviceActivationAttempts).values({
				id: ulid(),
				ipHash,
				attemptedAt: new Date(),
			});
			throw activationError(
				'INVALID_OR_EXPIRED_ACTIVATION_CODE',
				'Invalid or expired activation code.',
			);
		}
		if (
			!terminal.enabled ||
			!workspace.branches.some((branch) => branch.id === terminal.branchId)
		)
			throw activationError(
				'TERMINAL_DISABLED',
				'This terminal is disabled. Ask an administrator for help.',
			);
		if (terminal.activationCodeUsedAt)
			throw activationError(
				'ACTIVATION_CODE_ALREADY_USED',
				'This activation code has already been used.',
			);
		if (terminal.activationCodeExpiresAt <= new Date())
			throw activationError(
				'INVALID_OR_EXPIRED_ACTIVATION_CODE',
				'Invalid or expired activation code.',
			);
		const existing = await db.query.posDeviceRegistrations.findFirst({
			where: and(
				eq(posDeviceRegistrations.terminalId, terminal.id),
				isNull(posDeviceRegistrations.revokedAt),
			),
		});
		if (existing)
			throw activationError(
				'TERMINAL_ALREADY_ASSIGNED',
				'This terminal is already registered to another device. Ask an administrator to generate a replacement activation code.',
			);

		const device = parseTerminalDeviceInfo(
			context.headers.get('user-agent') ?? '',
			input.device,
		);
		const { registration, token } = await issueTerminalDeviceRegistration(
			terminal.id,
			device,
			ipHash,
		);
		const usedAt = new Date();
		try {
			await db.batch([
				db
					.update(posTerminals)
					.set({ activationCodeUsedAt: usedAt })
					.where(
						and(
							eq(posTerminals.id, terminal.id),
							eq(posTerminals.activationCodeHash, activationCodeHash),
							isNull(posTerminals.activationCodeUsedAt),
						),
					),
				db.insert(posDeviceRegistrations).values(registration),
				db
					.delete(posDeviceActivationAttempts)
					.where(eq(posDeviceActivationAttempts.ipHash, ipHash)),
			]);
		} catch {
			const latest = await db.query.posTerminals.findFirst({
				where: eq(posTerminals.id, terminal.id),
			});
			if (latest?.activationCodeUsedAt)
				throw activationError(
					'ACTIVATION_CODE_ALREADY_USED',
					'This activation code has already been used.',
				);
			throw new ORPCError('INTERNAL_SERVER_ERROR', {
				message: 'Unable to activate this terminal. Try again.',
			});
		}
		setTerminalDeviceCookie(context, token);
		await writeAuditLogBestEffort({
			restaurantId: workspace.business.id,
			branchId: terminal.branchId,
			actorUserId: workspace.authenticatedUser.id,
			actorType: 'staff',
			action: 'pos_terminal.activated',
			entityType: 'pos_terminal',
			entityId: terminal.id,
			metadata: {
				deviceType: device.deviceType,
				platform: device.platform,
				browser: device.browser,
			},
			headers: context.headers,
		});
		return {
			registered: true as const,
			terminal: {
				id: terminal.id,
				code: terminal.code,
				name: terminal.name,
			},
		};
	});

export const listTerminals = procedure.handler(async ({ context }) => {
	const workspace = await requirePermission(context.headers, 'settings');
	const terminalRows = await db
		.select()
		.from(posTerminals)
		.where(
			and(
				eq(posTerminals.restaurantId, workspace.business.id),
				isNull(posTerminals.deletedAt),
			),
		)
		.orderBy(asc(posTerminals.code));
	const registrations = terminalRows.length
		? await db
				.select()
				.from(posDeviceRegistrations)
				.where(
					inArray(
						posDeviceRegistrations.terminalId,
						terminalRows.map((terminal) => terminal.id),
					),
				)
				.orderBy(desc(posDeviceRegistrations.createdAt))
		: [];
	const activeOrderCounts = terminalRows.length
		? await db
				.select({
					terminalId: orders.terminalId,
					value: count(),
				})
				.from(orders)
				.where(
					and(
						inArray(
							orders.terminalId,
							terminalRows.map((terminal) => terminal.id),
						),
						inArray(orders.status, ACTIVE_TERMINAL_ORDER_STATUSES),
					),
				)
				.groupBy(orders.terminalId)
		: [];
	return Promise.all(
		terminalRows.map(async (terminal) => {
			const registration = registrations.find(
				(candidate) => candidate.terminalId === terminal.id,
			);
			let activationCode: string | null = null;
			if (terminal.activationCodeCiphertext) {
				try {
					activationCode = await decryptTerminalActivationCode(
						terminal.activationCodeCiphertext,
						terminalActivationEncryptionSecret(),
					);
				} catch {
					activationCode = null;
				}
			}
			return {
				id: terminal.id,
				code: terminal.code,
				name: terminal.name,
				branchId: terminal.branchId,
				branchName:
					workspace.branches.find((branch) => branch.id === terminal.branchId)
						?.name ?? 'Unavailable location',
				enabled: terminal.enabled,
				activationCode,
				activationCodeAvailable:
					!terminal.activationCodeUsedAt &&
					terminal.activationCodeExpiresAt > new Date(),
				activationCodeExpiresAt: terminal.activationCodeExpiresAt,
				activationCodeUsedAt: terminal.activationCodeUsedAt,
				activeOrderCount:
					activeOrderCounts.find((row) => row.terminalId === terminal.id)
						?.value ?? 0,
				deviceRegistration: registration
					? {
							createdAt: registration.createdAt,
							lastSeenAt: registration.lastSeenAt,
							revokedAt: registration.revokedAt,
							active:
								!registration.revokedAt && registration.expiresAt > new Date(),
							deviceType: registration.deviceType,
							platform: registration.platform,
							platformVersion: registration.platformVersion,
							browser: registration.browser,
							browserVersion: registration.browserVersion,
							model: registration.model,
							clientMetadata: registration.clientMetadata,
						}
					: null,
			};
		}),
	);
});

export const createTerminal = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			code: terminalCodeSchema.optional(),
			name: terminalNameSchema,
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch, business, user } = await requireBranch(
			context.headers,
			'settings',
			input.branchId,
		);
		const activationCode = await createTerminalActivationCode();
		const activationCodeExpiresAt = new Date(
			Date.now() + ACTIVATION_CODE_MILLISECONDS,
		);
		const activationCodeCiphertext = await encryptTerminalActivationCode(
			activationCode.value,
			terminalActivationEncryptionSecret(),
		);
		// Custom terminal codes are temporarily disabled. Keep accepting the field
		// for client compatibility, but always allocate the next automatic code.
		void input.code;
		let terminal:
			| {
					id: string;
					code: string;
					name: string;
					activationCodeExpiresAt: Date;
			  }
			| undefined;
		for (let attempt = 0; attempt < 5 && !terminal; attempt += 1) {
			const existingCodes = await db
				.select({ code: posTerminals.code })
				.from(posTerminals)
				.where(eq(posTerminals.restaurantId, business.id));
			const candidate = {
				id: ulid(),
				restaurantId: business.id,
				branchId: branch.id,
				createdById: user.id,
				code: nextTerminalCode(existingCodes.map((row) => row.code)),
				name: input.name,
				activationCodeHash: activationCode.hash,
				activationCodeCiphertext,
				activationCodeExpiresAt,
			};
			try {
				await db.insert(posTerminals).values(candidate);
				terminal = candidate;
			} catch {
				// Another request may have allocated the same next code. Re-read and retry.
			}
		}
		if (!terminal)
			throw new ORPCError('CONFLICT', {
				message: 'Unable to allocate the next terminal code. Try again.',
			});
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'pos_terminal.created',
			entityType: 'pos_terminal',
			entityId: terminal.id,
			headers: context.headers,
		});
		return {
			terminal: {
				id: terminal.id,
				code: terminal.code,
				name: terminal.name,
			},
			activationCode: activationCode.value,
			activationCodeExpiresAt,
		};
	});

export const regenerateTerminalActivationCode = procedure
	.input(z.object({ terminalId: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		const terminal = await db.query.posTerminals.findFirst({
			where: and(
				eq(posTerminals.id, input.terminalId),
				eq(posTerminals.restaurantId, workspace.business.id),
				isNull(posTerminals.deletedAt),
			),
		});
		if (!terminal)
			throw new ORPCError('NOT_FOUND', { message: 'Terminal not found' });
		const activationCode = await createTerminalActivationCode();
		const now = new Date();
		const expiresAt = new Date(now.getTime() + ACTIVATION_CODE_MILLISECONDS);
		const activationCodeCiphertext = await encryptTerminalActivationCode(
			activationCode.value,
			terminalActivationEncryptionSecret(),
		);
		await db.batch([
			db
				.update(posDeviceRegistrations)
				.set({ revokedAt: now })
				.where(
					and(
						eq(posDeviceRegistrations.terminalId, terminal.id),
						isNull(posDeviceRegistrations.revokedAt),
					),
				),
			db
				.update(posTerminals)
				.set({
					activationCodeHash: activationCode.hash,
					activationCodeCiphertext,
					activationCodeExpiresAt: expiresAt,
					activationCodeUsedAt: null,
				})
				.where(eq(posTerminals.id, terminal.id)),
		]);
		return {
			activationCode: activationCode.value,
			activationCodeExpiresAt: expiresAt,
		};
	});

export const revokeTerminalRegistration = procedure
	.input(z.object({ terminalId: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		const terminal = await db.query.posTerminals.findFirst({
			where: and(
				eq(posTerminals.id, input.terminalId),
				eq(posTerminals.restaurantId, workspace.business.id),
				isNull(posTerminals.deletedAt),
			),
		});
		if (!terminal)
			throw new ORPCError('NOT_FOUND', { message: 'Terminal not found' });
		await db
			.update(posDeviceRegistrations)
			.set({ revokedAt: new Date() })
			.where(
				and(
					eq(posDeviceRegistrations.terminalId, terminal.id),
					isNull(posDeviceRegistrations.revokedAt),
				),
			);
		return { revoked: true as const };
	});

export const updateTerminal = procedure
	.input(
		z
			.object({
				terminalId: z.string().min(1),
				enabled: z.boolean().optional(),
				code: terminalCodeSchema.optional(),
				name: terminalNameSchema.optional(),
			})
			.refine(
				(input) =>
					input.enabled !== undefined ||
					input.code !== undefined ||
					input.name !== undefined,
				{ message: 'Provide a terminal field to update' },
			),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		// Custom terminal-code updates are temporarily disabled. The field remains
		// in the contract for compatibility, but is deliberately not persisted.
		void input.code;
		const terminalUpdates = {
			...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
			...(input.name ? { name: input.name } : {}),
		};
		const terminalWhere = and(
			eq(posTerminals.id, input.terminalId),
			eq(posTerminals.restaurantId, workspace.business.id),
			isNull(posTerminals.deletedAt),
		);
		const updated = Object.keys(terminalUpdates).length
			? await db
					.update(posTerminals)
					.set(terminalUpdates)
					.where(terminalWhere)
					.returning({ id: posTerminals.id })
			: await db
					.select({ id: posTerminals.id })
					.from(posTerminals)
					.where(terminalWhere)
					.limit(1);
		if (!updated.length)
			throw new ORPCError('NOT_FOUND', { message: 'Terminal not found' });
		return { updated: true as const };
	});

export const deleteTerminal = procedure
	.input(z.object({ terminalId: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		const deleted = await db
			.delete(posTerminals)
			.where(
				and(
					eq(posTerminals.id, input.terminalId),
					eq(posTerminals.restaurantId, workspace.business.id),
					isNull(posTerminals.deletedAt),
					sql`not exists (
						select 1 from ${orders}
						where ${orders.terminalId} = ${posTerminals.id}
						and ${orders.status} in ('held', 'open', 'settling', 'completed')
					)`,
				),
			)
			.returning({ id: posTerminals.id });
		if (deleted.length)
			return { deleted: true as const, disabled: false as const };
		const terminal = await db.query.posTerminals.findFirst({
			where: and(
				eq(posTerminals.id, input.terminalId),
				eq(posTerminals.restaurantId, workspace.business.id),
				isNull(posTerminals.deletedAt),
			),
			columns: { id: true },
		});
		if (!terminal)
			throw new ORPCError('NOT_FOUND', { message: 'Terminal not found' });
		await db
			.update(posTerminals)
			.set({ enabled: false })
			.where(eq(posTerminals.id, terminal.id));
		return { deleted: false as const, disabled: true as const };
	});

export const lockPosSession = procedure.handler(async ({ context }) => {
	let userId: string | undefined;
	try {
		const workspace = await requireWorkspace(context.headers);
		userId = workspace.user.id;
		if (!['sales_manager', 'admin', 'super_admin'].includes(workspace.role)) {
			throw new ORPCError('FORBIDDEN', {
				message: 'Only a manager can lock a backoffice session',
			});
		}
		const user = await db.query.users.findFirst({
			where: eq(users.id, workspace.user.id),
		});
		if (!user?.posPin) {
			throw new ORPCError('BAD_REQUEST', {
				message: 'Set your POS PIN from My profile before opening the POS',
			});
		}
		const updated = await db
			.update(sessions)
			.set({
				posLocked: true,
				posLockedAt: new Date(),
				posUnlockFailures: 0,
				posUnlockBlockedUntil: null,
			})
			.where(
				and(
					eq(sessions.id, workspace.session.id),
					eq(sessions.userId, workspace.authenticatedUser.id),
				),
			)
			.returning({ id: sessions.id });
		if (!updated.length) {
			throw new ORPCError('UNAUTHORIZED', {
				message: 'Your login session is no longer available',
			});
		}
		await writeAuditLogBestEffort({
			restaurantId: workspace.business.id,
			branchId: workspace.activeBranch.id,
			actorUserId: workspace.user.id,
			actorType: 'staff',
			action: 'backoffice.locked_to_pos',
			entityType: 'session',
			entityId: workspace.session.id,
			headers: context.headers,
		});
		return {
			locked: true,
			actor: null,
		};
	} catch (cause) {
		if (cause instanceof ORPCError) throw cause;
		console.error('[Jiko] Unable to lock POS session', { userId, cause });
		throw new ORPCError('INTERNAL_SERVER_ERROR', {
			message:
				'Unable to lock this POS session. Check that the latest database migration is applied.',
		});
	}
});

async function recordPosPinFailure(
	session: { id: string; posUnlockFailures?: number | null },
	now: Date,
) {
	const blockedUntil = new Date(now.getTime() + 5 * 60 * 1000);
	const rows = await db
		.update(sessions)
		.set({
			posUnlockFailures: sql<number>`
				case
					when coalesce(${sessions.posUnlockFailures}, 0) + 1 >= 5 then 0
					else coalesce(${sessions.posUnlockFailures}, 0) + 1
				end
			`,
			posUnlockBlockedUntil: sql<Date | null>`
				case
					when coalesce(${sessions.posUnlockFailures}, 0) + 1 >= 5
					then ${blockedUntil.getTime()}
					else null
				end
			`,
		})
		.where(eq(sessions.id, session.id))
		.returning({ blockedUntil: sessions.posUnlockBlockedUntil });
	return Boolean(rows[0]?.blockedUntil);
}

async function posStaffForBranch(
	business: typeof restaurants.$inferSelect,
	branch: typeof restaurants.$inferSelect,
) {
	const memberRows = await db
		.select({
			memberId: restaurantMembers.id,
			allBranches: restaurantMembers.allBranches,
			userId: users.id,
			name: users.name,
			role: restaurantMembers.role,
			posPin: users.posPin,
		})
		.from(restaurantMembers)
		.innerJoin(users, eq(users.id, restaurantMembers.userId))
		.where(eq(restaurantMembers.restaurantId, business.id));
	const restrictedMemberIds = memberRows
		.filter((member) => !member.allBranches)
		.map((member) => member.memberId);
	const assignments = restrictedMemberIds.length
		? await db
				.select({
					memberId: restaurantMemberBranches.memberId,
					restaurantId: restaurantMemberBranches.restaurantId,
				})
				.from(restaurantMemberBranches)
				.where(inArray(restaurantMemberBranches.memberId, restrictedMemberIds))
		: [];
	const available = memberRows.filter(
		(member) =>
			Boolean(member.posPin) &&
			staffCanAccessBranch(
				member.allBranches,
				assignments
					.filter((assignment) => assignment.memberId === member.memberId)
					.map((assignment) => assignment.restaurantId),
				branch.id,
			),
	);
	if (!available.some((member) => member.userId === business.ownerId)) {
		const owner = await db.query.users.findFirst({
			where: eq(users.id, business.ownerId),
		});
		if (owner?.posPin)
			available.unshift({
				memberId: '',
				allBranches: true,
				userId: owner.id,
				name: owner.name,
				role: 'super_admin',
				posPin: owner.posPin,
			});
	}
	return available.map((member) => ({
		...member,
		name:
			member.name.trim() ||
			(member.role === 'super_admin' ? 'Admin' : 'Staff member'),
	}));
}

export const unlockOrSwitchPosSession = procedure
	.input(
		z.object({
			mode: z.literal('pos'),
			userId: z.string().min(1).optional(),
			pin: posPinSchema,
			branchId: z.string().min(1),
			openingFloat: z.number().min(0).max(100000).default(0),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requireWorkspace(context.headers, {
			allowPosLocked: true,
			ignorePosActor: true,
		});
		const registration = await requireTerminalDeviceRegistration(context);
		if (registration.terminal.restaurantId !== workspace.business.id)
			throw new ORPCError('FORBIDDEN', {
				message: 'This terminal is assigned to another workspace',
			});
		const branch = workspace.branches.find(
			(candidate) =>
				candidate.id === input.branchId &&
				candidate.id === registration.terminal.branchId,
		);
		if (!branch)
			throw new ORPCError('NOT_FOUND', {
				message: 'Branch not found',
			});

		const now = new Date();
		const sessionRow = await db.query.sessions.findFirst({
			where: and(
				eq(sessions.id, workspace.session.id),
				eq(sessions.userId, workspace.authenticatedUser.id),
			),
		});
		if (!sessionRow)
			throw new ORPCError('UNAUTHORIZED', {
				message: 'Your login session is no longer available',
			});
		if (
			sessionRow.posUnlockBlockedUntil &&
			sessionRow.posUnlockBlockedUntil > now
		) {
			const seconds = Math.max(
				1,
				Math.ceil(
					(sessionRow.posUnlockBlockedUntil.getTime() - now.getTime()) / 1000,
				),
			);
			throw new ORPCError('TOO_MANY_REQUESTS', {
				message: `Too many attempts. Try again in ${seconds} seconds`,
			});
		}

		if (!input.userId) {
			const blocked = await recordPosPinFailure(sessionRow, now);
			await writeAuditLogBestEffort({
				restaurantId: workspace.business.id,
				branchId: branch.id,
				actorUserId: workspace.authenticatedUser.id,
				actorType: 'staff',
				action: 'pos_pin.verification_failed',
				entityType: 'session',
				entityId: sessionRow.id,
				metadata: { mode: 'pos', blocked, missingOperator: true },
				headers: context.headers,
			});
			throw new ORPCError('BAD_REQUEST', {
				message: 'Select a staff member and enter their PIN',
			});
		}
		const staff = await posStaffForBranch(workspace.business, branch);
		const matchedOperator = staff.find(
			(candidate) =>
				candidate.userId === input.userId && input.pin === candidate.posPin,
		);
		if (matchedOperator) {
			await db
				.update(sessions)
				.set({
					posActorUserId: matchedOperator.userId,
					posUnlockFailures: 0,
					posUnlockBlockedUntil: null,
				})
				.where(eq(sessions.id, sessionRow.id));
			await db
				.update(users)
				.set({ lastAccessBranchId: branch.id })
				.where(
					inArray(users.id, [
						workspace.authenticatedUser.id,
						matchedOperator.userId,
					]),
				);
			let register = await db.query.posRegisterSessions.findFirst({
				where: and(
					eq(posRegisterSessions.restaurantId, branch.id),
					eq(posRegisterSessions.openedById, matchedOperator.userId),
					eq(posRegisterSessions.status, 'open'),
				),
			});
			if (!register) {
				const row = {
					id: ulid(),
					restaurantId: branch.id,
					openedById: matchedOperator.userId,
					cashCountingEnabled: branch.posCashCountingEnabled,
					openingFloat: branch.posCashCountingEnabled
						? toMinorUnits(input.openingFloat)
						: 0,
					status: 'open' as const,
				};
				await db.insert(posRegisterSessions).values(row).onConflictDoNothing();
				register = await db.query.posRegisterSessions.findFirst({
					where: and(
						eq(posRegisterSessions.restaurantId, branch.id),
						eq(posRegisterSessions.openedById, matchedOperator.userId),
						eq(posRegisterSessions.status, 'open'),
					),
				});
			}
			if (!register)
				throw new ORPCError('INTERNAL_SERVER_ERROR', {
					message: 'Unable to open the POS register',
				});
			await writeAuditLogBestEffort({
				restaurantId: workspace.business.id,
				branchId: branch.id,
				actorUserId: matchedOperator.userId,
				actorType: 'staff',
				action: 'pos.operator_authenticated',
				entityType: 'session',
				entityId: sessionRow.id,
				metadata: { registerId: register.id },
				headers: context.headers,
			});
			return {
				mode: 'pos' as const,
				actor: {
					id: matchedOperator.userId,
					name: matchedOperator.name,
				},
				registerId: register.id,
			};
		}

		const blocked = await recordPosPinFailure(sessionRow, now);
		console.warn('[Jiko] POS PIN verification failed', {
			sessionId: sessionRow.id,
			requestedUserId: input.userId,
			blocked,
		});
		await writeAuditLogBestEffort({
			restaurantId: workspace.business.id,
			branchId: branch.id,
			actorUserId: workspace.authenticatedUser.id,
			actorType: 'staff',
			action: 'pos_pin.verification_failed',
			entityType: 'session',
			entityId: sessionRow.id,
			metadata: {
				mode: 'pos',
				blocked,
				requestedUserId: input.userId,
			},
			headers: context.headers,
		});
		throw new ORPCError(blocked ? 'TOO_MANY_REQUESTS' : 'BAD_REQUEST', {
			message: blocked
				? 'Too many incorrect attempts. Try again in 5 minutes'
				: 'Incorrect staff member or PIN',
		});
	});

export const bootstrap = procedure
	.input(
		branchInput.extend({
			sessionId: z.string().min(1).optional(),
		}),
	)
	.handler(async ({ context, input }) => {
		const terminalRegistration =
			await requireTerminalDeviceRegistration(context);
		const workspace = await requirePermission(context.headers, 'pos');
		if (terminalRegistration.terminal.restaurantId !== workspace.business.id)
			throw new ORPCError('FORBIDDEN', {
				message: 'This terminal is assigned to another workspace',
			});
		const operatorAuthenticated = workspace.posOperatorAuthenticated;
		const activeSessionId = operatorAuthenticated ? input.sessionId : undefined;
		let register = activeSessionId
			? await db.query.posRegisterSessions.findFirst({
					where: and(
						eq(posRegisterSessions.id, activeSessionId),
						eq(posRegisterSessions.openedById, workspace.user.id),
						eq(posRegisterSessions.status, 'open'),
					),
				})
			: null;
		const branch = workspace.branches.find(
			(candidate) =>
				candidate.id === terminalRegistration.terminal.branchId &&
				(!activeSessionId || candidate.id === register?.restaurantId),
		);
		if (!branch)
			throw new Error(
				input.sessionId
					? 'This POS session is closed or unavailable'
					: 'Branch not found',
			);
		if (!activeSessionId)
			register = await db.query.posRegisterSessions.findFirst({
				where: and(
					eq(posRegisterSessions.restaurantId, branch.id),
					eq(posRegisterSessions.openedById, workspace.user.id),
					eq(posRegisterSessions.status, 'open'),
					operatorAuthenticated ? undefined : sql`false`,
				),
			});
		const { user, branches, business, role } = workspace;
		const posStaff = await posStaffForBranch(business, branch);
		const currentOperator = posStaff.find(
			(member) => member.userId === user.id,
		);
		const assignments = await db
			.select({ item: items, assignment: itemBranches })
			.from(itemBranches)
			.innerJoin(items, eq(items.id, itemBranches.itemId))
			.where(
				and(
					eq(itemBranches.restaurantId, branch.id),
					eq(itemBranches.isAvailable, true),
					eq(items.isAvailable, true),
					eq(items.isVisible, true),
				),
			)
			.orderBy(asc(items.sortOrder));
		const itemIds = assignments.map((row) => row.item.id);
		const categoryRows = await db
			.select()
			.from(categories)
			.where(eq(categories.restaurantId, business.id))
			.orderBy(asc(categories.sortOrder));
		const categoryLinks = itemIds.length
			? await db
					.select()
					.from(itemCategories)
					.where(inArray(itemCategories.itemId, itemIds))
			: [];
		const groupRows = itemIds.length
			? await db
					.select()
					.from(variantGroups)
					.where(inArray(variantGroups.itemId, itemIds))
					.orderBy(asc(variantGroups.sortOrder))
			: [];
		const variantRows = itemIds.length
			? await db
					.select()
					.from(variants)
					.where(inArray(variants.itemId, itemIds))
					.orderBy(asc(variants.name))
			: [];
		const floors = await db
			.select()
			.from(diningFloors)
			.where(eq(diningFloors.restaurantId, branch.id))
			.orderBy(asc(diningFloors.sortOrder));
		const tables = await db
			.select()
			.from(diningTables)
			.where(
				and(
					eq(diningTables.restaurantId, branch.id),
					eq(diningTables.isActive, true),
				),
			)
			.orderBy(asc(diningTables.sortOrder));
		const discountRows = await db
			.select()
			.from(discounts)
			.where(
				and(
					eq(discounts.restaurantId, business.id),
					eq(discounts.isActive, true),
					or(
						eq(discounts.allBranches, true),
						exists(
							db
								.select({ id: discountBranches.id })
								.from(discountBranches)
								.where(
									and(
										eq(discountBranches.discountId, discounts.id),
										eq(discountBranches.restaurantId, branch.id),
									),
								),
						),
					),
				),
			);
		const paymentMethods = await availablePosPaymentMethods(
			business.id,
			branch.id,
		);
		const sequenceDate = orderDateUtc(new Date());
		const latestSequence = await latestTerminalOrderSequence(
			terminalRegistration.terminal.id,
			terminalRegistration.terminal.code,
			sequenceDate,
		);
		const activeOrderRows = await db
			.select()
			.from(orders)
			.where(
				and(
					eq(orders.restaurantId, branch.id),
					eq(orders.terminalId, terminalRegistration.terminal.id),
					inArray(orders.status, ['held', 'open', 'completed']),
				),
			)
			.orderBy(desc(orders.updatedAt));
		const activeOrders: Awaited<ReturnType<typeof orderBundle>>[] = [];
		const activeOrderReplicas: PosOrderReplicaDocument[] = [];
		const activeOrderBundles = await orderBundlesInBatches(activeOrderRows);
		for (const [index, order] of activeOrderRows.entries()) {
			const bundle = activeOrderBundles[index];
			if (!bundle) continue;
			activeOrders.push(bundle);
			const replica = await orderReplicaDocument(
				order,
				terminalRegistration.terminal.code,
				bundle,
			);
			if (replica) activeOrderReplicas.push(replica);
		}
		return {
			terminal: {
				id: terminalRegistration.terminal.id,
				code: terminalRegistration.terminal.code,
				name: terminalRegistration.terminal.name,
				sequence: {
					orderDate: sequenceDate,
					latest: latestSequence,
				},
			},
			business: {
				id: business.id,
				name: business.name,
				logoUrl: business.logoUrl,
				receiptHeader: business.receiptHeader,
				receiptFooter: business.receiptFooter,
			},
			branches: branches.map((candidate) => ({
				...candidate,
				timeZone: business.timeZone,
				timeFormat: business.timeFormat,
			})),
			branch: {
				...branch,
				timeZone: business.timeZone,
				timeFormat: business.timeFormat,
			},
			operator: {
				id: user.id,
				name: currentOperator?.name ?? (user.name.trim() || 'Staff member'),
			},
			role,
			posLocked: workspace.posLocked,
			operatorAuthenticated,
			posStaff: posStaff.map((member) => ({
				id: member.userId,
				name: member.name,
			})),
			posCashCountingEnabled: branch.posCashCountingEnabled,
			register,
			items: assignments.map(({ item, assignment }) => ({
				...item,
				branchStock: assignment.stock,
				branchTracksInventory: assignment.trackInventory,
			})),
			categories: categoryRows,
			categoryAssignments: categoryLinks,
			variantGroups: groupRows,
			variants: variantRows,
			floors,
			tables,
			discounts: discountRows,
			paymentMethods,
			activeOrders,
			activeOrderReplicas,
		};
	});

export const searchCustomers = procedure
	.input(branchInput.extend({ search: z.string().trim().max(100) }))
	.handler(async ({ context, input }) => {
		const { business } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const pattern = `%${input.search.toLowerCase()}%`;
		const rows = await db
			.select({ customer: customers, hasOrders: customerHasOrders() })
			.from(customers)
			.where(
				and(
					eq(customers.restaurantId, business.id),
					or(
						sql`lower(${customers.name}) like ${pattern}`,
						sql`lower(${customers.email}) like ${pattern}`,
						sql`lower(${customers.phone}) like ${pattern}`,
					),
				),
			)
			.orderBy(desc(customers.createdAt))
			.limit(12);
		return rows.map((row) => ({
			...row.customer,
			hasOrders: Boolean(row.hasOrders),
		}));
	});

export const createCustomer = procedure
	.input(
		branchInput.extend(customerInputFields).refine(hasCustomerContact, {
			message: 'Enter a phone number or email address',
			path: ['phone'],
		}),
	)
	.handler(async ({ context, input }) => {
		const { business, user } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const identity = customerIdentityValues(input);
		await assertUniqueCustomerIdentity({
			restaurantId: business.id,
			phoneKey: identity.phoneKey,
			email: identity.email,
		});
		let created: Array<typeof customers.$inferSelect>;
		try {
			created = await db
				.insert(customers)
				.values({
					id: ulid(),
					restaurantId: business.id,
					createdByUserId: user.id,
					name: input.name,
					...identity,
					notes: input.notes,
				})
				.returning();
		} catch (cause) {
			throwCustomerIdentityConstraint(cause);
		}
		if (!created[0]) throw new Error('Unable to create customer');
		return { ...created[0], hasOrders: false };
	});

export const updateCustomer = procedure
	.input(
		branchInput
			.extend({ ...customerInputFields, id: z.string().min(1) })
			.refine(hasCustomerContact, {
				message: 'Enter a phone number or email address',
				path: ['phone'],
			}),
	)
	.handler(async ({ context, input }) => {
		const { business } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const identity = customerIdentityValues(input);
		await assertUniqueCustomerIdentity({
			restaurantId: business.id,
			phoneKey: identity.phoneKey,
			email: identity.email,
			excludeCustomerId: input.id,
		});
		let updated: Array<typeof customers.$inferSelect>;
		try {
			updated = await db
				.update(customers)
				.set({
					name: input.name,
					...identity,
					notes: input.notes,
				})
				.where(
					and(
						eq(customers.id, input.id),
						eq(customers.restaurantId, business.id),
					),
				)
				.returning();
		} catch (cause) {
			throwCustomerIdentityConstraint(cause);
		}
		if (!updated[0]) throw new Error('Customer not found');
		const order = await db.query.orders.findFirst({
			where: eq(orders.customerId, updated[0].id),
			columns: { id: true },
		});
		return { ...updated[0], hasOrders: Boolean(order) };
	});

export const deleteCustomer = procedure
	.input(branchInput.extend({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { business, user } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		return deleteCustomerRecord({
			customerId: input.id,
			restaurantId: business.id,
			requireCreatedByUserId: user.id,
		});
	});

export const setCustomerStatus = procedure
	.input(
		branchInput.extend({
			id: z.string().min(1),
			status: z.enum(['active', 'banned']),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business, user } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const updated = await db
			.update(customers)
			.set({
				status: input.status,
				bannedAt: input.status === 'banned' ? new Date() : null,
				bannedByUserId: input.status === 'banned' ? user.id : null,
			})
			.where(
				and(
					eq(customers.id, input.id),
					eq(customers.restaurantId, business.id),
				),
			)
			.returning({ id: customers.id, status: customers.status });
		if (!updated[0]) throw new Error('Customer not found');
		return updated[0];
	});

export const validateDiscount = procedure
	.input(
		branchInput.extend({
			code: z.string().trim().max(30),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch, business } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		if (!input.code)
			return {
				valid: false as const,
				message: 'Enter a discount code',
				discount: null,
			};
		try {
			const discount = await resolveDiscount(
				business.id,
				branch.id,
				input.code,
			);
			return {
				valid: true as const,
				message: 'Discount code is valid',
				discount,
			};
		} catch (cause) {
			return {
				valid: false as const,
				message:
					cause instanceof Error ? cause.message : 'Discount code is invalid',
				discount: null,
			};
		}
	});

export const openRegister = procedure
	.input(branchInput.extend({ openingFloat: z.number().min(0).max(100000) }))
	.handler(async ({ context, input }) => {
		const { branch, user, business } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const current = await db.query.posRegisterSessions.findFirst({
			where: and(
				eq(posRegisterSessions.restaurantId, branch.id),
				eq(posRegisterSessions.openedById, user.id),
				sql`${posRegisterSessions.status} in ('open', 'closing')`,
			),
		});
		if (current) {
			if (current.status !== 'open')
				throw new ORPCError('CONFLICT', {
					message: 'This register is currently closing',
				});
			return current;
		}
		const session = {
			id: ulid(),
			restaurantId: branch.id,
			openedById: user.id,
			cashCountingEnabled: branch.posCashCountingEnabled,
			openingFloat: branch.posCashCountingEnabled
				? toMinorUnits(input.openingFloat)
				: 0,
			// The existing partial unique index only covers `open`. This guard also
			// prevents a new session from slipping in while another request has
			// transiently claimed the previous session as `closing`.
			status: sql<'open' | 'closed'>`case when not exists (
				select 1 from ${posRegisterSessions}
				where ${posRegisterSessions.restaurantId} = ${branch.id}
					and ${posRegisterSessions.openedById} = ${user.id}
					and ${posRegisterSessions.status} in ('open', 'closing')
			) then 'open' else null end`,
		};
		try {
			await db
				.insert(posRegisterSessions)
				.values(session)
				.onConflictDoNothing();
		} catch (cause) {
			const active = await db.query.posRegisterSessions.findFirst({
				where: and(
					eq(posRegisterSessions.restaurantId, branch.id),
					eq(posRegisterSessions.openedById, user.id),
					sql`${posRegisterSessions.status} in ('open', 'closing')`,
				),
			});
			if (!active) throw cause;
			if (active.status !== 'open')
				throw new ORPCError('CONFLICT', {
					message: 'This register is currently closing',
				});
		}
		const opened = await db.query.posRegisterSessions.findFirst({
			where: and(
				eq(posRegisterSessions.restaurantId, branch.id),
				eq(posRegisterSessions.openedById, user.id),
				eq(posRegisterSessions.status, 'open'),
			),
		});
		if (!opened)
			throw new ORPCError('INTERNAL_SERVER_ERROR', {
				message: 'Unable to open the POS register',
			});
		if (opened.id === session.id)
			await writeAuditLogBestEffort({
				restaurantId: business.id,
				branchId: branch.id,
				actorUserId: user.id,
				actorType: 'staff',
				action: 'pos.register.opened',
				entityType: 'pos_register_session',
				entityId: opened.id,
				metadata: {
					cashCountingEnabled: opened.cashCountingEnabled,
					openingFloat: opened.openingFloat,
				},
				headers: context.headers,
			});
		return opened;
	});

const countedBalancesSchema = z.object({
	reconciliationKey: z.string().trim().min(1).max(160),
	amount: z.number().min(0).max(1000000),
});

async function configuredRegisterMethods(
	rootRestaurantId: string,
	branchId: string,
) {
	const methods = await availablePosPaymentMethods(rootRestaurantId, branchId);
	return methods
		.filter((method) => method.method !== 'customer_credit')
		.map((method) => ({
			method: method.method,
			reconciliationKey: method.key,
			label: method.accountLabel
				? `${method.label} · ${method.accountLabel}`
				: method.label,
			paymentConfigurationId: method.paymentConfigurationId,
			paymentAccountId: method.paymentAccountId,
			paymentAccountSnapshot: method.paymentAccountSnapshot,
		}));
}

export const registerSummary = procedure
	.input(sessionInput)
	.handler(async ({ context, input }) => {
		const { branch, user, business } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const session = await requireClosableRegister(
			branch,
			user.id,
			input.sessionId,
		);
		const movements = await sessionMovements(session.id);
		const configured = await configuredRegisterMethods(business.id, branch.id);
		const summary = registerReconciliation(
			session.openingFloat,
			movements,
			{},
			configured,
		);
		return {
			session: {
				id: session.id,
				openedAt: session.openedAt,
				openingFloat: session.openingFloat,
			},
			methods: summary.methods.map(
				({
					method,
					reconciliationKey,
					label,
					incoming,
					outgoing,
					expected,
				}) => ({
					method,
					reconciliationKey,
					label,
					incoming,
					outgoing,
					expected,
				}),
			),
			expectedTotal: summary.expectedTotal,
			countingEnabled: session.cashCountingEnabled,
		};
	});

export const closeRegister = procedure
	.input(
		sessionInput.extend({
			actual: z.array(countedBalancesSchema).max(50).nullable(),
			pin: posPinSchema,
		}),
	)
	.handler(async ({ context, input }) => {
		const {
			branch,
			user,
			business,
			session: loginSession,
		} = await requirePosOperator(context.headers, input.branchId);
		const now = new Date();
		if (
			loginSession.posUnlockBlockedUntil &&
			loginSession.posUnlockBlockedUntil > now
		)
			throw new ORPCError('TOO_MANY_REQUESTS', {
				message: 'Too many incorrect attempts. Try again later',
			});
		const operator = await db.query.users.findFirst({
			where: eq(users.id, user.id),
		});
		if (!operator?.posPin || input.pin !== operator.posPin) {
			const blocked = await recordPosPinFailure(loginSession, now);
			console.warn('[Jiko] Register close PIN verification failed', {
				sessionId: loginSession.id,
				operatorUserId: user.id,
				blocked,
			});
			throw new ORPCError(blocked ? 'TOO_MANY_REQUESTS' : 'BAD_REQUEST', {
				message: blocked
					? 'Too many incorrect attempts. Try again in 5 minutes'
					: 'Incorrect staff PIN',
			});
		}
		// A worker can disappear after claiming a close but before finalizing it.
		// Let the same operator recover that claim after a short safety window.
		await db
			.update(posRegisterSessions)
			.set({
				status: 'open',
				closedById: null,
				closedAt: null,
			})
			.where(
				and(
					eq(posRegisterSessions.id, input.sessionId),
					eq(posRegisterSessions.restaurantId, branch.id),
					eq(posRegisterSessions.openedById, user.id),
					sql`${posRegisterSessions.status} = 'closing'`,
					lte(
						posRegisterSessions.closedAt,
						new Date(now.getTime() - 2 * 60_000),
					),
				),
			);
		const session = await requireClosableRegister(
			branch,
			user.id,
			input.sessionId,
		);
		if (session.cashCountingEnabled && !input.actual)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Count each payment method before closing the register',
			});
		const claimAt = new Date();
		const claimed = await db
			.update(posRegisterSessions)
			.set({
				status: sql<'open' | 'closed'>`'closing'`,
				closedById: user.id,
				closedAt: claimAt,
			})
			.where(
				and(
					eq(posRegisterSessions.id, session.id),
					eq(posRegisterSessions.restaurantId, branch.id),
					eq(posRegisterSessions.openedById, user.id),
					eq(posRegisterSessions.status, 'open'),
				),
			)
			.returning({ id: posRegisterSessions.id });
		if (!claimed[0])
			throw new ORPCError('CONFLICT', {
				message: 'This register is already closing or was closed elsewhere',
			});
		const summary = await (async () => {
			try {
				const movements = await sessionMovements(session.id);
				const configured = await configuredRegisterMethods(
					business.id,
					branch.id,
				);
				const expectedSummary = registerReconciliation(
					session.openingFloat,
					movements,
					{},
					configured,
				);
				const expectedBalances = Object.fromEntries(
					expectedSummary.methods.map((method) => [
						method.reconciliationKey,
						method.expected,
					]),
				);
				const countedKeys = input.actual?.map(
					(balance) => balance.reconciliationKey,
				);
				if (
					input.actual &&
					(new Set(countedKeys).size !== expectedSummary.methods.length ||
						countedKeys?.some((key) => !(key in expectedBalances)))
				)
					throw new ORPCError('BAD_REQUEST', {
						message: 'Count every displayed payment account exactly once',
					});
				const actualBalances = input.actual
					? Object.fromEntries(
							input.actual.map((balance) => [
								balance.reconciliationKey,
								toMinorUnits(balance.amount),
							]),
						)
					: expectedBalances;
				const reconciliation = registerReconciliation(
					session.openingFloat,
					movements,
					actualBalances,
					configured,
				);
				const closingStateMatches = and(
					sql`${posRegisterSessions.status} = 'closing'`,
					eq(posRegisterSessions.closedAt, claimAt),
				);
				const [closed] = await db.batch([
					db
						.update(posRegisterSessions)
						.set({
							status: sql<
								'open' | 'closed'
							>`case when ${closingStateMatches} then 'closed' else null end`,
							closedById: user.id,
							closedAt: new Date(),
							expectedTotal: reconciliation.expectedTotal,
							actualTotal: input.actual ? reconciliation.actualTotal : null,
							totalVariance: input.actual ? reconciliation.totalVariance : null,
						})
						.where(
							and(
								eq(posRegisterSessions.id, session.id),
								eq(posRegisterSessions.restaurantId, branch.id),
								eq(posRegisterSessions.openedById, user.id),
							),
						)
						.returning({ id: posRegisterSessions.id }),
					db.insert(posRegisterReconciliations).values(
						reconciliation.methods.map((method) => ({
							id: ulid(),
							sessionId: session.id,
							paymentConfigurationId: method.paymentConfigurationId,
							paymentAccountId: method.paymentAccountId,
							provider: method.method,
							reconciliationKey: method.reconciliationKey,
							label: method.label,
							accountSnapshot: method.paymentAccountSnapshot,
							openingAmount:
								method.reconciliationKey === 'cash' ? session.openingFloat : 0,
							incoming: method.incoming,
							outgoing: method.outgoing,
							expected: method.expected,
							actual: input.actual ? method.actual : null,
							variance: input.actual ? method.variance : null,
						})),
					),
				]);
				if (!closed.length)
					throw new ORPCError('CONFLICT', {
						message: 'This register close was superseded by another request',
					});
				return reconciliation;
			} catch (cause) {
				try {
					await db
						.update(posRegisterSessions)
						.set({
							status: 'open',
							closedById: null,
							closedAt: null,
						})
						.where(
							and(
								eq(posRegisterSessions.id, session.id),
								eq(posRegisterSessions.restaurantId, branch.id),
								eq(posRegisterSessions.openedById, user.id),
								sql`${posRegisterSessions.status} = 'closing'`,
								eq(posRegisterSessions.closedAt, claimAt),
							),
						);
				} catch (restoreCause) {
					console.error('[Jiko] Register close claim could not be restored', {
						sessionId: session.id,
						cause: restoreCause,
					});
				}
				throw cause;
			}
		})();
		await db
			.update(sessions)
			.set({
				posActorUserId: null,
				posUnlockFailures: 0,
				posUnlockBlockedUntil: null,
			})
			.where(eq(sessions.id, loginSession.id));
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorUserId: user.id,
			actorType: 'staff',
			action: 'pos.register.closed',
			entityType: 'pos_register_session',
			entityId: session.id,
			metadata: {
				cashCountingEnabled: session.cashCountingEnabled,
				wasCounted: Boolean(input.actual),
				expectedTotal: summary.expectedTotal,
				actualTotal: input.actual ? summary.actualTotal : null,
				totalVariance: input.actual ? summary.totalVariance : null,
				reconciliationCount: summary.methods.length,
			},
			headers: context.headers,
		});
		return summary;
	});

type ReplicatedOrderIdentity = {
	id: string;
	orderDate: string;
	orderRef: string;
	sequence: number;
	createdAt: number;
};

async function savePosOrder(
	context: ORPCContext,
	input: z.infer<typeof saveOrderInput>,
	replicatedIdentity?: ReplicatedOrderIdentity,
) {
	const { branch, user, business, terminalRegistration } =
		await requirePosOperator(context.headers, input.branchId);
	const register = await requireOpenRegister(branch, user.id, input.sessionId);
	if (input.action === 'pay' && !input.payments.length)
		throw new Error('Add at least one payment method');
	if (input.action === 'pay')
		await requireAvailablePosPaymentMethods(
			business.id,
			branch.id,
			input.payments,
		);
	if (input.type === 'dine_in' && !input.tableId)
		throw new Error('Choose a table for dine-in orders');
	if (input.tableId) {
		const table = await db.query.diningTables.findFirst({
			where: and(
				eq(diningTables.id, input.tableId),
				eq(diningTables.restaurantId, branch.id),
			),
		});
		if (!table) throw new Error('Table not found at this branch');
	}
	if (input.customerId) {
		const customer = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, input.customerId),
				eq(customers.restaurantId, business.id),
			),
		});
		if (!customer) throw new Error('Customer not found');
		if (customer.status === 'banned') {
			const alreadyAttached = input.orderId
				? await db.query.orders.findFirst({
						where: and(
							eq(orders.id, input.orderId),
							eq(orders.restaurantId, branch.id),
							eq(orders.cashierId, user.id),
							eq(orders.customerId, customer.id),
							eq(orders.status, 'held'),
						),
						columns: { id: true },
					})
				: null;
			if (!alreadyAttached)
				throw new ORPCError('FORBIDDEN', {
					message: 'Banned customers cannot be attached to new orders',
				});
		}
	}
	const { resolved, requestedStock, groupMap } = await resolveOrderLines(
		branch.id,
		input.lines,
	);
	const discount = await resolveDiscount(
		business.id,
		branch.id,
		input.discountCode,
	);
	const totals = posOrderTotals(
		resolved.map((line) => ({
			quantity: line.quantity,
			unitPrice: line.unitPrice,
		})),
		discount,
	);
	const taxAmount = includedTaxAmount(totals.total, business.taxRate);
	const paymentAllocations =
		input.action === 'pay'
			? resolvedPaymentAllocations(totals.total, input.payments)
			: [];
	let existing: typeof orders.$inferSelect | undefined;
	if (input.orderId) {
		existing = await db.query.orders.findFirst({
			where: and(
				eq(orders.id, input.orderId),
				eq(orders.restaurantId, branch.id),
				eq(orders.cashierId, user.id),
				eq(orders.status, 'held'),
			),
		});
		if (!existing) throw new Error('Held order not found');
	}
	const orderId = existing?.id ?? replicatedIdentity?.id ?? ulid();
	const orderDate =
		existing?.orderDate ??
		replicatedIdentity?.orderDate ??
		orderDateUtc(new Date());
	const orderNumber =
		existing?.orderNumber ?? (await nextOrderNumber(branch.id, orderDate));
	const sequence = existing?.orderRef
		? (terminalOrderSequence(
				existing.orderRef,
				orderDate,
				terminalRegistration.terminal.code,
			) ?? replicatedIdentity?.sequence)
		: (replicatedIdentity?.sequence ??
			(await latestTerminalOrderSequence(
				terminalRegistration.terminal.id,
				terminalRegistration.terminal.code,
				orderDate,
			)) + 1);
	if (!sequence)
		throw new ORPCError('BAD_REQUEST', {
			message: 'The terminal order sequence is invalid',
		});
	const orderRef =
		existing?.orderRef ??
		replicatedIdentity?.orderRef ??
		terminalOrderReference(
			orderDate,
			terminalRegistration.terminal.code,
			sequence,
		);
	if (
		!isValidTerminalOrderIdentity({
			orderRef,
			orderDate,
			terminalCode: terminalRegistration.terminal.code,
			sequence,
		})
	)
		throw new ORPCError('BAD_REQUEST', {
			message: 'The terminal order reference is invalid',
		});
	if (!existing) {
		const latestSequence = await latestTerminalOrderSequence(
			terminalRegistration.terminal.id,
			terminalRegistration.terminal.code,
			orderDate,
		);
		if (sequence !== latestSequence + 1)
			throw new ORPCError('CONFLICT', {
				message: `Expected terminal sequence ${latestSequence + 1}, received ${sequence}`,
			});
	}
	const committing = input.action !== 'hold';
	const orderValues = {
		restaurantId: branch.id,
		cashierId: user.id,
		registerSessionId: register?.id ?? null,
		terminalId: existing?.terminalId ?? terminalRegistration.terminal.id,
		customerId: input.customerId,
		floorId: input.type === 'dine_in' ? input.floorId : null,
		tableId: input.type === 'dine_in' ? input.tableId : null,
		orderDate,
		orderNumber,
		orderRef,
		alias: input.alias || null,
		type: input.type,
		workflow: 'pay_later' as const,
		status:
			input.action === 'hold'
				? ('held' as const)
				: input.action === 'pay'
					? ('settling' as const)
					: ('open' as const),
		kitchenStatus: input.action === 'hold' ? null : ('to_cook' as const),
		notes: input.notes,
		kitchenNotes: input.kitchenNotes,
		subtotal: totals.subtotal,
		discountId: discount?.id ?? null,
		discountCode: discount?.code ?? null,
		discountAmount: totals.discountAmount,
		taxAmount,
		total: totals.total,
		inventoryCommitted: committing,
		sentAt: committing ? new Date() : null,
		...(replicatedIdentity
			? { createdAt: new Date(replicatedIdentity.createdAt) }
			: {}),
	};
	const lineValues = resolved.map((line) => ({
		id: line.id,
		orderId,
		itemId: line.item.id,
		itemName: line.item.name,
		quantity: line.quantity,
		basePrice: line.basePrice,
		unitCost: line.resolvedCostPrice,
		unitPrice: line.unitPrice,
		priceOverride: line.priceOverride,
		inventoryTracked: committing && line.assignment.trackInventory,
		notes: line.notes,
		lineTotal: line.lineTotal,
	}));
	const modifierValues = resolved.flatMap((line) =>
		line.selected.map((variant) => {
			const group = groupMap.get(variant.groupId);
			if (!group) throw new Error('Option group not found');
			return {
				id: ulid(),
				orderLineId: line.id,
				variantId: variant.id,
				groupName: group.name,
				variantName: variant.name,
				price: variant.salePrice ?? 0,
			};
		}),
	);
	const stockWrites = committing
		? [...requestedStock].flatMap(([itemId, quantity]) => {
				const assignment = resolved.find(
					(line) => line.item.id === itemId,
				)?.assignment;
				if (!assignment?.trackInventory) return [];
				return guardedInventoryDeduction({
					assignmentId: assignment.id,
					itemId,
					branchId: branch.id,
					quantity,
				});
			})
		: [];
	const registerStillOpen = exists(
		db
			.select({ id: posRegisterSessions.id })
			.from(posRegisterSessions)
			.where(
				and(
					eq(posRegisterSessions.id, register.id),
					eq(posRegisterSessions.restaurantId, branch.id),
					eq(posRegisterSessions.openedById, user.id),
					eq(posRegisterSessions.status, 'open'),
				),
			),
	);
	const guardedExistingStatus = existing
		? and(
				eq(orders.status, 'held'),
				eq(orders.cashierId, user.id),
				eq(orders.updatedAt, existing.updatedAt),
				registerStillOpen,
			)
		: undefined;
	const orderWrite = existing
		? db
				.update(orders)
				.set({
					...orderValues,
					status: sql<
						typeof orderValues.status
					>`case when ${guardedExistingStatus} then ${orderValues.status} else null end`,
				})
				.where(and(eq(orders.id, orderId), eq(orders.restaurantId, branch.id)))
		: db.insert(orders).values({
				id: orderId,
				...orderValues,
				status: sql<
					typeof orderValues.status
				>`case when ${registerStillOpen} then ${orderValues.status} else null end`,
			});
	try {
		await db.batch([
			orderWrite,
			...(existing
				? [db.delete(orderLines).where(eq(orderLines.orderId, orderId))]
				: []),
			db.insert(orderLines).values(lineValues),
			...(modifierValues.length
				? [db.insert(orderLineModifiers).values(modifierValues)]
				: []),
			...stockWrites,
			...(committing && discount
				? [
						db
							.update(discounts)
							.set({ usageCount: sql`${discounts.usageCount} + 1` })
							.where(eq(discounts.id, discount.id)),
					]
				: []),
		]);
	} catch (cause) {
		const latestRegister = await db.query.posRegisterSessions.findFirst({
			where: and(
				eq(posRegisterSessions.id, register.id),
				eq(posRegisterSessions.restaurantId, branch.id),
			),
		});
		if (!latestRegister || latestRegister.status !== 'open')
			throw new ORPCError('CONFLICT', {
				message:
					'This register is closing or already closed. Reopen a register before saving the order',
			});
		if (isStockConstraintFailure(cause))
			throw new ORPCError('CONFLICT', {
				message:
					'One or more items just went out of stock. Review the order and try again',
			});
		throw cause;
	}
	let order = await db.query.orders.findFirst({
		where: and(eq(orders.id, orderId), eq(orders.restaurantId, branch.id)),
	});
	if (!order) throw new Error('Order could not be loaded');
	if (input.action === 'pay') {
		try {
			await recordPayments({
				order,
				cashierId: user.id,
				registerSessionId: register?.id ?? null,
				allocations: paymentAllocations,
			});
		} catch (cause) {
			const paymentStateMatches = and(
				eq(orders.status, 'settling'),
				eq(orders.paymentStatus, 'unpaid'),
				eq(orders.inventoryCommitted, true),
				eq(orders.updatedAt, order.updatedAt),
			);
			try {
				await db.batch([
					db
						.update(orders)
						.set({
							status: sql<'held'>`case when ${paymentStateMatches} then 'held' else null end`,
							kitchenStatus: null,
							inventoryCommitted: false,
							sentAt: null,
						})
						.where(
							and(eq(orders.id, order.id), eq(orders.restaurantId, branch.id)),
						),
					...[...requestedStock].flatMap(([itemId, quantity]) => {
						const assignment = resolved.find(
							(line) => line.item.id === itemId,
						)?.assignment;
						if (!assignment?.trackInventory) return [];
						return [
							db
								.update(itemBranches)
								.set({
									stock: sql`${itemBranches.stock} + ${quantity}`,
								})
								.where(
									and(
										eq(itemBranches.id, assignment.id),
										eq(itemBranches.restaurantId, branch.id),
									),
								),
						];
					}),
					...(discount
						? [
								db
									.update(discounts)
									.set({
										usageCount: sql`max(0, ${discounts.usageCount} - 1)`,
									})
									.where(eq(discounts.id, discount.id)),
							]
						: []),
				]);
			} catch (compensationCause) {
				console.error('[Jiko] POS payment compensation was not applied', {
					orderId: order.id,
					cause: compensationCause,
				});
			}
			throw cause;
		}
		order = (await db.query.orders.findFirst({
			where: and(eq(orders.id, orderId), eq(orders.restaurantId, branch.id)),
		})) as typeof order;
	}
	return orderBundle(order);
}

export const saveOrder = procedure
	.input(saveOrderInput)
	.handler(({ context, input }) => savePosOrder(context, input));

export const replicationSnapshot = procedure
	.input(branchInput)
	.handler(async ({ context, input }) => {
		const { branch, business, terminalRegistration } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const customerRows = await db
			.select({ customer: customers, hasOrders: customerHasOrders() })
			.from(customers)
			.where(eq(customers.restaurantId, business.id))
			.orderBy(desc(customers.createdAt));
		const activeOrderRows = await db
			.select()
			.from(orders)
			.where(
				and(
					eq(orders.restaurantId, branch.id),
					eq(orders.terminalId, terminalRegistration.terminal.id),
					inArray(orders.status, ['held', 'open', 'completed', 'served']),
				),
			)
			.orderBy(
				sql<number>`case when ${orders.status} in ('held', 'open') then 0 else 1 end`,
				desc(orders.updatedAt),
			)
			.limit(500);
		const orderDocuments: PosOrderReplicaDocument[] = [];
		const activeOrderBundles = await orderBundlesInBatches(activeOrderRows);
		for (const [index, order] of activeOrderRows.entries()) {
			const document = await orderReplicaDocument(
				order,
				terminalRegistration.terminal.code,
				activeOrderBundles[index],
			);
			if (document) orderDocuments.push(document);
		}
		const sequenceDate = orderDateUtc(new Date());
		return {
			serverTime: Date.now(),
			sequence: {
				orderDate: sequenceDate,
				latest: await latestTerminalOrderSequence(
					terminalRegistration.terminal.id,
					terminalRegistration.terminal.code,
					sequenceDate,
				),
			},
			orders: orderDocuments,
			customers: customerRows.map(({ customer, hasOrders }) =>
				customerReplicaDocument(customer, Boolean(hasOrders)),
			),
		};
	});

function initialReplicatedOrderWorkflowState(
	payload: PosOfflineOrderPayload,
): PosOfflineWorkflowState {
	if (payload.action === 'hold')
		return {
			status: 'held',
			paymentStatus: 'unpaid',
			kitchenStatus: null,
		};
	return {
		status: 'open',
		paymentStatus: payload.action === 'pay' ? 'paid' : 'unpaid',
		kitchenStatus: 'to_cook',
	};
}

function sameReplicatedOrderWorkflowState(
	left: PosOfflineWorkflowState,
	right: PosOfflineWorkflowState,
) {
	return (
		left.status === right.status &&
		left.paymentStatus === right.paymentStatus &&
		left.kitchenStatus === right.kitchenStatus
	);
}

export const pushReplicatedOrders = procedure
	.input(
		branchInput.extend({
			rows: z.array(posReplicationOrderRowSchema).min(1).max(100),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch, business, terminalRegistration, user } =
			await requirePosOperator(context.headers, input.branchId);
		const conflicts: PosOrderReplicaDocument[] = [];
		const rows = [...input.rows].sort((left, right) => {
			const byDate = left.newDocumentState.orderDate.localeCompare(
				right.newDocumentState.orderDate,
			);
			return (
				byDate ||
				left.newDocumentState.sequence - right.newDocumentState.sequence
			);
		});
		for (const row of rows) {
			const document = posOrderReplicaDocumentSchema.parse(
				row.newDocumentState,
			);
			if (document._deleted)
				throw new ORPCError('BAD_REQUEST', {
					message: 'Replicated POS orders cannot be deleted',
				});
			if (
				document.branchId !== branch.id ||
				document.terminalCode !== terminalRegistration.terminal.code ||
				!isValidUlid(document.id) ||
				!isValidTerminalOrderIdentity({
					orderRef: document.orderRef,
					orderDate: document.orderDate,
					terminalCode: terminalRegistration.terminal.code,
					sequence: document.sequence,
				})
			)
				throw new ORPCError('FORBIDDEN', {
					message: 'This order does not belong to the registered terminal',
				});
			const existing = await db.query.orders.findFirst({
				where: eq(orders.id, document.id),
			});
			if (
				!isValidPosOfflineOrderTimestamps({
					createdAt: document.createdAt,
					updatedAt: document.updatedAt,
				}) ||
				document.orderDate !==
					(existing?.orderDate ?? orderDateUtc(new Date(document.createdAt)))
			)
				throw new ORPCError('BAD_REQUEST', {
					message: 'The order creation time is invalid',
				});
			const payload = posOfflineOrderPayloadSchema.parse(
				JSON.parse(document.payload),
			);
			if (payload.branchId !== branch.id)
				throw new ORPCError('FORBIDDEN', {
					message: 'The order payload belongs to another location',
				});
			const assumedPayload = row.assumedMasterState
				? posOfflineOrderPayloadSchema.parse(
						JSON.parse(row.assumedMasterState.payload),
					)
				: null;
			const workflowOnlyChange = Boolean(
				existing &&
					row.assumedMasterState &&
					assumedPayload &&
					payload.workflowOperations.length > 0 &&
					isSamePosOfflineOrderBasePayload(assumedPayload, payload),
			);
			const serverChanged = Boolean(
				existing &&
					row.assumedMasterState?.serverUpdatedAt !== null &&
					row.assumedMasterState?.serverUpdatedAt !== undefined &&
					existing.updatedAt.getTime() !==
						row.assumedMasterState.serverUpdatedAt,
			);
			if (existing) {
				if (
					existing.restaurantId !== branch.id ||
					existing.terminalId !== terminalRegistration.terminal.id ||
					existing.orderRef !== document.orderRef
				)
					throw new ORPCError('FORBIDDEN', {
						message:
							'The replicated order identity conflicts with an existing order',
					});
				if (
					isReplicatedPosOrderCreationTimeConflict({
						documentCreatedAt: document.createdAt,
						existingCreatedAt: existing.createdAt.getTime(),
						hasAssumedMaster: Boolean(row.assumedMasterState),
					})
				) {
					const master = await orderReplicaDocument(
						existing,
						terminalRegistration.terminal.code,
					);
					if (master) conflicts.push(master);
					continue;
				}
				if (serverChanged && !workflowOnlyChange) {
					const master = await orderReplicaDocument(
						existing,
						terminalRegistration.terminal.code,
					);
					if (master) conflicts.push(master);
					continue;
				}
			}

			let workflowBaseState: PosOfflineWorkflowState | null = null;
			if (workflowOnlyChange && row.assumedMasterState) {
				workflowBaseState = posOfflineWorkflowStateFromPreview(
					row.assumedMasterState.preview,
				);
				if (!workflowBaseState)
					throw new ORPCError('BAD_REQUEST', {
						message: 'The previous order workflow state is invalid',
					});
			} else if (existing && !row.assumedMasterState) {
				// A missing assumed master with an existing matching order means the
				// create request committed but its acknowledgement was lost.
				workflowBaseState = initialReplicatedOrderWorkflowState(payload);
			}

			if (existing) {
				if (
					shouldSettleReplicatedPosOrder({
						status: existing.status,
						paymentStatus: existing.paymentStatus,
						action: payload.action,
					})
				) {
					const register = await requireOpenRegister(
						branch,
						user.id,
						payload.sessionId,
					);
					await settleOpenOrder({
						order: existing,
						branch,
						business,
						cashierId: user.id,
						registerSessionId: register?.id ?? null,
						payments: payload.payments,
					});
				} else if (existing.status === 'held') {
					await savePosOrder(context, {
						...payload,
						orderId: existing.id,
					});
				}
			} else {
				await savePosOrder(context, payload, {
					id: document.id,
					orderDate: document.orderDate,
					orderRef: document.orderRef,
					sequence: document.sequence,
					createdAt: document.createdAt,
				});
			}

			if (!payload.workflowOperations.length) continue;
			const workflowOrder = await db.query.orders.findFirst({
				where: eq(orders.id, document.id),
			});
			if (!workflowOrder)
				throw new ORPCError('NOT_FOUND', {
					message: 'The replicated order could not be found',
				});
			const currentState = posOfflineWorkflowStateForOrder(workflowOrder);
			const baseState = workflowBaseState ?? currentState;
			const expectedPlan = posOfflineWorkflowPlan({
				baseState,
				currentState: baseState,
				operations: payload.workflowOperations,
			});
			const requestedState = posOfflineWorkflowStateFromPreview(
				document.preview,
			);
			if (
				!expectedPlan ||
				!requestedState ||
				!sameReplicatedOrderWorkflowState(
					expectedPlan.finalState,
					requestedState,
				)
			)
				throw new ORPCError('BAD_REQUEST', {
					message: 'The queued order workflow is invalid',
				});
			const resumePlan = posOfflineWorkflowPlan({
				baseState,
				currentState,
				operations: payload.workflowOperations,
			});
			if (!resumePlan) {
				const master = await orderReplicaDocument(
					workflowOrder,
					terminalRegistration.terminal.code,
				);
				if (master) conflicts.push(master);
				continue;
			}
			for (const operation of resumePlan.remainingOperations) {
				if (operation.type === 'kitchen')
					await applyPosKitchenStatus(context, {
						branchId: branch.id,
						orderId: document.id,
						kitchenStatus: operation.kitchenStatus,
					});
				else
					await applyPosServeOrder(context, {
						branchId: branch.id,
						orderId: document.id,
						sessionId: payload.sessionId,
					});
			}
		}
		return conflicts;
	});

export const pushReplicatedCustomers = procedure
	.input(
		branchInput.extend({
			rows: z.array(posReplicationCustomerRowSchema).min(1).max(100),
		}),
	)
	.handler(async ({ context, input }) => {
		const { business, user } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const conflicts: PosCustomerReplicaDocument[] = [];
		for (const row of input.rows) {
			const document = posCustomerReplicaDocumentSchema.parse(
				row.newDocumentState,
			);
			if (document.restaurantId !== business.id || !isValidUlid(document.id))
				throw new ORPCError('FORBIDDEN', {
					message: 'This customer does not belong to the active workspace',
				});
			const existing = await db.query.customers.findFirst({
				where: and(
					eq(customers.id, document.id),
					eq(customers.restaurantId, business.id),
				),
			});
			if (document._deleted) {
				if (!existing) continue;
				await deleteCustomerRecord({
					customerId: existing.id,
					restaurantId: business.id,
					requireCreatedByUserId: user.id,
				});
				await writeAuditLogBestEffort({
					restaurantId: business.id,
					branchId: input.branchId,
					actorUserId: user.id,
					actorType: 'staff',
					action: 'customer.deleted',
					entityType: 'customer',
					entityId: existing.id,
					headers: context.headers,
				});
				continue;
			}
			if (
				existing &&
				row.assumedMasterState &&
				!sameReplicatedCustomerState(existing, row.assumedMasterState)
			) {
				conflicts.push(
					customerReplicaDocument(
						existing,
						Boolean(row.assumedMasterState.hasOrders),
					),
				);
				continue;
			}
			const identity = customerIdentityValues(document);
			await assertUniqueCustomerIdentity({
				restaurantId: business.id,
				phoneKey: identity.phoneKey,
				email: identity.email,
				excludeCustomerId: existing?.id,
			});
			try {
				if (existing) {
					await db
						.update(customers)
						.set({
							name: document.name,
							...identity,
							notes: document.notes,
							status: document.status,
							bannedAt: document.status === 'banned' ? new Date() : null,
							bannedByUserId: document.status === 'banned' ? user.id : null,
						})
						.where(eq(customers.id, existing.id));
				} else {
					if (document.status !== 'active')
						throw new ORPCError('BAD_REQUEST', {
							message: 'New customers must be active',
						});
					await db.insert(customers).values({
						id: document.id,
						restaurantId: business.id,
						createdByUserId: user.id,
						name: document.name,
						...identity,
						notes: document.notes,
						createdAt: new Date(Math.min(document.createdAt, Date.now())),
					});
				}
			} catch (cause) {
				throwCustomerIdentityConstraint(cause);
			}
			await writeAuditLogBestEffort({
				restaurantId: business.id,
				branchId: input.branchId,
				actorUserId: user.id,
				actorType: 'staff',
				action: existing ? 'customer.updated' : 'customer.created',
				entityType: 'customer',
				entityId: document.id,
				headers: context.headers,
			});
		}
		return conflicts;
	});

export const listActiveOrders = procedure
	.input(
		branchInput.extend({
			status: z.enum(['all', 'held', 'unpaid']).default('all'),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch, terminalRegistration } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const conditions = [
			eq(orders.restaurantId, branch.id),
			eq(orders.terminalId, terminalRegistration.terminal.id),
		];
		if (input.status === 'held') {
			conditions.push(eq(orders.status, 'held'));
		} else if (input.status === 'unpaid') {
			conditions.push(eq(orders.status, 'open'));
			conditions.push(
				inArray(orders.paymentStatus, ['unpaid', 'awaiting_payment']),
			);
		} else {
			conditions.push(inArray(orders.status, ['held', 'open', 'completed']));
		}
		return db
			.select()
			.from(orders)
			.where(and(...conditions))
			.orderBy(desc(orders.updatedAt))
			.limit(100);
	});

const posPastOrderListInput = branchInput.extend({
	cursor: z.string().min(1).optional(),
	limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
	search: z.string().trim().max(100).default(''),
	status: z.enum(['all', 'completed', 'cancelled', 'refunded']).default('all'),
});

export const listPastOrders = procedure
	.input(posPastOrderListInput)
	.handler(async ({ context, input }) => {
		const { branch } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const pastCondition = or(
			inArray(orders.status, ['served', 'cancelled']),
			inArray(orders.paymentStatus, ['partially_refunded', 'refunded']),
		);
		const baseConditions = [eq(orders.restaurantId, branch.id), pastCondition];
		if (input.search) {
			const pattern = `%${input.search.toLowerCase()}%`;
			baseConditions.push(
				or(
					sql`lower(coalesce(${orders.orderRef}, '')) like ${pattern}`,
					sql`cast(${orders.orderNumber} as text) like ${pattern}`,
					sql`lower(coalesce(${orders.alias}, '')) like ${pattern}`,
					sql`lower(${users.name}) like ${pattern}`,
					sql`lower(coalesce(${customers.name}, '')) like ${pattern}`,
					sql`lower(coalesce(${customers.email}, '')) like ${pattern}`,
					sql`lower(coalesce(${customers.phone}, '')) like ${pattern}`,
				),
			);
		}
		if (input.status === 'completed')
			baseConditions.push(inArray(orders.status, ['completed', 'served']));
		if (input.status === 'cancelled')
			baseConditions.push(eq(orders.status, 'cancelled'));
		if (input.status === 'refunded')
			baseConditions.push(
				inArray(orders.paymentStatus, ['partially_refunded', 'refunded']),
			);
		const pageConditions = [...baseConditions];
		if (input.cursor) {
			const [cursorDate, cursorNumberText, cursorId] = input.cursor.split('|');
			const cursorNumber = Number(cursorNumberText);
			if (cursorDate && cursorId && Number.isInteger(cursorNumber))
				pageConditions.push(
					or(
						lt(orders.orderDate, cursorDate),
						and(
							eq(orders.orderDate, cursorDate),
							lt(orders.orderNumber, cursorNumber),
						),
						and(
							eq(orders.orderDate, cursorDate),
							eq(orders.orderNumber, cursorNumber),
							lt(orders.id, cursorId),
						),
					),
				);
		}
		const selection = {
			order: orders,
			cashierName: users.name,
			customerName: customers.name,
		};
		const rows = await db
			.select(selection)
			.from(orders)
			.leftJoin(users, eq(users.id, orders.cashierId))
			.leftJoin(customers, eq(customers.id, orders.customerId))
			.where(and(...pageConditions))
			.orderBy(
				desc(orders.orderDate),
				desc(orders.orderNumber),
				desc(orders.id),
			)
			.limit(input.limit + 1);
		const totals = await db
			.select({ value: count() })
			.from(orders)
			.leftJoin(users, eq(users.id, orders.cashierId))
			.leftJoin(customers, eq(customers.id, orders.customerId))
			.where(and(...baseConditions));
		return toCursorPage(
			rows,
			input.limit,
			totals[0]?.value ?? 0,
			(row) =>
				`${row.order.orderDate}|${row.order.orderNumber}|${row.order.id}`,
		);
	});

export const getOrder = procedure
	.input(z.object({ branchId: z.string().min(1), orderId: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { branch, user } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const order = await db.query.orders.findFirst({
			where: and(
				eq(orders.id, input.orderId),
				eq(orders.restaurantId, branch.id),
				or(
					eq(orders.status, 'open'),
					eq(orders.cashierId, user.id),
					notInArray(orders.status, ['held', 'open']),
					inArray(orders.paymentStatus, ['partially_refunded', 'refunded']),
				),
			),
		});
		if (!order) throw new Error('Order not found');
		return orderBundle(order);
	});

type SettlementPayment = z.infer<typeof paymentAllocationSchema>;

async function settleOpenOrder({
	order,
	branch,
	business,
	cashierId,
	registerSessionId,
	payments,
}: {
	order: typeof orders.$inferSelect;
	branch: typeof restaurants.$inferSelect;
	business: typeof restaurants.$inferSelect;
	cashierId: string;
	registerSessionId: string | null;
	payments: SettlementPayment[];
}) {
	if (order.paymentStatus !== 'awaiting_payment')
		await requireAvailablePosPaymentMethods(business.id, branch.id, payments);
	const paymentAllocations = resolvedPaymentAllocations(order.total, payments);
	const claimAt = new Date(Math.max(Date.now(), order.updatedAt.getTime() + 1));
	const claimed = await db
		.update(orders)
		.set({ status: 'settling', updatedAt: claimAt })
		.where(
			and(
				eq(orders.id, order.id),
				eq(orders.restaurantId, branch.id),
				eq(orders.status, order.status),
				eq(orders.paymentStatus, order.paymentStatus),
				eq(orders.inventoryCommitted, order.inventoryCommitted),
				eq(orders.updatedAt, order.updatedAt),
			),
		)
		.returning({ id: orders.id });
	if (!claimed[0])
		throw new ORPCError('CONFLICT', {
			message: 'This order changed on another screen. Refresh and try again',
		});

	const claimedOrder = {
		...order,
		status: 'settling' as const,
		updatedAt: claimAt,
	};
	const dispatchAwaitingOnlineOrder =
		order.source === 'online' &&
		order.paymentStatus === 'awaiting_payment' &&
		order.kitchenStatus === null;
	const commitAwaitingInventory =
		dispatchAwaitingOnlineOrder && !order.inventoryCommitted;
	const trackedStock = new Map<string, { itemId: string; quantity: number }>();
	const deductedStock = new Map<string, number>();
	try {
		if (commitAwaitingInventory) {
			const lineRows = await db
				.select({
					itemId: orderLines.itemId,
					quantity: orderLines.quantity,
				})
				.from(orderLines)
				.where(eq(orderLines.orderId, order.id));
			const requestedStock = new Map<string, number>();
			for (const line of lineRows) {
				if (!line.itemId) continue;
				requestedStock.set(
					line.itemId,
					(requestedStock.get(line.itemId) ?? 0) + line.quantity,
				);
			}
			for (const [itemId, quantity] of requestedStock) {
				const assignment = await db.query.itemBranches.findFirst({
					where: and(
						eq(itemBranches.restaurantId, branch.id),
						eq(itemBranches.itemId, itemId),
					),
				});
				if (!assignment)
					throw new Error(
						'One or more items are no longer available at this location',
					);
				if (assignment.trackInventory && assignment.stock < quantity)
					throw new Error('One or more items are now out of stock');
				if (assignment.trackInventory)
					trackedStock.set(assignment.id, { itemId, quantity });
			}
		}
		if (commitAwaitingInventory) {
			const inventoryStateMatches = and(
				eq(orders.status, 'settling'),
				eq(orders.paymentStatus, claimedOrder.paymentStatus),
				eq(orders.inventoryCommitted, false),
				eq(orders.updatedAt, claimAt),
			);
			const stockWrites = [...trackedStock].flatMap(
				([assignmentId, { itemId, quantity }]) =>
					guardedInventoryDeduction({
						assignmentId,
						itemId,
						branchId: branch.id,
						quantity,
					}),
			);
			await db.batch([
				db
					.update(orders)
					.set({
						inventoryCommitted: true,
						updatedAt: claimAt,
						status: sql<'settling'>`case when ${inventoryStateMatches} then 'settling' else null end`,
					})
					.where(
						and(
							eq(orders.id, claimedOrder.id),
							eq(orders.restaurantId, branch.id),
						),
					),
				db
					.update(orderLines)
					.set({ inventoryTracked: false })
					.where(eq(orderLines.orderId, claimedOrder.id)),
				...[...trackedStock].map(([, { itemId }]) =>
					db
						.update(orderLines)
						.set({ inventoryTracked: true })
						.where(
							and(
								eq(orderLines.orderId, claimedOrder.id),
								eq(orderLines.itemId, itemId),
							),
						),
				),
				...stockWrites,
			]);
			for (const [assignmentId, movement] of trackedStock)
				deductedStock.set(assignmentId, movement.quantity);
			claimedOrder.inventoryCommitted = true;
		}
		await recordPayments({
			order: claimedOrder,
			cashierId,
			registerSessionId,
			allocations: paymentAllocations,
			dispatchKitchen: dispatchAwaitingOnlineOrder,
		});
	} catch (cause) {
		const compensationStateMatches = and(
			eq(orders.status, 'settling'),
			eq(orders.paymentStatus, claimedOrder.paymentStatus),
			eq(orders.inventoryCommitted, claimedOrder.inventoryCommitted),
			eq(orders.updatedAt, claimAt),
		);
		try {
			await db.batch([
				db
					.update(orders)
					.set({
						status: sql<
							typeof order.status
						>`case when ${compensationStateMatches} then ${order.status} else null end`,
						inventoryCommitted: order.inventoryCommitted,
						updatedAt: new Date(),
					})
					.where(
						and(
							eq(orders.id, claimedOrder.id),
							eq(orders.restaurantId, branch.id),
						),
					),
				...[...deductedStock].map(([assignmentId, quantity]) =>
					db
						.update(itemBranches)
						.set({ stock: sql`${itemBranches.stock} + ${quantity}` })
						.where(
							and(
								eq(itemBranches.id, assignmentId),
								eq(itemBranches.restaurantId, branch.id),
							),
						),
				),
			]);
		} catch (compensationCause) {
			console.error('[Jiko] Settlement compensation was not applied', {
				orderId: claimedOrder.id,
				cause: compensationCause,
			});
		}
		if (isStockConstraintFailure(cause))
			throw new ORPCError('CONFLICT', {
				message: 'One or more items are now out of stock',
			});
		throw cause;
	}
	const updated = await db.query.orders.findFirst({
		where: and(
			eq(orders.id, claimedOrder.id),
			eq(orders.restaurantId, branch.id),
		),
	});
	if (!updated) throw new Error('Order could not be loaded');
	return orderBundle(updated);
}

export const settleOrder = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			sessionId: z.string().min(1).optional(),
			orderId: z.string().min(1),
			payments: z.array(paymentAllocationSchema).min(1).max(50),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch, user, business } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		const register = await requireOpenRegister(
			branch,
			user.id,
			input.sessionId,
		);
		const order = await db.query.orders.findFirst({
			where: and(
				eq(orders.id, input.orderId),
				eq(orders.restaurantId, branch.id),
				or(
					eq(orders.status, 'open'),
					and(
						eq(orders.status, 'settling'),
						lte(orders.updatedAt, new Date(Date.now() - 2 * 60_000)),
					),
				),
				inArray(orders.paymentStatus, ['unpaid', 'awaiting_payment']),
			),
		});
		if (!order) throw new Error('Unpaid order not found');
		return settleOpenOrder({
			order,
			branch,
			business,
			cashierId: user.id,
			registerSessionId: register?.id ?? null,
			payments: input.payments,
		});
	});

const confirmPendingPaymentInput = z.object({
	branchId: z.string().min(1).optional(),
	sessionId: z.string().min(1).optional(),
	orderId: z.string().min(1),
	confirmation: z.string().trim().min(1).max(64),
});

async function confirmPendingPaymentForActor({
	context,
	input,
	branch,
	business,
	userId,
	registerSessionId,
	channel,
}: {
	context: ORPCContext;
	input: z.infer<typeof confirmPendingPaymentInput>;
	branch: typeof restaurants.$inferSelect;
	business: typeof restaurants.$inferSelect;
	userId: string;
	registerSessionId: string | null;
	channel: 'backoffice' | 'pos';
}) {
	const order = await db.query.orders.findFirst({
		where: and(
			eq(orders.id, input.orderId),
			eq(orders.restaurantId, branch.id),
			eq(orders.source, 'online'),
			eq(orders.paymentStatus, 'awaiting_payment'),
			or(
				eq(orders.status, 'open'),
				and(
					eq(orders.status, 'settling'),
					lte(orders.updatedAt, new Date(Date.now() - 2 * 60_000)),
				),
			),
		),
	});
	if (!order)
		throw new ORPCError('NOT_FOUND', {
			message: 'Awaiting payment order not found',
		});
	const reference = orderReference(order.orderRef, order.id);
	if (input.confirmation !== reference)
		throw new ORPCError('BAD_REQUEST', {
			message: 'Order reference does not match',
		});
	const pendingIntent = await db.query.paymentIntents.findFirst({
		where: and(
			eq(paymentIntents.orderId, order.id),
			eq(paymentIntents.restaurantId, branch.id),
			eq(paymentIntents.status, 'pending'),
		),
	});
	if (!pendingIntent)
		throw new ORPCError('CONFLICT', {
			message: 'The pending payment instruction could not be found',
		});
	const detail = await settleOpenOrder({
		order,
		branch,
		business,
		cashierId: userId,
		registerSessionId,
		payments: [
			{
				method: pendingIntent.provider,
				paymentAccountId: pendingIntent.paymentAccountId,
				amount: pendingIntent.amount / 100,
			},
		],
	});
	const activity = await Promise.allSettled([
		createNotification({
			restaurantId: business.id,
			branchId: branch.id,
			type: 'order.payment_confirmed',
			title: 'Payment confirmed',
			message: `Payment for order ${reference} was confirmed`,
			entityType: 'order',
			entityId: order.id,
			data: {
				orderRef: reference,
				provider: pendingIntent.provider,
				channel,
			},
			dedupeKey: `order.payment_confirmed:${order.id}`,
		}),
		writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorUserId: userId,
			actorType: 'staff',
			action: 'order.payment_confirmed',
			entityType: 'order',
			entityId: order.id,
			metadata: {
				orderRef: reference,
				provider: pendingIntent.provider,
				paymentAccountId: pendingIntent.paymentAccountId,
				amount: pendingIntent.amount,
				channel,
			},
			headers: context.headers,
		}),
	]);
	if (activity.some((result) => result.status === 'rejected'))
		console.error('[Jiko] Unable to persist payment confirmation activity', {
			orderId: order.id,
			failedOperations: activity.filter(
				(result) => result.status === 'rejected',
			).length,
		});
	return detail;
}

export const confirmPendingPayment = procedure
	.input(confirmPendingPaymentInput)
	.handler(async ({ context, input }) => {
		if (input.sessionId) {
			const workspace = await requirePosOperator(
				context.headers,
				input.branchId,
			);
			const register = await requireOpenRegister(
				workspace.branch,
				workspace.user.id,
				input.sessionId,
			);
			return confirmPendingPaymentForActor({
				context,
				input,
				branch: workspace.branch,
				business: workspace.business,
				userId: workspace.user.id,
				registerSessionId: register.id,
				channel: 'pos',
			});
		}
		const workspace = await requirePermission(context.headers, 'orders');
		const branch = input.branchId
			? workspace.branches.find((candidate) => candidate.id === input.branchId)
			: workspace.activeBranch;
		if (!branch)
			throw new ORPCError('NOT_FOUND', { message: 'Branch not found' });
		return confirmPendingPaymentForActor({
			context,
			input,
			branch,
			business: workspace.business,
			userId: workspace.user.id,
			registerSessionId: null,
			channel: 'backoffice',
		});
	});

const posSessionListInput = z.object({
	cursor: z.string().min(1).optional(),
	limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
	search: z.string().trim().max(100).default(''),
	branchId: z.string().min(1).optional(),
	status: z.enum(['all', 'open', 'closed']).default('all'),
	variance: z.enum(['all', 'balanced', 'difference']).default('all'),
});

export const listPosSessions = procedure
	.input(posSessionListInput)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		const branchIds = workspace.branches.map((branch) => branch.id);
		const selectedBranch = input.branchId
			? workspace.branches.find((branch) => branch.id === input.branchId)
			: workspace.activeBranch;
		if (!selectedBranch) throw new Error('Branch not found');
		const conditions = [
			and(
				inArray(posRegisterSessions.restaurantId, branchIds),
				eq(posRegisterSessions.restaurantId, selectedBranch.id),
			),
		];
		if (input.status !== 'all')
			conditions.push(eq(posRegisterSessions.status, input.status));
		if (input.variance === 'balanced')
			conditions.push(sql`${posRegisterSessions.totalVariance} = 0`);
		if (input.variance === 'difference')
			conditions.push(sql`${posRegisterSessions.totalVariance} != 0`);
		if (input.search) {
			const pattern = `%${input.search.toLowerCase()}%`;
			conditions.push(
				or(
					sql`lower(${posRegisterSessions.id}) like ${pattern}`,
					sql`lower(${restaurants.name}) like ${pattern}`,
					sql`lower(${users.name}) like ${pattern}`,
					sql`lower(${users.email}) like ${pattern}`,
				) as ReturnType<typeof eq>,
			);
		}
		const pageConditions = [...conditions];
		if (input.cursor)
			pageConditions.push(lt(posRegisterSessions.id, input.cursor));
		const selection = {
			session: posRegisterSessions,
			branchName: restaurants.name,
			cashierName: users.name,
			cashierEmail: users.email,
		};
		const rows = await db
			.select(selection)
			.from(posRegisterSessions)
			.innerJoin(
				restaurants,
				eq(restaurants.id, posRegisterSessions.restaurantId),
			)
			.innerJoin(users, eq(users.id, posRegisterSessions.openedById))
			.where(and(...pageConditions))
			.orderBy(desc(posRegisterSessions.id))
			.limit(input.limit + 1);
		const totalRows = await db
			.select({ value: count() })
			.from(posRegisterSessions)
			.innerJoin(
				restaurants,
				eq(restaurants.id, posRegisterSessions.restaurantId),
			)
			.innerJoin(users, eq(users.id, posRegisterSessions.openedById))
			.where(and(...conditions));
		return toCursorPage(
			rows,
			input.limit,
			totalRows[0]?.value ?? 0,
			(row) => row.session.id,
		);
	});

export const getPosSession = procedure
	.input(
		z.object({
			id: z.string().min(1),
			branchId: z.string().min(1).optional(),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		const branch = input.branchId
			? workspace.branches.find((candidate) => candidate.id === input.branchId)
			: workspace.activeBranch;
		if (!branch) throw new Error('Branch not found');
		const session = await db.query.posRegisterSessions.findFirst({
			where: and(
				eq(posRegisterSessions.id, input.id),
				eq(posRegisterSessions.restaurantId, branch.id),
			),
		});
		if (!session) throw new Error('POS session not found');
		const personIds = [session.openedById, session.closedById].filter(
			(id): id is string => Boolean(id),
		);
		const people = await db
			.select({ id: users.id, name: users.name, email: users.email })
			.from(users)
			.where(inArray(users.id, personIds));
		const orderMetrics = await db
			.select({
				orderCount: count(),
				orderTotal: sum(orders.total),
			})
			.from(orders)
			.where(eq(orders.registerSessionId, session.id));
		const movements = await sessionMovements(session.id);
		const reconciliations = await db
			.select()
			.from(posRegisterReconciliations)
			.where(eq(posRegisterReconciliations.sessionId, session.id));
		const configured = await configuredRegisterMethods(
			branch.parentRestaurantId ?? branch.id,
			branch.id,
		);
		const live = registerReconciliation(
			session.openingFloat,
			movements,
			Object.fromEntries(
				reconciliations.map((row) => [
					row.reconciliationKey,
					row.actual ?? row.expected,
				]),
			),
			configured,
		);
		return {
			session,
			branch: { id: branch.id, name: branch.name, timeZone: branch.timeZone },
			openedBy:
				people.find((person) => person.id === session.openedById) ?? null,
			closedBy:
				people.find((person) => person.id === session.closedById) ?? null,
			orderCount: orderMetrics[0]?.orderCount ?? 0,
			orderTotal: Number(orderMetrics[0]?.orderTotal ?? 0),
			paymentCount: movements.length,
			methods: reconciliations.length
				? reconciliations.map((row) => ({
						method: row.provider,
						reconciliationKey: row.reconciliationKey,
						label: row.label,
						incoming: row.incoming,
						outgoing: row.outgoing,
						expected: row.expected,
						actual: row.actual,
						variance: row.variance,
					}))
				: live.methods,
		};
	});

export const listKitchenOrders = procedure
	.input(branchInput)
	.handler(async ({ context, input }) => {
		const { branch, branches, business } = await requirePosOperator(
			context.headers,
			input.branchId,
		);
		return {
			restaurant: {
				id: business.id,
				name: business.name,
				logoUrl: business.logoUrl,
			},
			branch: {
				id: branch.id,
				name: branch.name,
				slug: branch.slug,
				timeZone: business.timeZone,
				timeFormat: business.timeFormat,
			},
			branches: branches.map((candidate) => ({
				id: candidate.id,
				name: candidate.name,
				slug: candidate.slug,
				isPrimary: candidate.isPrimary,
			})),
			orders: await kitchenOrdersForBranch(branch),
			refreshedAt: new Date(),
		};
	});

async function applyPosKitchenStatus(
	context: ORPCContext,
	input: {
		branchId: string;
		orderId: string;
		kitchenStatus: 'to_cook' | 'cooking' | 'done';
	},
) {
	const { branch, business, user } = await requirePosOperator(
		context.headers,
		input.branchId,
	);
	const order = await db.query.orders.findFirst({
		where: and(
			eq(orders.id, input.orderId),
			eq(orders.restaurantId, branch.id),
			isNotNull(orders.kitchenStatus),
			or(isNull(orders.scheduledFor), lte(orders.scheduledFor, new Date())),
			notInArray(orders.status, ['held', 'settling', 'served', 'cancelled']),
		),
	});
	if (!order)
		throw new ORPCError('NOT_FOUND', { message: 'Kitchen order not found' });
	const currentKitchenStatus = order.kitchenStatus;
	if (!currentKitchenStatus)
		throw new ORPCError('NOT_FOUND', { message: 'Kitchen order not found' });
	if (currentKitchenStatus === input.kitchenStatus)
		return {
			id: order.id,
			kitchenStatus: currentKitchenStatus,
			status: order.status,
		};
	let next: ReturnType<typeof nextCashierKitchenState>;
	try {
		next = nextCashierKitchenState({
			orderStatus: order.status,
			paymentStatus: order.paymentStatus,
			kitchenStatus: currentKitchenStatus,
			nextKitchenStatus: input.kitchenStatus,
		});
	} catch (cause) {
		throw new ORPCError('CONFLICT', {
			message:
				cause instanceof Error
					? cause.message
					: 'Order cannot move to that kitchen stage',
		});
	}
	const { status } = next;
	const updated = await db
		.update(orders)
		.set({
			kitchenStatus: input.kitchenStatus,
			status,
			completedAt: status === 'completed' ? new Date() : null,
		})
		.where(
			and(
				eq(orders.id, order.id),
				eq(orders.status, order.status),
				eq(orders.paymentStatus, order.paymentStatus),
				eq(orders.kitchenStatus, currentKitchenStatus),
			),
		)
		.returning({ id: orders.id });
	if (!updated[0])
		throw new ORPCError('CONFLICT', {
			message: 'This order changed on another screen. Refresh and try again',
		});
	await writeAuditLogBestEffort({
		restaurantId: business.id,
		branchId: branch.id,
		actorUserId: user.id,
		actorType: 'staff',
		action: 'order.kitchen_status_updated',
		entityType: 'order',
		entityId: order.id,
		metadata: {
			orderRef: orderReference(order.orderRef, order.id),
			previousStatus: order.status,
			status,
			previousKitchenStatus: currentKitchenStatus,
			kitchenStatus: input.kitchenStatus,
			channel: 'pos',
		},
		headers: context.headers,
	});
	return {
		id: order.id,
		kitchenStatus: input.kitchenStatus,
		status,
	};
}

export const updateKitchenStatus = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			orderId: z.string().min(1),
			kitchenStatus: z.enum(['to_cook', 'cooking', 'done']),
		}),
	)
	.handler(({ context, input }) => applyPosKitchenStatus(context, input));

async function applyPosServeOrder(
	context: ORPCContext,
	input: { branchId: string; sessionId?: string; orderId: string },
) {
	const { branch, business, user } = await requirePosOperator(
		context.headers,
		input.branchId,
	);
	await requireOpenRegister(branch, user.id, input.sessionId);
	const order = await db.query.orders.findFirst({
		where: and(
			eq(orders.id, input.orderId),
			eq(orders.restaurantId, branch.id),
		),
	});
	if (!order) throw new ORPCError('NOT_FOUND', { message: 'Order not found' });
	if (order.status === 'served')
		return {
			id: order.id,
			status: order.status,
			kitchenStatus: order.kitchenStatus,
		};
	let next: ReturnType<typeof nextOrderWorkflowState>;
	try {
		next = nextOrderWorkflowState({
			action: 'mark_served',
			orderStatus: order.status,
			paymentStatus: order.paymentStatus,
			kitchenStatus: order.kitchenStatus,
		});
	} catch (cause) {
		throw new ORPCError('CONFLICT', {
			message:
				cause instanceof Error ? cause.message : 'Order cannot be served',
		});
	}
	const updated = await db
		.update(orders)
		.set({
			status: next.status,
			kitchenStatus: next.kitchenStatus,
			completedAt: order.completedAt ?? new Date(),
		})
		.where(
			and(
				eq(orders.id, order.id),
				eq(orders.status, order.status),
				eq(orders.paymentStatus, order.paymentStatus),
				eq(orders.kitchenStatus, 'done'),
			),
		)
		.returning({ id: orders.id });
	if (!updated[0])
		throw new ORPCError('CONFLICT', {
			message: 'This order changed on another screen. Refresh and try again',
		});
	await writeAuditLogBestEffort({
		restaurantId: business.id,
		branchId: branch.id,
		actorUserId: user.id,
		actorType: 'staff',
		action: 'order.served',
		entityType: 'order',
		entityId: order.id,
		metadata: {
			orderRef: orderReference(order.orderRef, order.id),
			previousStatus: order.status,
			status: next.status,
			previousKitchenStatus: order.kitchenStatus,
			kitchenStatus: next.kitchenStatus,
			channel: 'pos',
		},
		headers: context.headers,
	});
	return { id: order.id, ...next };
}

export const serveOrder = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			sessionId: z.string().min(1).optional(),
			orderId: z.string().min(1),
		}),
	)
	.handler(({ context, input }) => applyPosServeOrder(context, input));

function displayEncryptionSecret() {
	const secret = env.BETTER_AUTH_SECRET;
	if (!secret)
		throw new ORPCError('INTERNAL_SERVER_ERROR', {
			message:
				'Display links are not configured. Add the BETTER_AUTH_SECRET worker secret.',
		});
	return secret;
}

async function refundSnapshotId(order: {
	id: string;
	refundedAmount: number;
	updatedAt: Date;
}) {
	const snapshot = `${order.id}:${order.refundedAmount}:${order.updatedAt.getTime()}`;
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(snapshot),
	);
	const value = [...new Uint8Array(digest)]
		.slice(0, 12)
		.map((byte) => byte.toString(16).padStart(2, '0'))
		.join('');
	return `RFD${value}`;
}

async function displayAccess(
	tokenValue: string,
	requiredType?: 'customer_orders' | 'kitchen',
) {
	const token = await db.query.displayTokens.findFirst({
		where: and(
			eq(displayTokens.tokenHash, await hashDisplayToken(tokenValue)),
			requiredType ? eq(displayTokens.type, requiredType) : undefined,
		),
	});
	if (!token) throw new Error('This display link is invalid or deleted');
	const branch = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.id, token.restaurantId),
			isNull(restaurants.disabledAt),
		),
	});
	if (!branch) throw new Error('This display is no longer available');
	const business = branch.parentRestaurantId
		? await db.query.restaurants.findFirst({
				where: eq(restaurants.id, branch.parentRestaurantId),
			})
		: branch;
	if (!business) throw new Error('This display is no longer available');
	return { token, branch, business };
}

function displayRequestIp(headers: Headers) {
	return (
		headers.get('cf-connecting-ip') ??
		headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
		'local'
	);
}

const displayPasswordSchema = z
	.string()
	.min(8, 'Display passwords must contain 8 to 32 characters')
	.max(32, 'Display passwords must contain 8 to 32 characters')
	.refine(
		(password) =>
			Array.from(password).every((character) => {
				const code = character.codePointAt(0) ?? 0;
				return code >= 32 && code !== 127;
			}),
		'Display passwords cannot contain control characters',
	);

export const displayLogin = procedure
	.input(
		z.object({
			token: z.string().min(32).max(160),
			password: displayPasswordSchema,
		}),
	)
	.handler(async ({ context, input }) => {
		const displayToken = await db.query.displayTokens.findFirst({
			where: eq(displayTokens.tokenHash, await hashDisplayToken(input.token)),
		});
		if (!displayToken?.passwordHash)
			throw new ORPCError('UNAUTHORIZED', {
				message: 'Invalid display link or password',
			});
		const ipHash = await keyedHash(displayRequestIp(context.headers));
		const cutoff = new Date(Date.now() - 15 * 60 * 1_000);
		await db
			.delete(displayLoginAttempts)
			.where(lt(displayLoginAttempts.attemptedAt, cutoff));
		const recent = await db
			.select({ value: count() })
			.from(displayLoginAttempts)
			.where(
				and(
					eq(displayLoginAttempts.displayTokenId, displayToken.id),
					eq(displayLoginAttempts.ipHash, ipHash),
				),
			);
		if ((recent[0]?.value ?? 0) >= 5)
			throw new ORPCError('FORBIDDEN', {
				message: 'Too many attempts. Try again in 15 minutes',
			});
		if (
			!(await verifyDisplayPassword(
				input.password,
				displayToken.passwordHash,
				displayEncryptionSecret(),
			))
		) {
			await db.insert(displayLoginAttempts).values({
				id: ulid(),
				displayTokenId: displayToken.id,
				ipHash,
				attemptedAt: new Date(),
			});
			throw new ORPCError('UNAUTHORIZED', {
				message: 'Invalid display link or password',
			});
		}
		await db
			.delete(displayLoginAttempts)
			.where(
				and(
					eq(displayLoginAttempts.displayTokenId, displayToken.id),
					eq(displayLoginAttempts.ipHash, ipHash),
				),
			);
		await createDisplaySession(context, displayToken.id);
		return { authenticated: true as const };
	});

export const createDisplayLink = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			type: z.enum(['customer_orders', 'kitchen']).default('customer_orders'),
			name: z.string().trim().min(1).max(80).default('Customer display'),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch, business, user } = await requireBranch(
			context.headers,
			'settings',
			input.branchId,
		);
		try {
			const token = createDisplayToken();
			const password = createDisplayPassword(12);
			const row = {
				id: ulid(),
				restaurantId: branch.id,
				createdById: user.id,
				type: input.type,
				name: input.name,
				tokenHash: await hashDisplayToken(token),
				tokenPrefix: displayTokenPrefix(token),
				tokenCiphertext: await encryptDisplayToken(
					token,
					displayEncryptionSecret(),
				),
				passwordHash: await hashDisplayPassword(
					password,
					displayEncryptionSecret(),
				),
				passwordCiphertext: await encryptDisplayPassword(
					password,
					displayEncryptionSecret(),
				),
				passwordUpdatedAt: new Date(),
			};
			await db.insert(displayTokens).values(row);
			await writeAuditLogBestEffort({
				restaurantId: business.id,
				branchId: branch.id,
				actorUserId: user.id,
				actorType: 'staff',
				action: 'display_link.created',
				entityType: 'display_link',
				entityId: row.id,
				metadata: {
					type: row.type,
					name: row.name,
				},
				headers: context.headers,
			});
			return {
				id: row.id,
				token,
				password,
				name: row.name,
				branchId: branch.id,
				branchName: branch.name,
				type: row.type,
			};
		} catch (cause) {
			if (cause instanceof ORPCError) throw cause;
			console.error('[Jiko] Unable to create display link', {
				branchId: branch.id,
				type: input.type,
				cause,
			});
			throw new ORPCError('INTERNAL_SERVER_ERROR', {
				message: 'Unable to save the display link.',
			});
		}
	});

export const listDisplayLinks = procedure
	.input(branchInput)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		const branch = input.branchId
			? workspace.branches.find((candidate) => candidate.id === input.branchId)
			: workspace.activeBranch;
		if (!branch) throw new Error('Branch not found');
		const rows = await db
			.select({
				id: displayTokens.id,
				name: displayTokens.name,
				type: displayTokens.type,
				tokenPrefix: displayTokens.tokenPrefix,
				tokenCiphertext: displayTokens.tokenCiphertext,
				passwordHash: displayTokens.passwordHash,
				passwordCiphertext: displayTokens.passwordCiphertext,
				restaurantId: displayTokens.restaurantId,
				branchName: restaurants.name,
				createdAt: displayTokens.createdAt,
			})
			.from(displayTokens)
			.innerJoin(restaurants, eq(restaurants.id, displayTokens.restaurantId))
			.where(eq(displayTokens.restaurantId, branch.id))
			.orderBy(desc(displayTokens.createdAt));
		return Promise.all(
			rows.map(
				async ({
					tokenCiphertext,
					passwordHash,
					passwordCiphertext,
					...row
				}) => {
					let token: string | null = null;
					let password: string | null = null;
					try {
						if (tokenCiphertext)
							token = await decryptDisplayToken(
								tokenCiphertext,
								displayEncryptionSecret(),
							);
					} catch {}
					try {
						if (passwordCiphertext)
							password = await decryptDisplayPassword(
								passwordCiphertext,
								displayEncryptionSecret(),
							);
					} catch {}
					if (!passwordHash) {
						password = createDisplayPassword(12);
						await db
							.update(displayTokens)
							.set({
								passwordHash: await hashDisplayPassword(
									password,
									displayEncryptionSecret(),
								),
								passwordCiphertext: await encryptDisplayPassword(
									password,
									displayEncryptionSecret(),
								),
								passwordUpdatedAt: new Date(),
							})
							.where(eq(displayTokens.id, row.id));
					}
					return { ...row, token, password };
				},
			),
		);
	});

export const updateDisplayPassword = procedure
	.input(z.object({ id: z.string().min(1), password: displayPasswordSchema }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		const row = await db.query.displayTokens.findFirst({
			where: and(
				eq(displayTokens.id, input.id),
				inArray(
					displayTokens.restaurantId,
					workspace.branches.map((branch) => branch.id),
				),
			),
		});
		if (!row) throw new Error('Display link not found');
		await db
			.update(displayTokens)
			.set({
				passwordHash: await hashDisplayPassword(
					input.password,
					displayEncryptionSecret(),
				),
				passwordCiphertext: await encryptDisplayPassword(
					input.password,
					displayEncryptionSecret(),
				),
				passwordUpdatedAt: new Date(),
			})
			.where(eq(displayTokens.id, row.id));
		await db
			.delete(displaySessions)
			.where(eq(displaySessions.displayTokenId, row.id));
		await db
			.delete(displayLoginAttempts)
			.where(eq(displayLoginAttempts.displayTokenId, row.id));
		await writeAuditLogBestEffort({
			restaurantId: workspace.business.id,
			branchId: row.restaurantId,
			actorUserId: workspace.user.id,
			actorType: 'staff',
			action: 'display_link.password_changed',
			entityType: 'display_link',
			entityId: row.id,
			headers: context.headers,
		});
		return { id: row.id };
	});

export const deleteDisplayLink = procedure
	.input(z.object({ id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'settings');
		const result = await db
			.delete(displayTokens)
			.where(
				and(
					eq(displayTokens.id, input.id),
					eq(displayTokens.restaurantId, workspace.activeBranch.id),
				),
			)
			.returning({ id: displayTokens.id });
		if (!result[0]) throw new Error('Display link not found');
		await writeAuditLogBestEffort({
			restaurantId: workspace.business.id,
			branchId: workspace.activeBranch.id,
			actorUserId: workspace.user.id,
			actorType: 'staff',
			action: 'display_link.deleted',
			entityType: 'display_link',
			entityId: result[0].id,
			headers: context.headers,
		});
		return result[0];
	});

export const deleteAllDisplayLinks = procedure.handler(async ({ context }) => {
	const workspace = await requirePermission(context.headers, 'settings');
	const result = await db
		.delete(displayTokens)
		.where(eq(displayTokens.restaurantId, workspace.activeBranch.id))
		.returning({ id: displayTokens.id });
	await writeAuditLogBestEffort({
		restaurantId: workspace.business.id,
		branchId: workspace.activeBranch.id,
		actorUserId: workspace.user.id,
		actorType: 'staff',
		action: 'display_link.deleted_all',
		entityType: 'display_link',
		entityId: workspace.activeBranch.id,
		metadata: { deletedCount: result.length },
		headers: context.headers,
	});
	return { deleted: result.length };
});

export const displayData = procedure
	.input(z.object({ token: z.string().min(32).max(160) }))
	.handler(async ({ context, input }) => {
		const { token, branch, business } = await displayAccess(input.token);
		await requireDisplaySession(context, token.id);
		const branchCountRows = await db
			.select({ value: count() })
			.from(restaurants)
			.where(
				and(
					isNull(restaurants.disabledAt),
					or(
						eq(restaurants.id, business.id),
						eq(restaurants.parentRestaurantId, business.id),
					),
				),
			);
		const branchPresentation = {
			id: branch.id,
			name: branch.name,
			timeZone: business.timeZone,
			timeFormat: business.timeFormat,
			showBranchName: (branchCountRows[0]?.value ?? 0) > 1,
		};
		if (token.type === 'kitchen')
			return {
				type: 'kitchen' as const,
				restaurant: {
					name: business.name,
					logoUrl: business.logoUrl,
				},
				branch: branchPresentation,
				orders: await kitchenOrdersForBranch(branch),
				refreshedAt: new Date(),
			};
		const rows = await db
			.select({
				id: orders.id,
				orderNumber: orders.orderNumber,
				orderRef: orders.orderRef,
				alias: orders.alias,
				kitchenStatus: orders.kitchenStatus,
				sentAt: orders.sentAt,
				updatedAt: orders.updatedAt,
			})
			.from(orders)
			.where(
				and(
					eq(orders.restaurantId, branch.id),
					isNotNull(orders.kitchenStatus),
					or(isNull(orders.scheduledFor), lte(orders.scheduledFor, new Date())),
					notInArray(orders.status, [
						'held',
						'settling',
						'served',
						'cancelled',
					]),
					ne(orders.paymentStatus, 'refunded'),
				),
			)
			.orderBy(asc(orders.sentAt), asc(orders.createdAt));
		return {
			type: 'customer_orders' as const,
			restaurant: {
				name: business.name,
				logoUrl: business.logoUrl,
			},
			branch: branchPresentation,
			preparing: rows.filter((order) => order.kitchenStatus !== 'done'),
			ready: rows.filter((order) => order.kitchenStatus === 'done'),
			refreshedAt: new Date(),
		};
	});

export const updateDisplayKitchenStatus = procedure
	.input(
		z.object({
			token: z.string().min(32).max(160),
			orderId: z.string().min(1),
			kitchenStatus: z.enum(['to_cook', 'cooking', 'done']),
		}),
	)
	.handler(async ({ context, input }) => {
		const { token, branch, business } = await displayAccess(
			input.token,
			'kitchen',
		);
		await requireDisplaySession(context, token.id);
		const order = await db.query.orders.findFirst({
			where: and(
				eq(orders.id, input.orderId),
				eq(orders.restaurantId, branch.id),
				isNotNull(orders.kitchenStatus),
				or(isNull(orders.scheduledFor), lte(orders.scheduledFor, new Date())),
				notInArray(orders.status, ['held', 'settling', 'served', 'cancelled']),
			),
		});
		if (!order) throw new Error('Kitchen order not found');
		const currentKitchenStatus = order.kitchenStatus;
		if (!currentKitchenStatus) throw new Error('Kitchen order not found');
		let next: ReturnType<typeof nextCashierKitchenState>;
		try {
			next = nextCashierKitchenState({
				orderStatus: order.status,
				paymentStatus: order.paymentStatus,
				kitchenStatus: currentKitchenStatus,
				nextKitchenStatus: input.kitchenStatus,
			});
		} catch (cause) {
			throw new ORPCError('CONFLICT', {
				message:
					cause instanceof Error
						? cause.message
						: 'Order cannot move to that kitchen stage',
			});
		}
		const { status } = next;
		const updated = await db
			.update(orders)
			.set({
				kitchenStatus: input.kitchenStatus,
				status,
				completedAt: status === 'completed' ? new Date() : null,
			})
			.where(
				and(
					eq(orders.id, order.id),
					eq(orders.status, order.status),
					eq(orders.paymentStatus, order.paymentStatus),
					eq(orders.kitchenStatus, currentKitchenStatus),
				),
			)
			.returning({ id: orders.id });
		if (!updated[0])
			throw new ORPCError('CONFLICT', {
				message: 'This order changed on another screen. Refresh and try again',
			});
		await writeAuditLogBestEffort({
			restaurantId: business.id,
			branchId: branch.id,
			actorType: 'api',
			action: 'order.kitchen_status_updated',
			entityType: 'order',
			entityId: order.id,
			metadata: {
				orderRef: orderReference(order.orderRef, order.id),
				displayLinkId: token.id,
				previousStatus: order.status,
				status,
				previousKitchenStatus: currentKitchenStatus,
				kitchenStatus: input.kitchenStatus,
				channel: 'kitchen_display',
			},
			headers: context.headers,
		});
		return { id: order.id, kitchenStatus: input.kitchenStatus, status };
	});

export const customerOrderDisplay = displayData;
export const createCustomerDisplayToken = createDisplayLink;
export const listCustomerDisplayTokens = listDisplayLinks;
export const deleteCustomerDisplayToken = deleteDisplayLink;
export const deleteAllCustomerDisplayTokens = deleteAllDisplayLinks;

const orderListInput = z.object({
	cursor: z.string().min(1).optional(),
	limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
	search: z.string().trim().max(100).default(''),
	branchId: z.string().min(1).optional(),
	status: z
		.enum(['all', 'held', 'open', 'completed', 'served', 'cancelled'])
		.default('all'),
	paymentStatus: z
		.enum([
			'all',
			'unpaid',
			'awaiting_payment',
			'paid',
			'partially_refunded',
			'refunded',
		])
		.default('all'),
	paymentMethod: z
		.enum(['all', 'cash', 'evc_plus', 'edahab', 'customer_credit', 'split'])
		.default('all'),
	kitchenStatus: z.enum(['all', 'to_cook', 'cooking', 'done']).default('all'),
});

export const listOrders = procedure
	.input(orderListInput)
	.handler(async ({ context, input }) => {
		const { branch: selectedBranch } = await requireBranch(
			context.headers,
			'orders',
			input.branchId,
		);
		const baseConditions: Array<SQL | undefined> = [
			eq(orders.restaurantId, selectedBranch.id),
		];
		if (input.search) {
			const pattern = `%${input.search.toLowerCase()}%`;
			baseConditions.push(
				or(
					sql`lower(coalesce(${orders.orderRef}, '')) like ${pattern}`,
					sql`cast(${orders.orderNumber} as text) like ${pattern}`,
					sql`lower(coalesce(${orders.alias}, '')) like ${pattern}`,
					sql`lower(${users.name}) like ${pattern}`,
				),
			);
		}
		if (input.status !== 'all')
			baseConditions.push(eq(orders.status, input.status));
		if (input.paymentStatus !== 'all')
			baseConditions.push(eq(orders.paymentStatus, input.paymentStatus));
		if (input.paymentMethod !== 'all')
			baseConditions.push(eq(orders.paymentMethod, input.paymentMethod));
		if (input.kitchenStatus !== 'all')
			baseConditions.push(eq(orders.kitchenStatus, input.kitchenStatus));
		const pageConditions = [...baseConditions];
		if (input.cursor) {
			const [cursorDate, cursorNumberText, cursorId] = input.cursor.split('|');
			const cursorNumber = Number(cursorNumberText);
			if (cursorDate && cursorId && Number.isInteger(cursorNumber))
				pageConditions.push(
					or(
						lt(orders.orderDate, cursorDate),
						and(
							eq(orders.orderDate, cursorDate),
							lt(orders.orderNumber, cursorNumber),
						),
						and(
							eq(orders.orderDate, cursorDate),
							eq(orders.orderNumber, cursorNumber),
							lt(orders.id, cursorId),
						),
					),
				);
		}
		const selection = {
			order: orders,
			branchName: restaurants.name,
			cashierName: users.name,
			customerName: customers.name,
		};
		// Keep D1 reads sequential. Issuing both statements concurrently can
		// intermittently exhaust the per-request query pipeline at the edge.
		const rows = await db
			.select(selection)
			.from(orders)
			.innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
			.leftJoin(users, eq(users.id, orders.cashierId))
			.leftJoin(customers, eq(customers.id, orders.customerId))
			.where(and(...pageConditions))
			.orderBy(
				desc(orders.orderDate),
				desc(orders.orderNumber),
				desc(orders.id),
			)
			.limit(input.limit + 1);
		const totals = await db
			.select({ value: count() })
			.from(orders)
			.leftJoin(users, eq(users.id, orders.cashierId))
			.where(and(...baseConditions));
		return toCursorPage(
			rows,
			input.limit,
			totals[0]?.value ?? 0,
			(row) =>
				`${row.order.orderDate}|${row.order.orderNumber}|${row.order.id}`,
		);
	});

export const getAdminOrder = procedure
	.input(
		z.object({
			id: z.string().min(1),
			branchId: z.string().min(1).optional(),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'orders');
		const branch = input.branchId
			? workspace.branches.find((candidate) => candidate.id === input.branchId)
			: workspace.activeBranch;
		if (!branch) throw new Error('Branch not found');
		const order = await db.query.orders.findFirst({
			where: and(eq(orders.id, input.id), eq(orders.restaurantId, branch.id)),
		});
		if (!order) throw new Error('Order not found');
		const detail = await orderBundle(order);
		return {
			detail,
			financials: orderFinancialSummary({
				total: detail.total,
				taxAmount: detail.taxAmount,
				refundedAmount: detail.refundedAmount,
				lines: detail.lines,
			}),
			branchName: branch.name,
			business: {
				name: workspace.business.name,
				receiptHeader: workspace.business.receiptHeader,
				receiptFooter: workspace.business.receiptFooter,
			},
		};
	});

export const updateOrderStatus = procedure
	.input(
		z.object({
			id: z.string().min(1),
			branchId: z.string().min(1).optional(),
			action: z.enum([
				'send_to_kitchen',
				'start_cooking',
				'return_to_queue',
				'finish_cooking',
				'recall_to_cooking',
				'mark_served',
			]),
		}),
	)
	.handler(async ({ context, input }) => {
		const workspace = await requirePermission(context.headers, 'orders');
		const branch = input.branchId
			? workspace.branches.find((candidate) => candidate.id === input.branchId)
			: workspace.activeBranch;
		if (!branch) throw new Error('Branch not found');
		const order = await db.query.orders.findFirst({
			where: and(eq(orders.id, input.id), eq(orders.restaurantId, branch.id)),
		});
		if (!order) throw new Error('Order not found');
		if (
			input.action === 'send_to_kitchen' &&
			(order.status !== 'open' ||
				order.paymentStatus === 'awaiting_payment' ||
				!order.inventoryCommitted)
		)
			throw new ORPCError('CONFLICT', {
				message:
					'This order must be confirmed and its inventory committed before it can be sent to the kitchen',
			});
		let next: ReturnType<typeof nextOrderWorkflowState>;
		try {
			next = nextOrderWorkflowState({
				action: input.action,
				orderStatus: order.status,
				paymentStatus: order.paymentStatus,
				kitchenStatus: order.kitchenStatus,
			});
		} catch (cause) {
			throw new ORPCError('CONFLICT', {
				message:
					cause instanceof Error
						? cause.message
						: 'Order cannot move to that stage',
			});
		}
		const { status, kitchenStatus: nextKitchenStatus } = next;
		const updated = await db
			.update(orders)
			.set({
				status,
				kitchenStatus: nextKitchenStatus,
				completedAt:
					status === 'served'
						? order.completedAt
						: status === 'completed'
							? new Date()
							: null,
			})
			.where(
				and(
					eq(orders.id, order.id),
					eq(orders.status, order.status),
					eq(orders.paymentStatus, order.paymentStatus),
					order.kitchenStatus === null
						? isNull(orders.kitchenStatus)
						: eq(orders.kitchenStatus, order.kitchenStatus),
				),
			)
			.returning({ id: orders.id });
		if (!updated[0])
			throw new ORPCError('CONFLICT', {
				message: 'This order changed on another screen. Refresh and try again',
			});
		await writeAuditLogBestEffort({
			restaurantId: workspace.business.id,
			branchId: branch.id,
			actorUserId: workspace.user.id,
			actorType: 'staff',
			action: 'order.status_updated',
			entityType: 'order',
			entityId: order.id,
			metadata: {
				orderRef: orderReference(order.orderRef, order.id),
				workflowAction: input.action,
				previousStatus: order.status,
				status,
				previousKitchenStatus: order.kitchenStatus,
				kitchenStatus: nextKitchenStatus,
			},
			headers: context.headers,
		});
		return { id: order.id, status, kitchenStatus: nextKitchenStatus };
	});

export const cancelOrder = procedure
	.input(
		z.object({
			id: z.string().min(1),
			confirmation: z.string().trim().min(1),
			branchId: z.string().min(1).optional(),
			sessionId: z.string().min(1).optional(),
		}),
	)
	.handler(async ({ context, input }) => {
		const posWorkspace = input.sessionId
			? await requirePosOperator(context.headers, input.branchId)
			: null;
		const adminWorkspace = posWorkspace
			? null
			: await requirePermission(context.headers, 'orders');
		const actorWorkspace = posWorkspace ?? adminWorkspace;
		if (!actorWorkspace) throw new Error('Restaurant workspace not found');
		if (posWorkspace)
			await requireOpenRegister(
				posWorkspace.branch,
				posWorkspace.user.id,
				input.sessionId,
			);
		const scopedBranch =
			posWorkspace?.branch ??
			(input.branchId
				? adminWorkspace?.branches.find(
						(candidate) => candidate.id === input.branchId,
					)
				: adminWorkspace?.activeBranch);
		if (!scopedBranch) throw new Error('Branch not found');
		const order = await db.query.orders.findFirst({
			where: and(
				eq(orders.id, input.id),
				eq(orders.restaurantId, scopedBranch.id),
			),
		});
		if (!order) throw new Error('Order not found');
		const reference = orderReference(order.orderRef, order.id);
		if (input.confirmation !== reference)
			throw new Error('Order reference does not match');
		if (
			order.paymentStatus !== 'unpaid' &&
			order.paymentStatus !== 'awaiting_payment'
		)
			throw new Error('Paid orders cannot be cancelled; refund the payment');
		if (order.status === 'cancelled')
			throw new Error('Order is already cancelled');
		if (order.status !== 'held' && order.status !== 'open')
			throw new Error('Only active or ongoing orders can be cancelled');
		const stockReturns = new Map<string, number>();
		if (order.inventoryCommitted) {
			const lines = await db
				.select({
					itemId: orderLines.itemId,
					quantity: orderLines.quantity,
					inventoryTracked: orderLines.inventoryTracked,
				})
				.from(orderLines)
				.where(eq(orderLines.orderId, order.id));
			for (const line of lines) {
				if (!line.itemId || !line.inventoryTracked) continue;
				stockReturns.set(
					line.itemId,
					(stockReturns.get(line.itemId) ?? 0) + line.quantity,
				);
			}
		}
		const orderStateMatches = and(
			eq(orders.status, order.status),
			eq(orders.paymentStatus, order.paymentStatus),
			order.kitchenStatus === null
				? isNull(orders.kitchenStatus)
				: eq(orders.kitchenStatus, order.kitchenStatus),
			eq(orders.inventoryCommitted, order.inventoryCommitted),
			eq(orders.updatedAt, order.updatedAt),
		);
		try {
			await db.batch([
				db
					.update(orders)
					.set({
						status: sql<'cancelled'>`case when ${orderStateMatches} then 'cancelled' else null end`,
						completedAt: null,
						inventoryCommitted: false,
						updatedAt: new Date(),
					})
					.where(
						and(
							eq(orders.id, order.id),
							eq(orders.restaurantId, scopedBranch.id),
						),
					),
				...[...stockReturns].map(([itemId, quantity]) =>
					db
						.update(itemBranches)
						.set({ stock: sql`${itemBranches.stock} + ${quantity}` })
						.where(
							and(
								eq(itemBranches.restaurantId, order.restaurantId),
								eq(itemBranches.itemId, itemId),
							),
						),
				),
				...(order.discountId
					? [
							db
								.update(discounts)
								.set({
									usageCount: sql`max(0, ${discounts.usageCount} - 1)`,
								})
								.where(eq(discounts.id, order.discountId)),
						]
					: []),
				db
					.update(paymentIntents)
					.set({ status: 'cancelled' })
					.where(
						and(
							eq(paymentIntents.orderId, order.id),
							eq(paymentIntents.status, 'pending'),
						),
					),
			]);
		} catch (cause) {
			throw new ORPCError('CONFLICT', {
				message: 'This order changed on another screen. Refresh and try again',
				cause,
			});
		}
		await writeAuditLogBestEffort({
			restaurantId: actorWorkspace.business.id,
			branchId: scopedBranch.id,
			actorUserId: actorWorkspace.user.id,
			actorType: 'staff',
			action: 'order.cancelled',
			entityType: 'order',
			entityId: order.id,
			metadata: {
				orderRef: reference,
				channel: posWorkspace ? 'pos' : 'backoffice',
				previousStatus: order.status,
				previousPaymentStatus: order.paymentStatus,
				inventoryWasCommitted: order.inventoryCommitted,
			},
			headers: context.headers,
		});
		return { id: order.id, status: 'cancelled' as const };
	});

export const refundOrder = procedure
	.input(
		z
			.object({
				id: z.string().min(1),
				confirmation: z.string().trim().min(1),
				amount: z.number().positive().max(10_000_000).optional(),
				destination: z.enum(['original', 'customer_credit']),
				customerId: z.string().trim().min(1).optional(),
				branchId: z.string().min(1).optional(),
				sessionId: z.string().min(1).optional(),
				items: z
					.array(
						z.object({
							lineId: z.string().min(1),
							quantity: z.number().int().min(1).max(99),
						}),
					)
					.max(50)
					.default([]),
			})
			.superRefine((value, context) => {
				if (value.sessionId && !value.items.length)
					context.addIssue({
						code: 'custom',
						path: ['items'],
						message: 'Select at least one item to refund',
					});
				if (value.items.length && value.amount !== undefined)
					context.addIssue({
						code: 'custom',
						path: ['amount'],
						message: 'Item refunds calculate their amount automatically',
					});
				if (!value.items.length && value.amount === undefined)
					context.addIssue({
						code: 'custom',
						path: ['amount'],
						message: 'Enter a refund amount',
					});
			}),
	)
	.handler(async ({ context, input }) => {
		const posWorkspace = input.sessionId
			? await requirePosOperator(context.headers, input.branchId)
			: null;
		const adminWorkspace = posWorkspace
			? null
			: await requirePermission(context.headers, 'orders');
		const workspace = posWorkspace ?? adminWorkspace;
		if (!workspace) throw new Error('Restaurant workspace not found');
		const register = posWorkspace
			? await requireOpenRegister(
					posWorkspace.branch,
					posWorkspace.user.id,
					input.sessionId,
				)
			: null;
		const scopedBranch =
			posWorkspace?.branch ??
			(input.branchId
				? adminWorkspace?.branches.find(
						(candidate) => candidate.id === input.branchId,
					)
				: adminWorkspace?.activeBranch);
		if (!scopedBranch) throw new Error('Branch not found');
		const order = await db.query.orders.findFirst({
			where: and(
				eq(orders.id, input.id),
				eq(orders.restaurantId, scopedBranch.id),
			),
		});
		if (!order) throw new Error('Order not found');
		const reference = orderReference(order.orderRef, order.id);
		if (input.confirmation !== reference)
			throw new Error('Order reference does not match');
		const refundId = await refundSnapshotId(order);
		let itemRefundRows: Array<typeof orderLineRefunds.$inferInsert> = [];
		const returnedStock = new Map<string, number>();
		let returnedCost = 0;
		let refundAmount: number;
		let refundDestination = input.destination;
		if (input.items.length) {
			const lines = await db
				.select()
				.from(orderLines)
				.where(eq(orderLines.orderId, order.id))
				.orderBy(asc(orderLines.id));
			const priorItemRefunds = await db
				.select()
				.from(orderLineRefunds)
				.where(eq(orderLineRefunds.orderId, order.id));
			const requested = new Map(
				input.items.map((item) => [item.lineId, item.quantity]),
			);
			if (requested.size !== input.items.length)
				throw new Error('Each refund item can only be selected once');
			if (
				[...requested.keys()].some(
					(id) => !lines.some((line) => line.id === id),
				)
			)
				throw new Error('One or more refund items do not belong to this order');
			const allocation = itemRefundAllocation(
				order.total,
				lines.map((line) => ({
					id: line.id,
					quantity: line.quantity,
					lineTotal: line.lineTotal,
					refundedQuantity: priorItemRefunds
						.filter((refund) => refund.orderLineId === line.id)
						.reduce((total, refund) => total + refund.quantity, 0),
					refundedAmount: priorItemRefunds
						.filter((refund) => refund.orderLineId === line.id)
						.reduce((total, refund) => total + refund.amount, 0),
					requestedQuantity: requested.get(line.id) ?? 0,
				})),
				order.refundedAmount,
			);
			refundAmount = allocation.amount;
			if (refundAmount === 0) refundDestination = 'original';
			itemRefundRows = allocation.items.map((item) => ({
				id: ulid(),
				orderId: order.id,
				orderLineId: item.lineId,
				refundId,
				restaurantId: order.restaurantId,
				cashierId: workspace.user.id,
				quantity: item.quantity,
				amount: item.amount,
				destination: refundDestination,
			}));
			for (const item of allocation.items) {
				const line = lines.find((candidate) => candidate.id === item.lineId);
				if (!line) continue;
				returnedCost += line.unitCost * item.quantity;
				if (line.itemId && line.inventoryTracked)
					returnedStock.set(
						line.itemId,
						(returnedStock.get(line.itemId) ?? 0) + item.quantity,
					);
			}
		} else {
			refundAmount = toMinorUnits(input.amount ?? 0);
		}
		const recordOnly = itemRefundRows.length > 0 && refundAmount === 0;
		if (
			order.paymentStatus !== 'paid' &&
			order.paymentStatus !== 'partially_refunded' &&
			!(order.paymentStatus === 'refunded' && recordOnly)
		)
			throw new Error(
				'Only paid orders can be refunded or have returned items recorded',
			);
		const refundState = recordOnly
			? {
					refundedAmount: order.refundedAmount,
					remaining: Math.max(0, order.total - order.refundedAmount),
					paymentStatus: order.paymentStatus,
				}
			: partialRefundState(order.total, order.refundedAmount, refundAmount);
		const refundCustomerId =
			refundDestination === 'customer_credit'
				? refundCreditCustomerId(order.customerId, input.customerId)
				: order.customerId;
		const payments = await db
			.select()
			.from(orderPayments)
			.where(
				and(
					eq(orderPayments.orderId, order.id),
					eq(orderPayments.kind, 'payment'),
				),
			)
			.orderBy(asc(orderPayments.createdAt), asc(orderPayments.id));
		const transaction = await db.query.ledgerTransactions.findFirst({
			where: eq(ledgerTransactions.orderId, order.id),
		});
		const priorTaxRefund = await db
			.select({ value: sum(ledgerEntries.debit) })
			.from(ledgerEntries)
			.innerJoin(
				ledgerTransactions,
				eq(ledgerTransactions.id, ledgerEntries.transactionId),
			)
			.where(
				and(
					eq(ledgerTransactions.orderId, order.id),
					eq(ledgerEntries.accountCode, 'TAX_PAYABLE'),
				),
			);
		const customer = refundCustomerId
			? await db.query.customers.findFirst({
					where: and(
						eq(customers.id, refundCustomerId),
						eq(customers.restaurantId, workspace.business.id),
					),
				})
			: null;
		if (refundCustomerId && !customer)
			throw new Error('The selected customer could not be found');
		if (refundAmount > 0 && !payments.length)
			throw new Error('No payment was found to refund');
		const sourceAllocations: Array<{
			method: (typeof payments)[number]['method'];
			amount: number;
			paymentConfigurationId: string | null;
			paymentAccountId: string | null;
			paymentAccountSnapshot:
				| (typeof payments)[number]['paymentAccountSnapshot']
				| null;
		}> = [];
		let skip = order.refundedAmount;
		let unallocated = refundAmount;
		for (const payment of payments) {
			const skipped = Math.min(skip, payment.amount);
			skip -= skipped;
			const available = payment.amount - skipped;
			const amount = Math.min(available, unallocated);
			if (amount > 0)
				sourceAllocations.push({
					method: payment.method,
					amount,
					paymentConfigurationId: payment.paymentConfigurationId,
					paymentAccountId: payment.paymentAccountId,
					paymentAccountSnapshot: payment.paymentAccountSnapshot,
				});
			unallocated -= amount;
			if (!unallocated) break;
		}
		if (unallocated)
			throw new Error('Unable to resolve the original payment allocation');
		const refundAllocations =
			refundAmount === 0
				? []
				: refundDestination === 'customer_credit'
					? [
							{
								method: 'customer_credit' as const,
								amount: refundAmount,
								paymentConfigurationId: null,
								paymentAccountId: null,
								paymentAccountSnapshot: null,
							},
						]
					: sourceAllocations;
		const refundRows = refundAllocations.map((payment) => ({
			id: ulid(),
			orderId: order.id,
			restaurantId: order.restaurantId,
			cashierId: workspace.user.id,
			registerSessionId: register?.id ?? null,
			paymentConfigurationId: payment.paymentConfigurationId,
			paymentAccountId: payment.paymentAccountId,
			paymentAccountSnapshot: payment.paymentAccountSnapshot,
			method: payment.method,
			kind: 'refund' as const,
			amount: payment.amount,
		}));
		const taxAlreadyRefunded = Number(priorTaxRefund[0]?.value ?? 0);
		const taxRefund =
			refundAmount === 0
				? 0
				: refundState.remaining === 0
					? Math.max(0, order.taxAmount - taxAlreadyRefunded)
					: Math.min(
							order.taxAmount - taxAlreadyRefunded,
							Math.round((order.taxAmount * refundAmount) / order.total),
						);
		const revenueRefund = refundAmount - taxRefund;
		const paymentReversalEntries =
			transaction && refundAmount > 0
				? [
						...refundAllocations.map((payment) => ({
							id: ulid(),
							transactionId: transaction.id,
							accountCode:
								refundDestination === 'customer_credit'
									? 'CUSTOMER_CREDIT_LIABILITY'
									: paymentClearingAccountCode(
											payment.method,
											payment.paymentAccountId,
										),
							debit: 0,
							credit: payment.amount,
						})),
						{
							id: ulid(),
							transactionId: transaction.id,
							accountCode: 'SALES_REVENUE',
							debit: revenueRefund,
							credit: 0,
						},
						...(taxRefund
							? [
									{
										id: ulid(),
										transactionId: transaction.id,
										accountCode: 'TAX_PAYABLE',
										debit: taxRefund,
										credit: 0,
									},
								]
							: []),
					]
				: [];
		const reversalEntries = [
			...paymentReversalEntries,
			...(transaction && returnedCost > 0
				? [
						{
							id: ulid(),
							transactionId: transaction.id,
							accountCode: 'INVENTORY_ASSET',
							debit: returnedCost,
							credit: 0,
						},
						{
							id: ulid(),
							transactionId: transaction.id,
							accountCode: 'COST_OF_GOODS_SOLD',
							debit: 0,
							credit: returnedCost,
						},
					]
				: []),
		];
		const creditReturned =
			refundDestination === 'customer_credit'
				? refundAmount
				: sourceAllocations
						.filter((allocation) => allocation.method === 'customer_credit')
						.reduce((total, allocation) => total + allocation.amount, 0);
		const pointsReversed =
			!recordOnly &&
			customer &&
			Boolean(order.customerId) &&
			workspace.business.loyaltyEnabled &&
			refundState.paymentStatus === 'refunded'
				? Math.min(
						customer.loyaltyPoints,
						workspace.business.loyaltyPointsPerOrder,
					)
				: 0;
		const balanceTransactions = customer
			? [
					...(creditReturned
						? [
								{
									id: ulid(),
									restaurantId: customer.restaurantId,
									customerId: customer.id,
									orderId: order.id,
									createdById: workspace.user.id,
									kind: 'refund_to_credit' as const,
									creditAmount: creditReturned,
									pointsAmount: 0,
									note: `Refund from ${reference}`,
								},
							]
						: []),
					...(pointsReversed
						? [
								{
									id: ulid(),
									restaurantId: customer.restaurantId,
									customerId: customer.id,
									orderId: order.id,
									createdById: workspace.user.id,
									kind: 'loyalty_earned' as const,
									creditAmount: 0,
									pointsAmount: -pointsReversed,
									note: `Points reversed for refund on ${reference}`,
								},
							]
						: []),
				]
			: [];
		const claimUpdatedAt = new Date(
			Math.max(Date.now(), order.updatedAt.getTime() + 1),
		);
		const refundStateMatches = and(
			eq(orders.paymentStatus, order.paymentStatus),
			eq(orders.refundedAmount, order.refundedAmount),
			eq(orders.updatedAt, order.updatedAt),
			register
				? exists(
						db
							.select({ id: posRegisterSessions.id })
							.from(posRegisterSessions)
							.where(
								and(
									eq(posRegisterSessions.id, register.id),
									eq(posRegisterSessions.restaurantId, order.restaurantId),
									eq(posRegisterSessions.openedById, workspace.user.id),
									eq(posRegisterSessions.status, 'open'),
								),
							),
					)
				: undefined,
		);
		try {
			await db.batch([
				db.insert(orderRefunds).values({
					id: refundId,
					orderId: order.id,
					restaurantId: order.restaurantId,
					cashierId: workspace.user.id,
					registerSessionId: register?.id ?? null,
					amount: refundAmount,
					destination: refundDestination,
				}),
				...(refundRows.length
					? [db.insert(orderPayments).values(refundRows)]
					: []),
				...(itemRefundRows.length
					? [db.insert(orderLineRefunds).values(itemRefundRows)]
					: []),
				...(reversalEntries.length
					? [db.insert(ledgerEntries).values(reversalEntries)]
					: []),
				...[...returnedStock].map(([itemId, quantity]) =>
					db
						.update(itemBranches)
						.set({ stock: sql`${itemBranches.stock} + ${quantity}` })
						.where(
							and(
								eq(itemBranches.restaurantId, order.restaurantId),
								eq(itemBranches.itemId, itemId),
							),
						),
				),
				db
					.update(orders)
					.set({
						paymentStatus: sql<
							typeof refundState.paymentStatus
						>`case when ${refundStateMatches} then ${refundState.paymentStatus} else null end`,
						refundedAmount: refundState.refundedAmount,
						updatedAt: claimUpdatedAt,
					})
					.where(
						and(
							eq(orders.id, order.id),
							eq(orders.restaurantId, scopedBranch.id),
						),
					),
				...(customer
					? [
							db
								.update(customers)
								.set({
									totalSpentInCents: order.customerId
										? sql`max(0, ${customers.totalSpentInCents} - ${refundAmount})`
										: sql`${customers.totalSpentInCents}`,
									creditBalance: sql`${customers.creditBalance} + ${creditReturned}`,
									loyaltyPoints: sql`max(0, ${customers.loyaltyPoints} - ${pointsReversed})`,
								})
								.where(eq(customers.id, customer.id)),
						]
					: []),
				...(balanceTransactions.length
					? [db.insert(customerBalanceTransactions).values(balanceTransactions)]
					: []),
			]);
		} catch (cause) {
			if (register) {
				const latestRegister = await db.query.posRegisterSessions.findFirst({
					where: and(
						eq(posRegisterSessions.id, register.id),
						eq(posRegisterSessions.restaurantId, order.restaurantId),
					),
				});
				if (!latestRegister || latestRegister.status !== 'open')
					throw new ORPCError('CONFLICT', {
						message:
							'This register is closing or already closed. Reopen a register before refunding',
					});
			}
			if (
				cause instanceof Error &&
				/order_refunds.*(?:unique|constraint)|unique.*order_refunds/i.test(
					cause.message,
				)
			)
				throw new ORPCError('CONFLICT', {
					message:
						'This order was already refunded on another screen. Refresh and try again',
				});
			throw cause;
		}
		await writeAuditLogBestEffort({
			restaurantId: workspace.business.id,
			branchId: scopedBranch.id,
			actorUserId: workspace.user.id,
			actorType: 'staff',
			action: 'order.refunded',
			entityType: 'order',
			entityId: order.id,
			metadata: {
				orderRef: reference,
				channel: posWorkspace ? 'pos' : 'backoffice',
				refundId,
				amount: refundAmount,
				destination: refundDestination,
				lineCount: itemRefundRows.length,
				itemQuantity: itemRefundRows.reduce(
					(total, item) => total + item.quantity,
					0,
				),
				recordOnly,
				paymentStatus: refundState.paymentStatus,
			},
			headers: context.headers,
		});
		return {
			id: order.id,
			refundId,
			paymentStatus: refundState.paymentStatus,
			refundedAmount: refundState.refundedAmount,
			remaining: refundState.remaining,
		};
	});

async function ensureFloorNameAvailable(
	branchId: string,
	name: string,
	excludeId?: string,
) {
	const existing = await db.query.diningFloors.findFirst({
		where: and(
			eq(diningFloors.restaurantId, branchId),
			sql`lower(${diningFloors.name}) = lower(${name})`,
			excludeId ? ne(diningFloors.id, excludeId) : undefined,
		),
	});
	if (existing) throw new Error('A floor with this name already exists');
}

async function ensureTableNameAvailable(
	floorId: string,
	name: string,
	excludeId?: string,
) {
	const existing = await db.query.diningTables.findFirst({
		where: and(
			eq(diningTables.floorId, floorId),
			sql`lower(${diningTables.name}) = lower(${name})`,
			excludeId ? ne(diningTables.id, excludeId) : undefined,
		),
	});
	if (existing) throw new Error('A table with this name already exists');
}

export const createFloor = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			name: z.string().trim().min(1).max(60),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch } = await requireBranch(
			context.headers,
			'settings',
			input.branchId,
		);
		await ensureFloorNameAvailable(branch.id, input.name);
		const row = { id: ulid(), restaurantId: branch.id, name: input.name };
		await db.insert(diningFloors).values(row);
		return row;
	});

export const updateFloor = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			id: z.string().min(1),
			name: z.string().trim().min(1).max(60),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch } = await requireBranch(
			context.headers,
			'settings',
			input.branchId,
		);
		await ensureFloorNameAvailable(branch.id, input.name, input.id);
		const result = await db
			.update(diningFloors)
			.set({ name: input.name })
			.where(
				and(
					eq(diningFloors.id, input.id),
					eq(diningFloors.restaurantId, branch.id),
				),
			)
			.returning({ id: diningFloors.id });
		if (!result[0]) throw new Error('Floor not found');
		return result[0];
	});

export const deleteFloor = procedure
	.input(z.object({ branchId: z.string().min(1), id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { branch } = await requireBranch(
			context.headers,
			'settings',
			input.branchId,
		);
		const result = await db
			.delete(diningFloors)
			.where(
				and(
					eq(diningFloors.id, input.id),
					eq(diningFloors.restaurantId, branch.id),
				),
			)
			.returning({ id: diningFloors.id });
		if (!result[0]) throw new Error('Floor not found');
		return result[0];
	});

export const createTable = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			floorId: z.string().min(1),
			name: z.string().trim().min(1).max(40),
			seats: z.number().int().min(1).max(100),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch } = await requireBranch(
			context.headers,
			'settings',
			input.branchId,
		);
		const floor = await db.query.diningFloors.findFirst({
			where: and(
				eq(diningFloors.id, input.floorId),
				eq(diningFloors.restaurantId, branch.id),
			),
		});
		if (!floor) throw new Error('Floor not found');
		await ensureTableNameAvailable(floor.id, input.name);
		const row = {
			id: ulid(),
			restaurantId: branch.id,
			floorId: floor.id,
			name: input.name,
			seats: input.seats,
		};
		await db.insert(diningTables).values(row);
		return row;
	});

export const updateTable = procedure
	.input(
		z.object({
			branchId: z.string().min(1),
			id: z.string().min(1),
			floorId: z.string().min(1),
			name: z.string().trim().min(1).max(40),
			seats: z.number().int().min(1).max(100),
			isActive: z.boolean(),
		}),
	)
	.handler(async ({ context, input }) => {
		const { branch } = await requireBranch(
			context.headers,
			'settings',
			input.branchId,
		);
		const floor = await db.query.diningFloors.findFirst({
			where: and(
				eq(diningFloors.id, input.floorId),
				eq(diningFloors.restaurantId, branch.id),
			),
		});
		if (!floor) throw new Error('Floor not found');
		await ensureTableNameAvailable(floor.id, input.name, input.id);
		const result = await db
			.update(diningTables)
			.set({
				floorId: floor.id,
				name: input.name,
				seats: input.seats,
				isActive: input.isActive,
			})
			.where(
				and(
					eq(diningTables.id, input.id),
					eq(diningTables.restaurantId, branch.id),
				),
			)
			.returning({ id: diningTables.id });
		if (!result[0]) throw new Error('Table not found');
		return result[0];
	});

export const deleteTable = procedure
	.input(z.object({ branchId: z.string().min(1), id: z.string().min(1) }))
	.handler(async ({ context, input }) => {
		const { branch } = await requireBranch(
			context.headers,
			'settings',
			input.branchId,
		);
		const result = await db
			.delete(diningTables)
			.where(
				and(
					eq(diningTables.id, input.id),
					eq(diningTables.restaurantId, branch.id),
				),
			)
			.returning({ id: diningTables.id });
		if (!result[0]) throw new Error('Table not found');
		return result[0];
	});

export const listDiningSetup = procedure
	.input(branchInput)
	.handler(async ({ context, input }) => {
		const { branch } = await requireBranch(
			context.headers,
			'settings',
			input.branchId,
		);
		const floors = await db
			.select()
			.from(diningFloors)
			.where(eq(diningFloors.restaurantId, branch.id))
			.orderBy(asc(diningFloors.sortOrder), asc(diningFloors.name));
		const tables = await db
			.select()
			.from(diningTables)
			.where(eq(diningTables.restaurantId, branch.id))
			.orderBy(asc(diningTables.sortOrder), asc(diningTables.name));
		return {
			branch: { id: branch.id, name: branch.name },
			floors,
			tables,
		};
	});

export const posRouter = {
	deviceRegistration,
	activateDeviceRegistration,
	listTerminals,
	createTerminal,
	regenerateTerminalActivationCode,
	revokeTerminalRegistration,
	updateTerminal,
	deleteTerminal,
	lockPosSession,
	unlockOrSwitchPosSession,
	bootstrap,
	searchCustomers,
	createCustomer,
	updateCustomer,
	deleteCustomer,
	setCustomerStatus,
	validateDiscount,
	openRegister,
	registerSummary,
	closeRegister,
	saveOrder,
	replicationSnapshot,
	pushReplicatedOrders,
	pushReplicatedCustomers,
	listActiveOrders,
	listPastOrders,
	getOrder,
	settleOrder,
	confirmPendingPayment,
	listPosSessions,
	getPosSession,
	listKitchenOrders,
	updateKitchenStatus,
	serveOrder,
	displayLogin,
	createDisplayLink,
	listDisplayLinks,
	updateDisplayPassword,
	deleteDisplayLink,
	deleteAllDisplayLinks,
	displayData,
	updateDisplayKitchenStatus,
	createCustomerDisplayToken,
	listCustomerDisplayTokens,
	deleteCustomerDisplayToken,
	deleteAllCustomerDisplayTokens,
	customerOrderDisplay,
	listOrders,
	getAdminOrder,
	updateOrderStatus,
	cancelOrder,
	refundOrder,
	listDiningSetup,
	createFloor,
	updateFloor,
	deleteFloor,
	createTable,
	updateTable,
	deleteTable,
};
