import { z } from 'zod';
import {
	nextCashierKitchenState,
	nextOrderWorkflowState,
} from './business-rules.ts';

export const POS_REGISTRATION_CACHE_KEY = 'jiko-pos-terminal-registration-v1';

export const posOfflineWorkflowOperationSchema = z.discriminatedUnion('type', [
	z.object({
		type: z.literal('kitchen'),
		kitchenStatus: z.enum(['to_cook', 'cooking', 'done']),
	}),
	z.object({ type: z.literal('serve') }),
]);

export type PosOfflineWorkflowOperation = z.infer<
	typeof posOfflineWorkflowOperationSchema
>;

export type PosOfflineWorkflowState = {
	status: string;
	paymentStatus: string;
	kitchenStatus: 'to_cook' | 'cooking' | 'done' | null;
};

const posOfflineWorkflowStateSchema = z.object({
	status: z.string(),
	paymentStatus: z.string(),
	kitchenStatus: z.enum(['to_cook', 'cooking', 'done']).nullable(),
});

export const posOfflinePaymentSchema = z.object({
	method: z
		.string()
		.trim()
		.min(1)
		.max(50)
		.regex(/^[a-z][a-z0-9_]*$/),
	paymentAccountId: z.string().min(1).nullable().default(null),
	amount: z.number().min(0).max(10_000_000),
});

export const posOfflineOrderPayloadSchema = z.object({
	branchId: z.string().min(1),
	sessionId: z.string().min(1).optional(),
	action: z.enum(['hold', 'send', 'pay']),
	type: z.enum(['dine_in', 'takeaway', 'delivery']),
	alias: z.string().trim().max(40).default(''),
	customerId: z.string().min(1).nullable().default(null),
	floorId: z.string().min(1).nullable().default(null),
	tableId: z.string().min(1).nullable().default(null),
	notes: z.string().trim().max(500).default(''),
	kitchenNotes: z.string().trim().max(500).default(''),
	discountCode: z.string().trim().max(30).default(''),
	payments: z.array(posOfflinePaymentSchema).max(50).default([]),
	workflowOperations: z
		.array(posOfflineWorkflowOperationSchema)
		.max(50)
		.default([]),
	lines: z
		.array(
			z.object({
				itemId: z.string().min(1),
				quantity: z.number().int().min(1).max(99),
				variantIds: z.array(z.string()).max(30).default([]),
				priceOverride: z.number().min(0).max(100_000).nullable().default(null),
				notes: z.string().trim().max(300).default(''),
			}),
		)
		.min(1)
		.max(100),
});

export type PosOfflineOrderPayload = z.infer<
	typeof posOfflineOrderPayloadSchema
>;

export const posOrderReplicaDocumentSchema = z.object({
	id: z.string().min(1).max(64),
	branchId: z.string().min(1).max(64),
	terminalCode: z.string().trim().min(1).max(20),
	orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	sequence: z.number().int().min(1).max(999_999),
	orderRef: z.string().min(1).max(64),
	createdAt: z.number().int().nonnegative(),
	updatedAt: z.number().int().nonnegative(),
	serverUpdatedAt: z.number().int().nonnegative().nullable(),
	syncStatus: z.enum(['pending', 'synced']),
	payload: z.string().max(200_000),
	preview: z.string().max(500_000),
	_deleted: z.boolean().optional(),
});

export type PosOrderReplicaDocument = z.infer<
	typeof posOrderReplicaDocumentSchema
>;

export const posCustomerReplicaDocumentSchema = z.object({
	id: z.string().min(1).max(64),
	restaurantId: z.string().min(1).max(64),
	accountId: z.string().max(64).nullable(),
	createdByUserId: z.string().max(64).nullable(),
	name: z.string().trim().min(1).max(100),
	email: z.string().trim().email().or(z.literal('')),
	phone: z.string().trim().max(40),
	phoneKey: z.string().max(80).nullable(),
	emailKey: z.string().max(320).nullable(),
	notes: z.string().trim().max(500),
	orderCount: z.number().int().nonnegative(),
	totalSpentInCents: z.number().int().nonnegative(),
	creditBalance: z.number().int().nonnegative(),
	loyaltyPoints: z.number().int().nonnegative(),
	lifetimeLoyaltyPoints: z.number().int().nonnegative(),
	status: z.enum(['active', 'banned']),
	bannedAt: z.number().int().nonnegative().nullable(),
	bannedByUserId: z.string().max(64).nullable(),
	createdAt: z.number().int().nonnegative(),
	serverUpdatedAt: z.number().int().nonnegative().nullable(),
	hasOrders: z.boolean(),
	syncStatus: z.enum(['pending', 'synced']),
	_deleted: z.boolean().optional(),
});

