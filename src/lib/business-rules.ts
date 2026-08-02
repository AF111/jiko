import type { PaymentAccountSnapshot } from '#/lib/payment-gateways';

export const staffRoles = [
	'cashier',
	'sales_manager',
	'admin',
	'super_admin',
] as const;
export type StaffRole = (typeof staffRoles)[number];
export type Permission =
	| 'overview'
	| 'reports'
	| 'expenses'
	| 'customers'
	| 'discounts'
	| 'catalog'
	| 'settings'
	| 'staff'
	| 'pos'
	| 'orders';

const permissionsByRole: Record<StaffRole, readonly Permission[]> = {
	cashier: ['pos'],
	sales_manager: [
		'overview',
		'reports',
		'expenses',
		'customers',
		'discounts',
		'catalog',
		'pos',
		'orders',
	],
	admin: [
		'overview',
		'reports',
		'expenses',
		'customers',
		'discounts',
		'catalog',
		'settings',
		'pos',
		'orders',
	],
	super_admin: [
		'overview',
		'reports',
		'expenses',
		'customers',
		'discounts',
		'catalog',
		'settings',
		'staff',
		'pos',
		'orders',
	],
};

export function permissionsForRole(role: StaffRole): Permission[] {
	return [...permissionsByRole[role]];
}

export function roleHasPermission(
	role: StaffRole | null | undefined,
	permission: Permission,
) {
	return Boolean(role && permissionsByRole[role].includes(permission));
}

export function resolvedStaffBranchIds(
	allBranches: boolean,
	branchIds: string[],
	availableBranchIds: string[],
) {
	const uniqueIds = [...new Set(branchIds)];
	if (uniqueIds.some((id) => !availableBranchIds.includes(id)))
		throw new Error('One or more selected locations are unavailable');
	if (!allBranches && uniqueIds.length === 0)
		throw new Error('Select at least one location');
	return allBranches ? [] : uniqueIds;
}

export function staffCanAccessBranch(
	allBranches: boolean,
	assignedBranchIds: readonly string[],
	branchId: string,
) {
	return allBranches || assignedBranchIds.includes(branchId);
}

export function resolvedBranchScopeIds(
	scope: 'active' | 'all' | string,
	activeBranchId: string,
	availableBranchIds: readonly string[],
) {
	if (!availableBranchIds.includes(activeBranchId))
		throw new Error('Active location is unavailable');
	if (scope === 'active') return [activeBranchId];
	if (scope === 'all') return [...availableBranchIds];
	if (!availableBranchIds.includes(scope))
		throw new Error('Selected location is unavailable');
	return [scope];
}

export const expenseCategories = [
	'ingredients',
	'payroll',
	'rent',
	'utilities',
	'marketing',
	'maintenance',
	'transport',
	'equipment',
	'tax',
	'other',
] as const;
export type ExpenseCategory = (typeof expenseCategories)[number];

export type ExpenseClassification =
	| 'operating'
	| 'inventory_purchase'
	| 'tax_payment'
	| 'capital';

export function expenseClassification(
	category: ExpenseCategory,
): ExpenseClassification {
	if (category === 'ingredients') return 'inventory_purchase';
	if (category === 'equipment') return 'capital';
	if (category === 'tax') return 'tax_payment';
	return 'operating';
}

export function toMinorUnits(amount: number): number {
	if (!Number.isFinite(amount) || amount < 0)
		throw new Error('Amount must be a non-negative number');
	return Math.round((amount + Number.EPSILON) * 100);
}

export function fromMinorUnits(amount: number): number {
	return amount / 100;
}

export function normalizeCustomerPhone(value: string) {
	const trimmed = value.trim();
	const international = trimmed.startsWith('00')
		? `+${trimmed.slice(2)}`
		: trimmed;
	const prefix = international.startsWith('+') ? '+' : '';
	const digits = international.replace(/\D/g, '');
	if (digits.length < 7 || digits.length > 15)
		throw new Error('Enter a valid phone number');
	return `${prefix}${digits}`;
}

export function normalizeCustomerEmail(value: string) {
	return value.trim().toLowerCase();
}

