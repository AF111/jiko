import assert from 'node:assert/strict';
import test from 'node:test';
import {
	compactPosOfflineWorkflowOperations,
	isReplicatedPosOrderCreationTimeConflict,
	isValidPosOfflineOrderTimestamps,
	isValidTerminalOrderIdentity,
	nextPosOfflineOrderMutationTime,
	posOfflineOrderPayloadSchema,
	posOfflineWorkflowPlan,
	posReplicationBackendErrorMessages,
	posReplicationErrorMessage,
	shouldSettleReplicatedPosOrder,
	terminalOrderReference,
	terminalOrderSequence,
} from './pos-offline.ts';

const orderPayload = {
	branchId: 'branch-1',
	action: 'send',
	type: 'takeaway',
	lines: [{ itemId: 'item-1', quantity: 1 }],
};

test('terminal POS references use YYMMDD, the assigned code, and a padded sequence', () => {
	assert.equal(
		terminalOrderReference('2026-08-02', 't01', 7),
		'260802-T01-007',
	);
	assert.equal(terminalOrderSequence('260802-T01-007', '2026-08-02', 'T01'), 7);
});

test('terminal POS references reject mismatched dates, terminal codes, and sequences', () => {
	assert.equal(
		isValidTerminalOrderIdentity({
			orderRef: '260802-T01-007',
			orderDate: '2026-08-02',
			terminalCode: 'T01',
			sequence: 7,
		}),
		true,
	);
	assert.equal(
		isValidTerminalOrderIdentity({
			orderRef: '260802-T02-007',
			orderDate: '2026-08-02',
			terminalCode: 'T01',
			sequence: 7,
		}),
		false,
	);
	assert.equal(
		terminalOrderSequence('260803-T01-007', '2026-08-02', 'T01'),
		null,
	);
});

test('offline order payloads preserve ordered kitchen and served operations', () => {
	const payload = posOfflineOrderPayloadSchema.parse({
		...orderPayload,
		workflowOperations: [
			{ type: 'kitchen', kitchenStatus: 'cooking' },
			{ type: 'kitchen', kitchenStatus: 'done' },
			{ type: 'serve' },
		],
	});
	assert.deepEqual(payload.workflowOperations, [
		{ type: 'kitchen', kitchenStatus: 'cooking' },
		{ type: 'kitchen', kitchenStatus: 'done' },
		{ type: 'serve' },
	]);
});

test('offline workflow retries resume after the latest already-applied operation', () => {
	const baseState = {
		status: 'open',
		paymentStatus: 'paid',
		kitchenStatus: 'to_cook',
	};
	const operations = [
		{ type: 'kitchen', kitchenStatus: 'cooking' },
		{ type: 'kitchen', kitchenStatus: 'to_cook' },
		{ type: 'kitchen', kitchenStatus: 'cooking' },
	];
	const completedRetry = posOfflineWorkflowPlan({
		baseState,
		currentState: { ...baseState, kitchenStatus: 'cooking' },
		operations,
	});
	assert.deepEqual(completedRetry?.remainingOperations, []);
	assert.deepEqual(completedRetry?.finalState, {
		...baseState,
		kitchenStatus: 'cooking',
	});
	const advancedMasterRetry = posOfflineWorkflowPlan({
		baseState: { ...baseState, kitchenStatus: 'cooking' },
		currentState: { ...baseState, kitchenStatus: 'cooking' },
		operations,
	});
	assert.deepEqual(advancedMasterRetry?.remainingOperations, []);
	assert.deepEqual(advancedMasterRetry?.finalState, {
		...baseState,
		kitchenStatus: 'cooking',
	});

	const resumedRetry = posOfflineWorkflowPlan({
		baseState,
		currentState: baseState,
		operations,
	});
	assert.deepEqual(resumedRetry?.remainingOperations, [operations[2]]);
});

