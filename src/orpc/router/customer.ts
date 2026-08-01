import { ORPCError } from '@orpc/server';
import {
	and,
	asc,
	desc,
	eq,
	exists,
	gte,
	inArray,
	isNull,
	or,
	sql,
} from 'drizzle-orm';
import { ulid } from 'ulidx';
import { z } from 'zod';
import { db } from '#/db';
import {
	customerAccounts,
	customerBalanceTransactions,
	customerOrderRequests,
	customerOtpChallenges,
	customers,
	dailyOrderSequences,
	diningTables,
	discountBranches,
	discounts,
	itemBranches,
	items,
	ledgerEntries,
	ledgerTransactions,
	orderLineModifiers,
	orderLines,
	orderPayments,
	orders,
	paymentIntents,
	restaurants,
	variantGroups,
	variants,
} from '#/db/schema';
import {
	configuredItemPricing,
	customerOrderCancellationAvailability,
	datedOrderReference,
	includedTaxAmount,
	isCustomerOrderComplete,
	normalizeCustomerPhone,
	orderDateUtc,
	orderReference,
	posOrderTotals,
} from '#/lib/business-rules';
import { writeAuditLog } from '#/lib/audit-log.server';
import {
	nextOpeningAt,
	normalizeCustomerIdentityPhone,
} from '#/lib/customer-ordering-policy';
import {
	constantTimeEqual,
	createCustomerSession,
	currentCustomerSession,
	keyedHash,
	randomNumericCode,
	revokeCurrentCustomerSession,
	sha256,
	shouldLogNoopCustomerOtp,
} from '#/lib/customer-session.server';
import { isStockConstraintFailure } from '#/lib/db-errors';
import { guardedInventoryDeduction } from '#/lib/inventory.server';
import { openingStateAt } from '#/lib/opening-hours';
import { createNotification, notifyNewOrder } from '#/lib/notifications.server';
import { cancelCustomerOrderRecord } from '#/lib/order-cancellation.server';
import {
	builtInPaymentProviderIds,
	createPaymentInstruction,
	paymentAccountSnapshot,
	paymentGatewayRegistry,
} from '#/lib/payment-gateways';
import {
	effectivePaymentMethods,
	paymentConfigurationForAccount,
	type EffectivePaymentMethod,
} from '#/lib/payment-settings.server';

import { procedure, type ORPCContext } from '../server';

const slugSchema = z
	.string()
	.trim()
	.min(2)
	.max(48)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const entityIdSchema = z.string().trim().min(1).max(64);
const orderLineInput = z.object({
	itemId: entityIdSchema,
	quantity: z.number().int().min(1).max(20),
	variantIds: z.array(entityIdSchema).max(30).default([]),
});
const customerOrderInput = z.object({
	restaurantSlug: slugSchema,
	branchSlug: slugSchema,
	idempotencyKey: z.string().trim().min(16).max(100),
	type: z.enum(['dine_in', 'takeaway', 'delivery']),
	tableId: entityIdSchema.nullable().default(null),
	deliveryAddress: z.string().trim().max(300).default(''),
	paymentProvider: z.enum(builtInPaymentProviderIds),
	paymentAccountId: entityIdSchema.nullable().default(null),
	discountCode: z.string().trim().max(30).default(''),
	notes: z.string().trim().max(300).default(''),
	prebookWhenClosed: z.boolean().default(false),
	lines: z.array(orderLineInput).min(1).max(50),
});

function noStore(context: ORPCContext) {
	context.responseHeaders?.set('Cache-Control', 'private, no-store, max-age=0');
	context.responseHeaders?.set('Vary', 'Cookie');
}

async function rootRestaurant(slug: string) {
	const restaurant = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.slug, slug),
			isNull(restaurants.parentRestaurantId),
		),
	});
	if (!restaurant?.isPublished)
		throw new ORPCError('NOT_FOUND', {
			message: 'Restaurant is unavailable',
		});
	return restaurant;
}

async function restaurantBranch(
	business: typeof restaurants.$inferSelect,
	slug: string,
) {
	const branch = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.slug, slug),
			isNull(restaurants.disabledAt),
			or(
				eq(restaurants.id, business.id),
				eq(restaurants.parentRestaurantId, business.id),
			),
			eq(restaurants.isPublished, true),
		),
	});
	if (!branch)
		throw new ORPCError('NOT_FOUND', { message: 'Location not found' });
	return branch;
}

function requestIp(headers: Headers) {
	return (
		headers.get('cf-connecting-ip') ??
		headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
		'local'
	);
}

function accountName(phone: string, displayName: string) {
	return displayName.trim() || `Customer ${phone.slice(-4)}`;
}

async function ensureRestaurantCustomer({
	business,
	account,
}: {
	business: typeof restaurants.$inferSelect;
	account: typeof customerAccounts.$inferSelect;
}) {
	let customer = await db.query.customers.findFirst({
		where: and(
			eq(customers.restaurantId, business.id),
			eq(customers.accountId, account.id),
		),
	});
	if (customer) return customer;
	const phoneKey = normalizeCustomerPhone(account.phoneE164);
	customer = await db.query.customers.findFirst({
		where: and(
			eq(customers.restaurantId, business.id),
			eq(customers.phoneKey, phoneKey),
		),
	});
	if (customer) {
		await db
			.update(customers)
			.set({
				accountId: account.id,
				name: accountName(account.phoneE164, account.displayName),
				phone: account.phoneE164,
			})
			.where(eq(customers.id, customer.id));
		return {
			...customer,
			accountId: account.id,
			name: accountName(account.phoneE164, account.displayName),
			phone: account.phoneE164,
		};
	}
	const id = ulid();
	await db
		.insert(customers)
		.values({
			id,
			restaurantId: business.id,
			accountId: account.id,
			name: accountName(account.phoneE164, account.displayName),
			phone: account.phoneE164,
			phoneKey,
		})
		.onConflictDoNothing();
	const created = await db.query.customers.findFirst({
		where: and(
			eq(customers.restaurantId, business.id),
			eq(customers.accountId, account.id),
		),
	});
	if (!created)
		throw new ORPCError('INTERNAL_SERVER_ERROR', {
			message: 'Unable to create the restaurant customer profile',
		});
	return created;
}

