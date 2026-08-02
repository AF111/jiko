import '@tanstack/react-start/client-only';

import * as Sentry from '@sentry/tanstackstart-react';
import { createCollection } from '@tanstack/react-db';
import { rxdbCollectionOptions } from '@tanstack/rxdb-db-collection';
import { createRxDatabase } from 'rxdb/plugins/core';
import { replicateRxCollection } from 'rxdb/plugins/replication';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { ulid } from 'ulidx';
import { z } from 'zod';
import { customerIdentityKeys, orderDateUtc } from '#/lib/business-rules';
import {
	compactPosOfflineWorkflowOperations,
	decodePosOfflineValue,
	encodePosOfflineValue,
	nextPosOfflineOrderMutationTime,
	POS_REGISTRATION_CACHE_KEY,
	posCustomerReplicaDocumentSchema,
	posOfflineOrderPayloadSchema,
	posOrderReplicaDocumentSchema,
	posReplicationBackendErrorMessages,
	posReplicationErrorMessage,
	terminalOrderReference,
	type PosCustomerReplicaDocument,
	type PosOfflineOrderPayload,
	type PosOfflineWorkflowOperation,
	type PosOrderReplicaDocument,
} from '#/lib/pos-offline';
import { orpc } from '#/orpc/client';
import type { RxCollection, RxDatabase, RxJsonSchema } from 'rxdb/plugins/core';

type StoredOrderDocument = Omit<PosOrderReplicaDocument, '_deleted'>;
type StoredCustomerDocument = Omit<PosCustomerReplicaDocument, '_deleted'>;

type BootstrapDocument = {
	id: string;
	terminalId: string;
	businessId: string;
	branchId: string;
	updatedAt: number;
	payload: string;
};

type SyncMetadataDocument = {
	id: string;
	lastSyncAt: number;
	lastError: string;
	sequenceDate: string;
	latestSequence: number;
};

type PosOfflineCollections = {
	orders: RxCollection<StoredOrderDocument>;
	customers: RxCollection<StoredCustomerDocument>;
	bootstrap: RxCollection<BootstrapDocument>;
	metadata: RxCollection<SyncMetadataDocument>;
};

const storedOrderSchema = posOrderReplicaDocumentSchema.omit({
	_deleted: true,
});
const storedCustomerSchema = posCustomerReplicaDocumentSchema.omit({
	_deleted: true,
});
const bootstrapDocumentSchema = z.object({
	id: z.string(),
	terminalId: z.string(),
	businessId: z.string(),
	branchId: z.string(),
	updatedAt: z.number().int().nonnegative(),
	payload: z.string(),
});

const orderRxSchema = {
	title: 'POS order replicas',
	version: 0,
	type: 'object',
	primaryKey: 'id',
	properties: {
		id: { type: 'string', maxLength: 64 },
		branchId: { type: 'string', maxLength: 64 },
		terminalCode: { type: 'string', maxLength: 20 },
		orderDate: { type: 'string', maxLength: 10 },
		sequence: { type: 'integer', minimum: 1, maximum: 999999 },
		orderRef: { type: 'string', maxLength: 64 },
		createdAt: { type: 'integer', minimum: 0 },
		updatedAt: { type: 'integer', minimum: 0 },
		serverUpdatedAt: { type: ['integer', 'null'], minimum: 0 },
		syncStatus: { type: 'string', enum: ['pending', 'synced'] },
		payload: { type: 'string' },
		preview: { type: 'string' },
	},
	required: [
		'id',
		'branchId',
		'terminalCode',
		'orderDate',
		'sequence',
		'orderRef',
		'createdAt',
		'updatedAt',
		'serverUpdatedAt',
		'syncStatus',
		'payload',
		'preview',
	],
	indexes: ['branchId', 'orderDate', 'syncStatus'],
} as const satisfies RxJsonSchema<StoredOrderDocument>;