export function customerIdentityKeys({
	phone,
	email,
}: {
	phone: string;
	email: string;
}) {
	const normalizedEmail = normalizeCustomerEmail(email);
	const trimmedPhone = phone.trim();
	if (!trimmedPhone && !normalizedEmail)
		throw new Error('Enter a phone number or email address');
	return {
		phone: trimmedPhone,
		email: normalizedEmail,
		phoneKey: trimmedPhone ? normalizeCustomerPhone(trimmedPhone) : null,
		emailKey: trimmedPhone ? null : normalizedEmail,
	};
}

export function includedTaxAmount(total: number, rateBasisPoints: number) {
	if (
		!Number.isInteger(total) ||
		total < 0 ||
		!Number.isInteger(rateBasisPoints) ||
		rateBasisPoints < 0 ||
		rateBasisPoints > 10_000
	)
		throw new Error('Tax rate must be between 0% and 100%');
	if (!rateBasisPoints) return 0;
	return Math.round(total - total / (1 + rateBasisPoints / 10_000));
}

export const immediatePaymentMethods = [
	'cash',
	'evc_plus',
	'edahab',
	'customer_credit',
] as const;
export type ImmediatePaymentMethod = string;

export function preferredPosPaymentKey(
	methods: ReadonlyArray<{
		key: string;
		method: string;
		paymentAccountId?: string | null;
	}>,
	requestedProvider: string | null | undefined,
	paymentAccountId?: string | null,
) {
	if (!requestedProvider) return null;
	const method =
		requestedProvider === 'pay_at_counter' ? 'cash' : requestedProvider;
	if (paymentAccountId) {
		const exact = methods.find(
			(candidate) =>
				candidate.method === method &&
				candidate.paymentAccountId === paymentAccountId,
		);
		if (exact) return exact.key;
	}
	return methods.find((candidate) => candidate.method === method)?.key ?? null;
}

export function resolvedPaymentAllocations(
	orderTotal: number,
	allocations: Array<{
		method: ImmediatePaymentMethod;
		amount: number;
		paymentAccountId?: string | null;
	}>,
) {
	if (!allocations.length) throw new Error('Add at least one payment method');
	const methods = new Set(
		allocations.map(
			(allocation) =>
				`${allocation.method}:${allocation.paymentAccountId ?? 'none'}`,
		),
	);
	if (methods.size !== allocations.length)
		throw new Error('Each payment account can only be added once');
	const resolved = allocations.map((allocation) => ({
		...allocation,
		paymentAccountId: allocation.paymentAccountId ?? null,
		amount: toMinorUnits(allocation.amount),
	}));
	const allocated = resolved.reduce(
		(total, allocation) => total + allocation.amount,
		0,
	);
	if (allocated !== orderTotal)
		throw new Error(
			allocated < orderTotal
				? `Payment is short by $${((orderTotal - allocated) / 100).toFixed(2)}`
				: `Payment exceeds the total by $${((allocated - orderTotal) / 100).toFixed(2)}`,
		);
	return resolved.filter(
		(allocation) => allocation.amount > 0 || orderTotal === 0,
	);
}

export function inventoryValues(
	trackInventory: boolean,
	stock: number,
	isOutOfStock = false,
) {
	return {
		stock: trackInventory ? Math.max(0, Math.trunc(stock)) : 0,
		isOutOfStock: trackInventory && isOutOfStock,
	};
}

export function storedDiscountValue(
	type: 'percentage' | 'fixed',
	value: number,
): number {
	if (!Number.isFinite(value) || value <= 0)
		throw new Error('Discount value must be positive');
	if (type === 'percentage' && value > 100)
		throw new Error('Percentage discounts cannot exceed 100');
	return type === 'percentage' ? Math.round(value) : toMinorUnits(value);
}