async function requireCustomer(
	context: ORPCContext,
	business: typeof restaurants.$inferSelect,
) {
	const identity = await optionalCustomer(context, business);
	if (!identity)
		throw new ORPCError('UNAUTHORIZED', {
			message: 'Verify your phone number to continue',
		});
	return identity;
}

async function optionalCustomer(
	context: ORPCContext,
	business: typeof restaurants.$inferSelect,
) {
	const identity = await currentCustomerSession(context, business.id);
	if (!identity) return null;
	const customer =
		identity.customer ??
		(await ensureRestaurantCustomer({
			business,
			account: identity.account,
		}));
	if (customer.status === 'banned')
		throw new ORPCError('FORBIDDEN', {
			message: 'This customer is banned from ordering at this restaurant',
		});
	return {
		...identity,
		customer,
	};
}

export const requestOtp = procedure
	.input(
		z.object({
			restaurantSlug: slugSchema,
			phone: z.string().trim().min(7).max(30),
		}),
	)
	.handler(async ({ context, input }) => {
		noStore(context);
		const business = await rootRestaurant(input.restaurantSlug);
		let phone: string;
		try {
			phone = normalizeCustomerIdentityPhone(input.phone);
		} catch (cause) {
			throw new ORPCError('BAD_REQUEST', {
				message:
					cause instanceof Error ? cause.message : 'Enter a valid phone number',
			});
		}
		const now = new Date();
		const windowStart = new Date(now.getTime() - 10 * 60 * 1_000);
		const ipHash = await keyedHash(
			`customer-otp-ip:${requestIp(context.headers)}`,
		);
		const [phoneRequests, ipRequests] = await Promise.all([
			db
				.select({ createdAt: customerOtpChallenges.createdAt })
				.from(customerOtpChallenges)
				.where(
					and(
						eq(customerOtpChallenges.restaurantId, business.id),
						eq(customerOtpChallenges.phoneKey, phone),
						gte(customerOtpChallenges.createdAt, windowStart),
					),
				)
				.orderBy(desc(customerOtpChallenges.createdAt))
				.limit(3),
			db
				.select({ id: customerOtpChallenges.id })
				.from(customerOtpChallenges)
				.where(
					and(
						eq(customerOtpChallenges.requestIpHash, ipHash),
						gte(customerOtpChallenges.createdAt, windowStart),
					),
				)
				.limit(10),
		]);
		const lastRequest = phoneRequests[0];
		if (
			phoneRequests.length >= 3 ||
			ipRequests.length >= 10 ||
			(lastRequest && now.getTime() - lastRequest.createdAt.getTime() < 60_000)
		)
			throw new ORPCError('TOO_MANY_REQUESTS', {
				message: 'Please wait before requesting another code',
			});
		const challengeId = ulid();
		const code = randomNumericCode(6);
		await db.insert(customerOtpChallenges).values({
			id: challengeId,
			restaurantId: business.id,
			phoneKey: phone,
			codeHash: await keyedHash(`customer-otp:${challengeId}:${phone}:${code}`),
			requestIpHash: ipHash,
			expiresAt: new Date(now.getTime() + 10 * 60 * 1_000),
		});
		if (shouldLogNoopCustomerOtp(context))
			console.info(
				`[Jiko NOOP SMS] Customer OTP ${code} for ${phone} (${business.slug})`,
			);
		return {
			challengeId,
			expiresInSeconds: 600,
			resendAfterSeconds: 60,
			maskedPhone: `${phone.slice(0, 4)}••••${phone.slice(-3)}`,
		};
	});

export const verifyOtp = procedure
	.input(
		z.object({
			restaurantSlug: slugSchema,
			challengeId: entityIdSchema,
			code: z.string().regex(/^\d{6}$/),
			displayName: z.string().trim().max(100).default(''),
		}),
	)
	.handler(async ({ context, input }) => {
		noStore(context);
		const business = await rootRestaurant(input.restaurantSlug);
		const challenge = await db.query.customerOtpChallenges.findFirst({
			where: and(
				eq(customerOtpChallenges.id, input.challengeId),
				eq(customerOtpChallenges.restaurantId, business.id),
			),
		});
		const now = new Date();
		if (
			!challenge ||
			challenge.consumedAt ||
			challenge.expiresAt <= now ||
			challenge.attempts >= 5
		)
			throw new ORPCError('BAD_REQUEST', {
				message: 'The verification code is invalid or expired',
			});
		const actualHash = await keyedHash(
			`customer-otp:${challenge.id}:${challenge.phoneKey}:${input.code}`,
		);
		if (!constantTimeEqual(actualHash, challenge.codeHash)) {
			await db
				.update(customerOtpChallenges)
				.set({ attempts: sql`${customerOtpChallenges.attempts} + 1` })
				.where(eq(customerOtpChallenges.id, challenge.id));
			throw new ORPCError('BAD_REQUEST', {
				message: 'The verification code is invalid or expired',
			});
		}
		const consumed = await db
			.update(customerOtpChallenges)
			.set({ consumedAt: now })
			.where(
				and(
					eq(customerOtpChallenges.id, challenge.id),
					isNull(customerOtpChallenges.consumedAt),
				),
			)
			.returning({ id: customerOtpChallenges.id });
		if (!consumed[0])
			throw new ORPCError('CONFLICT', {
				message: 'This verification code has already been used',
			});
		let account = await db.query.customerAccounts.findFirst({
			where: eq(customerAccounts.phoneE164, challenge.phoneKey),
		});
		if (!account) {
			await db
				.insert(customerAccounts)
				.values({
					id: ulid(),
					phoneE164: challenge.phoneKey,
					displayName: input.displayName,
					phoneVerifiedAt: now,
				})
				.onConflictDoNothing();
			account = await db.query.customerAccounts.findFirst({
				where: eq(customerAccounts.phoneE164, challenge.phoneKey),
			});
		} else if (input.displayName) {
			await db
				.update(customerAccounts)
				.set({ displayName: input.displayName, phoneVerifiedAt: now })
				.where(eq(customerAccounts.id, account.id));
			account = { ...account, displayName: input.displayName };
		}
		if (!account || account.status !== 'active')
			throw new ORPCError('FORBIDDEN', {
				message: 'This customer account is unavailable',
			});
		const customer = await ensureRestaurantCustomer({ business, account });
		if (customer.status === 'banned')
			throw new ORPCError('FORBIDDEN', {
				message: 'This customer is banned from ordering at this restaurant',
			});
		await createCustomerSession({ context, accountId: account.id });
		return {
			authenticated: true,
			customer: {
				id: customer.id,
				name: accountName(account.phoneE164, account.displayName),
				phone: account.phoneE164,
			},
		};
	});