test('offline workflow retries safely resume through done and served states', () => {
	const operations = [
		{ type: 'kitchen', kitchenStatus: 'cooking' },
		{ type: 'kitchen', kitchenStatus: 'done' },
		{ type: 'serve' },
	];
	const plan = posOfflineWorkflowPlan({
		baseState: {
			status: 'open',
			paymentStatus: 'paid',
			kitchenStatus: 'to_cook',
		},
		currentState: {
			status: 'open',
			paymentStatus: 'paid',
			kitchenStatus: 'cooking',
		},
		operations,
	});
	assert.deepEqual(plan?.remainingOperations, operations.slice(1));
	assert.deepEqual(plan?.finalState, {
		status: 'served',
		paymentStatus: 'paid',
		kitchenStatus: 'done',
	});
	assert.equal(
		posOfflineWorkflowPlan({
			baseState: {
				status: 'open',
				paymentStatus: 'paid',
				kitchenStatus: 'to_cook',
			},
			currentState: {
				status: 'cancelled',
				paymentStatus: 'unpaid',
				kitchenStatus: null,
			},
			operations,
		}),
		null,
	);
});

test('offline workflow cycles are compacted before replication', () => {
	const cooking = { type: 'kitchen', kitchenStatus: 'cooking' };
	const operations = compactPosOfflineWorkflowOperations(
		compactPosOfflineWorkflowOperations(
			compactPosOfflineWorkflowOperations([], cooking),
			{ type: 'kitchen', kitchenStatus: 'to_cook' },
		),
		cooking,
	);
	assert.deepEqual(operations, [cooking]);
});

test('offline order timestamps enforce internal consistency without ULID clock coupling', () => {
	const createdAt = Date.UTC(2030, 7, 2, 12);
	assert.equal(
		isValidPosOfflineOrderTimestamps({
			createdAt,
			updatedAt: createdAt,
		}),
		true,
	);
	assert.equal(
		isValidPosOfflineOrderTimestamps({
			createdAt,
			updatedAt: createdAt - 1,
		}),
		false,
	);
	assert.equal(
		nextPosOfflineOrderMutationTime({
			createdAt,
			updatedAt: createdAt + 5,
			now: createdAt - 60_000,
		}),
		createdAt + 6,
	);
});

test('legacy create retries accept server timestamp normalization without weakening established replicas', () => {
	const documentCreatedAt = Date.UTC(2026, 7, 2, 12);
	const existingCreatedAt = documentCreatedAt + 90_000;
	assert.equal(
		isReplicatedPosOrderCreationTimeConflict({
			documentCreatedAt,
			existingCreatedAt,
			hasAssumedMaster: false,
		}),
		false,
	);
	assert.equal(
		isReplicatedPosOrderCreationTimeConflict({
			documentCreatedAt,
			existingCreatedAt,
			hasAssumedMaster: true,
		}),
		true,
	);
});

test('replication only settles open orders that still need payment', () => {
	assert.equal(
		shouldSettleReplicatedPosOrder({
			status: 'open',
			paymentStatus: 'awaiting_payment',
			action: 'pay',
		}),
		true,
	);
	assert.equal(
		shouldSettleReplicatedPosOrder({
			status: 'open',
			paymentStatus: 'paid',
			action: 'pay',
		}),
		false,
	);
});

test('replication errors shown to cashiers do not expose RxDB push payloads', () => {
	assert.equal(
		posReplicationErrorMessage(
			new Error('RxDB Error-Code: RC_PUSH. Parameters: private order data'),
		),
		'Unable to upload queued POS changes. Try syncing again.',
	);
});

test('replication errors prefer the backend validation message', () => {
	const cause = new Error(
		'RxDB Error-Code: RC_PUSH. Parameters: private customer data',
	);
	cause.code = 'RC_PUSH';
	cause.parameters = {
		errors: [
			{
				code: 'BAD_REQUEST',
				message: 'Enter a valid phone number',
			},
		],
		pushRows: [{ phone: 'private phone number' }],
	};
	assert.deepEqual(posReplicationBackendErrorMessages(cause), [
		'Enter a valid phone number',
	]);
	assert.equal(posReplicationErrorMessage(cause), 'Enter a valid phone number');
});

test('replication errors keep the generic fallback for unsafe backend details', () => {
	const cause = new Error('RxDB Error-Code: RC_PUSH');
	cause.parameters = {
		errors: [{ message: 'x'.repeat(201) }],
		pushRows: [{ phone: 'private phone number' }],
	};
	assert.equal(
		posReplicationErrorMessage(cause),
		'Unable to upload queued POS changes. Try syncing again.',
	);
});