const customerRxSchema = {
	title: 'POS customer replicas',
	version: 0,
	type: 'object',
	primaryKey: 'id',
	properties: {
		id: { type: 'string', maxLength: 64 },
		restaurantId: { type: 'string', maxLength: 64 },
		accountId: { type: ['string', 'null'], maxLength: 64 },
		createdByUserId: { type: ['string', 'null'], maxLength: 64 },
		name: { type: 'string', maxLength: 100 },
		email: { type: 'string', maxLength: 320 },
		phone: { type: 'string', maxLength: 40 },
		phoneKey: { type: ['string', 'null'], maxLength: 80 },
		emailKey: { type: ['string', 'null'], maxLength: 320 },
		notes: { type: 'string', maxLength: 500 },
		orderCount: { type: 'integer', minimum: 0 },
		totalSpentInCents: { type: 'integer', minimum: 0 },
		creditBalance: { type: 'integer', minimum: 0 },
		loyaltyPoints: { type: 'integer', minimum: 0 },
		lifetimeLoyaltyPoints: { type: 'integer', minimum: 0 },
		status: { type: 'string', enum: ['active', 'banned'] },
		bannedAt: { type: ['integer', 'null'], minimum: 0 },
		bannedByUserId: { type: ['string', 'null'], maxLength: 64 },
		createdAt: { type: 'integer', minimum: 0 },
		serverUpdatedAt: { type: ['integer', 'null'], minimum: 0 },
		hasOrders: { type: 'boolean' },
		syncStatus: { type: 'string', enum: ['pending', 'synced'] },
	},
	required: [
		'id',
		'restaurantId',
		'accountId',
		'createdByUserId',
		'name',
		'email',
		'phone',
		'phoneKey',
		'emailKey',
		'notes',
		'orderCount',
		'totalSpentInCents',
		'creditBalance',
		'loyaltyPoints',
		'lifetimeLoyaltyPoints',
		'status',
		'bannedAt',
		'bannedByUserId',
		'createdAt',
		'serverUpdatedAt',
		'hasOrders',
		'syncStatus',
	],
	indexes: ['restaurantId', 'syncStatus'],
} as const satisfies RxJsonSchema<StoredCustomerDocument>;

const bootstrapRxSchema = {
	title: 'POS bootstrap cache',
	version: 0,
	type: 'object',
	primaryKey: 'id',
	properties: {
		id: { type: 'string', maxLength: 32 },
		terminalId: { type: 'string', maxLength: 64 },
		businessId: { type: 'string', maxLength: 64 },
		branchId: { type: 'string', maxLength: 64 },
		updatedAt: { type: 'integer', minimum: 0 },
		payload: { type: 'string' },
	},
	required: [
		'id',
		'terminalId',
		'businessId',
		'branchId',
		'updatedAt',
		'payload',
	],
} as const satisfies RxJsonSchema<BootstrapDocument>;

const metadataRxSchema = {
	title: 'POS sync metadata',
	version: 0,
	type: 'object',
	primaryKey: 'id',
	properties: {
		id: { type: 'string', maxLength: 32 },
		lastSyncAt: { type: 'integer', minimum: 0 },
		lastError: { type: 'string', maxLength: 500 },
		sequenceDate: { type: 'string', maxLength: 10 },
		latestSequence: { type: 'integer', minimum: 0, maximum: 999999 },
	},
	required: ['id', 'lastSyncAt', 'lastError', 'sequenceDate', 'latestSequence'],
} as const satisfies RxJsonSchema<SyncMetadataDocument>;

export type CachedPosRegistration = {
	registered: true;
	registrationId: string;
	terminal: {
		id: string;
		code: string;
		name: string;
		branchId: string;
		restaurantId: string;
	};
	branch: { id: string; name: string };
	business: { id: string; name: string; logoUrl: string | null };
};

export function cachedPosRegistration(): CachedPosRegistration | null {
	try {
		const value = localStorage.getItem(POS_REGISTRATION_CACHE_KEY);
		if (!value) return null;
		const parsed = JSON.parse(value) as CachedPosRegistration;
		return parsed.registered && parsed.terminal?.id && parsed.business?.id
			? parsed
			: null;
	} catch {
		return null;
	}
}

export function cachePosRegistration(value: CachedPosRegistration) {
	localStorage.setItem(POS_REGISTRATION_CACHE_KEY, JSON.stringify(value));
}

export function clearCachedPosRegistration() {
	localStorage.removeItem(POS_REGISTRATION_CACHE_KEY);
}