export const session = procedure
	.input(z.object({ restaurantSlug: slugSchema }))
	.handler(async ({ context, input }) => {
		noStore(context);
		const business = await rootRestaurant(input.restaurantSlug);
		const identity = await optionalCustomer(context, business);
		if (!identity) return { authenticated: false as const, customer: null };
		return {
			authenticated: true as const,
			customer: {
				id: identity.customer?.id ?? null,
				name: accountName(
					identity.account.phoneE164,
					identity.account.displayName,
				),
				phone: identity.account.phoneE164,
				creditBalance: identity.customer?.creditBalance ?? 0,
				loyaltyPoints: identity.customer?.loyaltyPoints ?? 0,
			},
		};
	});

export const signOut = procedure.handler(async ({ context }) => {
	noStore(context);
	await revokeCurrentCustomerSession(context);
	return { authenticated: false };
});

export const updateProfile = procedure
	.input(
		z.object({
			restaurantSlug: slugSchema,
			displayName: z.string().trim().min(2).max(100),
		}),
	)
	.handler(async ({ context, input }) => {
		noStore(context);
		const business = await rootRestaurant(input.restaurantSlug);
		const identity = await requireCustomer(context, business);
		await db.batch([
			db
				.update(customerAccounts)
				.set({ displayName: input.displayName })
				.where(eq(customerAccounts.id, identity.account.id)),
			db
				.update(customers)
				.set({ name: input.displayName })
				.where(eq(customers.id, identity.customer.id)),
		]);
		return { name: input.displayName };
	});