export function posOrderTotals(
	lines: Array<{ quantity: number; unitPrice: number }>,
	discount?: { type: 'percentage' | 'fixed'; value: number } | null,
) {
	const subtotal = lines.reduce(
		(total, line) =>
			total + Math.max(0, Math.trunc(line.quantity)) * line.unitPrice,
		0,
	);
	const discountAmount = discount
		? discount.type === 'percentage'
			? Math.round((subtotal * Math.min(100, discount.value)) / 100)
			: Math.min(subtotal, discount.value)
		: 0;
	return {
		subtotal,
		discountAmount,
		total: Math.max(0, subtotal - discountAmount),
	};
}

export function registerCashSummary(
	openingFloat: number,
	cashPayments: number,
	actualCash: number,
) {
	const expectedCash = openingFloat + cashPayments;
	return {
		expectedCash,
		variance: actualCash - expectedCash,
	};
}

export type RegisterPaymentMethod = string;
export type RegisterMovement = {
	method: RegisterPaymentMethod;
	reconciliationKey?: string;
	label?: string;
	paymentConfigurationId?: string | null;
	paymentAccountId?: string | null;
	paymentAccountSnapshot?: PaymentAccountSnapshot | null;
	kind: 'payment' | 'refund';
	amount: number;
};

export function registerReconciliation(
	openingFloat: number,
	movements: RegisterMovement[],
	actual: Record<RegisterPaymentMethod, number>,
	configured: Array<{
		method: string;
		reconciliationKey: string;
		label: string;
		paymentConfigurationId?: string | null;
		paymentAccountId?: string | null;
		paymentAccountSnapshot?: PaymentAccountSnapshot | null;
	}> = [],
) {
	const entries = new Map<
		string,
		{
			method: string;
			reconciliationKey: string;
			label: string;
			paymentConfigurationId: string | null;
			paymentAccountId: string | null;
			paymentAccountSnapshot: PaymentAccountSnapshot | null;
		}
	>();
	entries.set('cash', {
		method: 'cash',
		reconciliationKey: 'cash',
		label: 'Cash',
		paymentConfigurationId: null,
		paymentAccountId: null,
		paymentAccountSnapshot: null,
	});
	for (const entry of configured)
		entries.set(entry.reconciliationKey, {
			...entry,
			paymentConfigurationId: entry.paymentConfigurationId ?? null,
			paymentAccountId: entry.paymentAccountId ?? null,
			paymentAccountSnapshot: entry.paymentAccountSnapshot ?? null,
		});
	for (const movement of movements) {
		const reconciliationKey = movement.reconciliationKey ?? movement.method;
		if (!entries.has(reconciliationKey))
			entries.set(reconciliationKey, {
				method: movement.method,
				reconciliationKey,
				label: movement.label ?? movement.method,
				paymentConfigurationId: movement.paymentConfigurationId ?? null,
				paymentAccountId: movement.paymentAccountId ?? null,
				paymentAccountSnapshot: movement.paymentAccountSnapshot ?? null,
			});
	}
	const methods = [...entries.values()].map((entry) => {
		const incoming = movements
			.filter(
				(movement) =>
					(movement.reconciliationKey ?? movement.method) ===
						entry.reconciliationKey && movement.kind === 'payment',
			)
			.reduce((total, movement) => total + movement.amount, 0);
		const outgoing = movements
			.filter(
				(movement) =>
					(movement.reconciliationKey ?? movement.method) ===
						entry.reconciliationKey && movement.kind === 'refund',
			)
			.reduce((total, movement) => total + movement.amount, 0);
		const expected =
			(entry.reconciliationKey === 'cash' ? openingFloat : 0) +
			incoming -
			outgoing;
		return {
			...entry,
			incoming,
			outgoing,
			expected,
			actual: actual[entry.reconciliationKey] ?? 0,
			variance: (actual[entry.reconciliationKey] ?? 0) - expected,
		};
	});
	const expectedTotal = methods.reduce(
		(total, method) => total + method.expected,
		0,
	);
	const actualTotal = methods.reduce(
		(total, method) => total + method.actual,
		0,
	);
	return {
		openingFloat,
		methods,
		expectedTotal,
		actualTotal,
		totalVariance: actualTotal - expectedTotal,
	};
}