export type PosCustomerReplicaDocument = z.infer<
	typeof posCustomerReplicaDocumentSchema
>;

export const posReplicationOrderRowSchema = z.object({
	assumedMasterState: posOrderReplicaDocumentSchema.optional(),
	newDocumentState: posOrderReplicaDocumentSchema,
});

export const posReplicationCustomerRowSchema = z.object({
	assumedMasterState: posCustomerReplicaDocumentSchema.optional(),
	newDocumentState: posCustomerReplicaDocumentSchema,
});

export type PosReplicationCheckpoint = {
	updatedAt: number;
	id: string;
};

export function terminalOrderReference(
	orderDate: string,
	terminalCode: string,
	sequence: number,
) {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(orderDate);
	const code = terminalCode.trim().toUpperCase();
	if (!match || !code || !Number.isInteger(sequence) || sequence < 1)
		throw new Error('Unable to create terminal order reference');
	const [, year, month, day] = match;
	return `${year.slice(-2)}${month}${day}-${code}-${String(sequence).padStart(3, '0')}`;
}

export function terminalOrderSequence(
	orderRef: string | null | undefined,
	orderDate: string,
	terminalCode: string,
) {
	if (!orderRef) return null;
	const prefix = terminalOrderReference(orderDate, terminalCode, 1).replace(
		/001$/,
		'',
	);
	if (!orderRef.startsWith(prefix)) return null;
	const value = orderRef.slice(prefix.length);
	if (!/^\d{3,6}$/.test(value)) return null;
	const sequence = Number(value);
	return Number.isSafeInteger(sequence) && sequence > 0 ? sequence : null;
}

export function isValidTerminalOrderIdentity(input: {
	orderRef: string;
	orderDate: string;
	terminalCode: string;
	sequence: number;
}) {
	return (
		terminalOrderSequence(
			input.orderRef,
			input.orderDate,
			input.terminalCode,
		) === input.sequence &&
		input.orderRef ===
			terminalOrderReference(
				input.orderDate,
				input.terminalCode,
				input.sequence,
			)
	);
}

export function isValidPosOfflineOrderTimestamps(input: {
	createdAt: number;
	updatedAt: number;
}) {
	if (
		!Number.isSafeInteger(input.createdAt) ||
		!Number.isSafeInteger(input.updatedAt) ||
		input.updatedAt < input.createdAt
	)
		return false;
	return true;
}

export function isReplicatedPosOrderCreationTimeConflict(input: {
	documentCreatedAt: number;
	existingCreatedAt?: number;
	hasAssumedMaster: boolean;
}) {
	return (
		input.hasAssumedMaster &&
		input.existingCreatedAt !== undefined &&
		input.documentCreatedAt !== input.existingCreatedAt
	);
}

export function nextPosOfflineOrderMutationTime(input: {
	createdAt: number;
	updatedAt: number;
	now?: number;
}) {
	return Math.max(
		input.now ?? Date.now(),
		input.createdAt,
		input.updatedAt + 1,
	);
}

export function shouldSettleReplicatedPosOrder(input: {
	status: string;
	paymentStatus: string;
	action: PosOfflineOrderPayload['action'];
}) {
	return (
		input.status === 'open' &&
		input.action === 'pay' &&
		(input.paymentStatus === 'unpaid' ||
			input.paymentStatus === 'awaiting_payment')
	);
}

function samePosOfflineWorkflowState(
	left: PosOfflineWorkflowState,
	right: PosOfflineWorkflowState,
) {
	return (
		left.status === right.status &&
		left.paymentStatus === right.paymentStatus &&
		left.kitchenStatus === right.kitchenStatus
	);
}