async function resolveDiscount(
	businessId: string,
	branchId: string,
	code: string,
) {
	if (!code) return null;
	const discount = await db.query.discounts.findFirst({
		where: and(
			eq(discounts.restaurantId, businessId),
			eq(discounts.code, code.trim().toUpperCase()),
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
		throw new ORPCError('BAD_REQUEST', {
			message: 'This discount code is invalid for the selected location',
		});
	return discount;
}

async function resolveCustomerOrderLines(
	branchId: string,
	inputLines: z.infer<typeof orderLineInput>[],
) {
	const itemIds = [...new Set(inputLines.map((line) => line.itemId))];
	const variantIds = [
		...new Set(inputLines.flatMap((line) => line.variantIds)),
	];
	const [itemRows, assignments, variantRows, groupRows] = await Promise.all([
		db.select().from(items).where(inArray(items.id, itemIds)),
		db
			.select()
			.from(itemBranches)
			.where(
				and(
					eq(itemBranches.restaurantId, branchId),
					inArray(itemBranches.itemId, itemIds),
				),
			),
		variantIds.length
			? db.select().from(variants).where(inArray(variants.id, variantIds))
			: Promise.resolve([]),
		db
			.select()
			.from(variantGroups)
			.where(inArray(variantGroups.itemId, itemIds)),
	]);
	const itemMap = new Map(itemRows.map((item) => [item.id, item]));
	const assignmentMap = new Map(
		assignments.map((assignment) => [assignment.itemId, assignment]),
	);
	const variantMap = new Map(
		variantRows.map((variant) => [variant.id, variant]),
	);
	const groupMap = new Map(groupRows.map((group) => [group.id, group]));
	const requestedStock = new Map<string, number>();
	const resolved = inputLines.map((inputLine) => {
		const item = itemMap.get(inputLine.itemId);
		const assignment = assignmentMap.get(inputLine.itemId);
		if (
			!item ||
			!assignment ||
			!item.onlineOrderingEnabled ||
			!item.isVisible ||
			!item.isAvailable ||
			!assignment.isAvailable ||
			item.isOutOfStock
		)
			throw new ORPCError('BAD_REQUEST', {
				message: 'One or more items are unavailable for online ordering',
			});
		if (new Set(inputLine.variantIds).size !== inputLine.variantIds.length)
			throw new ORPCError('BAD_REQUEST', {
				message: 'An option can only be selected once',
			});
		const selected = inputLine.variantIds.map((variantId) => {
			const variant = variantMap.get(variantId);
			if (!variant || variant.itemId !== item.id || !variant.isAvailable)
				throw new ORPCError('BAD_REQUEST', {
					message: 'One or more selected options are unavailable',
				});
			return variant;
		});
		for (const group of groupRows.filter((row) => row.itemId === item.id)) {
			const quantity = selected.filter(
				(variant) => variant.groupId === group.id,
			).length;
			if (group.displayType !== 'checkboxes' && quantity > 1)
				throw new ORPCError('BAD_REQUEST', {
					message: 'Choose only one option from each option group',
				});
		}
		const pricing = configuredItemPricing(
			item.costPrice,
			item.salePrice,
			selected,
		);
		requestedStock.set(
			item.id,
			(requestedStock.get(item.id) ?? 0) + inputLine.quantity,
		);
		return {
			id: ulid(),
			item,
			assignment,
			selected,
			quantity: inputLine.quantity,
			basePrice: item.salePrice,
			unitCost: pricing.costPrice,
			unitPrice: pricing.salePrice,
			lineTotal: pricing.salePrice * inputLine.quantity,
		};
	});
	for (const [itemId, quantity] of requestedStock) {
		const assignment = assignmentMap.get(itemId);
		if (assignment?.trackInventory && assignment.stock < quantity)
			throw new ORPCError('CONFLICT', {
				message: 'One or more items are now out of stock',
			});
	}
	return { resolved, requestedStock, groupMap };
}

export const validateDiscount = procedure
	.input(
		z.object({
			restaurantSlug: slugSchema,
			branchSlug: slugSchema,
			code: z.string().trim().min(1).max(30),
			lines: z.array(orderLineInput).min(1).max(50),
		}),
	)
	.handler(async ({ context, input }) => {
		noStore(context);
		const business = await rootRestaurant(input.restaurantSlug);
		const branch = await restaurantBranch(business, input.branchSlug);
		const [{ resolved }, discount] = await Promise.all([
			resolveCustomerOrderLines(branch.id, input.lines),
			resolveDiscount(business.id, branch.id, input.code),
		]);
		const totals = posOrderTotals(
			resolved.map((line) => ({
				quantity: line.quantity,
				unitPrice: line.unitPrice,
			})),
			discount,
		);
		return {
			code: discount?.code ?? '',
			name: discount?.name ?? '',
			subtotal: totals.subtotal,
			discountAmount: totals.discountAmount,
			total: totals.total,
		};
	});

async function nextOrderNumber(restaurantId: string, orderDate: string) {
	const rows = await db
		.insert(dailyOrderSequences)
		.values({ id: ulid(), restaurantId, orderDate, lastNumber: 1 })
		.onConflictDoUpdate({
			target: [dailyOrderSequences.restaurantId, dailyOrderSequences.orderDate],
			set: { lastNumber: sql`${dailyOrderSequences.lastNumber} + 1` },
		})
		.returning({ value: dailyOrderSequences.lastNumber });
	return rows[0]?.value ?? 1;
}

function effectiveMethod(
	methods: EffectivePaymentMethod[],
	provider: string,
	accountId?: string | null,
) {
	const method = methods.find(
		(candidate) => candidate.configuration.provider === provider,
	);
	const selected = method
		? paymentConfigurationForAccount(method, accountId)
		: null;
	const resolved = selected
		? paymentGatewayRegistry.resolve([selected.configuration], 'online')[0]
		: null;
	if (!method || !selected || !resolved?.available)
		throw new ORPCError('BAD_REQUEST', {
			message: 'This payment method is unavailable at the selected location',
		});
	if (accountId && selected.accountId !== accountId)
		throw new ORPCError('BAD_REQUEST', {
			message: 'This receiving account is unavailable',
		});
	return {
		...method,
		selectedConfiguration: selected.configuration,
		paymentAccountId: selected.accountId,
		paymentAccountLabel: selected.accountLabel,
	};
}

async function orderResult(orderId: string) {
	const [order, intent, branch] = await Promise.all([
		db.query.orders.findFirst({ where: eq(orders.id, orderId) }),
		db.query.paymentIntents.findFirst({
			where: and(
				eq(paymentIntents.orderId, orderId),
				eq(paymentIntents.status, 'pending'),
			),
		}),
		db
			.select({ name: restaurants.name })
			.from(restaurants)
			.innerJoin(orders, eq(orders.restaurantId, restaurants.id))
			.where(eq(orders.id, orderId))
			.limit(1),
	]);
	if (!order) throw new ORPCError('NOT_FOUND', { message: 'Order not found' });
	return {
		id: order.id,
		orderRef: order.orderRef ?? order.id.slice(-8),
		orderNumber: order.orderNumber,
		total: order.total,
		status: order.status,
		paymentStatus: order.paymentStatus,
		paymentProvider: order.requestedPaymentProvider,
		scheduledFor: order.scheduledFor,
		branchName: branch[0]?.name ?? '',
		instruction:
			order.status !== 'cancelled' && order.paymentStatus === 'awaiting_payment'
				? (intent?.instruction ?? null)
				: null,
	};
}

async function recordCustomerOrderActivity(
	operations: Array<Promise<unknown>>,
	event: string,
) {
	const results = await Promise.allSettled(operations);
	if (results.some((result) => result.status === 'rejected'))
		console.error('[Jiko] Unable to persist customer order activity', {
			event,
			failedOperations: results.filter((result) => result.status === 'rejected')
				.length,
		});
}

async function settleCustomerCredit({
	order,
	customer,
	business,
	paymentMethod,
	costOfGoodsSold,
	requestId,
}: {
	order: Pick<
		typeof orders.$inferSelect,
		'id' | 'restaurantId' | 'orderRef' | 'total' | 'taxAmount'
	>;
	customer: typeof customers.$inferSelect;
	business: typeof restaurants.$inferSelect;
	paymentMethod: EffectivePaymentMethod;
	costOfGoodsSold: number;
	requestId: string;
}) {
	if (customer.creditBalance < order.total)
		throw new ORPCError('BAD_REQUEST', {
			message: 'Your account credit balance is too low',
		});
	const transactionId = ulid();
	const points = business.loyaltyEnabled
		? Math.max(0, business.loyaltyPointsPerOrder)
		: 0;
	const accountingEntries = [
		{
			id: ulid(),
			transactionId,
			accountCode: 'CUSTOMER_CREDIT_LIABILITY',
			debit: order.total,
			credit: 0,
		},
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
	if (costOfGoodsSold)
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
	try {
		await db.batch([
			db.insert(orderPayments).values({
				id: ulid(),
				orderId: order.id,
				restaurantId: order.restaurantId,
				cashierId: null,
				registerSessionId: null,
				paymentConfigurationId: paymentMethod.configurationId,
				method: 'customer_credit',
				amount: order.total,
			}),
			db.insert(ledgerTransactions).values({
				id: transactionId,
				restaurantId: order.restaurantId,
				orderId: order.id,
				description: `Online account-credit sale ${order.orderRef ?? order.id}`,
				createdById: null,
				actorType: 'customer',
			}),
			db.insert(ledgerEntries).values(accountingEntries),
			db
				.update(customers)
				.set({
					orderCount: sql`${customers.orderCount} + 1`,
					totalSpentInCents: sql`${customers.totalSpentInCents} + ${order.total}`,
					// The check must happen in the same D1 transaction as the
					// payment records. A stale read must abort, not overdraw.
					creditBalance: sql<number>`case when ${customers.creditBalance} >= ${order.total} then ${customers.creditBalance} - ${order.total} else null end`,
					loyaltyPoints: sql`${customers.loyaltyPoints} + ${points}`,
					lifetimeLoyaltyPoints: sql`${customers.lifetimeLoyaltyPoints} + ${points}`,
				})
				.where(
					and(
						eq(customers.id, customer.id),
						eq(customers.restaurantId, business.id),
					),
				),
			db.insert(customerBalanceTransactions).values([
				{
					id: ulid(),
					restaurantId: business.id,
					customerId: customer.id,
					orderId: order.id,
					createdById: null,
					actorType: 'customer',
					kind: 'credit_spend',
					creditAmount: -order.total,
					pointsAmount: 0,
					note: `Used on ${order.orderRef ?? order.id}`,
				},
				...(points
					? [
							{
								id: ulid(),
								restaurantId: business.id,
								customerId: customer.id,
								orderId: order.id,
								createdById: null,
								actorType: 'system' as const,
								kind: 'loyalty_earned' as const,
								creditAmount: 0,
								pointsAmount: points,
								note: `Earned on ${order.orderRef ?? order.id}`,
							},
						]
					: []),
			]),
			db
				.update(orders)
				.set({
					paymentStatus: 'paid',
					paymentMethod: 'customer_credit',
					paidAt: new Date(),
				})
				.where(
					and(
						eq(orders.id, order.id),
						eq(orders.restaurantId, order.restaurantId),
					),
				),
			db
				.update(customerOrderRequests)
				.set({ orderId: order.id, status: 'completed' })
				.where(eq(customerOrderRequests.id, requestId)),
		]);
	} catch (cause) {
		const latestCustomer = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, customer.id),
				eq(customers.restaurantId, business.id),
			),
		});
		if (!latestCustomer || latestCustomer.creditBalance < order.total)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Your account credit balance is too low',
			});
		throw cause;
	}
}