export function orderDisplayName(orderNumber: number, alias?: string | null) {
	return alias?.trim() || `#${String(orderNumber).padStart(3, '0')}`;
}

export function orderReference(orderRef: string | null, id: string) {
	return orderRef?.trim() || `O-${id.slice(-8).toUpperCase()}`;
}

export function orderQueueReference(orderRef: string | null, id: string) {
	return orderReference(orderRef, id).replace(/^\d+-/, '');
	/* const terminalReference = /^\d{6}-(.+)-(\d{3,})$/.exec(reference);
	return terminalReference
		? `${terminalReference[1]}-${terminalReference[2]}`
		: reference; */
}

export function datedOrderReference(orderDate: string, orderNumber: number) {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(orderDate);
	if (!match || !Number.isInteger(orderNumber))
		throw new Error('Unable to create order reference');
	const [, year, month, day] = match;
	return `${year.slice(-2)}${month}${day}-${String(orderNumber).padStart(4, '0')}`;
}

export function datedTerminalOrderReference(
	orderDate: string,
	terminalCode: string,
	orderNumber: number,
) {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(orderDate);
	const code = terminalCode.trim().toUpperCase();
	if (!match || !code || !Number.isInteger(orderNumber))
		throw new Error('Unable to create terminal order reference');
	const [, year, month, day] = match;
	return `${year.slice(-2)}${month}${day}-${code}-${String(orderNumber).padStart(3, '0')}`;
}

export function partialRefundState(
	total: number,
	alreadyRefunded: number,
	refundAmount: number,
) {
	if (!Number.isInteger(refundAmount) || refundAmount <= 0)
		throw new Error('Refund amount must be positive');
	const remaining = Math.max(0, total - alreadyRefunded);
	if (refundAmount > remaining)
		throw new Error('Refund amount exceeds the refundable balance');
	const refundedAmount = alreadyRefunded + refundAmount;
	return {
		refundedAmount,
		remaining: total - refundedAmount,
		paymentStatus:
			refundedAmount === total
				? ('refunded' as const)
				: ('partially_refunded' as const),
	};
}

export function refundCreditCustomerId(
	orderCustomerId: string | null,
	selectedCustomerId?: string,
) {
	const selected = selectedCustomerId?.trim() || null;
	if (orderCustomerId && selected && selected !== orderCustomerId)
		throw new Error('Refund credit must go to the customer on the order');
	const customerId = orderCustomerId ?? selected;
	if (!customerId)
		throw new Error('Select a customer to receive the refund credit');
	return customerId;
}