export function posOfflineWorkflowStateFromPreview(
	preview: string,
): PosOfflineWorkflowState | null {
	try {
		const parsed = posOfflineWorkflowStateSchema.safeParse(JSON.parse(preview));
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export function posOfflineWorkflowStateForOrder(input: {
	status: string;
	paymentStatus: string;
	kitchenStatus: 'to_cook' | 'cooking' | 'done' | null;
}): PosOfflineWorkflowState {
	return {
		status: input.status,
		paymentStatus: input.paymentStatus,
		kitchenStatus: input.kitchenStatus,
	};
}

/**
 * Finds the latest point in an offline workflow that the server has already
 * reached. Choosing the latest matching point makes retries idempotent even
 * when a request was committed but its response was lost.
 */
export function posOfflineWorkflowPlan(input: {
	baseState: PosOfflineWorkflowState;
	currentState: PosOfflineWorkflowState;
	operations: PosOfflineWorkflowOperation[];
}) {
	const states = [input.baseState];
	try {
		for (const operation of input.operations) {
			const current = states.at(-1);
			if (!current) return null;
			const next =
				operation.type === 'kitchen' &&
				current.kitchenStatus === operation.kitchenStatus
					? {
							status: current.status,
							kitchenStatus: current.kitchenStatus,
						}
					: operation.type === 'serve' && current.status === 'served'
						? {
								status: current.status,
								kitchenStatus: current.kitchenStatus,
							}
						: operation.type === 'kitchen'
							? nextCashierKitchenState({
									orderStatus: current.status,
									paymentStatus: current.paymentStatus,
									kitchenStatus: current.kitchenStatus,
									nextKitchenStatus: operation.kitchenStatus,
								})
							: nextOrderWorkflowState({
									action: 'mark_served',
									orderStatus: current.status,
									paymentStatus: current.paymentStatus,
									kitchenStatus: current.kitchenStatus,
								});
			states.push({
				status: next.status,
				paymentStatus: current.paymentStatus,
				kitchenStatus: next.kitchenStatus,
			});
		}
	} catch {
		return null;
	}

	let appliedOperations = -1;
	for (const [index, state] of states.entries()) {
		if (samePosOfflineWorkflowState(state, input.currentState))
			appliedOperations = index;
	}
	if (appliedOperations < 0) return null;
	return {
		finalState: states.at(-1) ?? input.baseState,
		remainingOperations: input.operations.slice(appliedOperations),
	};
}

export function isSamePosOfflineOrderBasePayload(
	left: PosOfflineOrderPayload,
	right: PosOfflineOrderPayload,
) {
	return (
		encodePosOfflineValue({ ...left, workflowOperations: [] }) ===
		encodePosOfflineValue({ ...right, workflowOperations: [] })
	);
}

export function compactPosOfflineWorkflowOperations(
	operations: PosOfflineWorkflowOperation[],
	next: PosOfflineWorkflowOperation,
) {
	if (next.type === 'serve')
		return operations.at(-1)?.type === 'serve'
			? operations
			: [...operations, next];
	let previousTarget = -1;
	for (let index = operations.length - 1; index >= 0; index -= 1) {
		const operation = operations[index];
		if (
			operation?.type === 'kitchen' &&
			operation.kitchenStatus === next.kitchenStatus
		) {
			previousTarget = index;
			break;
		}
	}
	return previousTarget >= 0
		? operations.slice(0, previousTarget + 1)
		: [...operations, next];
}

export function posReplicationErrorMessage(cause: unknown) {
	const message = cause instanceof Error ? cause.message.trim() : '';
	const backendMessage = posReplicationBackendErrorMessages(cause)[0];
	if (backendMessage) return backendMessage;
	if (message.includes('RC_PUSH'))
		return 'Unable to upload queued POS changes. Try syncing again.';
	if (message.includes('RC_PULL'))
		return 'Unable to download POS updates. Try syncing again.';
	return message && message.length <= 200 ? message : 'Unable to sync POS data';
}

function shortReplicationErrorMessage(value: unknown) {
	if (typeof value !== 'string') return null;
	const message = value.trim();
	if (
		!message ||
		message.length > 200 ||
		message.includes('RC_PUSH') ||
		message.includes('RC_PULL')
	)
		return null;
	return message;
}

export function posReplicationBackendErrorMessages(cause: unknown) {
	if (
		typeof cause !== 'object' ||
		cause === null ||
		!('parameters' in cause) ||
		typeof cause.parameters !== 'object' ||
		cause.parameters === null ||
		!('errors' in cause.parameters) ||
		!Array.isArray(cause.parameters.errors)
	)
		return [];

	const messages = cause.parameters.errors.flatMap((candidate: unknown) => {
		if (typeof candidate === 'string') {
			const message = shortReplicationErrorMessage(candidate);
			return message ? [message] : [];
		}
		if (typeof candidate !== 'object' || candidate === null) return [];
		const message =
			'message' in candidate
				? shortReplicationErrorMessage(candidate.message)
				: null;
		if (message) return [message];
		if (
			'error' in candidate &&
			typeof candidate.error === 'object' &&
			candidate.error !== null &&
			'message' in candidate.error
		) {
			const nestedMessage = shortReplicationErrorMessage(
				candidate.error.message,
			);
			return nestedMessage ? [nestedMessage] : [];
		}
		return [];
	});
	return [...new Set(messages)].slice(0, 3);
}

export function encodePosOfflineValue(value: unknown) {
	return JSON.stringify(value);
}

export function decodePosOfflineValue<T>(value: string): T {
	return JSON.parse(value, (_key, candidate: unknown) => {
		if (
			typeof candidate === 'string' &&
			/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(candidate)
		)
			return new Date(candidate);
		return candidate;
	}) as T;
}