export const placeOrder = procedure
	.input(customerOrderInput)
	.handler(async ({ context, input }) => {
		noStore(context);
		const business = await rootRestaurant(input.restaurantSlug);
		const identity = await optionalCustomer(context, business);
		if (!identity && input.type !== 'dine_in')
			throw new ORPCError('UNAUTHORIZED', {
				message:
					'Guest checkout is available only for dine-in orders with a table',
			});
		const branch = await restaurantBranch(business, input.branchSlug);
		const requestHash = await sha256(JSON.stringify(input));
		let requestId = ulid();
		const inserted = await db
			.insert(customerOrderRequests)
			.values({
				id: requestId,
				accountId: identity?.account.id ?? null,
				restaurantId: business.id,
				idempotencyKey: input.idempotencyKey,
				requestHash,
				expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
			})
			.onConflictDoNothing()
			.returning({ id: customerOrderRequests.id });
		if (!inserted[0]) {
			const existing = await db.query.customerOrderRequests.findFirst({
				where: and(
					identity
						? eq(customerOrderRequests.accountId, identity.account.id)
						: isNull(customerOrderRequests.accountId),
					eq(customerOrderRequests.restaurantId, business.id),
					eq(customerOrderRequests.idempotencyKey, input.idempotencyKey),
				),
			});
			if (!existing || existing.requestHash !== requestHash)
				throw new ORPCError('CONFLICT', {
					message: 'This checkout request key was already used',
				});
			if (existing.status === 'completed' && existing.orderId)
				return orderResult(existing.orderId);
			if (existing.status === 'processing' && existing.orderId) {
				const pendingOrder = await db.query.orders.findFirst({
					where: and(
						eq(orders.id, existing.orderId),
						eq(orders.restaurantId, branch.id),
						identity
							? eq(orders.customerId, identity.customer.id)
							: isNull(orders.customerId),
						eq(orders.source, 'online'),
					),
				});
				if (!pendingOrder)
					throw new ORPCError('CONFLICT', {
						message: 'This checkout request is already being processed',
					});
				if (pendingOrder.paymentStatus === 'paid') {
					await db
						.update(customerOrderRequests)
						.set({ status: 'completed' })
						.where(eq(customerOrderRequests.id, existing.id));
					return orderResult(pendingOrder.id);
				}
				if (
					pendingOrder.requestedPaymentProvider === 'customer_credit' &&
					pendingOrder.paymentStatus === 'unpaid'
				) {
					if (!identity)
						throw new ORPCError('CONFLICT', {
							message: 'Account credit requires a customer account',
						});
					const [methods, costRows] = await Promise.all([
						effectivePaymentMethods(business.id, branch.id),
						db
							.select({
								value: sql<number>`coalesce(sum(${orderLines.unitCost} * ${orderLines.quantity}), 0)`,
							})
							.from(orderLines)
							.where(eq(orderLines.orderId, pendingOrder.id)),
					]);
					const paymentMethod = effectiveMethod(
						methods,
						'customer_credit',
						null,
					);
					try {
						await settleCustomerCredit({
							order: pendingOrder,
							customer: identity.customer,
							business,
							paymentMethod,
							costOfGoodsSold: Number(costRows[0]?.value ?? 0),
							requestId: existing.id,
						});
					} catch (cause) {
						const latest = await db.query.orders.findFirst({
							where: and(
								eq(orders.id, pendingOrder.id),
								eq(orders.restaurantId, branch.id),
							),
						});
						if (latest?.paymentStatus !== 'paid') throw cause;
					}
					return orderResult(pendingOrder.id);
				}
			}
			if (existing.status === 'failed') {
				const resumed = await db
					.update(customerOrderRequests)
					.set({
						status: 'processing',
						orderId: null,
						expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1_000),
					})
					.where(
						and(
							eq(customerOrderRequests.id, existing.id),
							eq(customerOrderRequests.status, 'failed'),
							eq(customerOrderRequests.requestHash, requestHash),
						),
					)
					.returning({ id: customerOrderRequests.id });
				if (resumed[0]) requestId = resumed[0].id;
				else
					throw new ORPCError('CONFLICT', {
						message: 'This checkout request is already being processed',
					});
			} else
				throw new ORPCError('CONFLICT', {
					message: 'This checkout request is already being processed',
				});
		}
		let createdOrderId: string | null = null;
		let incrementedDiscountId: string | null = null;
		const deducted = new Map<string, number>();
		try {
			if (input.type === 'delivery' && input.deliveryAddress.length < 5)
				throw new ORPCError('BAD_REQUEST', {
					message: 'Enter a delivery address',
				});
			let table: typeof diningTables.$inferSelect | undefined;
			if (input.type === 'dine_in') {
				if (!input.tableId)
					throw new ORPCError('BAD_REQUEST', {
						message: 'Choose your table',
					});
				table = await db.query.diningTables.findFirst({
					where: and(
						eq(diningTables.id, input.tableId),
						eq(diningTables.restaurantId, branch.id),
						eq(diningTables.isActive, true),
					),
				});
				if (!table)
					throw new ORPCError('BAD_REQUEST', {
						message: 'This table is unavailable',
					});
			}
			const openState = openingStateAt(branch.openingHours, business.timeZone);
			const scheduledFor = openState.isOpen
				? null
				: input.prebookWhenClosed
					? nextOpeningAt(branch.openingHours, business.timeZone)
					: null;
			if (!openState.isOpen && !scheduledFor)
				throw new ORPCError('BAD_REQUEST', {
					message: input.prebookWhenClosed
						? 'No opening time is available for prebooking'
						: 'This location is closed. Choose prebooking to continue',
				});
			const methods = await effectivePaymentMethods(business.id, branch.id);
			if (!identity && input.paymentProvider === 'customer_credit')
				throw new ORPCError('UNAUTHORIZED', {
					message: 'Account credit requires a customer account',
				});
			const paymentMethod = effectiveMethod(
				methods,
				input.paymentProvider,
				input.paymentAccountId,
			);
			if (
				input.type === 'delivery' &&
				input.paymentProvider === 'pay_at_counter'
			)
				throw new ORPCError('BAD_REQUEST', {
					message: 'Delivery orders require a mobile wallet or account credit',
				});
			const { resolved, requestedStock, groupMap } =
				await resolveCustomerOrderLines(branch.id, input.lines);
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
			if (
				input.paymentProvider === 'customer_credit' &&
				identity &&
				identity.customer.creditBalance < totals.total
			)
				throw new ORPCError('BAD_REQUEST', {
					message: 'Your account credit balance is too low',
				});
			const dispatch =
				input.paymentProvider === 'pay_at_counter' ||
				input.paymentProvider === 'customer_credit';
			const sequenceDate = orderDateUtc(scheduledFor ?? new Date());
			const orderNumber = await nextOrderNumber(branch.id, sequenceDate);
			const orderId = ulid();
			const orderRef = datedOrderReference(sequenceDate, orderNumber);
			const taxAmount = includedTaxAmount(totals.total, business.taxRate);
			const orderValues = {
				id: orderId,
				restaurantId: branch.id,
				cashierId: null,
				registerSessionId: null,
				customerId: identity?.customer.id ?? null,
				floorId: table?.floorId ?? null,
				tableId: table?.id ?? null,
				orderDate: sequenceDate,
				orderNumber,
				orderRef,
				source: 'online' as const,
				customerPhone: identity?.account.phoneE164 ?? '',
				deliveryAddress: input.type === 'delivery' ? input.deliveryAddress : '',
				type: input.type,
				workflow: 'pay_later' as const,
				status: 'open' as const,
				kitchenStatus: dispatch ? ('to_cook' as const) : null,
				paymentStatus:
					input.paymentProvider === 'customer_credit'
						? ('unpaid' as const)
						: input.paymentProvider === 'pay_at_counter'
							? ('unpaid' as const)
							: ('awaiting_payment' as const),
				paymentMethod: null,
				requestedPaymentProvider: input.paymentProvider,
				notes: input.notes,
				kitchenNotes: '',
				subtotal: totals.subtotal,
				discountId: discount?.id ?? null,
				discountCode: discount?.code ?? null,
				discountAmount: totals.discountAmount,
				taxAmount,
				total: totals.total,
				inventoryCommitted: dispatch,
				scheduledFor,
				sentAt: dispatch ? (scheduledFor ?? new Date()) : null,
			};
			const pendingPaymentIntent =
				input.paymentProvider === 'evc_plus' ||
				input.paymentProvider === 'edahab'
					? {
							id: ulid(),
							orderId,
							restaurantId: branch.id,
							paymentConfigurationId: paymentMethod.configurationId,
							paymentAccountId: paymentMethod.paymentAccountId,
							paymentAccountSnapshot: paymentAccountSnapshot(
								paymentMethod.selectedConfiguration,
							),
							provider: input.paymentProvider,
							amount: totals.total,
							reference: orderRef,
							instruction: createPaymentInstruction(
								paymentMethod.selectedConfiguration,
								{
									amountMinor: totals.total,
									currency: business.currency,
								},
							),
							expiresAt: null,
						}
					: null;
			const modifierValues = resolved.flatMap((line) =>
				line.selected.map((variant) => {
					const group = groupMap.get(variant.groupId);
					if (!group)
						throw new ORPCError('BAD_REQUEST', {
							message: 'Option group not found',
						});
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
			await db.batch([
				db.insert(orders).values(orderValues),
				db.insert(orderLines).values(
					resolved.map((line) => ({
						id: line.id,
						orderId,
						itemId: line.item.id,
						itemName: line.item.name,
						quantity: line.quantity,
						basePrice: line.basePrice,
						unitCost: line.unitCost,
						unitPrice: line.unitPrice,
						priceOverride: null,
						inventoryTracked: dispatch && line.assignment.trackInventory,
						notes: '',
						lineTotal: line.lineTotal,
					})),
				),
				...(modifierValues.length
					? [db.insert(orderLineModifiers).values(modifierValues)]
					: []),
				...(dispatch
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
					: []),
				...(discount
					? [
							db
								.update(discounts)
								.set({ usageCount: sql`${discounts.usageCount} + 1` })
								.where(eq(discounts.id, discount.id)),
						]
					: []),
				...(pendingPaymentIntent
					? [db.insert(paymentIntents).values(pendingPaymentIntent)]
					: []),
				db
					.update(customerOrderRequests)
					.set({
						orderId,
						status: sql<
							'processing' | 'completed'
						>`case when ${customerOrderRequests.status} = 'processing' then ${
							input.paymentProvider === 'customer_credit'
								? 'processing'
								: 'completed'
						} else null end`,
					})
					.where(eq(customerOrderRequests.id, requestId)),
			]);
			createdOrderId = orderId;
			if (dispatch) {
				for (const [itemId, quantity] of requestedStock) {
					const assignment = resolved.find(
						(line) => line.item.id === itemId,
					)?.assignment;
					if (!assignment?.trackInventory) continue;
					deducted.set(assignment.id, quantity);
				}
			}
			if (discount) incrementedDiscountId = discount.id;
			if (input.paymentProvider === 'customer_credit') {
				if (!identity)
					throw new ORPCError('UNAUTHORIZED', {
						message: 'Account credit requires a customer account',
					});
				await settleCustomerCredit({
					order: orderValues,
					customer: identity.customer,
					business,
					paymentMethod,
					costOfGoodsSold: resolved.reduce(
						(total, line) => total + line.unitCost * line.quantity,
						0,
					),
					requestId,
				});
			}
		} catch (cause) {
			const compensations = [
				...[...deducted].map(([assignmentId, quantity]) =>
					db
						.update(itemBranches)
						.set({ stock: sql`${itemBranches.stock} + ${quantity}` })
						.where(eq(itemBranches.id, assignmentId)),
				),
				...(incrementedDiscountId
					? [
							db
								.update(discounts)
								.set({
									usageCount: sql`max(0, ${discounts.usageCount} - 1)`,
								})
								.where(eq(discounts.id, incrementedDiscountId)),
						]
					: []),
				...(createdOrderId
					? [db.delete(orders).where(eq(orders.id, createdOrderId))]
					: []),
				db
					.update(customerOrderRequests)
					.set({ orderId: null, status: 'failed' })
					.where(eq(customerOrderRequests.id, requestId)),
			];
			const [firstCompensation, ...remainingCompensations] = compensations;
			if (firstCompensation)
				await db.batch([firstCompensation, ...remainingCompensations]);
			if (isStockConstraintFailure(cause))
				throw new ORPCError('CONFLICT', {
					message: 'One or more items are now out of stock',
				});
			throw cause;
		}
		if (!createdOrderId)
			throw new ORPCError('INTERNAL_SERVER_ERROR', {
				message: 'Unable to create the order',
			});
		const result = await orderResult(createdOrderId);
		await recordCustomerOrderActivity(
			[
				notifyNewOrder({
					restaurantId: business.id,
					branchId: branch.id,
					orderId: createdOrderId,
					orderRef: result.orderRef,
					source: 'customer',
				}),
				writeAuditLog({
					restaurantId: business.id,
					branchId: branch.id,
					actorType: 'customer',
					action: 'order.created',
					entityType: 'order',
					entityId: createdOrderId,
					metadata: {
						customerId: identity?.customer.id ?? null,
						guestCheckout: !identity,
						orderRef: result.orderRef,
						orderType: input.type,
						paymentProvider: result.paymentProvider,
						total: result.total,
					},
					headers: context.headers,
				}),
			],
			'order.created',
		);
		return result;
	});

export const accountOverview = procedure
	.input(z.object({ restaurantSlug: slugSchema }))
	.handler(async ({ context, input }) => {
		noStore(context);
		const business = await rootRestaurant(input.restaurantSlug);
		const identity = await requireCustomer(context, business);
		const branchRows = await db
			.select({ id: restaurants.id, name: restaurants.name })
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
		const branchIds = branchRows.map((branch) => branch.id);
		const orderRows = await db
			.select()
			.from(orders)
			.where(
				and(
					eq(orders.customerId, identity.customer.id),
					inArray(orders.restaurantId, branchIds),
				),
			)
			.orderBy(desc(orders.createdAt))
			.limit(50);
		const orderIds = orderRows.map((order) => order.id);
		const [lineRows, modifierRows, intentRows] = orderIds.length
			? await Promise.all([
					db
						.select()
						.from(orderLines)
						.where(inArray(orderLines.orderId, orderIds))
						.orderBy(asc(orderLines.id)),
					db
						.select({
							id: orderLineModifiers.id,
							orderLineId: orderLineModifiers.orderLineId,
							groupName: orderLineModifiers.groupName,
							variantName: orderLineModifiers.variantName,
						})
						.from(orderLineModifiers)
						.innerJoin(
							orderLines,
							eq(orderLineModifiers.orderLineId, orderLines.id),
						)
						.where(inArray(orderLines.orderId, orderIds))
						.orderBy(asc(orderLineModifiers.id)),
					db
						.select()
						.from(paymentIntents)
						.where(
							and(
								inArray(paymentIntents.orderId, orderIds),
								eq(paymentIntents.status, 'pending'),
								or(
									isNull(paymentIntents.expiresAt),
									gte(paymentIntents.expiresAt, new Date()),
								),
							),
						),
				])
			: [[], [], []];
		const branches = new Map(branchRows.map((branch) => [branch.id, branch]));
		return {
			restaurant: {
				id: business.id,
				name: business.name,
				slug: business.slug,
				logoUrl: business.logoUrl,
				currency: business.currency,
				branchCount: branchRows.length,
			},
			customer: {
				id: identity.customer.id,
				name: accountName(
					identity.account.phoneE164,
					identity.account.displayName,
				),
				phone: identity.account.phoneE164,
				creditBalance: identity.customer.creditBalance,
				loyaltyPoints: identity.customer.loyaltyPoints,
				lifetimeLoyaltyPoints: identity.customer.lifetimeLoyaltyPoints,
			},
			loyalty: {
				enabled: business.loyaltyEnabled,
				redemptionEnabled: business.loyaltyRedemptionEnabled,
				threshold: business.loyaltyRedemptionThreshold,
				rewardCredit: business.loyaltyRewardCredit,
			},
			orders: orderRows.map((order) => ({
				...order,
				isComplete: isCustomerOrderComplete({
					orderStatus: order.status,
					paymentStatus: order.paymentStatus,
					kitchenStatus: order.kitchenStatus,
				}),
				cancellation: customerOrderCancellationAvailability({
					orderStatus: order.status,
					paymentStatus: order.paymentStatus,
					kitchenStatus: order.kitchenStatus,
				}),
				branchName: branches.get(order.restaurantId)?.name ?? '',
				lines: lineRows
					.filter((line) => line.orderId === order.id)
					.map((line) => ({
						id: line.id,
						name: line.itemName,
						quantity: line.quantity,
						lineTotal: line.lineTotal,
						modifiers: modifierRows
							.filter((modifier) => modifier.orderLineId === line.id)
							.map((modifier) => ({
								id: modifier.id,
								groupName: modifier.groupName,
								variantName: modifier.variantName,
							})),
					})),
				instruction:
					order.status !== 'cancelled' &&
					order.paymentStatus === 'awaiting_payment'
						? (intentRows.find((intent) => intent.orderId === order.id)
								?.instruction ?? null)
						: null,
			})),
		};
	});

export const cancelOrder = procedure
	.input(
		z.object({
			restaurantSlug: slugSchema,
			orderId: entityIdSchema,
			confirmation: z.string().trim().min(1).max(64),
		}),
	)
	.handler(async ({ context, input }) => {
		noStore(context);
		const business = await rootRestaurant(input.restaurantSlug);
		const identity = await requireCustomer(context, business);
		const order = await db
			.select({ order: orders })
			.from(orders)
			.innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
			.where(
				and(
					eq(orders.id, input.orderId),
					eq(orders.customerId, identity.customer.id),
					eq(orders.source, 'online'),
					or(
						eq(restaurants.id, business.id),
						eq(restaurants.parentRestaurantId, business.id),
					),
				),
			)
			.limit(1);
		const selected = order[0]?.order;
		if (!selected)
			throw new ORPCError('NOT_FOUND', { message: 'Order not found' });
		const reference = orderReference(selected.orderRef, selected.id);
		if (input.confirmation !== reference)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Order reference does not match',
			});
		try {
			await cancelCustomerOrderRecord(selected);
		} catch (cause) {
			throw new ORPCError('BAD_REQUEST', {
				message:
					cause instanceof Error
						? cause.message
						: 'This order can no longer be cancelled',
			});
		}
		await recordCustomerOrderActivity(
			[
				createNotification({
					restaurantId: business.id,
					branchId: selected.restaurantId,
					type: 'order.cancelled',
					title: 'Order cancelled',
					message: `Customer cancelled order ${reference}`,
					entityType: 'order',
					entityId: selected.id,
					data: { orderRef: reference, source: 'customer' },
					dedupeKey: `order.cancelled:${selected.id}`,
				}),
				writeAuditLog({
					restaurantId: business.id,
					branchId: selected.restaurantId,
					actorType: 'customer',
					action: 'order.cancelled',
					entityType: 'order',
					entityId: selected.id,
					metadata: {
						customerId: identity.customer.id,
						orderRef: reference,
					},
					headers: context.headers,
				}),
			],
			'order.cancelled',
		);
		return { id: selected.id, status: 'cancelled' as const };
	});