export function itemRefundAllocation(
	orderTotal: number,
	lines: Array<{
		id: string;
		quantity: number;
		lineTotal: number;
		refundedQuantity: number;
		refundedAmount: number;
		requestedQuantity: number;
	}>,
	alreadyRefundedAmount = lines.reduce(
		(total, line) => total + line.refundedAmount,
		0,
	),
) {
	if (!Number.isInteger(orderTotal) || orderTotal < 0)
		throw new Error('Order total must be a non-negative integer');
	const orderedLines = [...lines].sort((left, right) =>
		left.id.localeCompare(right.id),
	);
	const ids = new Set<string>();
	for (const line of orderedLines) {
		if (ids.has(line.id)) throw new Error('Refund lines must be unique');
		ids.add(line.id);
		if (
			!Number.isInteger(line.quantity) ||
			line.quantity < 0 ||
			!Number.isInteger(line.lineTotal) ||
			line.lineTotal < 0 ||
			!Number.isInteger(line.refundedQuantity) ||
			line.refundedQuantity < 0 ||
			!Number.isInteger(line.refundedAmount) ||
			line.refundedAmount < 0 ||
			!Number.isInteger(line.requestedQuantity) ||
			line.requestedQuantity < 0
		)
			throw new Error('Invalid item refund quantity');
		const remainingQuantity = Math.max(
			0,
			line.quantity - Math.min(line.quantity, line.refundedQuantity),
		);
		if (line.requestedQuantity > remainingQuantity)
			throw new Error('Refund quantity exceeds the remaining item quantity');
	}
	const lineRefundedTotal = orderedLines.reduce(
		(total, line) => total + line.refundedAmount,
		0,
	);
	if (
		!Number.isInteger(alreadyRefundedAmount) ||
		alreadyRefundedAmount < lineRefundedTotal ||
		alreadyRefundedAmount > orderTotal
	)
		throw new Error('Invalid refunded order amount');
	const grossTotal = orderedLines.reduce(
		(total, line) => total + line.lineTotal,
		0,
	);
	let grossRemaining = grossTotal;
	let netRemaining = orderTotal;
	const lineValues = orderedLines.map((line, index) => {
		const lineNetTotal =
			index === orderedLines.length - 1
				? netRemaining
				: grossRemaining > 0
					? Math.round((netRemaining * line.lineTotal) / grossRemaining)
					: 0;
		grossRemaining -= line.lineTotal;
		netRemaining -= lineNetTotal;
		const remainingQuantity = Math.max(
			0,
			line.quantity - Math.min(line.quantity, line.refundedQuantity),
		);
		const remainingAmount = Math.max(0, lineNetTotal - line.refundedAmount);
		return { line, remainingQuantity, remainingAmount };
	});
	let unallocatedRefund = alreadyRefundedAmount - lineRefundedTotal;
	let refundablePool = lineValues.reduce(
		(total, line) => total + line.remainingAmount,
		0,
	);
	const allocations = lineValues.map(
		({ line, remainingQuantity, remainingAmount }, index) => {
			const unallocatedShare =
				index === lineValues.length - 1
					? Math.min(remainingAmount, unallocatedRefund)
					: refundablePool > 0
						? Math.min(
								remainingAmount,
								Math.round(
									(unallocatedRefund * remainingAmount) / refundablePool,
								),
							)
						: 0;
			unallocatedRefund -= unallocatedShare;
			refundablePool -= remainingAmount;
			const refundableAmount = remainingAmount - unallocatedShare;
			const amount =
				line.requestedQuantity === 0
					? 0
					: line.requestedQuantity === remainingQuantity
						? refundableAmount
						: Math.round(
								(refundableAmount * line.requestedQuantity) / remainingQuantity,
							);
			return {
				lineId: line.id,
				quantity: line.requestedQuantity,
				amount,
				refundableQuantity: remainingQuantity,
				refundableAmount,
			};
		},
	);
	if (unallocatedRefund > 0)
		throw new Error('Refund history exceeds the refundable item value');
	return {
		amount: allocations.reduce((total, line) => total + line.amount, 0),
		items: allocations.filter((line) => line.quantity > 0),
		lines: allocations,
	};
}

export function loyaltyAward({
	currentPoints,
	pointsPerOrder,
	redemptionEnabled,
	redemptionThreshold,
	rewardCredit,
}: {
	currentPoints: number;
	pointsPerOrder: number;
	redemptionEnabled: boolean;
	redemptionThreshold: number;
	rewardCredit: number;
}) {
	const earnedPoints = Math.max(0, Math.trunc(pointsPerOrder));
	const totalPoints = Math.max(0, currentPoints) + earnedPoints;
	const safeThreshold = Math.max(1, Math.trunc(redemptionThreshold));
	const redemptionsEarned = redemptionEnabled
		? Math.floor(totalPoints / safeThreshold)
		: 0;
	return {
		earnedPoints,
		redemptionsEarned,
		pointsBalance: redemptionEnabled
			? totalPoints % safeThreshold
			: totalPoints,
		rewardCreditAwarded:
			redemptionsEarned * Math.max(0, Math.trunc(rewardCredit)),
	};
}

export function isOrderFulfilled(
	paymentStatus: string,
	kitchenStatus: string | null,
) {
	return (
		['paid', 'partially_refunded', 'refunded'].includes(paymentStatus) &&
		kitchenStatus === 'done'
	);
}

export function isCustomerOrderComplete({
	orderStatus,
	paymentStatus,
	kitchenStatus,
}: {
	orderStatus: string;
	paymentStatus: string;
	kitchenStatus: string | null;
}) {
	return (
		orderStatus === 'served' &&
		paymentStatus === 'paid' &&
		kitchenStatus === 'done'
	);
}