export type PosOfflineSyncState = {
	online: boolean;
	backendConnected: boolean | null;
	syncing: boolean;
	lastSyncAt: number | null;
	error: string;
	pendingOrders: number;
	pendingCustomers: number;
};

type CreateRepositoryInput = {
	terminal: CachedPosRegistration['terminal'];
	businessId: string;
	branchId: string;
	sequence: { orderDate: string; latest: number } | null;
};

type SaveLocalOrderInput = {
	existingId?: string;
	payload: PosOfflineOrderPayload;
	preview: (identity: {
		id: string;
		orderRef: string;
		orderDate: string;
		sequence: number;
		createdAt: number;
	}) => unknown;
};

export type PosOfflineRepository = Awaited<
	ReturnType<typeof createPosOfflineRepository>
>;

const repositories = new Map<string, Promise<PosOfflineRepository>>();

export function getPosOfflineRepository(input: CreateRepositoryInput) {
	const key = `${input.terminal.id}:${input.branchId}`;
	let repository = repositories.get(key);
	if (!repository) {
		repository = createPosOfflineRepository(input);
		repositories.set(key, repository);
	}
	return repository;
}

async function createPosOfflineRepository(input: CreateRepositoryInput) {
	const databaseName = `jiko_pos_${input.terminal.id.toLowerCase()}`.replace(
		/[^a-z0-9_]/g,
		'_',
	);
	const database = await createRxDatabase<PosOfflineCollections>({
		name: databaseName,
		storage: getRxStorageDexie(),
		multiInstance: true,
		eventReduce: true,
	});
	await database.addCollections({
		orders: { schema: orderRxSchema },
		customers: { schema: customerRxSchema },
		bootstrap: { schema: bootstrapRxSchema },
		metadata: { schema: metadataRxSchema },
	});

	const orders = createCollection(
		rxdbCollectionOptions({
			id: `pos-orders-${input.terminal.id}`,
			rxCollection: database.orders,
			schema: storedOrderSchema,
			startSync: true,
		}),
	);
	const customers = createCollection(
		rxdbCollectionOptions({
			id: `pos-customers-${input.terminal.id}`,
			rxCollection: database.customers,
			schema: storedCustomerSchema,
			startSync: true,
		}),
	);
	const bootstrap = createCollection(
		rxdbCollectionOptions({
			id: `pos-bootstrap-${input.terminal.id}`,
			rxCollection: database.bootstrap,
			schema: bootstrapDocumentSchema,
			startSync: true,
		}),
	);
	await Promise.all([
		orders.preload(),
		customers.preload(),
		bootstrap.preload(),
	]);

	let latestSequence = input.sequence;
	let lastSnapshot:
		| Awaited<ReturnType<typeof orpc.pos.replicationSnapshot.call>>
		| undefined;
	const fetchSnapshot = async () => {
		const snapshot = await orpc.pos.replicationSnapshot.call({
			branchId: input.branchId,
		});
		lastSnapshot = snapshot;
		latestSequence = snapshot.sequence;
		return snapshot;
	};
	let markCustomersReplicationReady: () => void = () => undefined;
	const customersReplicationReady = new Promise<void>((resolve) => {
		markCustomersReplicationReady = () => resolve();
	});
	let ensureCustomersReplicationInSync: () => Promise<void> = async () =>
		undefined;
	const ordersReplication = replicateRxCollection<
		StoredOrderDocument,
		{ updatedAt: number; id: string }
	>({
		replicationIdentifier: `jiko-pos-orders-v1-${input.terminal.id}`,
		collection: database.orders,
		live: true,
		waitForLeadership: false,
		retryTime: 5_000,
		pull: {
			batchSize: 1_000_000,
			handler: async () => {
				const snapshot = await fetchSnapshot();
				const remoteIds = new Set(snapshot.orders.map(({ id }) => id));
				const tombstones = (await database.orders.find().exec())
					.map((document) => document.toJSON())
					.filter(
						(document) =>
							document.syncStatus === 'synced' && !remoteIds.has(document.id),
					)
					.map((document) => ({ ...document, _deleted: true }));
				return {
					documents: [
						...snapshot.orders.map((document) => ({
							...document,
							_deleted: false,
						})),
						...tombstones,
					],
					checkpoint: { updatedAt: snapshot.serverTime, id: 'snapshot' },
				};
			},
		},
		push: {
			batchSize: 100,
			handler: async (rows) => {
				const dependsOnPendingCustomer = rows.some((row) => {
					const payload = posOfflineOrderPayloadSchema.parse(
						JSON.parse(row.newDocumentState.payload),
					);
					return (
						payload.customerId !== null &&
						customers.get(payload.customerId)?.syncStatus === 'pending'
					);
				});
				if (dependsOnPendingCustomer) {
					await customersReplicationReady;
					await ensureCustomersReplicationInSync();
				}
				const conflicts = await orpc.pos.pushReplicatedOrders.call({
					branchId: input.branchId,
					rows: rows.map((row) => ({
						newDocumentState: posOrderReplicaDocumentSchema.parse(
							row.newDocumentState,
						),
						assumedMasterState: row.assumedMasterState
							? posOrderReplicaDocumentSchema.parse(row.assumedMasterState)
							: undefined,
					})),
				});
				return conflicts.map((document) => ({ ...document, _deleted: false }));
			},
		},
	});
	const customersReplication = replicateRxCollection<
		StoredCustomerDocument,
		{ updatedAt: number; id: string }
	>({
		replicationIdentifier: `jiko-pos-customers-v1-${input.terminal.id}`,
		collection: database.customers,
		live: true,
		waitForLeadership: false,
		retryTime: 5_000,
		pull: {
			batchSize: 1_000_000,
			handler: async () => {
				const snapshot = lastSnapshot ?? (await fetchSnapshot());
				lastSnapshot = undefined;
				const remoteIds = new Set(snapshot.customers.map(({ id }) => id));
				const tombstones = (await database.customers.find().exec())
					.map((document) => document.toJSON())
					.filter(
						(document) =>
							document.syncStatus === 'synced' && !remoteIds.has(document.id),
					)
					.map((document) => ({ ...document, _deleted: true }));
				return {
					documents: [
						...snapshot.customers.map((document) => ({
							...document,
							_deleted: false,
						})),
						...tombstones,
					],
					checkpoint: { updatedAt: snapshot.serverTime, id: 'snapshot' },
				};
			},
		},
		push: {
			batchSize: 100,
			handler: async (rows) => {
				const conflicts = await orpc.pos.pushReplicatedCustomers.call({
					branchId: input.branchId,
					rows: rows.map((row) => ({
						newDocumentState: posCustomerReplicaDocumentSchema.parse(
							row.newDocumentState,
						),
						assumedMasterState: row.assumedMasterState
							? posCustomerReplicaDocumentSchema.parse(row.assumedMasterState)
							: undefined,
					})),
				});
				return conflicts.map((document) => ({ ...document, _deleted: false }));
			},
		},
	});
	ensureCustomersReplicationInSync = async () => {
		customersReplication.reSync();
		await customersReplication.awaitInSync();
	};
	markCustomersReplicationReady();

	const metadata = await database.metadata.findOne('sync').exec();
	if (
		metadata?.sequenceDate &&
		(!latestSequence ||
			metadata.sequenceDate > latestSequence.orderDate ||
			(metadata.sequenceDate === latestSequence.orderDate &&
				metadata.latestSequence > latestSequence.latest))
	)
		latestSequence = {
			orderDate: metadata.sequenceDate,
			latest: metadata.latestSequence,
		};
	let state: PosOfflineSyncState = {
		online: navigator.onLine,
		backendConnected: navigator.onLine ? null : false,
		syncing: false,
		lastSyncAt: metadata?.lastSyncAt || null,
		error: metadata?.lastError
			? posReplicationErrorMessage(new Error(metadata.lastError))
			: '',
		pendingOrders: 0,
		pendingCustomers: 0,
	};
	const listeners = new Set<(value: PosOfflineSyncState) => void>();
	const reportedReplicationErrors = new Set<string>();
	type ReplicatedCollection = 'orders' | 'customers';
	type ReplicationDirection = 'push' | 'pull' | 'unknown';
	let activeOrdersReplication = false;
	let activeCustomersReplication = false;
	let lastReplicationError: {
		collection: ReplicatedCollection | null;
		direction: ReplicationDirection;
	} | null = metadata?.lastError
		? { collection: null, direction: 'unknown' }
		: null;
	const emit = () => {
		state = {
			...state,
			pendingOrders: [...orders.values()].filter(
				(document) => document.syncStatus === 'pending',
			).length,
			pendingCustomers: [...customers.values()].filter(
				(document) => document.syncStatus === 'pending',
			).length,
		};
		for (const listener of listeners) listener(state);
	};
	const persistSyncMetadata = async () => {
		await database.metadata.upsert({
			id: 'sync',
			lastSyncAt: state.lastSyncAt ?? 0,
			lastError: state.error.slice(0, 500),
			sequenceDate: latestSequence?.orderDate ?? '',
			latestSequence: latestSequence?.latest ?? 0,
		});
	};
	const reportReplicationError = (
		collection: ReplicatedCollection,
		cause: unknown,
	) => {
		if (!navigator.onLine) return;
		const code =
			typeof cause === 'object' &&
			cause !== null &&
			'code' in cause &&
			typeof cause.code === 'string'
				? cause.code
				: 'unknown';
		const message = posReplicationErrorMessage(cause);
		const fingerprint = `${collection}:${code}:${message}`;
		if (reportedReplicationErrors.has(fingerprint)) return;
		reportedReplicationErrors.add(fingerprint);

		const error = new Error(message);
		error.name = 'PosOfflineReplicationError';
		Sentry.captureException(error, {
			fingerprint: ['pos-offline-rxdb-replication', collection, code],
			tags: {
				'pos.sync.collection': collection,
				'pos.sync.error_code': code,
				'pos.sync.terminal_code': input.terminal.code,
			},
			extra: {
				branchId: input.branchId,
				terminalId: input.terminal.id,
				pendingOrders: state.pendingOrders,
				pendingCustomers: state.pendingCustomers,
				innerErrors: posReplicationBackendErrorMessages(cause),
			},
		});
	};
	const replicationErrorDirection = (cause: unknown): ReplicationDirection => {
		const code =
			typeof cause === 'object' &&
			cause !== null &&
			'code' in cause &&
			typeof cause.code === 'string'
				? cause.code
				: '';
		if (code.includes('PUSH')) return 'push';
		if (code.includes('PULL')) return 'pull';
		return 'unknown';
	};
	const recordReplicationError = (
		collection: ReplicatedCollection,
		cause: unknown,
	) => {
		reportReplicationError(collection, cause);
		lastReplicationError = {
			collection,
			direction: replicationErrorDirection(cause),
		};
		state = {
			...state,
			backendConnected: false,
			error: posReplicationErrorMessage(cause),
		};
		void persistSyncMetadata();
		emit();
	};
	const acknowledgeReplication = (
		collection: ReplicatedCollection,
		direction: Exclude<ReplicationDirection, 'unknown'>,
	) => {
		const clearsLastError = Boolean(
			lastReplicationError &&
				(lastReplicationError.collection === null ||
					lastReplicationError.collection === collection) &&
				(lastReplicationError.direction === 'unknown' ||
					lastReplicationError.direction === direction),
		);
		if (!clearsLastError && state.backendConnected === true) return;
		if (clearsLastError) lastReplicationError = null;
		state = {
			...state,
			backendConnected: true,
			error: clearsLastError ? '' : state.error,
		};
		void persistSyncMetadata();
		emit();
	};
	const subscriptions = [
		orders.subscribeChanges(emit),
		customers.subscribeChanges(emit),
		ordersReplication.active$.subscribe((syncing) => {
			activeOrdersReplication = syncing;
			state = {
				...state,
				syncing: activeOrdersReplication || activeCustomersReplication,
			};
			emit();
		}),
		customersReplication.active$.subscribe((syncing) => {
			activeCustomersReplication = syncing;
			state = {
				...state,
				syncing: activeOrdersReplication || activeCustomersReplication,
			};
			emit();
		}),
		ordersReplication.error$.subscribe((cause) =>
			recordReplicationError('orders', cause),
		),
		customersReplication.error$.subscribe((cause) =>
			recordReplicationError('customers', cause),
		),
		ordersReplication.sent$.subscribe(() =>
			acknowledgeReplication('orders', 'push'),
		),
		customersReplication.sent$.subscribe(() =>
			acknowledgeReplication('customers', 'push'),
		),
		ordersReplication.received$.subscribe(() =>
			acknowledgeReplication('orders', 'pull'),
		),
		customersReplication.received$.subscribe(() =>
			acknowledgeReplication('customers', 'pull'),
		),
	];

	let sequenceQueue = Promise.resolve();
	let syncPromise: Promise<void> | null = null;
	const sync = () => {
		if (syncPromise) return syncPromise;
		syncPromise = (async () => {
			if (!navigator.onLine) throw new Error('No connection to the backend');
			state = { ...state, online: true, syncing: true, error: '' };
			emit();
			customersReplication.reSync();
			await customersReplication.awaitInSync();
			ordersReplication.reSync();
			await ordersReplication.awaitInSync();
			// Pull once more after the push so server-normalized records replace the
			// local pending marker before the cashier sees sync as complete.
			ordersReplication.reSync();
			await ordersReplication.awaitInSync();
			customersReplication.reSync();
			await customersReplication.awaitInSync();
			state = {
				...state,
				backendConnected: true,
				syncing: false,
				lastSyncAt: Date.now(),
				error: '',
			};
			lastReplicationError = null;
			reportedReplicationErrors.clear();
			await persistSyncMetadata();
			emit();
		})()
			.catch(async (cause) => {
				const message = posReplicationErrorMessage(cause);
				state = {
					...state,
					backendConnected: false,
					syncing: false,
					error: message,
				};
				await persistSyncMetadata();
				emit();
				throw new Error(message);
			})
			.finally(() => {
				syncPromise = null;
			});
		return syncPromise;
	};
	const updateOnlineState = () => {
		state = {
			...state,
			online: navigator.onLine,
			backendConnected: navigator.onLine ? null : false,
		};
		emit();
		if (navigator.onLine) void sync().catch(() => undefined);
	};
	window.addEventListener('online', updateOnlineState);
	window.addEventListener('offline', updateOnlineState);
	if (navigator.onLine)
		queueMicrotask(() => void sync().catch(() => undefined));

	return {
		database,
		orders,
		customers,
		bootstrap,
		get state() {
			return state;
		},
		setSequence(sequence: { orderDate: string; latest: number }) {
			if (
				!latestSequence ||
				sequence.orderDate > latestSequence.orderDate ||
				(sequence.orderDate === latestSequence.orderDate &&
					sequence.latest > latestSequence.latest)
			)
				latestSequence = sequence;
			void persistSyncMetadata();
		},
		subscribe(listener: (value: PosOfflineSyncState) => void) {
			listeners.add(listener);
			listener(state);
			return () => listeners.delete(listener);
		},
		async saveBootstrap<T>(value: T & { branch: { id: string } }) {
			const document: BootstrapDocument = {
				id: 'bootstrap',
				terminalId: input.terminal.id,
				businessId: input.businessId,
				branchId: value.branch.id,
				updatedAt: Date.now(),
				payload: encodePosOfflineValue(value),
			};
			const transaction = bootstrap.has(document.id)
				? bootstrap.update(document.id, (draft) =>
						Object.assign(draft, document),
					)
				: bootstrap.insert(document);
			await transaction.isPersisted.promise;
		},
		async getBootstrap<T>() {
			const document = bootstrap.get('bootstrap');
			return document ? decodePosOfflineValue<T>(document.payload) : null;
		},
		listOrders() {
			return [...orders.values()];
		},
		subscribeOrders(listener: (documents: StoredOrderDocument[]) => void) {
			const subscription = database.orders.find().$.subscribe((documents) => {
				listener(
					documents.map((document) =>
						storedOrderSchema.parse(document.toJSON()),
					),
				);
			});
			return () => subscription.unsubscribe();
		},
		order(id: string) {
			return orders.get(id);
		},
		async importOrder(document: PosOrderReplicaDocument) {
			const normalized = storedOrderSchema.parse(document);
			if (await database.orders.findOne(normalized.id).exec()) return;
			await orders.insert(normalized).isPersisted.promise;
		},
		async applyOrderWorkflow(
			id: string,
			operation: PosOfflineWorkflowOperation,
			preview: unknown,
		) {
			const existing = orders.get(id);
			if (!existing) throw new Error('Order not found on this device');
			const payload = posOfflineOrderPayloadSchema.parse(
				decodePosOfflineValue<PosOfflineOrderPayload>(existing.payload),
			);
			const transaction = orders.update(id, (draft) => {
				draft.updatedAt = nextPosOfflineOrderMutationTime(existing);
				draft.syncStatus = 'pending';
				draft.payload = encodePosOfflineValue({
					...payload,
					workflowOperations: compactPosOfflineWorkflowOperations(
						payload.workflowOperations,
						operation,
					),
				});
				draft.preview = encodePosOfflineValue(preview);
			});
			await transaction.isPersisted.promise;
			if (navigator.onLine) void sync().catch(() => undefined);
			return orders.get(id);
		},
		async saveOrder({ existingId, payload, preview }: SaveLocalOrderInput) {
			const normalizedPayload = posOfflineOrderPayloadSchema.parse(payload);
			let saved: StoredOrderDocument | undefined;
			const writeOrder = async () => {
				const existing = existingId ? orders.get(existingId) : undefined;
				const now = existing
					? nextPosOfflineOrderMutationTime(existing)
					: Date.now();
				if (existing) {
					const transaction = orders.update(existing.id, (draft) => {
						draft.updatedAt = now;
						draft.syncStatus = 'pending';
						draft.payload = encodePosOfflineValue(normalizedPayload);
						draft.preview = encodePosOfflineValue(
							preview({
								id: existing.id,
								orderRef: existing.orderRef,
								orderDate: existing.orderDate,
								sequence: existing.sequence,
								createdAt: existing.createdAt,
							}),
						);
					});
					await transaction.isPersisted.promise;
					saved = orders.get(existing.id);
					return;
				}
				const orderDate = orderDateUtc(new Date(now));
				const storedOrders = await database.orders.find().exec();
				const localLatest = storedOrders.reduce(
					(latest, document) =>
						document.orderDate === orderDate &&
						document.terminalCode === input.terminal.code
							? Math.max(latest, document.sequence)
							: latest,
					0,
				);
				const serverLatest =
					latestSequence?.orderDate === orderDate ? latestSequence.latest : 0;
				const sequence = Math.max(localLatest, serverLatest) + 1;
				const document: StoredOrderDocument = {
					id: ulid(now),
					branchId: input.branchId,
					terminalCode: input.terminal.code,
					orderDate,
					sequence,
					orderRef: terminalOrderReference(
						orderDate,
						input.terminal.code,
						sequence,
					),
					createdAt: now,
					updatedAt: now,
					serverUpdatedAt: null,
					syncStatus: 'pending',
					payload: encodePosOfflineValue(normalizedPayload),
					preview: '',
				};
				document.preview = encodePosOfflineValue(
					preview({
						id: document.id,
						orderRef: document.orderRef,
						orderDate: document.orderDate,
						sequence: document.sequence,
						createdAt: document.createdAt,
					}),
				);
				await orders.insert(document).isPersisted.promise;
				saved = document;
				latestSequence = { orderDate, latest: sequence };
				await persistSyncMetadata();
			};
			sequenceQueue = sequenceQueue
				.catch(() => undefined)
				.then(() =>
					'navigator' in globalThis && navigator.locks
						? navigator.locks.request(
								`jiko-pos-order-sequence-${input.terminal.id}`,
								writeOrder,
							)
						: writeOrder(),
				);
			await sequenceQueue;
			if (!saved) throw new Error('Unable to save the order on this device');
			if (navigator.onLine) void sync().catch(() => undefined);
			return saved;
		},
		async settleOrder(
			id: string,
			payments: PosOfflineOrderPayload['payments'],
			preview: unknown,
		) {
			const existing = orders.get(id);
			if (!existing) throw new Error('Order not found on this device');
			const payload = posOfflineOrderPayloadSchema.parse({
				...decodePosOfflineValue<PosOfflineOrderPayload>(existing.payload),
				action: 'pay',
				payments,
			});
			const transaction = orders.update(id, (draft) => {
				draft.updatedAt = nextPosOfflineOrderMutationTime(existing);
				draft.syncStatus = 'pending';
				draft.payload = encodePosOfflineValue(payload);
				draft.preview = encodePosOfflineValue(preview);
			});
			await transaction.isPersisted.promise;
			if (navigator.onLine) void sync().catch(() => undefined);
			return orders.get(id);
		},
		listCustomers(search = '') {
			const pattern = search.trim().toLowerCase();
			return [...customers.values()]
				.filter(
					(customer) =>
						!pattern ||
						`${customer.name} ${customer.email} ${customer.phone}`
							.toLowerCase()
							.includes(pattern),
				)
				.sort((left, right) => right.createdAt - left.createdAt)
				.slice(0, 12);
		},
		async createCustomer(value: {
			operatorId: string;
			name: string;
			email: string;
			phone: string;
			notes: string;
		}) {
			const identity = customerIdentityKeys(value);
			const duplicate = [...customers.values()].find((customer) =>
				identity.phoneKey
					? customer.phoneKey === identity.phoneKey
					: customer.emailKey === identity.emailKey,
			);
			if (duplicate)
				throw new Error(
					identity.phoneKey
						? 'A customer with this phone number already exists'
						: 'A customer with this email address already exists',
				);
			const now = Date.now();
			const document = storedCustomerSchema.parse({
				id: ulid(now),
				restaurantId: input.businessId,
				accountId: null,
				createdByUserId: value.operatorId,
				name: value.name,
				email: identity.email,
				phone: identity.phone,
				phoneKey: identity.phoneKey,
				emailKey: identity.emailKey,
				notes: value.notes,
				orderCount: 0,
				totalSpentInCents: 0,
				creditBalance: 0,
				loyaltyPoints: 0,
				lifetimeLoyaltyPoints: 0,
				status: 'active',
				bannedAt: null,
				bannedByUserId: null,
				createdAt: now,
				serverUpdatedAt: null,
				hasOrders: false,
				syncStatus: 'pending',
			});
			await customers.insert(document).isPersisted.promise;
			if (navigator.onLine) void sync().catch(() => undefined);
			return document;
		},
		async updateCustomer(
			id: string,
			value: { name: string; email: string; phone: string; notes: string },
		) {
			const identity = customerIdentityKeys(value);
			const duplicate = [...customers.values()].find(
				(customer) =>
					customer.id !== id &&
					(identity.phoneKey
						? customer.phoneKey === identity.phoneKey
						: customer.emailKey === identity.emailKey),
			);
			if (duplicate)
				throw new Error(
					identity.phoneKey
						? 'A customer with this phone number already exists'
						: 'A customer with this email address already exists',
				);
			const transaction = customers.update(id, (draft) => {
				draft.name = value.name;
				draft.email = identity.email;
				draft.phone = identity.phone;
				draft.phoneKey = identity.phoneKey;
				draft.emailKey = identity.emailKey;
				draft.notes = value.notes;
				draft.syncStatus = 'pending';
			});
			await transaction.isPersisted.promise;
			if (navigator.onLine) void sync().catch(() => undefined);
			return customers.get(id);
		},
		async setCustomerStatus(
			id: string,
			status: 'active' | 'banned',
			operatorId: string,
		) {
			const transaction = customers.update(id, (draft) => {
				draft.status = status;
				draft.bannedAt = status === 'banned' ? Date.now() : null;
				draft.bannedByUserId = status === 'banned' ? operatorId : null;
				draft.syncStatus = 'pending';
			});
			await transaction.isPersisted.promise;
			if (navigator.onLine) void sync().catch(() => undefined);
			return customers.get(id);
		},
		async deleteCustomer(id: string) {
			await customers.delete(id).isPersisted.promise;
			if (navigator.onLine) void sync().catch(() => undefined);
		},
		sync,
		async close() {
			window.removeEventListener('online', updateOnlineState);
			window.removeEventListener('offline', updateOnlineState);
			for (const subscription of subscriptions) subscription.unsubscribe();
			await Promise.all([
				ordersReplication.cancel(),
				customersReplication.cancel(),
			]);
			await (database as RxDatabase<PosOfflineCollections>).close();
		},
	};
}

export function decodeLocalOrderPreview<T>(document: StoredOrderDocument) {
	return decodePosOfflineValue<T>(document.preview);
}

export function replicaCustomerValue(document: StoredCustomerDocument) {
	return {
		...document,
		bannedAt: document.bannedAt ? new Date(document.bannedAt) : null,
		createdAt: new Date(document.createdAt),
	};
}