export const redeemLoyaltyPoints = procedure
	.input(
		z.object({
			restaurantSlug: slugSchema,
			redemptions: z.number().int().min(1).max(100).default(1),
		}),
	)
	.handler(async ({ context, input }) => {
		noStore(context);
		const business = await rootRestaurant(input.restaurantSlug);
		const identity = await requireCustomer(context, business);
		if (!business.loyaltyEnabled || !business.loyaltyRedemptionEnabled)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Loyalty redemption is not enabled',
			});
		if (
			business.loyaltyRedemptionThreshold <= 0 ||
			business.loyaltyRewardCredit <= 0
		)
			throw new ORPCError('BAD_REQUEST', {
				message: 'Loyalty redemption is not configured correctly',
			});
		const points = business.loyaltyRedemptionThreshold * input.redemptions;
		const credit = business.loyaltyRewardCredit * input.redemptions;
		if (identity.customer.loyaltyPoints < points)
			throw new ORPCError('BAD_REQUEST', {
				message: 'You do not have enough loyalty points',
			});
		const transactionId = ulid();
		try {
			await db.batch([
				db
					.update(customers)
					.set({
						loyaltyPoints: sql`${customers.loyaltyPoints} - ${points}`,
						creditBalance: sql`${customers.creditBalance} + ${credit}`,
					})
					.where(
						and(
							eq(customers.id, identity.customer.id),
							eq(customers.restaurantId, business.id),
						),
					),
				db.insert(customerBalanceTransactions).values({
					id: ulid(),
					restaurantId: business.id,
					customerId: identity.customer.id,
					orderId: null,
					createdById: null,
					actorType: 'customer',
					kind: 'loyalty_bonus',
					creditAmount: credit,
					pointsAmount: -points,
					note: 'Customer loyalty redemption',
				}),
				db.insert(ledgerTransactions).values({
					id: transactionId,
					restaurantId: business.id,
					orderId: null,
					description: 'Customer loyalty points redeemed for account credit',
					createdById: null,
					actorType: 'customer',
				}),
				db.insert(ledgerEntries).values([
					{
						id: ulid(),
						transactionId,
						accountCode: 'LOYALTY_EXPENSE',
						debit: credit,
						credit: 0,
					},
					{
						id: ulid(),
						transactionId,
						accountCode: 'CUSTOMER_CREDIT_LIABILITY',
						debit: 0,
						credit,
					},
				]),
			]);
		} catch (cause) {
			const latestCustomer = await db.query.customers.findFirst({
				where: and(
					eq(customers.id, identity.customer.id),
					eq(customers.restaurantId, business.id),
				),
			});
			if (!latestCustomer || latestCustomer.loyaltyPoints < points)
				throw new ORPCError('BAD_REQUEST', {
					message: 'You do not have enough loyalty points',
				});
			throw cause;
		}
		const updatedCustomer = await db.query.customers.findFirst({
			where: and(
				eq(customers.id, identity.customer.id),
				eq(customers.restaurantId, business.id),
			),
		});
		if (!updatedCustomer)
			throw new ORPCError('NOT_FOUND', {
				message: 'Customer account not found',
			});
		return {
			creditBalance: updatedCustomer.creditBalance,
			loyaltyPoints: updatedCustomer.loyaltyPoints,
		};
	});

export const customerRouter = {
	requestOtp,
	verifyOtp,
	session,
	signOut,
	updateProfile,
	validateDiscount,
	placeOrder,
	accountOverview,
	cancelOrder,
	redeemLoyaltyPoints,
};