export function orderOperationalLockReason(
	orderStatus: string,
	paymentStatus: string,
) {
	if (orderStatus === 'served')
		return 'Served orders are final and cannot be changed';
	if (orderStatus === 'cancelled') return 'Cancelled orders cannot be changed';
	if (paymentStatus === 'refunded')
		return 'Fully refunded orders cannot be changed';
	return null;
}

export function isOrderLocked(orderStatus: string, paymentStatus: string) {
	return orderOperationalLockReason(orderStatus, paymentStatus) !== null;
}

export function customerOrderCancellationAvailability({
	orderStatus,
	paymentStatus,
	kitchenStatus,
}: {
	orderStatus: string;
	paymentStatus: string;
	kitchenStatus: string | null;
}) {
	if (orderStatus === 'cancelled')
		return { allowed: false, reason: 'This order is already cancelled' };
	if (!['unpaid', 'awaiting_payment'].includes(paymentStatus))
		return {
			allowed: false,
			reason: 'Paid orders must be reviewed by the restaurant',
		};
	if (orderStatus !== 'held' && orderStatus !== 'open')
		return {
			allowed: false,
			reason: 'This order can no longer be cancelled',
		};
	if (kitchenStatus === 'cooking' || kitchenStatus === 'done')
		return {
			allowed: false,
			reason: 'The kitchen has already started preparing this order',
		};
	return { allowed: true, reason: null };
}

export type OrderWorkflowAction =
	| 'send_to_kitchen'
	| 'start_cooking'
	| 'return_to_queue'
	| 'finish_cooking'
	| 'recall_to_cooking'
	| 'mark_served';

export function nextCashierKitchenState({
	orderStatus,
	paymentStatus,
	kitchenStatus,
	nextKitchenStatus,
}: {
	orderStatus: string;
	paymentStatus: string;
	kitchenStatus: string | null;
	nextKitchenStatus: 'to_cook' | 'cooking' | 'done';
}) {
	const lockReason = orderOperationalLockReason(orderStatus, paymentStatus);
	if (lockReason) throw new Error(lockReason);
	const allowed =
		(kitchenStatus === 'to_cook' && nextKitchenStatus === 'cooking') ||
		(kitchenStatus === 'cooking' && nextKitchenStatus === 'to_cook') ||
		(kitchenStatus === 'cooking' && nextKitchenStatus === 'done') ||
		(kitchenStatus === 'done' && nextKitchenStatus === 'cooking');
	if (!allowed) throw new Error('This order cannot move to that kitchen stage');
	return {
		status: isOrderFulfilled(paymentStatus, nextKitchenStatus)
			? ('completed' as const)
			: ('open' as const),
		kitchenStatus: nextKitchenStatus,
	};
}

export function nextOrderWorkflowState({
	action,
	orderStatus,
	paymentStatus,
	kitchenStatus,
}: {
	action: OrderWorkflowAction;
	orderStatus: string;
	paymentStatus: string;
	kitchenStatus: string | null;
}) {
	const lockReason = orderOperationalLockReason(orderStatus, paymentStatus);
	if (lockReason) throw new Error(lockReason);

	const expectedKitchenStatus = {
		send_to_kitchen: null,
		start_cooking: 'to_cook',
		return_to_queue: 'cooking',
		finish_cooking: 'cooking',
		recall_to_cooking: 'done',
		mark_served: 'done',
	} as const;
	if (kitchenStatus !== expectedKitchenStatus[action])
		throw new Error('This order has already moved to another stage');
	if (
		action === 'mark_served' &&
		(orderStatus !== 'completed' ||
			!['paid', 'partially_refunded', 'refunded'].includes(paymentStatus))
	)
		throw new Error(
			'An order must be settled and ready before it can be served',
		);

	const nextKitchenStatus =
		action === 'send_to_kitchen'
			? ('to_cook' as const)
			: action === 'return_to_queue'
				? ('to_cook' as const)
				: action === 'start_cooking' || action === 'recall_to_cooking'
					? ('cooking' as const)
					: ('done' as const);
	return {
		status:
			action === 'mark_served'
				? ('served' as const)
				: isOrderFulfilled(paymentStatus, nextKitchenStatus)
					? ('completed' as const)
					: ('open' as const),
		kitchenStatus: nextKitchenStatus,
	};
}

export function orderDateUtc(date: Date) {
	return date.toISOString().slice(0, 10);
}

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

function parsedIsoDate(value: string) {
	if (!isoDatePattern.test(value)) return null;
	const date = new Date(`${value}T00:00:00.000Z`);
	return Number.isNaN(date.getTime()) ||
		date.toISOString().slice(0, 10) !== value
		? null
		: date;
}

function formattedIsoDate(value: Date) {
	return value.toISOString().slice(0, 10);
}

export function resolvedIsoDateRange(
	from: string,
	to: string,
	maximumDays = 731,
) {
	const start = parsedIsoDate(from);
	const end = parsedIsoDate(to);
	if (!start || !end) throw new Error('Use valid dates in YYYY-MM-DD format');
	if (start > end) throw new Error('Start date must be before the end date');
	const dayCount =
		Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
	if (dayCount > maximumDays)
		throw new Error(`Date range cannot exceed ${maximumDays} days`);
	const dates = Array.from({ length: dayCount }, (_, index) =>
		formattedIsoDate(new Date(start.getTime() + index * 86_400_000)),
	);
	const previousTo = new Date(start.getTime() - 86_400_000);
	const previousFrom = new Date(
		previousTo.getTime() - (dayCount - 1) * 86_400_000,
	);
	return {
		from,
		to,
		dates,
		dayCount,
		previousFrom: formattedIsoDate(previousFrom),
		previousTo: formattedIsoDate(previousTo),
	};
}

export type VariantPrice = {
	costPrice?: number | null;
	salePrice: number | null;
	isAddonPrice: boolean;
};

export function configuredItemPricing(
	baseCostPrice: number,
	baseSalePrice: number,
	selectedVariants: VariantPrice[],
): { costPrice: number; salePrice: number } {
	let costPrice = baseCostPrice;
	let salePrice = baseSalePrice;
	let addonCost = 0;
	let addonSale = 0;

	for (const variant of selectedVariants) {
		if (variant.isAddonPrice) {
			addonCost += variant.costPrice ?? 0;
			addonSale += variant.salePrice ?? 0;
			continue;
		}
		if (variant.costPrice !== null && variant.costPrice !== undefined)
			costPrice = variant.costPrice;
		if (variant.salePrice !== null) salePrice = variant.salePrice;
	}

	return {
		costPrice: costPrice + addonCost,
		salePrice: salePrice + addonSale,
	};
}

export function configuredItemPrice(
	basePrice: number,
	selectedVariants: VariantPrice[],
): number {
	return configuredItemPricing(0, basePrice, selectedVariants).salePrice;
}

export type VariantDisplayType = 'pills' | 'select' | 'radio' | 'checkboxes';

export function updateVariantSelection(
	current: Record<string, string[]>,
	groupId: string,
	variantId: string,
	displayType: VariantDisplayType,
): Record<string, string[]> {
	const selected = current[groupId] ?? [];
	if (displayType !== 'checkboxes')
		return { ...current, [groupId]: [variantId] };
	return {
		...current,
		[groupId]: selected.includes(variantId)
			? selected.filter((id) => id !== variantId)
			: [...selected, variantId],
	};
}

export const apiResources = [
	'items',
	'categories',
	'discounts',
	'customers',
	'restaurant',
	'branches',
] as const;
export type ApiResource = (typeof apiResources)[number];
export type ApiAccess = 'none' | 'read' | 'read_write';

export function apiPermissions(
	access: Record<ApiResource, ApiAccess>,
): Record<string, string[]> {
	return Object.fromEntries(
		apiResources
			.filter((resource) => access[resource] !== 'none')
			.map((resource) => [
				resource,
				access[resource] === 'read_write' ? ['read', 'write'] : ['read'],
			]),
	);
}
