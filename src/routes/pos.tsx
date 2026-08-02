import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';
import {
	createFileRoute,
	Link,
	Outlet,
	redirect,
	useNavigate,
	useRouter,
} from '@tanstack/react-router';
import { createClientOnlyFn, createIsomorphicFn } from '@tanstack/react-start';
import {
	AlertTriangle,
	Armchair,
	ArrowLeft,
	Ban,
	Banknote,
	Check,
	ChefHat,
	ChevronDown,
	CircleStop,
	Clock3,
	CreditCard,
	History,
	KeyRound,
	LoaderCircle,
	LockKeyhole,
	MapPin,
	Mail,
	Minus,
	Pause,
	Pencil,
	Plus,
	Printer,
	ReceiptText,
	RefreshCw,
	RotateCcw,
	Search,
	Settings,
	ShieldCheck,
	ShoppingBag,
	Trash2,
	UserPlus,
	UserRound,
	Utensils,
	Volume2,
	VolumeX,
	Wifi,
	WifiOff,
	X,
} from 'lucide-react';
import type { TurnstileInstance } from '@marsidev/react-turnstile';
import { useEffect, useRef, useState } from 'react';
import { authClient } from '#/auth/auth-client';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { PosOrderNotificationListener } from '#/components/admin/notification-center';
import { RefundItemSelector } from '#/components/orders/refund-item-selector';
import { ResponsiveImage } from '#/components/responsive-image';
import { BlurHashPlaceholder } from '#/components/blurhash-placeholder';
import {
	RefundReceiptDialog,
	type RefundReceiptData,
} from '#/components/orders/refund-receipt';
import { getSessionUser } from '#/data/restaurants.functions';
import { getTurnstileConfig } from '#/data/turnstile.functions';
import { HumanVerification } from '#/components/system/human-verification';
import {
	configuredItemPricing,
	itemRefundAllocation,
	nextCashierKitchenState,
	nextOrderWorkflowState,
	orderQueueReference,
	orderReference,
	posOrderTotals,
	preferredPosPaymentKey,
} from '#/lib/business-rules';
import { type LocalizedText, localizedText } from '#/lib/localized-text';
import { openingStateAt } from '#/lib/opening-hours';
import { initializePosAudio, playPosFeedback } from '#/lib/pos-feedback';
import {
	decodePosOfflineValue,
	POS_REGISTRATION_CACHE_KEY,
	type PosOrderReplicaDocument,
} from '#/lib/pos-offline';
import type {
	CachedPosRegistration,
	PosOfflineRepository,
	PosOfflineSyncState,
} from '#/lib/pos-offline-db.client';
import {
	canSubmitActivation,
	canSubmitCashierLogin,
	registeredTerminalIdentity,
	terminalActivationErrorCode,
	type TerminalRegistrationStatus,
} from '#/lib/pos-device-registration';
import { browserTerminalClientMetadata } from '#/lib/terminal-device-info';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';
import { releaseLabel } from '#/lib/release';

const hasCachedPosRouteAccess = createIsomorphicFn()
	.server(() => false)
	.client(() => {
		try {
			const value = localStorage.getItem(POS_REGISTRATION_CACHE_KEY);
			if (!value) return false;
			const registration = JSON.parse(value) as {
				registered?: boolean;
				terminal?: { id?: string };
				business?: { id?: string };
			};
			return Boolean(
				registration.registered &&
					registration.terminal?.id &&
					registration.business?.id,
			);
		} catch {
			return false;
		}
	});

export async function requirePosRouteAccess() {
	let user: Awaited<ReturnType<typeof getSessionUser>>;
	try {
		user = await getSessionUser();
	} catch (cause) {
		if (hasCachedPosRouteAccess()) return;
		throw cause;
	}
	if (!user) throw redirect({ to: '/login' });
}

export const Route = createFileRoute('/pos')({
	beforeLoad: requirePosRouteAccess,
	loader: async () => {
		try {
			return await getTurnstileConfig();
		} catch (cause) {
			if (hasCachedPosRouteAccess()) return { siteKey: '' };
			throw cause;
		}
	},
	component: PosLayout,
});

type PosData = Awaited<ReturnType<typeof orpcClient.pos.bootstrap>>;
type PosItem = PosData['items'][number];
type PosOrder = Awaited<ReturnType<typeof orpcClient.pos.getOrder>>;
type PosActiveOrder = Awaited<
	ReturnType<typeof orpcClient.pos.listActiveOrders>
>[number];
type PosCustomer = Awaited<
	ReturnType<typeof orpcClient.pos.searchCustomers>
>[number];
type PaymentMethod = PosData['paymentMethods'][number]['method'];
type PaymentAllocation = {
	method: PaymentMethod;
	paymentAccountId: string | null;
	amount: number;
};
type CountedBalances = Array<{ reconciliationKey: string; amount: number }>;
type OrderType = 'dine_in' | 'takeaway' | 'delivery';
type CartLine = {
	key: string;
	item: PosItem;
	quantity: number;
	variantIds: string[];
	priceOverride: number | null;
	notes: string;
};

function isPosOrder(order: PosOrder | PosActiveOrder): order is PosOrder {
	return 'lines' in order && Array.isArray(order.lines);
}

const initialSyncState: PosOfflineSyncState = {
	online: true,
	backendConnected: null,
	syncing: false,
	lastSyncAt: null,
	error: '',
	pendingOrders: 0,
	pendingCustomers: 0,
};

const loadPosOfflineDb = createClientOnlyFn(
	() => import('#/lib/pos-offline-db.client'),
);

const contentText = (value: LocalizedText) =>
	localizedText(value, getLocale() === 'so' ? 'so' : 'en');

const posHomeBackdrops = [
	'/images/pos/mogadishu.webp',
	'/images/pos/hargeisa.webp',
	'/images/pos/berbera.webp',
] as const;

function useDebouncedValue<T>(value: T, delay = 350) {
	const [debounced, setDebounced] = useState(value);
	useEffect(() => {
		const timeout = window.setTimeout(() => setDebounced(value), delay);
		return () => window.clearTimeout(timeout);
	}, [delay, value]);
	return debounced;
}

function PosLayout() {
	return <Outlet />;
}

function localOrderPreview({
	identity,
	data,
	action,
	orderType,
	alias,
	customer,
	floorId,
	tableId,
	notes,
	kitchenNotes,
	discountCode,
	payments,
	cart,
	totals,
	lineUnitPrice,
}: {
	identity: {
		id: string;
		orderRef: string;
		orderDate: string;
		sequence: number;
		createdAt: number;
	};
	data: PosData;
	action: 'hold' | 'send' | 'pay';
	orderType: OrderType;
	alias: string;
	customer: PosCustomer | null;
	floorId: string | null;
	tableId: string | null;
	notes: string;
	kitchenNotes: string;
	discountCode: string;
	payments: PaymentAllocation[];
	cart: CartLine[];
	totals: { subtotal: number; discountAmount: number; total: number };
	lineUnitPrice: (line: CartLine) => number;
}): PosOrder {
	const createdAt = new Date(identity.createdAt);
	return {
		id: identity.id,
		restaurantId: data.branch.id,
		cashierId: data.operator.id,
		registerSessionId: data.register?.id ?? null,
		terminalId: data.terminal.id,
		customerId: customer?.id ?? null,
		floorId,
		tableId,
		orderDate: identity.orderDate,
		orderNumber: identity.sequence,
		orderRef: identity.orderRef,
		alias: alias || null,
		source: 'pos',
		customerPhone: customer?.phone ?? '',
		deliveryAddress: '',
		type: orderType,
		workflow: 'pay_later',
		status:
			action === 'hold' ? 'held' : action === 'pay' ? 'completed' : 'open',
		kitchenStatus: action === 'hold' ? null : 'to_cook',
		paymentStatus: action === 'pay' ? 'paid' : 'unpaid',
		paymentMethod: payments[0]?.method ?? null,
		requestedPaymentProvider: null,
		notes,
		kitchenNotes,
		subtotal: totals.subtotal,
		discountId: null,
		discountCode: discountCode || null,
		discountAmount: totals.discountAmount,
		taxAmount: 0,
		total: totals.total,
		refundedAmount: 0,
		inventoryCommitted: action !== 'hold',
		scheduledFor: null,
		sentAt: action === 'hold' ? null : createdAt,
		paidAt: action === 'pay' ? createdAt : null,
		completedAt: action === 'pay' ? createdAt : null,
		createdAt,
		updatedAt: createdAt,
		customer,
		floor: data.floors.find(({ id }) => id === floorId) ?? null,
		table: data.tables.find(({ id }) => id === tableId) ?? null,
		cashier: { id: data.operator.id, name: data.operator.name },
		lines: cart.map((line) => {
			const unitPrice = lineUnitPrice(line);
			return {
				id: line.key,
				orderId: identity.id,
				itemId: line.item.id,
				itemName: line.item.name,
				quantity: line.quantity,
				basePrice: line.item.salePrice,
				unitCost: line.item.costPrice,
				unitPrice,
				priceOverride:
					line.priceOverride === null
						? null
						: Math.round(line.priceOverride * 100),
				inventoryTracked: action !== 'hold' && line.item.branchTracksInventory,
				notes: line.notes,
				lineTotal: unitPrice * line.quantity,
				itemSlug: line.item.slug,
				refundedQuantity: 0,
				refundedAmount: 0,
				modifiers: line.variantIds.flatMap((variantId) => {
					const variant = data.variants.find(({ id }) => id === variantId);
					if (!variant) return [];
					const group = data.variantGroups.find(
						({ id }) => id === variant.groupId,
					);
					if (!group) return [];
					return [
						{
							id: `${line.key}:${variant.id}`,
							orderLineId: line.key,
							variantId: variant.id,
							groupName: group.name,
							variantName: variant.name,
							price: variant.salePrice ?? 0,
						},
					];
				}),
			};
		}),
		payments: payments.map((payment, index) => ({
			id: `${identity.id}:payment:${index}`,
			orderId: identity.id,
			restaurantId: data.branch.id,
			cashierId: data.operator.id,
			registerSessionId: data.register?.id ?? null,
			paymentConfigurationId: null,
			paymentAccountId: payment.paymentAccountId,
			paymentAccountSnapshot: null,
			method: payment.method,
			kind: 'payment',
			amount: Math.round(payment.amount * 100),
			createdAt,
		})),
		pendingPayment: null,
		refunds: [],
	};
}

function TerminalCheckingScreen() {
	return (
		<main className="grid min-h-screen place-items-center bg-canvas px-5 text-foreground">
			<output className="block text-center text-brand">
				<LoaderCircle className="mx-auto animate-spin" size={32} />
				<p className="mt-3 text-sm font-bold text-muted">
					{m.verifying_terminal()}
				</p>
			</output>
		</main>
	);
}

function compactRelativeTime(timestamp: number, now: number) {
	const seconds = Math.max(0, Math.floor((now - timestamp) / 1_000));
	if (seconds < 1) return 'now';
	if (seconds < 60) return `${seconds}s ago`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	if (days < 30) return `${days}day${days === 1 ? '' : 's'} ago`;
	const months = Math.floor(days / 30);
	if (months < 12) return `${months}mo ago`;
	return `${Math.floor(months / 12)}y ago`;
}

function PosSyncMenu({
	repository,
	state,
	onFeedback,
}: {
	repository: PosOfflineRepository | null;
	state: PosOfflineSyncState;
	onFeedback: (message: string) => void;
}) {
	const [open, setOpen] = useState(false);
	const [relativeNow, setRelativeNow] = useState(() => Date.now());
	const menuRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!open || !state.lastSyncAt) return;
		const interval = window.setInterval(
			() => setRelativeNow(Date.now()),
			1_000,
		);
		return () => window.clearInterval(interval);
	}, [open, state.lastSyncAt]);
	useEffect(() => {
		if (!open) return;
		const closeWhenOutside = (event: PointerEvent) => {
			if (
				event.target instanceof Node &&
				!menuRef.current?.contains(event.target)
			)
				setOpen(false);
		};
		const closeOnEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(false);
		};
		document.addEventListener('pointerdown', closeWhenOutside, true);
		document.addEventListener('keydown', closeOnEscape);
		return () => {
			document.removeEventListener('pointerdown', closeWhenOutside, true);
			document.removeEventListener('keydown', closeOnEscape);
		};
	}, [open]);
	const pending = state.pendingOrders + state.pendingCustomers;
	const lastSyncDate = state.lastSyncAt ? new Date(state.lastSyncAt) : null;
	const fullLastSync = lastSyncDate
		? new Intl.DateTimeFormat(undefined, {
				dateStyle: 'full',
				timeStyle: 'long',
			}).format(lastSyncDate)
		: '';
	const status = !state.online
		? 'Offline — changes stay on this device'
		: state.backendConnected === true
			? `Connected to backend - ${releaseLabel()}`
			: state.backendConnected === false
				? 'Backend unavailable — changes stay queued'
				: 'Checking backend connection…';
	return (
		<div ref={menuRef} className="relative">
			<button
				type="button"
				onClick={() => {
					setRelativeNow(Date.now());
					setOpen((value) => !value);
				}}
				aria-label="POS sync settings"
				aria-expanded={open}
				className="relative grid size-11 place-items-center rounded-2xl bg-neutral-100 text-neutral-600"
			>
				<Settings size={18} />
				<span
					className={`absolute right-1 top-1 size-2.5 rounded-full ring-2 ring-neutral-100 ${state.backendConnected ? 'bg-emerald-500' : state.online ? 'bg-amber-500' : 'bg-neutral-400'}`}
				/>
			</button>
			{open && (
				<div className="absolute right-0 top-[52px] z-50 w-80 rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xl shadow-black/15">
					<div className="flex items-start gap-3">
						<span
							className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl ${state.backendConnected ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}
						>
							{state.backendConnected ? (
								<Wifi size={17} />
							) : (
								<WifiOff size={17} />
							)}
						</span>
						<div>
							<p className="text-sm font-black">POS data sync</p>
							<p className="mt-0.5 text-xs leading-5 text-neutral-500">
								{status}
							</p>
						</div>
					</div>
					<div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-neutral-50 p-3 text-xs">
						<div>
							<p className="text-neutral-400">Waiting to sync</p>
							<p className="mt-1 font-black">{pending}</p>
						</div>
						<div className="min-w-0">
							<p className="text-neutral-400">Last sync</p>
							{lastSyncDate && state.lastSyncAt ? (
								<span className="group relative mt-1 inline-flex max-w-full">
									<button
										type="button"
										aria-describedby="pos-last-sync-detail"
										className="cursor-help truncate border-b border-dotted border-neutral-400 font-black outline-none focus:border-neutral-900"
									>
										<time dateTime={lastSyncDate.toISOString()}>
											{compactRelativeTime(state.lastSyncAt, relativeNow)}
										</time>
									</button>
									<span
										id="pos-last-sync-detail"
										role="tooltip"
										className="pointer-events-none invisible absolute bottom-full right-0 z-20 mb-2 w-max max-w-64 rounded-lg bg-neutral-950 px-3 py-2 text-left text-[11px] font-semibold leading-4 text-white opacity-0 shadow-xl transition group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
									>
										{fullLastSync}
									</span>
								</span>
							) : (
								<p className="mt-1 font-black">Not synced yet</p>
							)}
						</div>
					</div>
					{state.error && (
						<p className="mt-3 rounded-xl bg-red-50 p-2.5 text-xs font-semibold text-red-700">
							{state.error}
						</p>
					)}
					<button
						type="button"
						disabled={!repository || !state.online || state.syncing}
						onClick={async () => {
							if (!repository) return;
							try {
								await repository.sync();
								onFeedback('POS orders and customers are up to date.');
							} catch (cause) {
								onFeedback(
									cause instanceof Error
										? cause.message
										: 'Unable to sync POS data',
								);
							}
						}}
						className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-neutral-900 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-40"
					>
						<RefreshCw
							size={16}
							className={state.syncing ? 'animate-spin' : ''}
						/>
						{state.syncing ? 'Syncing…' : 'Sync now'}
					</button>
				</div>
			)}
		</div>
	);
}

function TerminalRegistrationErrorScreen({
	retrying,
	onRetry,
}: {
	retrying: boolean;
	onRetry: () => void;
}) {
	return (
		<main className="grid min-h-screen place-items-center bg-canvas px-5 text-foreground">
			<section className="w-full max-w-md rounded-ui border border-ui-border bg-surface p-8 text-center shadow-xl shadow-black/5">
				<AlertTriangle className="mx-auto text-accent" size={32} />
				<h1 className="mt-4 text-xl font-black">
					{m.unable_verify_terminal()}
				</h1>
				<p className="mt-2 text-sm leading-6 text-muted">
					{m.unable_verify_terminal_hint()}
				</p>
				<button
					type="button"
					disabled={retrying}
					onClick={onRetry}
					className="ui-button ui-button--primary mt-6 h-12 w-full"
				>
					<RefreshCw size={17} className={retrying ? 'animate-spin' : ''} />
					{retrying ? m.verifying_terminal() : m.try_again()}
				</button>
			</section>
		</main>
	);
}

function activationErrorMessage(
	code: ReturnType<typeof terminalActivationErrorCode>,
) {
	if (code === 'TERMINAL_ALREADY_ASSIGNED')
		return m.terminal_already_assigned_error();
	if (code === 'TERMINAL_DISABLED') return m.terminal_disabled_error();
	if (code === 'ACTIVATION_CODE_ALREADY_USED')
		return m.activation_code_used_error();
	if (code === 'INVALID_OR_EXPIRED_ACTIVATION_CODE')
		return m.invalid_activation_code_error();
	return m.unable_activate_terminal();
}

function PosRestaurantLogo({
	name,
	logoUrl,
	size,
}: {
	name: string;
	logoUrl: string | null;
	size: 'activation' | 'lock';
}) {
	const sizeClass = size === 'activation' ? 'size-20' : 'size-12';
	const className = `mx-auto ${sizeClass} rounded-ui border border-neutral-200 bg-white object-contain p-1`;
	if (!logoUrl)
		return <img src="/favicon.svg" alt="Jiko logo" className={className} />;
	return (
		<ResponsiveImage
			src={logoUrl}
			imageSlot="logo-medium"
			alt={`${name} logo`}
			className={className}
			onError={(event) => {
				if (event.currentTarget.dataset.fallbackLogo === 'true') return;
				event.currentTarget.dataset.fallbackLogo = 'true';
				event.currentTarget.srcset = '';
				event.currentTarget.src = '/favicon.svg';
				event.currentTarget.alt = 'Jiko logo';
			}}
		/>
	);
}

function TerminalActivationScreen({
	business,
	reason,
	pending,
	error,
	onSubmit,
}: {
	business: { name: string; logoUrl: string | null };
	reason: 'missing' | 'invalid' | 'revoked' | 'disabled';
	pending: boolean;
	error: ReturnType<typeof terminalActivationErrorCode> | null;
	onSubmit: (activationCode: string) => Promise<void>;
}) {
	const [activationCode, setActivationCode] = useState('');
	const [unexpectedError, setUnexpectedError] = useState(false);
	const submit = async () => {
		if (!canSubmitActivation(activationCode, pending)) return;
		setUnexpectedError(false);
		try {
			await onSubmit(activationCode.trim());
		} catch {
			setUnexpectedError(true);
		}
	};
	const reasonMessage =
		reason === 'revoked'
			? m.terminal_registration_revoked()
			: reason === 'disabled'
				? m.terminal_disabled_error()
				: null;
	return (
		<main className="grid min-h-screen place-items-center bg-secondary px-4 py-6 text-neutral-900 sm:px-6">
			<section className="w-full max-w-md overflow-hidden rounded-ui border border-white/30 bg-white/95 shadow-2xl backdrop-blur-xl">
				<div className="border-b border-neutral-200 px-6 py-7 text-center">
					<PosRestaurantLogo
						name={business.name}
						logoUrl={business.logoUrl}
						size="activation"
					/>
					<p className="mt-3 truncate text-sm font-black">{business.name}</p>
				</div>
				<div className="p-6">
					<div className="flex items-start gap-3">
						<span className="grid size-11 shrink-0 place-items-center rounded-ui bg-brand text-white">
							<KeyRound size={20} />
						</span>
						<div>
							<h1 className="text-xl font-black">
								{m.activate_this_terminal()}
							</h1>
							<p className="mt-1 text-sm leading-6 text-neutral-500">
								{m.activate_terminal_description()}
							</p>
						</div>
					</div>
					<form
						onSubmit={(event) => {
							event.preventDefault();
							void submit();
						}}
						className="mt-6 space-y-4"
					>
						<label className="block text-sm font-bold">
							{m.activation_code()}
							<input
								autoFocus
								autoComplete="off"
								autoCapitalize="none"
								spellCheck={false}
								disabled={pending}
								value={activationCode}
								onChange={(event) => setActivationCode(event.target.value)}
								aria-invalid={Boolean(error || unexpectedError)}
								aria-describedby="terminal-activation-feedback"
								className="ui-control mt-2 h-14 text-center font-mono text-lg font-black tracking-wider"
							/>
						</label>
						{(error || unexpectedError || reasonMessage) && (
							<p
								id="terminal-activation-feedback"
								role="alert"
								className="rounded-ui border border-accent/30 bg-danger-tint p-3 text-sm font-semibold text-neutral-800"
							>
								{error
									? activationErrorMessage(error)
									: unexpectedError
										? m.unable_activate_terminal()
										: reasonMessage}
							</p>
						)}
						<button
							type="submit"
							disabled={!canSubmitActivation(activationCode, pending)}
							className="ui-button ui-button--primary h-12 w-full"
						>
							{pending && <LoaderCircle className="animate-spin" size={17} />}
							{pending ? m.activating_terminal() : m.activate_terminal()}
						</button>
					</form>
				</div>
			</section>
		</main>
	);
}

export function PosWorkspace({ sessionId }: { sessionId?: string }) {
	const navigate = useNavigate();
	const router = useRouter();
	const { siteKey } = Route.useLoaderData();
	const queryClient = useQueryClient();
	const registrationQuery = useQuery({
		...orpc.pos.deviceRegistration.queryOptions(),
		retry: false,
		refetchInterval: 60_000,
	});
	const activateTerminal = useMutation(
		orpc.pos.activateDeviceRegistration.mutationOptions(),
	);
	const [cachedRegistrationState, setCachedRegistrationState] =
		useState<CachedPosRegistration | null>(null);
	useEffect(() => {
		void loadPosOfflineDb().then(({ cachedPosRegistration }) =>
			setCachedRegistrationState(cachedPosRegistration()),
		);
	}, []);
	const liveRegistration = registrationQuery.data?.registered
		? registrationQuery.data
		: null;
	const effectiveRegistration = registrationQuery.data
		? liveRegistration
		: cachedRegistrationState;
	const registrationStatus: TerminalRegistrationStatus =
		registrationQuery.isPending && !effectiveRegistration
			? 'checking'
			: registrationQuery.isError && !effectiveRegistration
				? 'error'
				: activateTerminal.isPending
					? 'activating'
					: effectiveRegistration
						? 'registered'
						: 'unregistered';
	const query = useQuery({
		...orpc.pos.bootstrap.queryOptions({
			input: {
				sessionId,
			},
		}),
		enabled: registrationStatus === 'registered',
		retry: false,
	});
	const [offlineData, setOfflineData] = useState<PosData | null>(null);
	const [offlineCacheChecked, setOfflineCacheChecked] = useState(false);
	const [offlineRepository, setOfflineRepository] =
		useState<PosOfflineRepository | null>(null);
	const [syncState, setSyncState] =
		useState<PosOfflineSyncState>(initialSyncState);
	const [localOrders, setLocalOrders] = useState<PosOrder[]>([]);
	const [localSaving, setLocalSaving] = useState(false);
	const branchId = query.data?.branch.id ?? offlineData?.branch.id;
	const activeOrders = useQuery({
		...orpc.pos.listActiveOrders.queryOptions({
			input: { branchId, status: 'all' },
		}),
		enabled: (query.data?.operatorAuthenticated ?? false) && syncState.online,
		retry: false,
	});
	const settleOrder = useMutation(orpc.pos.settleOrder.mutationOptions());
	const cancelOrder = useMutation(orpc.pos.cancelOrder.mutationOptions());
	const openRegister = useMutation(orpc.pos.openRegister.mutationOptions());
	const closeRegister = useMutation(orpc.pos.closeRegister.mutationOptions());
	const lockSession = useMutation(orpc.pos.lockPosSession.mutationOptions());
	const unlockSession = useMutation(
		orpc.pos.unlockOrSwitchPosSession.mutationOptions(),
	);
	const [screen, setScreen] = useState<'home' | 'register'>(
		sessionId ? 'register' : 'home',
	);
	useEffect(() => {
		setScreen(sessionId ? 'register' : 'home');
	}, [sessionId]);
	const [cart, setCart] = useState<CartLine[]>([]);
	const [heldOrderId, setHeldOrderId] = useState<string | undefined>();
	const [ongoingOrder, setOngoingOrder] = useState<PosOrder | null>(null);
	const [orderType, setOrderType] = useState<OrderType>('takeaway');
	const [alias, setAlias] = useState('');
	const [floorId, setFloorId] = useState<string | null>(null);
	const [tableId, setTableId] = useState<string | null>(null);
	const [customer, setCustomer] = useState<PosCustomer | null>(null);
	const [discountCode, setDiscountCode] = useState('');
	const [discountDraft, setDiscountDraft] = useState('');
	const debouncedDiscount = useDebouncedValue(discountDraft.trim());
	const discountValidation = useQuery({
		...orpc.pos.validateDiscount.queryOptions({
			input: { branchId, code: debouncedDiscount },
		}),
		enabled:
			debouncedDiscount.length > 0 &&
			(query.data?.operatorAuthenticated ??
				offlineData?.operatorAuthenticated ??
				false) &&
			syncState.online,
		retry: false,
	});
	const [notes, setNotes] = useState('');
	const [kitchenNotes, setKitchenNotes] = useState('');
	const [itemSearch, setItemSearch] = useState('');
	const [categoryId, setCategoryId] = useState('all');
	const [editingItem, setEditingItem] = useState<PosItem | null>(null);
	const [showOrders, setShowOrders] = useState(false);
	const [showCustomer, setShowCustomer] = useState(false);
	const [showTablePicker, setShowTablePicker] = useState(false);
	const [registerMode, setRegisterMode] = useState<'open' | 'close' | null>(
		null,
	);
	const [pinAccessMode, setPinAccessMode] = useState<'pos' | null>(null);
	const [showBackofficeAuth, setShowBackofficeAuth] = useState(false);
	const [payment, setPayment] = useState<
		{ kind: 'cart' } | { kind: 'order'; orderId: string } | null
	>(null);
	const [receipt, setReceipt] = useState<PosOrder | null>(null);
	const [cancelTarget, setCancelTarget] = useState<PosOrder | null>(null);
	const [cancelError, setCancelError] = useState('');
	const [feedback, setFeedback] = useState('');
	const [soundEnabled, setSoundEnabled] = useState(true);
	useEffect(() => {
		initializePosAudio();
		setSoundEnabled(localStorage.getItem('jiko-pos-sound') !== 'off');
	}, []);
	useEffect(() => {
		if (!liveRegistration) return;
		const cached: CachedPosRegistration = {
			registered: true,
			registrationId: liveRegistration.registrationId,
			terminal: {
				id: liveRegistration.terminal.id,
				code: liveRegistration.terminal.code,
				name: liveRegistration.terminal.name,
				branchId: liveRegistration.terminal.branchId,
				restaurantId: liveRegistration.terminal.restaurantId,
			},
			branch: liveRegistration.branch,
			business: liveRegistration.business,
		};
		setCachedRegistrationState(cached);
		void loadPosOfflineDb().then(({ cachePosRegistration }) =>
			cachePosRegistration(cached),
		);
	}, [liveRegistration]);
	useEffect(() => {
		if (!registrationQuery.data || registrationQuery.data.registered) return;
		setCachedRegistrationState(null);
		void loadPosOfflineDb().then(({ clearCachedPosRegistration }) =>
			clearCachedPosRegistration(),
		);
	}, [registrationQuery.data]);
	useEffect(() => {
		if (!effectiveRegistration) return;
		let disposed = false;
		let unsubscribeState: (() => void) | undefined;
		let unsubscribeOrders: (() => void) | undefined;
		setOfflineCacheChecked(false);
		void loadPosOfflineDb()
			.then(async ({ decodeLocalOrderPreview, getPosOfflineRepository }) => {
				const repository = await getPosOfflineRepository({
					terminal: effectiveRegistration.terminal,
					businessId: effectiveRegistration.business.id,
					branchId: effectiveRegistration.branch.id,
					sequence: query.data?.terminal.sequence ?? null,
				});
				if (disposed) return;
				setOfflineRepository(repository);
				const cached = await repository.getBootstrap<PosData>();
				if (cached && !disposed) {
					repository.setSequence(cached.terminal.sequence);
					setOfflineData(cached);
				}
				if (!disposed) setOfflineCacheChecked(true);
				unsubscribeState = repository.subscribe(setSyncState);
				unsubscribeOrders = repository.subscribeOrders((documents) => {
					setLocalOrders(
						documents.map((document) =>
							decodeLocalOrderPreview<PosOrder>(document),
						),
					);
				});
			})
			.catch(() => {
				if (!disposed) setOfflineCacheChecked(true);
			});
		return () => {
			disposed = true;
			unsubscribeState?.();
			unsubscribeOrders?.();
		};
	}, [effectiveRegistration, query.data?.terminal.sequence]);
	useEffect(() => {
		if (!query.data || !offlineRepository) return;
		offlineRepository.setSequence(query.data.terminal.sequence);
		setOfflineData(query.data);
		void offlineRepository.saveBootstrap(query.data);
	}, [offlineRepository, query.data]);
	useEffect(() => {
		const registerId = query.data?.register?.id;
		if (!registerId || !('serviceWorker' in navigator)) return;
		void navigator.serviceWorker.ready.then((registration) => {
			registration.active?.postMessage({
				type: 'CACHE_POS',
				url: new URL(`/pos/${registerId}`, window.location.origin).href,
				assets: [],
			});
		});
	}, [query.data?.register?.id]);

	const refresh = async () => {
		await Promise.all([
			queryClient.invalidateQueries({ queryKey: orpc.pos.bootstrap.key() }),
			queryClient.invalidateQueries({
				queryKey: orpc.pos.listActiveOrders.key(),
			}),
			queryClient.invalidateQueries({ queryKey: orpc.pos.listOrders.key() }),
		]);
	};

	if (registrationStatus === 'checking') return <TerminalCheckingScreen />;
	if (registrationStatus === 'error')
		return (
			<TerminalRegistrationErrorScreen
				retrying={registrationQuery.isFetching}
				onRetry={() => void registrationQuery.refetch()}
			/>
		);
	const registration = effectiveRegistration ?? registrationQuery.data;
	if (!registration)
		return (
			<TerminalRegistrationErrorScreen
				retrying={registrationQuery.isFetching}
				onRetry={() => void registrationQuery.refetch()}
			/>
		);
	if (
		registrationStatus === 'unregistered' ||
		registrationStatus === 'activating'
	)
		return (
			<TerminalActivationScreen
				business={registration.business}
				reason={registration.registered ? 'invalid' : registration.reason}
				pending={registrationStatus === 'activating'}
				error={
					activateTerminal.isError
						? terminalActivationErrorCode(activateTerminal.error)
						: null
				}
				onSubmit={async (activationCode) => {
					activateTerminal.reset();
					await activateTerminal.mutateAsync({
						activationCode,
						device: browserTerminalClientMetadata(),
					});
					const refreshed = await registrationQuery.refetch();
					if (!refreshed.data?.registered)
						throw new Error('Unable to verify this device');
				}}
			/>
		);

	if ((query.isPending || !offlineCacheChecked) && !offlineData)
		return (
			<div className="grid min-h-screen place-items-center bg-canvas text-foreground">
				<p className="font-bold text-neutral-500">{m.opening_pos()}</p>
			</div>
		);
	if (query.isError && offlineCacheChecked && !offlineData)
		return (
			<div className="grid min-h-screen place-items-center bg-canvas p-6 text-foreground">
				<div className="max-w-md rounded-3xl bg-white p-8 text-center shadow-xl">
					<ReceiptText className="mx-auto text-brand" size={32} />
					<h1 className="mt-4 text-xl font-black">{m.unable_open_pos()}</h1>
					<p className="mt-2 text-sm text-neutral-500">{query.error.message}</p>
					{sessionId ? (
						<Link
							to="/pos"
							className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-white"
						>
							<ArrowLeft size={16} /> {m.pos_home()}
						</Link>
					) : (
						<Link
							to="/dashboard"
							className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-white"
						>
							<ArrowLeft size={16} /> {m.backoffice()}
						</Link>
					)}
				</div>
			</div>
		);

	const data = query.data ?? offlineData;
	if (!data) return <TerminalCheckingScreen />;
	const activeOrderMap = new Map<string, PosOrder | PosActiveOrder>(
		(data.activeOrders ?? []).map((order) => [order.id, order]),
	);
	for (const order of activeOrders.data ?? []) {
		const cached = activeOrderMap.get(order.id);
		activeOrderMap.set(order.id, cached ? { ...cached, ...order } : order);
	}
	for (const order of localOrders) {
		if (['held', 'open', 'completed'].includes(order.status))
			activeOrderMap.set(order.id, order);
		else activeOrderMap.delete(order.id);
	}
	const visibleActiveOrders = [...activeOrderMap.values()].sort(
		(left, right) => right.updatedAt.getTime() - left.updatedAt.getTime(),
	);
	const displayedDiscountValidation =
		!syncState.online && discountDraft.trim()
			? {
					valid: false,
					message:
						'Discount codes need a connection to the backend. Reconnect to validate this code.',
					discount: null,
				}
			: (discountValidation.data ?? null);
	const switchableStaff = data.posStaff.filter(
		(member) => member.id !== data.operator.id,
	);
	const branchOpenState = openingStateAt(
		data.branch.openingHours,
		data.branch.timeZone,
	);
	const selectedDiscount = data.discounts.find(
		(discount) =>
			discount.code.toLowerCase() === discountCode.trim().toLowerCase(),
	);
	const linePricing = (line: CartLine) =>
		configuredItemPricing(
			line.item.costPrice,
			line.item.salePrice,
			line.variantIds
				.map((id) => data.variants.find((variant) => variant.id === id))
				.filter((variant): variant is PosData['variants'][number] =>
					Boolean(variant),
				),
		);
	const lineUnitPrice = (line: CartLine) => {
		if (line.priceOverride !== null)
			return Math.round(line.priceOverride * 100);
		return linePricing(line).salePrice;
	};
	const hasInvalidPrice = cart.some(
		(line) =>
			line.priceOverride !== null &&
			Math.round(line.priceOverride * 100) < linePricing(line).costPrice,
	);
	const totals = posOrderTotals(
		cart.map((line) => ({
			quantity: line.quantity,
			unitPrice: lineUnitPrice(line),
		})),
		selectedDiscount ?? null,
	);
	const resetCart = () => {
		setCart([]);
		setHeldOrderId(undefined);
		setOngoingOrder(null);
		setAlias('');
		setCustomer(null);
		setDiscountCode('');
		setDiscountDraft('');
		setNotes('');
		setKitchenNotes('');
		setTableId(null);
		setShowTablePicker(false);
	};
	const submit = async (
		action: 'hold' | 'send' | 'pay',
		payments: PaymentAllocation[] = [],
	) => {
		setFeedback('');
		try {
			if (!offlineRepository)
				throw new Error('Offline storage is still starting. Try again.');
			if (discountCode && !syncState.online)
				throw new Error(
					'Discount codes need a connection to the backend. Remove the code or reconnect.',
				);
			setLocalSaving(true);
			let result: PosOrder | undefined;
			const payload = {
				branchId: data.branch.id,
				sessionId,
				action,
				type: orderType,
				alias,
				customerId: customer?.id ?? null,
				floorId,
				tableId,
				notes,
				kitchenNotes,
				discountCode,
				payments,
				workflowOperations: [],
				lines: cart.map((line) => ({
					itemId: line.item.id,
					quantity: line.quantity,
					variantIds: line.variantIds,
					priceOverride: line.priceOverride,
					notes: line.notes,
				})),
			};
			await offlineRepository.saveOrder({
				existingId: heldOrderId,
				payload,
				preview: (identity) => {
					result = localOrderPreview({
						identity,
						data,
						action,
						orderType,
						alias,
						customer,
						floorId,
						tableId,
						notes,
						kitchenNotes,
						discountCode,
						payments,
						cart,
						totals,
						lineUnitPrice,
					});
					return result;
				},
			});
			if (!result) throw new Error('Unable to save the order on this device');
			resetCart();
			setPayment(null);
			playPosFeedback(
				action === 'pay'
					? 'payment'
					: action === 'send'
						? 'kitchen'
						: 'success',
				soundEnabled,
			);
			const orderName = orderQueueReference(result.orderRef, result.id);
			setFeedback(
				action === 'hold'
					? m.order_parked({ order: orderName })
					: action === 'pay'
						? m.order_paid({ order: orderName })
						: m.order_sent({ order: orderName }),
			);
			if (action === 'pay') setReceipt(result);
		} catch (cause) {
			playPosFeedback('error', soundEnabled);
			const error =
				cause instanceof Error ? cause : new Error('Unable to save order');
			setFeedback(error.message);
			if (action === 'pay') throw error;
		} finally {
			setLocalSaving(false);
		}
	};
	const restore = async (orderId: string) => {
		setFeedback('');
		let order: PosOrder;
		try {
			let local = offlineRepository?.order(orderId);
			const replica = data.activeOrderReplicas?.find(
				(candidate) => candidate.id === orderId,
			);
			if (!local && replica && offlineRepository) {
				await offlineRepository.importOrder(replica);
				local = offlineRepository.order(orderId);
			}
			const localOrReplica = local ?? replica;
			const visibleOrder = visibleActiveOrders.find(
				(candidate) => candidate.id === orderId,
			);
			order = localOrReplica
				? decodePosOfflineValue<PosOrder>(localOrReplica.preview)
				: visibleOrder && isPosOrder(visibleOrder)
					? visibleOrder
					: await orpc.pos.getOrder.call({
							branchId: data.branch.id,
							orderId,
						});
		} catch (cause) {
			playPosFeedback('error', soundEnabled);
			setFeedback(
				cause instanceof Error ? cause.message : 'Unable to load order',
			);
			return;
		}
		if (order.status === 'open') {
			resetCart();
			setOngoingOrder(order);
			setShowOrders(false);
			playPosFeedback('success', soundEnabled);
			return;
		}
		const restored = order.lines.flatMap((line) => {
			const item = data.items.find((candidate) => candidate.id === line.itemId);
			if (!item) return [];
			return [
				{
					key: line.id,
					item,
					quantity: line.quantity,
					variantIds: line.modifiers.flatMap((modifier) =>
						modifier.variantId ? [modifier.variantId] : [],
					),
					priceOverride:
						line.priceOverride === null ? null : line.priceOverride / 100,
					notes: line.notes,
				},
			];
		});
		setCart(restored);
		setHeldOrderId(order.id);
		setOngoingOrder(null);
		setOrderType(order.type);
		setAlias(order.alias ?? '');
		setCustomer(order.customer ? { ...order.customer, hasOrders: true } : null);
		setFloorId(order.floorId);
		setTableId(order.tableId);
		setDiscountCode(order.discountCode ?? '');
		setDiscountDraft(order.discountCode ?? '');
		setNotes(order.notes);
		setKitchenNotes(order.kitchenNotes);
		setShowOrders(false);
		playPosFeedback('success', soundEnabled);
	};
	const filteredItems = data.items.filter((item) => {
		const matchesSearch = `${item.name.en} ${item.name.so ?? ''}`
			.toLowerCase()
			.includes(itemSearch.toLowerCase());
		const matchesCategory =
			categoryId === 'all' ||
			data.categoryAssignments.some(
				(link) => link.itemId === item.id && link.categoryId === categoryId,
			);
		return matchesSearch && matchesCategory;
	});
	const handleOpenRegister = async (amount: number) => {
		const opened = await openRegister.mutateAsync({
			branchId: data.branch.id,
			openingFloat: amount,
		});
		setFeedback(m.register_opened());
		playPosFeedback('success', soundEnabled);
		setRegisterMode(null);
		await navigate({
			to: '/pos/$sessionId',
			params: { sessionId: opened.id },
		});
	};
	const requestOpenRegister = () => {
		if (data.posCashCountingEnabled) {
			setRegisterMode('open');
			return;
		}
		void handleOpenRegister(0).catch((cause) => {
			setFeedback(
				cause instanceof Error ? cause.message : 'Unable to open register',
			);
			playPosFeedback('error', soundEnabled);
		});
	};
	const handleCloseRegister = async (
		actual: CountedBalances | null,
		pin: string,
	) => {
		if (!data.register) throw new Error('No open POS session');
		await closeRegister.mutateAsync({
			branchId: data.branch.id,
			sessionId: data.register.id,
			actual,
			pin,
		});
		playPosFeedback('success', soundEnabled);
		resetCart();
		setRegisterMode(null);
		await queryClient.invalidateQueries({
			queryKey: orpc.pos.bootstrap.key(),
		});
		await navigate({
			to: '/pos',
			replace: true,
		});
	};
	const handlePinAccess = async ({
		userId,
		pin,
		openingFloat = 0,
	}: {
		userId: string;
		pin: string;
		openingFloat?: number;
	}) => {
		const result = await unlockSession.mutateAsync({
			mode: 'pos',
			userId,
			pin,
			branchId: data.branch.id,
			openingFloat,
		});
		setPinAccessMode(null);
		resetCart();
		setScreen('register');
		setFeedback(m.pos_operator_feedback({ name: result.actor.name }));
		playPosFeedback('success', soundEnabled);
		void queryClient.invalidateQueries({
			queryKey: orpc.pos.bootstrap.key(),
		});
		await navigate({
			to: '/pos/$sessionId',
			params: { sessionId: result.registerId },
			replace: true,
		});
	};
	const handleBackoffice = async () => {
		if (data.posLocked) {
			setShowBackofficeAuth(true);
			return;
		}
		resetCart();
		await navigate({ to: '/dashboard', replace: true });
	};
	const handleLockBackoffice = async () => {
		setFeedback('');
		try {
			await lockSession.mutateAsync({});
			await queryClient.invalidateQueries({
				queryKey: orpc.pos.bootstrap.key(),
			});
			setFeedback(m.backoffice_locked_feedback());
			playPosFeedback('success', soundEnabled);
		} catch (cause) {
			setFeedback(
				cause instanceof Error ? cause.message : m.unable_lock_session(),
			);
			playPosFeedback('error', soundEnabled);
		}
	};

	if (screen === 'home' || !data.operatorAuthenticated)
		return (
			<>
				<PosHome
					data={data}
					feedback={feedback}
					soundEnabled={soundEnabled}
					onSoundChange={(enabled) => {
						setSoundEnabled(enabled);
						localStorage.setItem('jiko-pos-sound', enabled ? 'on' : 'off');
						if (enabled) playPosFeedback('success', true);
					}}
					onOpenRegister={requestOpenRegister}
					onCloseRegister={() => setRegisterMode('close')}
					onSwitchStaff={() => {
						unlockSession.reset();
						setPinAccessMode('pos');
					}}
					onBackoffice={() => void handleBackoffice()}
					onLockBackoffice={() => void handleLockBackoffice()}
					lockPending={lockSession.isPending}
					lockError={lockSession.isError ? lockSession.error.message : ''}
					authPending={unlockSession.isPending}
					authError={unlockSession.isError ? unlockSession.error.message : ''}
					onOperatorLogin={(userId, pin, openingFloat) =>
						handlePinAccess({
							userId,
							pin,
							openingFloat,
						})
					}
					openPending={openRegister.isPending}
					onEnter={() => {
						if (data.register)
							void navigate({
								to: '/pos/$sessionId',
								params: { sessionId: data.register.id },
							});
						else setScreen('register');
					}}
				/>
				{registerMode === 'open' && (
					<OpenRegisterDialog
						countingEnabled={data.posCashCountingEnabled}
						onClose={() => setRegisterMode(null)}
						onSubmit={handleOpenRegister}
					/>
				)}
				{registerMode === 'close' && data.register && (
					<CloseRegisterDialog
						branchId={data.branch.id}
						sessionId={data.register.id}
						onClose={() => setRegisterMode(null)}
						onSubmit={handleCloseRegister}
					/>
				)}
				{pinAccessMode && (
					<PosPinDialog
						staff={switchableStaff}
						countingEnabled={data.posCashCountingEnabled}
						pending={unlockSession.isPending}
						error={unlockSession.isError ? unlockSession.error.message : ''}
						onClose={() => {
							unlockSession.reset();
							setPinAccessMode(null);
						}}
						onSubmit={handlePinAccess}
					/>
				)}
				{showBackofficeAuth && (
					<BackofficeReauthDialog
						siteKey={siteKey}
						onClose={() => setShowBackofficeAuth(false)}
						onAuthenticated={async () => {
							await router.invalidate({ sync: true });
							await navigate({ to: '/dashboard', replace: true });
						}}
					/>
				)}
			</>
		);

	return (
		<div className="min-h-screen bg-canvas text-foreground print:bg-white">
			<PosOrderNotificationListener
				branchId={data.branch.id}
				soundEnabled={soundEnabled}
				enabled={data.operatorAuthenticated && screen === 'register'}
				onNewOrder={refresh}
			/>
			<header className="sticky top-0 z-30 flex min-h-[72px] items-center gap-3 border-b border-black/5 bg-white/95 px-3 backdrop-blur-xl md:px-5 print:hidden">
				<button
					type="button"
					onClick={() => void handleBackoffice()}
					className="inline-flex h-11 items-center gap-2 rounded-2xl bg-neutral-100 px-3 text-sm font-semibold transition hover:bg-neutral-200"
				>
					{data.posLocked ? <LockKeyhole size={17} /> : <ArrowLeft size={17} />}
					<span className="hidden sm:inline">
						{data.posLocked ? m.unlock_backoffice() : m.backoffice()}
					</span>
				</button>
				<div className="min-w-0">
					<div className="flex items-center gap-2">
						<p className="truncate text-sm font-bold">{data.business.name}</p>
						<span
							className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${branchOpenState.isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-500'}`}
						>
							{branchOpenState.isOpen ? m.open_now() : m.closed_now()}
						</span>
					</div>
					<p className="truncate text-xs text-neutral-400">
						{data.operator.name}
					</p>
				</div>
				<div className="ml-auto flex items-center gap-2">
					<button
						type="button"
						onClick={() => {
							void navigate({
								to: '/pos',
							});
						}}
						className="inline-flex h-11 items-center gap-2 rounded-2xl bg-neutral-100 px-3 text-sm font-semibold text-neutral-700"
					>
						<X size={17} />
						<span className="hidden md:inline">{m.close_pos()}</span>
					</button>
					<span className="inline-flex h-11 max-w-44 items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-3 text-sm font-semibold text-neutral-600">
						<MapPin size={15} className="shrink-0 text-brand" />
						<span className="truncate">{data.branch.name}</span>
					</span>
					<PosSyncMenu
						repository={offlineRepository}
						state={syncState}
						onFeedback={setFeedback}
					/>
					<button
						type="button"
						onClick={() => {
							const next = !soundEnabled;
							setSoundEnabled(next);
							localStorage.setItem('jiko-pos-sound', next ? 'on' : 'off');
							if (next) playPosFeedback('success', true);
						}}
						aria-label={soundEnabled ? m.sound_on() : m.sound_off()}
						title={soundEnabled ? m.sound_on() : m.sound_off()}
						className="grid size-11 place-items-center rounded-2xl bg-neutral-100 text-neutral-600"
					>
						{soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
					</button>
					<button
						type="button"
						onClick={() => setRegisterMode(data.register ? 'close' : 'open')}
						className={`inline-flex h-11 items-center gap-2 rounded-2xl border px-3 text-sm font-bold transition active:scale-[.98] ${data.register ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100' : 'border-amber-200 bg-amber-50 text-amber-700'}`}
					>
						{data.register ? (
							<>
								<CircleStop size={17} /> {m.close_register()}
							</>
						) : (
							m.open_register()
						)}
					</button>
					<button
						type="button"
						onClick={() => setShowOrders(true)}
						className="relative grid size-11 place-items-center rounded-2xl bg-neutral-900 text-white shadow-sm"
					>
						<Clock3 size={18} />
						{visibleActiveOrders.length ? (
							<span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-brand text-[10px] font-black">
								{visibleActiveOrders.length}
							</span>
						) : null}
					</button>
				</div>
			</header>

			<div className="grid min-h-[calc(100vh-72px)] lg:grid-cols-[430px_minmax(0,1fr)] print:hidden">
				<main className="min-w-0 p-4 md:p-6 lg:order-2">
					<div className="mb-4 flex gap-2 overflow-x-auto pb-1">
						<button
							type="button"
							onClick={() => setCategoryId('all')}
							className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition ${categoryId === 'all' ? 'bg-neutral-900 text-white shadow-sm' : 'bg-white text-neutral-500 hover:text-neutral-900'}`}
						>
							{m.all_items()}
						</button>
						{data.categories.map((category) => (
							<button
								key={category.id}
								type="button"
								onClick={() => setCategoryId(category.id)}
								className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition ${categoryId === category.id ? 'bg-neutral-900 text-white shadow-sm' : 'bg-white text-neutral-500 hover:text-neutral-900'}`}
							>
								{contentText(category.name)}
							</button>
						))}
					</div>
					<label className="relative mb-4 block">
						<Search
							size={18}
							className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400"
						/>
						<input
							value={itemSearch}
							onChange={(event) => setItemSearch(event.target.value)}
							placeholder={m.search_menu_items()}
							className="h-12 w-full rounded-2xl border border-transparent bg-white pl-11 pr-4 text-sm shadow-sm outline-none transition focus:border-brand"
						/>
					</label>
					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
						{filteredItems.map((item) => (
							<button
								key={item.id}
								type="button"
								disabled={
									item.isOutOfStock ||
									(item.branchTracksInventory && item.branchStock <= 0)
								}
								onClick={() => {
									const groups = data.variantGroups.filter(
										(group) => group.itemId === item.id,
									);
									if (groups.length) setEditingItem(item);
									else
										setCart((current) => [
											...current,
											{
												key: crypto.randomUUID(),
												item,
												quantity: 1,
												variantIds: [],
												priceOverride: null,
												notes: '',
											},
										]);
									playPosFeedback('tap', soundEnabled);
								}}
								className="group min-h-44 overflow-hidden rounded-3xl border border-black/5 bg-white text-left shadow-lg shadow-secondary/5 transition duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-secondary/10 active:scale-[.98] disabled:opacity-45"
							>
								{item.imageUrl ? (
									<span className="relative block h-28 overflow-hidden bg-neutral-50">
										<BlurHashPlaceholder
											hash={item.imageBlurHash}
											className="absolute inset-0 size-full scale-110 object-cover blur-md"
										/>
										<ResponsiveImage
											src={item.imageUrl}
											imageSlot="item-card"
											alt=""
											loading="lazy"
											className="relative size-full object-contain p-1"
										/>
									</span>
								) : (
									<span className="grid h-28 place-items-center bg-gradient-to-br from-orange-50 to-amber-100 text-brand">
										<Utensils size={25} />
									</span>
								)}
								<span className="block p-3">
									<span className="line-clamp-2 text-sm font-bold">
										{contentText(item.name)}
									</span>
									<span className="mt-1 block text-sm font-bold text-brand">
										${(item.salePrice / 100).toFixed(2)}
									</span>
								</span>
							</button>
						))}
					</div>
				</main>

				<CartPanel
					data={data}
					cart={cart}
					setCart={setCart}
					ongoingOrder={ongoingOrder}
					orderType={orderType}
					setOrderType={(value) => {
						setOrderType(value);
						setShowTablePicker(false);
						if (value !== 'dine_in') {
							setFloorId(null);
							setTableId(null);
						}
					}}
					floorId={floorId}
					tableId={tableId}
					onTable={() => setShowTablePicker(true)}
					customer={customer}
					onCustomer={() => setShowCustomer(true)}
					onClearCustomer={() => setCustomer(null)}
					discountCode={discountCode}
					discountDraft={discountDraft}
					setDiscountDraft={setDiscountDraft}
					discountChecking={
						syncState.online &&
						(discountDraft.trim() !== debouncedDiscount ||
							discountValidation.isFetching)
					}
					discountValidation={displayedDiscountValidation}
					onApplyDiscount={() => {
						if (!discountDraft.trim()) {
							setDiscountCode('');
							setFeedback(m.discount_removed());
							return;
						}
						if (!syncState.online) {
							setFeedback(
								'Discount codes need a connection to the backend. Reconnect or remove the code.',
							);
							playPosFeedback('error', soundEnabled);
							return;
						}
						if (!discountValidation.data?.valid) return;
						setDiscountCode(discountValidation.data.discount?.code ?? '');
						setDiscountDraft(
							discountValidation.data.discount?.code ?? discountDraft,
						);
						setFeedback(m.discount_applied());
						playPosFeedback('success', soundEnabled);
					}}
					notes={notes}
					setNotes={setNotes}
					kitchenNotes={kitchenNotes}
					setKitchenNotes={setKitchenNotes}
					totals={totals}
					lineUnitPrice={lineUnitPrice}
					lineResolvedCost={(line) => linePricing(line).costPrice}
					hasInvalidPrice={hasInvalidPrice}
					feedback={feedback}
					pending={localSaving}
					onHold={() => void submit('hold')}
					onSend={() => void submit('send')}
					onPay={() =>
						setPayment(
							ongoingOrder
								? { kind: 'order', orderId: ongoingOrder.id }
								: { kind: 'cart' },
						)
					}
					onCancelOngoing={() => {
						setCancelError('');
						setCancelTarget(ongoingOrder);
					}}
					onNewOrder={resetCart}
				/>
			</div>

			{editingItem && (
				<ItemOptionsDialog
					item={editingItem}
					data={data}
					onClose={() => setEditingItem(null)}
					onAdd={(variantIds) => {
						setCart((current) => [
							...current,
							{
								key: crypto.randomUUID(),
								item: editingItem,
								quantity: 1,
								variantIds,
								priceOverride: null,
								notes: '',
							},
						]);
						playPosFeedback('tap', soundEnabled);
						setEditingItem(null);
					}}
				/>
			)}
			{showCustomer && (
				<CustomerDialog
					repository={offlineRepository}
					operatorId={data.operator.id}
					selectedCustomerId={customer?.id ?? null}
					onClose={() => setShowCustomer(false)}
					onClear={() => {
						setCustomer(null);
						setShowCustomer(false);
					}}
					onSelect={(value) => {
						setCustomer(value);
						setShowCustomer(false);
					}}
					onSelectedCustomerChange={(value) => setCustomer(value)}
				/>
			)}
			{showTablePicker && orderType === 'dine_in' && (
				<TablePickerDialog
					data={data}
					floorId={floorId}
					tableId={tableId}
					onClose={() => setShowTablePicker(false)}
					onSelect={(nextFloorId, nextTableId) => {
						const table = data.tables.find(
							(candidate) => candidate.id === nextTableId,
						);
						setFloorId(nextFloorId);
						setTableId(nextTableId);
						setShowTablePicker(false);
						setFeedback(
							table
								? m.table_selected({ table: table.name })
								: m.table_selected({ table: '' }),
						);
						playPosFeedback('success', soundEnabled);
					}}
				/>
			)}
			{showOrders && (
				<OrdersDrawer
					orders={visibleActiveOrders}
					activeOrderReplicas={data.activeOrderReplicas ?? []}
					repository={offlineRepository}
					online={syncState.online && syncState.backendConnected !== false}
					branchId={data.branch.id}
					branchName={data.branch.name}
					restaurantName={data.business.name}
					sessionId={sessionId}
					soundEnabled={soundEnabled}
					onClose={() => setShowOrders(false)}
					onRestore={(id) => void restore(id)}
				/>
			)}
			{payment && (
				<PaymentDialog
					methods={data.paymentMethods}
					preferredPaymentKey={
						payment.kind === 'order' && ongoingOrder?.id === payment.orderId
							? preferredPosPaymentKey(
									data.paymentMethods,
									ongoingOrder.requestedPaymentProvider,
									ongoingOrder.pendingPayment?.paymentAccountId,
								)
							: null
					}
					total={
						payment.kind === 'cart'
							? totals.total
							: ongoingOrder?.id === payment.orderId
								? ongoingOrder.total
								: null
					}
					customer={
						payment.kind === 'cart'
							? customer
							: (ongoingOrder?.customer ?? null)
					}
					onClose={() => setPayment(null)}
					onCharge={async (payments) => {
						if (payment.kind === 'cart') await submit('pay', payments);
						else {
							try {
								const localDocument = offlineRepository?.order(payment.orderId);
								let result: PosOrder;
								if (offlineRepository && localDocument) {
									const order = decodePosOfflineValue<PosOrder>(
										localDocument.preview,
									);
									const now = new Date();
									result = {
										...order,
										status: 'completed',
										paymentStatus: 'paid',
										paymentMethod: payments[0]?.method ?? null,
										paidAt: now,
										completedAt: now,
										updatedAt: now,
										payments: payments.map((allocation, index) => ({
											id: `${order.id}:payment:${index}`,
											orderId: order.id,
											restaurantId: data.branch.id,
											cashierId: data.operator.id,
											registerSessionId: data.register?.id ?? null,
											paymentConfigurationId: null,
											paymentAccountId: allocation.paymentAccountId,
											paymentAccountSnapshot: null,
											method: allocation.method,
											kind: 'payment',
											amount: Math.round(allocation.amount * 100),
											createdAt: now,
										})),
									};
									await offlineRepository.settleOrder(
										order.id,
										payments,
										result,
									);
								} else {
									result = await settleOrder.mutateAsync({
										branchId: data.branch.id,
										sessionId,
										orderId: payment.orderId,
										payments,
									});
									await refresh();
								}
								setPayment(null);
								setShowOrders(false);
								resetCart();
								playPosFeedback('payment', soundEnabled);
								setReceipt(result);
							} catch (cause) {
								playPosFeedback('error', soundEnabled);
								throw cause instanceof Error
									? cause
									: new Error(m.payment_failed());
							}
						}
					}}
				/>
			)}
			{registerMode === 'open' && (
				<OpenRegisterDialog
					countingEnabled={data.posCashCountingEnabled}
					onClose={() => setRegisterMode(null)}
					onSubmit={handleOpenRegister}
				/>
			)}
			{registerMode === 'close' && data.register && (
				<CloseRegisterDialog
					branchId={data.branch.id}
					sessionId={data.register.id}
					onClose={() => setRegisterMode(null)}
					onSubmit={handleCloseRegister}
				/>
			)}
			{pinAccessMode && (
				<PosPinDialog
					staff={switchableStaff}
					countingEnabled={data.posCashCountingEnabled}
					pending={unlockSession.isPending}
					error={unlockSession.isError ? unlockSession.error.message : ''}
					onClose={() => {
						unlockSession.reset();
						setPinAccessMode(null);
					}}
					onSubmit={handlePinAccess}
				/>
			)}
			{showBackofficeAuth && (
				<BackofficeReauthDialog
					siteKey={siteKey}
					onClose={() => setShowBackofficeAuth(false)}
					onAuthenticated={async () => {
						await router.invalidate({ sync: true });
						await navigate({ to: '/dashboard', replace: true });
					}}
				/>
			)}
			{receipt && (
				<ReceiptDialog
					order={receipt}
					data={data}
					onClose={() => setReceipt(null)}
				/>
			)}
			{cancelTarget && (
				<PosCancelOrderDialog
					order={cancelTarget}
					pending={cancelOrder.isPending}
					error={cancelError}
					onClose={() => {
						if (cancelOrder.isPending) return;
						cancelOrder.reset();
						setCancelError('');
						setCancelTarget(null);
					}}
					onConfirm={async (confirmation) => {
						setCancelError('');
						try {
							await cancelOrder.mutateAsync({
								id: cancelTarget.id,
								branchId: data.branch.id,
								sessionId,
								confirmation,
							});
							await refresh();
							resetCart();
							setCancelTarget(null);
							setFeedback(m.order_cancelled());
							playPosFeedback('success', soundEnabled);
						} catch (cause) {
							setCancelError(
								cause instanceof Error
									? cause.message
									: m.unable_update_order(),
							);
							playPosFeedback('error', soundEnabled);
						}
					}}
				/>
			)}
		</div>
	);
}

function PosHome({
	data,
	feedback,
	soundEnabled,
	onSoundChange,
	onOpenRegister,
	onCloseRegister,
	onSwitchStaff,
	onBackoffice,
	onLockBackoffice,
	lockPending,
	lockError,
	authPending,
	authError,
	onOperatorLogin,
	openPending,
	onEnter,
}: {
	data: PosData;
	feedback: string;
	soundEnabled: boolean;
	onSoundChange: (enabled: boolean) => void;
	onOpenRegister: () => void;
	onCloseRegister: () => void;
	onSwitchStaff: () => void;
	onBackoffice: () => void;
	onLockBackoffice: () => void;
	lockPending: boolean;
	lockError: string;
	authPending: boolean;
	authError: string;
	onOperatorLogin: (
		userId: string,
		pin: string,
		openingFloat: number,
	) => Promise<void>;
	openPending: boolean;
	onEnter: () => void;
}) {
	const terminal = registeredTerminalIdentity(data.terminal);
	const [now, setNow] = useState<Date | null>(null);
	const [backdrop, setBackdrop] = useState<string | null>(null);
	useEffect(() => {
		setNow(new Date());
		setBackdrop(
			posHomeBackdrops[Math.floor(Math.random() * posHomeBackdrops.length)],
		);
		const interval = window.setInterval(() => setNow(new Date()), 1000);
		return () => window.clearInterval(interval);
	}, []);
	const time = now?.toLocaleTimeString([], {
		timeZone: data.branch.timeZone,
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
		hour12: data.branch.timeFormat === '12h',
	});
	const date = now?.toLocaleDateString([], {
		timeZone: data.branch.timeZone,
		weekday: 'long',
		month: 'long',
		day: 'numeric',
	});
	return (
		<div className="relative isolate min-h-screen overflow-hidden bg-secondary p-4 text-neutral-900 sm:p-6">
			{backdrop && (
				<div
					aria-hidden="true"
					className="absolute -inset-8 -z-20 scale-105 bg-cover bg-center opacity-75 blur-[5px]"
					style={{ backgroundImage: `url("${backdrop}")` }}
				/>
			)}
			<div
				aria-hidden="true"
				className="absolute inset-0 -z-10 bg-gradient-to-br from-black/85 via-black/45 to-black/80"
			/>
			<header className="relative z-10 mx-auto flex max-w-6xl justify-end gap-2">
				<button
					type="button"
					onClick={() => onSoundChange(!soundEnabled)}
					className="grid size-10 place-items-center rounded-ui border border-white/20 bg-black/25 text-white backdrop-blur-md transition hover:bg-black/40"
					aria-label={soundEnabled ? m.sound_on() : m.sound_off()}
				>
					{soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
				</button>
				<button
					type="button"
					onClick={onBackoffice}
					className="inline-flex h-10 items-center gap-2 rounded-ui border border-white/20 bg-black/25 px-3 text-sm font-bold text-white backdrop-blur-md transition hover:bg-black/40"
				>
					{data.posLocked ? <LockKeyhole size={16} /> : <ArrowLeft size={16} />}
					{data.posLocked ? m.unlock_backoffice() : m.backoffice()}
				</button>
			</header>
			<main className="relative z-10 mx-auto grid min-h-[calc(100vh-6.5rem)] max-w-xs place-items-center py-5">
				<div className="w-full">
					<section className="overflow-hidden rounded-ui border border-white/30 bg-white/95 shadow-2xl backdrop-blur-xl">
						<div className="border-b border-neutral-200 px-5 py-6 text-center">
							<PosRestaurantLogo
								name={data.business.name}
								logoUrl={data.business.logoUrl}
								size="lock"
							/>
							<p className="mt-3 truncate text-sm font-black text-neutral-900">
								{data.business.name}
							</p>
							<div className="mt-3 rounded-xl bg-neutral-100 px-3 py-2">
								<p className="text-xs font-black uppercase tracking-wider text-brand">
									{m.terminal_identity({ code: terminal.code })}
								</p>
								<p className="mt-0.5 truncate text-sm font-bold text-neutral-700">
									{terminal.name}
								</p>
							</div>
							<p className="mt-4 font-mono text-3xl font-black tabular-nums tracking-tight text-neutral-950">
								{time ?? '--:--:--'}
							</p>
							<p className="mt-1 text-xs font-semibold text-neutral-500">
								{date}
							</p>
						</div>
						<div className="p-5">
							{!data.operatorAuthenticated ? (
								<StaffLoginForm
									staff={data.posStaff}
									countingEnabled={data.posCashCountingEnabled}
									pending={authPending}
									error={authError}
									onSubmit={onOperatorLogin}
								/>
							) : data.register ? (
								<div className="space-y-2">
									<button
										type="button"
										onClick={onEnter}
										className="h-12 w-full rounded-ui bg-brand px-5 text-sm font-black text-white transition hover:bg-brand-dark active:scale-[.99]"
									>
										{m.enter_pos()}
									</button>
									<button
										type="button"
										onClick={onCloseRegister}
										className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-ui border border-red-200 bg-white px-5 text-sm font-bold text-red-700 transition hover:bg-red-50"
									>
										<CircleStop size={17} /> {m.close_register()}
									</button>
								</div>
							) : (
								<button
									type="button"
									onClick={onOpenRegister}
									disabled={openPending}
									className="h-12 w-full rounded-ui bg-brand px-5 text-sm font-black text-white shadow-sm transition hover:bg-brand-dark active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-40"
								>
									{openPending ? m.saving() : m.open_register()}
								</button>
							)}
							{data.operatorAuthenticated &&
								data.posStaff.some(
									(member) => member.id !== data.operator.id,
								) && (
									<button
										type="button"
										onClick={onSwitchStaff}
										className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-ui text-xs font-bold text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900"
									>
										<UserRound size={15} />
										{m.switch_staff()}
									</button>
								)}
							{(feedback || lockError) && (
								<p className="mt-3 rounded-ui bg-neutral-100 px-3 py-2 text-center text-xs font-bold text-neutral-700">
									{feedback || lockError}
								</p>
							)}
						</div>
					</section>
					{!data.posLocked && (
						<button
							type="button"
							disabled={lockPending}
							onClick={onLockBackoffice}
							className="mx-auto mt-3 flex h-9 items-center gap-2 rounded-ui px-3 text-xs font-bold text-white/85 transition hover:bg-black/25 hover:text-white disabled:opacity-50"
						>
							<LockKeyhole size={14} />
							{lockPending ? m.locking() : m.lock_backoffice()}
						</button>
					)}
				</div>
			</main>
		</div>
	);
}

function PosSelectMenu({
	value,
	options,
	placeholder,
	ariaLabel,
	icon,
	autoFocus,
	onChange,
}: {
	value: string;
	options: Array<{ id: string; name: string }>;
	placeholder: string;
	ariaLabel: string;
	icon: 'staff' | 'branch';
	autoFocus?: boolean;
	onChange: (value: string) => void;
}) {
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const selected = options.find((option) => option.id === value);

	useEffect(() => {
		if (!open) return;
		const closeOnOutsideClick = (event: PointerEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		};
		const closeOnEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(false);
		};
		document.addEventListener('pointerdown', closeOnOutsideClick);
		document.addEventListener('keydown', closeOnEscape);
		return () => {
			document.removeEventListener('pointerdown', closeOnOutsideClick);
			document.removeEventListener('keydown', closeOnEscape);
		};
	}, [open]);

	return (
		<div ref={rootRef} className="relative">
			<button
				type="button"
				autoFocus={autoFocus}
				aria-label={ariaLabel}
				aria-haspopup="listbox"
				aria-expanded={open}
				onClick={() => setOpen((current) => !current)}
				className="flex h-11 w-full items-center gap-3 rounded-xl border border-neutral-200 bg-white px-3 text-left text-sm font-bold text-neutral-700 shadow-sm transition hover:border-neutral-300 hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/15"
			>
				<span className="grid size-7 shrink-0 place-items-center rounded-md border border-neutral-200 bg-white text-brand">
					{icon === 'staff' ? (
						<UserRound aria-hidden="true" size={14} />
					) : (
						<MapPin aria-hidden="true" size={14} />
					)}
				</span>
				<span
					className={`min-w-0 flex-1 truncate ${
						selected ? 'text-neutral-800' : 'text-neutral-400'
					}`}
				>
					{selected?.name ?? placeholder}
				</span>
				<ChevronDown
					aria-hidden="true"
					size={14}
					className={`shrink-0 text-neutral-400 transition-transform ${
						open ? 'rotate-180' : ''
					}`}
				/>
			</button>
			{open && (
				<div
					role="listbox"
					aria-label={ariaLabel}
					className="absolute left-0 right-0 top-full z-[70] mt-2 max-h-60 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1.5 shadow-xl shadow-black/10"
				>
					{options.map((option) => {
						const optionSelected = option.id === value;
						return (
							<button
								key={option.id}
								type="button"
								role="option"
								aria-selected={optionSelected}
								onClick={() => {
									onChange(option.id);
									setOpen(false);
								}}
								className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition ${
									optionSelected
										? 'bg-brand/10 font-semibold text-brand-dark'
										: 'text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'
								}`}
							>
								<span className="grid size-7 shrink-0 place-items-center rounded-md border border-neutral-200 bg-white text-[10px] font-bold uppercase text-neutral-500">
									{icon === 'staff' ? (
										option.name.trim().slice(0, 1) || '?'
									) : (
										<MapPin aria-hidden="true" size={13} />
									)}
								</span>
								<span className="min-w-0 flex-1 truncate">{option.name}</span>
								{optionSelected && <Check aria-hidden="true" size={15} />}
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
}

function StaffLoginForm({
	staff,
	countingEnabled,
	pending,
	error,
	onSubmit,
}: {
	staff: PosData['posStaff'];
	countingEnabled: boolean;
	pending: boolean;
	error: string;
	onSubmit: (
		userId: string,
		pin: string,
		openingFloat: number,
	) => Promise<void>;
}) {
	const [userId, setUserId] = useState('');
	const [pin, setPin] = useState('');
	const [openingFloat, setOpeningFloat] = useState('0');
	const resolvedOpeningFloat = Number(openingFloat);
	const canSubmit = canSubmitCashierLogin({
		userId,
		pin,
		openingFloat: resolvedOpeningFloat,
		countingEnabled,
		pending,
	});
	return (
		<form
			onSubmit={async (event) => {
				event.preventDefault();
				if (!canSubmit) return;
				try {
					await onSubmit(userId, pin, resolvedOpeningFloat);
				} catch {
					// The mutation error is rendered inline.
				}
			}}
			className="space-y-3"
		>
			<div className="block text-sm font-bold text-neutral-800">
				<p>{m.staff_member()}</p>
				<div className="mt-1.5">
					<PosSelectMenu
						value={userId}
						options={staff}
						placeholder={m.select_your_name()}
						ariaLabel={m.staff_member()}
						icon="staff"
						autoFocus
						onChange={setUserId}
					/>
				</div>
			</div>
			<label className="block text-sm font-bold text-neutral-800">
				{m.cashier_pin()}
				<input
					type="password"
					inputMode="numeric"
					autoComplete="current-password"
					value={pin}
					maxLength={8}
					onChange={(event) =>
						setPin(event.target.value.replace(/\D/g, '').slice(0, 8))
					}
					className="mt-1.5 h-11 w-full rounded-xl border border-neutral-300 bg-white px-4 text-center font-mono text-lg font-black tracking-[.3em] text-neutral-900 outline-none focus:border-brand focus:ring-3 focus:ring-brand/10"
				/>
			</label>
			{countingEnabled && (
				<label className="block text-sm font-bold text-neutral-800">
					{m.opening_cash_float()}
					<input
						type="number"
						inputMode="decimal"
						min="0"
						max="100000"
						step="0.01"
						value={openingFloat}
						onChange={(event) => setOpeningFloat(event.target.value)}
						className="mt-1.5 h-11 w-full rounded-xl border border-neutral-300 bg-white px-4 text-neutral-900 outline-none focus:border-brand focus:ring-3 focus:ring-brand/10"
					/>
				</label>
			)}
			{error && (
				<p
					role="alert"
					className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-800"
				>
					{error}
				</p>
			)}
			<button
				type="submit"
				disabled={!canSubmit}
				className="h-12 w-full rounded-xl bg-brand text-sm font-black text-white shadow-lg shadow-orange-500/20 disabled:opacity-40"
			>
				{pending ? m.checking_pin() : m.continue()}
			</button>
		</form>
	);
}

function PosPinDialog({
	staff,
	countingEnabled,
	pending,
	error,
	onClose,
	onSubmit,
}: {
	staff: PosData['posStaff'];
	countingEnabled: boolean;
	pending: boolean;
	error: string;
	onClose: () => void;
	onSubmit: (credentials: {
		userId: string;
		pin: string;
		openingFloat?: number;
	}) => Promise<void>;
}) {
	const [userId, setUserId] = useState('');
	const [pin, setPin] = useState('');
	const [openingFloat, setOpeningFloat] = useState('0');
	const resolvedOpeningFloat = Number(openingFloat);
	const canSubmit = canSubmitCashierLogin({
		userId,
		pin,
		openingFloat: resolvedOpeningFloat,
		countingEnabled,
		pending,
	});
	const submit = async () => {
		if (!canSubmit) return;
		try {
			await onSubmit({
				userId,
				pin,
				openingFloat: resolvedOpeningFloat,
			});
		} catch {
			// The mutation error is rendered inline without dismissing the keypad.
		}
	};
	return (
		<div
			className="fixed inset-0 z-50 grid place-items-center bg-neutral-950/55 p-4 backdrop-blur-sm"
			role="dialog"
			aria-modal="true"
			aria-labelledby="pos-pin-title"
		>
			<div className="w-full max-w-xs rounded-2xl bg-white p-4 text-neutral-900 shadow-2xl">
				<div className="flex items-center justify-between gap-4">
					<h2 id="pos-pin-title" className="text-lg font-black">
						{m.switch_staff()}
					</h2>
					<button
						type="button"
						onClick={onClose}
						className="grid size-9 shrink-0 place-items-center rounded-xl bg-neutral-100 text-neutral-700"
						aria-label={m.close()}
					>
						<X size={18} />
					</button>
				</div>
				<div className="mt-4">
					<PosSelectMenu
						value={userId}
						options={staff}
						placeholder={m.select_your_name()}
						ariaLabel={m.staff_member()}
						icon="staff"
						autoFocus
						onChange={setUserId}
					/>
				</div>
				<PosPinField
					label={m.enter_your_pin()}
					value={pin}
					onChange={setPin}
					onKeyDown={(event) => {
						if (event.key === 'Enter') void submit();
					}}
				/>
				{countingEnabled && (
					<label className="mt-4 block text-sm font-bold text-neutral-800">
						{m.opening_cash_float()}
						<input
							type="number"
							inputMode="decimal"
							min="0"
							max="100000"
							step="0.01"
							value={openingFloat}
							onChange={(event) => setOpeningFloat(event.target.value)}
							className="mt-1.5 h-11 w-full rounded-xl border border-neutral-300 bg-white px-4 text-neutral-900 outline-none focus:border-brand focus:ring-3 focus:ring-brand/10"
						/>
					</label>
				)}
				{error && (
					<p
						role="alert"
						className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-center text-sm font-bold text-red-800"
					>
						{error}
					</p>
				)}
				<button
					type="button"
					disabled={!canSubmit}
					onClick={() => void submit()}
					className="mt-4 h-11 w-full rounded-xl bg-brand text-sm font-black text-white shadow-lg shadow-orange-500/20 disabled:cursor-not-allowed disabled:opacity-40"
				>
					{pending ? m.checking_pin() : m.continue()}
				</button>
			</div>
		</div>
	);
}

function PosPinField({
	label,
	value,
	autoFocus,
	onChange,
	onKeyDown,
}: {
	label: string;
	value: string;
	autoFocus?: boolean;
	onChange: (value: string) => void;
	onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
}) {
	return (
		<label className="mt-4 block">
			<span className="text-xs font-black uppercase tracking-wider text-neutral-700">
				{label}
			</span>
			<span className="relative mt-2 block">
				<LockKeyhole
					aria-hidden="true"
					size={18}
					className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-brand"
				/>
				<input
					type="password"
					inputMode="numeric"
					autoComplete="current-password"
					autoFocus={autoFocus}
					value={value}
					maxLength={8}
					aria-label={label}
					placeholder="••••"
					onChange={(event) =>
						onChange(event.target.value.replace(/\D/g, '').slice(0, 8))
					}
					onKeyDown={onKeyDown}
					className="h-14 w-full rounded-xl border-2 border-neutral-300 bg-neutral-50 pl-12 pr-4 text-center font-mono text-2xl font-black tracking-[.3em] text-neutral-950 outline-none transition placeholder:text-neutral-400 focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/10"
				/>
			</span>
		</label>
	);
}

function BackofficeReauthDialog({
	siteKey,
	onClose,
	onAuthenticated,
}: {
	siteKey: string;
	onClose: () => void;
	onAuthenticated: () => Promise<void>;
}) {
	const turnstile = useRef<TurnstileInstance>(null);
	const [email, setEmail] = useState('');
	const [code, setCode] = useState('');
	const [turnstileToken, setTurnstileToken] = useState('');
	const [step, setStep] = useState<'email' | 'code'>('email');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const submit = async () => {
		if (busy) return;
		setBusy(true);
		setError('');
		try {
			if (step === 'email') {
				if (!turnstileToken) {
					setError(m.human_verification_required());
					return;
				}
				const normalizedEmail = email.trim().toLowerCase();
				const result = await authClient.emailOtp.sendVerificationOtp({
					email: normalizedEmail,
					type: 'sign-in',
					fetchOptions: {
						headers: { 'x-captcha-response': turnstileToken },
					},
				});
				if (result.error) {
					setError(result.error.message ?? m.unable_send_code());
					setTurnstileToken('');
					turnstile.current?.reset();
					return;
				}
				setEmail(normalizedEmail);
				setStep('code');
				return;
			}
			const result = await authClient.signIn.emailOtp({ email, otp: code });
			if (result.error) {
				setError(result.error.message ?? m.invalid_code());
				return;
			}
			await onAuthenticated();
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: step === 'email'
						? m.unable_send_code()
						: m.invalid_code(),
			);
		} finally {
			setBusy(false);
		}
	};
	return (
		<div
			className="fixed inset-0 z-[80] grid place-items-center bg-neutral-950/60 p-4 backdrop-blur-sm"
			role="dialog"
			aria-modal="true"
			aria-labelledby="backoffice-auth-title"
		>
			<section className="w-full max-w-md rounded-ui bg-white p-6 text-neutral-900 shadow-2xl">
				<div className="flex items-start justify-between gap-4">
					<div className="flex items-start gap-3">
						<span className="grid size-11 shrink-0 place-items-center rounded-ui bg-brand text-white">
							<LockKeyhole size={20} />
						</span>
						<div>
							<h2 id="backoffice-auth-title" className="text-lg font-black">
								{m.reauthenticate_backoffice()}
							</h2>
							<p className="mt-1 text-sm leading-5 text-neutral-500">
								{m.reauthenticate_backoffice_description()}
							</p>
						</div>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="grid size-9 shrink-0 place-items-center rounded-xl bg-neutral-100"
						aria-label={m.close()}
					>
						<X size={18} />
					</button>
				</div>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void submit();
					}}
					className="mt-6 space-y-4"
				>
					{step === 'email' ? (
						<>
							<label className="block text-sm font-bold">
								{m.email_address()}
								<span className="relative mt-2 block">
									<Mail
										size={18}
										className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400"
									/>
									<input
										type="email"
										required
										autoFocus
										autoComplete="email"
										disabled={busy}
										value={email}
										onChange={(event) => setEmail(event.target.value)}
										className="ui-control h-12 pl-11"
									/>
								</span>
							</label>
							<HumanVerification
								ref={turnstile}
								siteKey={siteKey}
								action="login_otp"
								onTokenChange={setTurnstileToken}
								onError={() => setError(m.human_verification_failed())}
							/>
						</>
					) : (
						<label className="block text-sm font-bold">
							{m.login_code()}
							<input
								inputMode="numeric"
								required
								autoFocus
								autoComplete="one-time-code"
								disabled={busy}
								minLength={6}
								maxLength={6}
								value={code}
								onChange={(event) =>
									setCode(event.target.value.replace(/\D/g, ''))
								}
								className="ui-control mt-2 h-14 text-center text-2xl font-bold tracking-[.5em]"
							/>
						</label>
					)}
					{error && (
						<p
							role="alert"
							className="rounded-ui bg-danger-tint p-3 text-sm font-semibold"
						>
							{error}
						</p>
					)}
					<button
						type="submit"
						disabled={
							busy ||
							!email.trim() ||
							(step === 'email' && !turnstileToken) ||
							(step === 'code' && code.length !== 6)
						}
						className="ui-button ui-button--primary h-12 w-full"
					>
						{busy && <LoaderCircle className="animate-spin" size={17} />}
						{busy
							? m.please_wait()
							: step === 'email'
								? m.email_me_code()
								: m.restore_backoffice_access()}
					</button>
				</form>
			</section>
		</div>
	);
}

function CartPanel({
	data,
	cart,
	setCart,
	ongoingOrder,
	orderType,
	setOrderType,
	floorId,
	tableId,
	onTable,
	customer,
	onCustomer,
	onClearCustomer,
	discountCode,
	discountDraft,
	setDiscountDraft,
	discountChecking,
	discountValidation,
	onApplyDiscount,
	notes,
	setNotes,
	kitchenNotes,
	setKitchenNotes,
	totals,
	lineUnitPrice,
	lineResolvedCost,
	hasInvalidPrice,
	feedback,
	pending,
	onHold,
	onSend,
	onPay,
	onCancelOngoing,
	onNewOrder,
}: {
	data: PosData;
	cart: CartLine[];
	setCart: React.Dispatch<React.SetStateAction<CartLine[]>>;
	ongoingOrder: PosOrder | null;
	orderType: OrderType;
	setOrderType: (value: OrderType) => void;
	floorId: string | null;
	tableId: string | null;
	onTable: () => void;
	customer: { id: string; name: string } | null;
	onCustomer: () => void;
	onClearCustomer: () => void;
	discountCode: string;
	discountDraft: string;
	setDiscountDraft: (value: string) => void;
	discountChecking: boolean;
	discountValidation: {
		valid: boolean;
		message: string;
		discount: { code: string } | null;
	} | null;
	onApplyDiscount: () => void;
	notes: string;
	setNotes: (value: string) => void;
	kitchenNotes: string;
	setKitchenNotes: (value: string) => void;
	totals: { subtotal: number; discountAmount: number; total: number };
	lineUnitPrice: (line: CartLine) => number;
	lineResolvedCost: (line: CartLine) => number;
	hasInvalidPrice: boolean;
	feedback: string;
	pending: boolean;
	onHold: () => void;
	onSend: () => void;
	onPay: () => void;
	onCancelOngoing: () => void;
	onNewOrder: () => void;
}) {
	const displayTotals = ongoingOrder
		? {
				subtotal: ongoingOrder.subtotal,
				discountAmount: ongoingOrder.discountAmount,
				total: ongoingOrder.total,
			}
		: totals;
	const selectedTable = data.tables.find((table) => table.id === tableId);
	const selectedFloor = data.floors.find(
		(floor) => floor.id === (selectedTable?.floorId ?? floorId),
	);
	const [orderDetailsOpen, setOrderDetailsOpen] = useState(false);
	return (
		<>
			<aside className="m-3 flex min-h-[65vh] flex-col overflow-hidden rounded-3xl border border-black/5 bg-white shadow-2xl shadow-secondary/10 lg:sticky lg:top-[84px] lg:order-1 lg:ml-4 lg:mr-0 lg:h-[calc(100vh-100px)]">
				<div className="border-b border-neutral-100 p-4">
					{ongoingOrder ? (
						<div className="flex items-center justify-between gap-3 rounded-2xl bg-amber-50 p-4">
							<div>
								<p className="text-xs font-bold uppercase tracking-wider text-amber-700">
									{m.ongoing_order()}
								</p>
								<p className="mt-1 font-mono text-xl font-black">
									{orderQueueReference(ongoingOrder.orderRef, ongoingOrder.id)}
								</p>
								<p className="mt-0.5 font-mono text-[10px] font-bold text-amber-700/70">
									{orderReference(ongoingOrder.orderRef, ongoingOrder.id)}
								</p>
								<p className="mt-1 text-xs text-amber-700">
									{m.ready_for_payment()}
								</p>
							</div>
							<span className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-amber-700 shadow-sm">
								{ongoingOrder.kitchenStatus?.replace('_', ' ') ?? m.to_cook()}
							</span>
						</div>
					) : (
						<>
							<div className="grid grid-cols-3 gap-2">
								{(
									[
										['dine_in', m.dine_in(), Utensils],
										['takeaway', m.takeaway(), ShoppingBag],
										['delivery', m.delivery(), CreditCard],
									] as const
								).map(([value, label, Icon]) => (
									<button
										key={value}
										type="button"
										onClick={() => setOrderType(value)}
										className={`min-h-12 rounded-2xl px-2 text-xs font-bold transition ${orderType === value ? 'bg-neutral-900 text-white shadow-sm' : 'bg-neutral-100 text-neutral-600'}`}
									>
										<Icon size={16} className="mx-auto mb-1" />
										{label}
									</button>
								))}
							</div>
							<div className="mt-3 flex gap-2">
								<button
									type="button"
									onClick={onCustomer}
									className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-left text-sm font-bold transition hover:border-brand"
								>
									<UserRound size={15} />
									<span className="truncate">
										{customer?.name ?? m.customer()}
									</span>
								</button>
								{customer && (
									<button
										type="button"
										onClick={onClearCustomer}
										aria-label="Remove customer"
										className="grid size-11 shrink-0 place-items-center rounded-xl bg-neutral-100 text-neutral-500"
									>
										<X size={15} />
									</button>
								)}
							</div>
							{orderType === 'dine_in' && (
								<button
									type="button"
									disabled={!data.floors.length || !data.tables.length}
									onClick={onTable}
									className={`mt-2 flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
										selectedTable
											? 'border-brand/40 bg-brand/5'
											: 'border-neutral-200 bg-white hover:border-brand'
									}`}
								>
									<span
										className={`grid size-9 shrink-0 place-items-center rounded-xl ${
											selectedTable
												? 'bg-brand text-white'
												: 'bg-neutral-100 text-neutral-500'
										}`}
									>
										<Armchair size={17} />
									</span>
									<span className="min-w-0 flex-1">
										<span className="block truncate text-sm font-bold">
											{selectedTable?.name ?? m.choose_table()}
										</span>
										<span className="mt-0.5 block truncate text-xs text-neutral-400">
											{selectedTable
												? `${selectedFloor?.name ?? ''} · ${m.seats_count({ count: selectedTable.seats })}`
												: data.tables.length
													? m.choose_table_hint()
													: m.no_tables_configured()}
										</span>
									</span>
									<span className="shrink-0 text-xs font-bold text-brand">
										{selectedTable ? m.change() : m.select()}
									</span>
								</button>
							)}
						</>
					)}
				</div>
				<div className="min-h-52 flex-1 overflow-y-auto">
					{ongoingOrder ? (
						<div className="divide-y divide-neutral-100">
							{ongoingOrder.lines.map((line) => (
								<div key={line.id} className="flex gap-3 p-4">
									<span className="grid size-9 shrink-0 place-items-center rounded-xl bg-neutral-100 text-sm font-bold">
										{line.quantity}
									</span>
									<div className="min-w-0 flex-1">
										<p className="text-sm font-bold">
											{contentText(line.itemName)}
										</p>
										{line.modifiers.length > 0 && (
											<p className="mt-1 text-xs text-neutral-400">
												{line.modifiers
													.map((modifier) => contentText(modifier.variantName))
													.join(', ')}
											</p>
										)}
									</div>
									<span className="font-mono text-sm font-semibold">
										${(line.lineTotal / 100).toFixed(2)}
									</span>
								</div>
							))}
						</div>
					) : cart.length ? (
						<div className="divide-y">
							{cart.map((line) => (
								<div key={line.key} className="p-4">
									<div className="flex gap-3">
										<div className="min-w-0 flex-1">
											<p className="truncate text-sm font-black">
												{contentText(line.item.name)}
											</p>
											{line.variantIds.length ? (
												<p className="mt-1 text-xs text-neutral-400">
													{line.variantIds
														.flatMap((id) => {
															const variant = data.variants.find(
																(candidate) => candidate.id === id,
															);
															return variant ? [contentText(variant.name)] : [];
														})
														.join(', ')}
												</p>
											) : null}
											{line.item.adjustablePrice ? (
												<label className="mt-1 inline-flex items-center rounded-lg bg-brand/10 px-2 py-1 font-mono text-sm font-bold text-brand ring-1 ring-brand/15 focus-within:ring-2">
													<span>$</span>
													<input
														type="number"
														min={lineResolvedCost(line) / 100}
														step="0.01"
														aria-label={`${contentText(line.item.name)} price`}
														value={
															line.priceOverride ??
															(lineUnitPrice(line) / 100).toFixed(2)
														}
														onFocus={(event) => event.currentTarget.select()}
														onChange={(event) =>
															setCart((current) =>
																current.map((item) =>
																	item.key === line.key
																		? {
																				...item,
																				priceOverride:
																					event.target.value === ''
																						? null
																						: Number(event.target.value),
																			}
																		: item,
																),
															)
														}
														className="w-20 bg-transparent outline-none"
													/>
												</label>
											) : (
												<p className="mt-1 font-mono text-sm font-bold text-brand">
													${(lineUnitPrice(line) / 100).toFixed(2)}
												</p>
											)}
											{line.priceOverride !== null &&
												Math.round(line.priceOverride * 100) <
													lineResolvedCost(line) && (
													<p className="mt-1 text-xs font-semibold text-red-600">
														{m.minimum_resolved_cost({
															amount: (lineResolvedCost(line) / 100).toFixed(2),
														})}
													</p>
												)}
										</div>
										<button
											type="button"
											onClick={() =>
												setCart((current) =>
													current.filter((item) => item.key !== line.key),
												)
											}
											className="grid size-9 place-items-center rounded-lg text-red-500"
										>
											<Trash2 size={15} />
										</button>
									</div>
									<div className="mt-3 flex items-center gap-2">
										<button
											type="button"
											onClick={() =>
												setCart((current) =>
													current.map((item) =>
														item.key === line.key
															? {
																	...item,
																	quantity: Math.max(1, item.quantity - 1),
																}
															: item,
													),
												)
											}
											className="grid size-10 place-items-center rounded-xl bg-neutral-100"
										>
											<Minus size={15} />
										</button>
										<span className="w-8 text-center text-sm font-black">
											{line.quantity}
										</span>
										<button
											type="button"
											onClick={() =>
												setCart((current) =>
													current.map((item) =>
														item.key === line.key
															? { ...item, quantity: item.quantity + 1 }
															: item,
													),
												)
											}
											className="grid size-10 place-items-center rounded-xl bg-neutral-100"
										>
											<Plus size={15} />
										</button>
									</div>
								</div>
							))}
						</div>
					) : (
						<div className="grid h-full min-h-64 place-items-center p-8 text-center text-neutral-400">
							<div>
								<ShoppingBag className="mx-auto" size={30} />
								<p className="mt-3 text-sm font-bold">{m.cart_empty()}</p>
								<p className="mt-1 text-xs">{m.tap_item_to_add()}</p>
							</div>
						</div>
					)}
				</div>
				<div className="space-y-3 border-t border-neutral-100 p-4">
					{!ongoingOrder && (
						<button
							type="button"
							onClick={() => setOrderDetailsOpen(true)}
							className="flex w-full items-center gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3 text-left transition hover:border-brand/40"
						>
							<span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-brand shadow-sm">
								<ReceiptText size={16} />
							</span>
							<span className="min-w-0 flex-1">
								<span className="block text-sm font-bold">
									{m.order_details()}
								</span>
								<span className="mt-0.5 block truncate text-xs text-neutral-400">
									{[
										discountCode,
										notes && m.order_notes(),
										kitchenNotes && m.kitchen_notes(),
									]
										.filter(Boolean)
										.join(' · ') || m.order_details_hint()}
								</span>
							</span>
							<span className="text-xs font-bold text-brand">{m.edit()}</span>
						</button>
					)}
					<div className="space-y-1 text-sm">
						<div className="flex justify-between text-neutral-500">
							<span>{m.subtotal()}</span>
							<span>${(displayTotals.subtotal / 100).toFixed(2)}</span>
						</div>
						{displayTotals.discountAmount > 0 && (
							<div className="flex justify-between text-green-700">
								<span>{m.discount()}</span>
								<span>-${(displayTotals.discountAmount / 100).toFixed(2)}</span>
							</div>
						)}
						<div className="flex justify-between pt-1 text-xl font-bold">
							<span>{m.total()}</span>
							<span>${(displayTotals.total / 100).toFixed(2)}</span>
						</div>
					</div>
					{feedback && (
						<p className="rounded-xl bg-brand/10 p-3 text-xs font-bold text-brand-dark">
							{feedback}
						</p>
					)}
					{!data.register && (
						<p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">
							{m.open_register_to_order()}
						</p>
					)}
					{ongoingOrder ? (
						<div className="grid grid-cols-[auto_auto_1fr] gap-2">
							<button
								type="button"
								disabled={pending || !data.register}
								onClick={onCancelOngoing}
								className="inline-flex h-13 items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-3 text-sm font-bold text-red-700 disabled:opacity-40"
							>
								<CircleStop size={16} /> {m.cancel()}
							</button>
							<button
								type="button"
								onClick={onNewOrder}
								className="h-13 rounded-2xl bg-neutral-100 px-4 text-sm font-bold text-neutral-600"
							>
								{m.new_order()}
							</button>
							<button
								type="button"
								disabled={pending || !data.register}
								onClick={onPay}
								className="inline-flex h-13 items-center justify-center gap-2 rounded-2xl bg-brand px-5 text-sm font-bold text-white disabled:opacity-40"
							>
								<Banknote size={17} /> {m.pay()} · $
								{(displayTotals.total / 100).toFixed(2)}
							</button>
						</div>
					) : (
						<div className="grid grid-cols-[72px_1fr_1fr] gap-2">
							<button
								type="button"
								disabled={
									!cart.length || pending || hasInvalidPrice || !data.register
								}
								onClick={onHold}
								className="min-h-13 rounded-2xl bg-neutral-100 text-xs font-bold text-neutral-600 disabled:opacity-40"
							>
								<Pause size={15} className="mx-auto mb-1" /> {m.hold()}
							</button>
							<button
								type="button"
								disabled={
									!cart.length || pending || hasInvalidPrice || !data.register
								}
								onClick={onSend}
								className="inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-neutral-900 px-3 text-xs font-bold text-white disabled:opacity-40"
							>
								<ChefHat size={16} /> {m.send_to_kitchen()}
							</button>
							<button
								type="button"
								disabled={
									!cart.length || pending || hasInvalidPrice || !data.register
								}
								onClick={onPay}
								className="inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-brand px-3 text-xs font-bold text-white disabled:opacity-40"
							>
								<Banknote size={16} /> {m.pay()}
							</button>
						</div>
					)}
				</div>
			</aside>
			{orderDetailsOpen && (
				<OrderDetailsDialog
					discountCode={discountCode}
					discountDraft={discountDraft}
					setDiscountDraft={setDiscountDraft}
					discountChecking={discountChecking}
					discountValidation={discountValidation}
					onApplyDiscount={onApplyDiscount}
					notes={notes}
					setNotes={setNotes}
					kitchenNotes={kitchenNotes}
					setKitchenNotes={setKitchenNotes}
					onClose={() => setOrderDetailsOpen(false)}
				/>
			)}
		</>
	);
}

function OrderDetailsDialog({
	discountCode,
	discountDraft,
	setDiscountDraft,
	discountChecking,
	discountValidation,
	onApplyDiscount,
	notes,
	setNotes,
	kitchenNotes,
	setKitchenNotes,
	onClose,
}: {
	discountCode: string;
	discountDraft: string;
	setDiscountDraft: (value: string) => void;
	discountChecking: boolean;
	discountValidation: {
		valid: boolean;
		message: string;
		discount: { code: string } | null;
	} | null;
	onApplyDiscount: () => void;
	notes: string;
	setNotes: (value: string) => void;
	kitchenNotes: string;
	setKitchenNotes: (value: string) => void;
	onClose: () => void;
}) {
	return (
		<Modal title={m.order_details()} onClose={onClose} wide>
			<div className="space-y-5 p-5">
				<div>
					<p className="mb-2 text-xs font-black uppercase tracking-wider text-neutral-400">
						{m.discount_code()}
					</p>
					<div className="flex gap-2">
						<label className="relative min-w-0 flex-1">
							<input
								value={discountDraft}
								onChange={(event) =>
									setDiscountDraft(event.target.value.toUpperCase())
								}
								placeholder={m.discount_code()}
								className="h-12 w-full rounded-xl border px-3 pr-9 text-sm font-semibold uppercase outline-none focus:border-brand"
							/>
							{discountChecking && (
								<LoaderCircle
									size={15}
									className="absolute right-3 top-4 animate-spin text-neutral-400"
								/>
							)}
							{!discountChecking &&
								discountDraft.trim() &&
								discountValidation && (
									<span
										className={`absolute right-3 top-3.5 text-sm font-black ${discountValidation.valid ? 'text-emerald-600' : 'text-red-500'}`}
									>
										{discountValidation.valid ? '✓' : '×'}
									</span>
								)}
						</label>
						<button
							type="button"
							disabled={
								discountChecking ||
								(Boolean(discountDraft.trim()) && !discountValidation?.valid)
							}
							onClick={onApplyDiscount}
							className="h-12 rounded-xl bg-neutral-900 px-5 text-xs font-black text-white disabled:opacity-40"
						>
							{m.apply()}
						</button>
					</div>
					{discountDraft.trim() && !discountChecking && discountValidation && (
						<p
							className={`mt-2 text-xs font-semibold ${discountValidation.valid ? 'text-emerald-700' : 'text-red-600'}`}
						>
							{discountValidation.message}
							{discountCode &&
							discountCode.toLowerCase() === discountDraft.trim().toLowerCase()
								? ` · ${m.applied()}`
								: ''}
						</p>
					)}
				</div>
				<label className="block text-sm font-bold">
					{m.order_notes()}
					<textarea
						value={notes}
						onChange={(event) => setNotes(event.target.value)}
						placeholder={m.order_notes()}
						className="mt-2 min-h-24 w-full rounded-xl border p-3 text-sm outline-none focus:border-brand"
					/>
				</label>
				<label className="block text-sm font-bold text-amber-900">
					{m.kitchen_notes()}
					<textarea
						value={kitchenNotes}
						onChange={(event) => setKitchenNotes(event.target.value)}
						placeholder={m.kitchen_notes()}
						className="mt-2 min-h-24 w-full rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm outline-none focus:border-amber-400"
					/>
				</label>
			</div>
			<div className="flex justify-end border-t bg-neutral-50 p-4">
				<button
					type="button"
					onClick={onClose}
					className="h-11 rounded-xl bg-brand px-5 text-sm font-bold text-white"
				>
					{m.done_editing()}
				</button>
			</div>
		</Modal>
	);
}

function TablePickerDialog({
	data,
	floorId,
	tableId,
	onClose,
	onSelect,
}: {
	data: PosData;
	floorId: string | null;
	tableId: string | null;
	onClose: () => void;
	onSelect: (floorId: string, tableId: string) => void;
}) {
	const selectedTable = data.tables.find((table) => table.id === tableId);
	const initialFloorId =
		data.floors.find(
			(floor) => floor.id === (selectedTable?.floorId ?? floorId),
		)?.id ??
		data.floors.find((floor) =>
			data.tables.some((table) => table.floorId === floor.id),
		)?.id ??
		data.floors[0]?.id ??
		'';
	const [activeFloorId, setActiveFloorId] = useState(initialFloorId);
	const floorTables = data.tables.filter(
		(table) => table.floorId === activeFloorId,
	);
	return (
		<Modal title={m.choose_table()} onClose={onClose} wide>
			<div className="border-b bg-neutral-50 px-4 py-3">
				<p className="mb-2 text-[10px] font-black uppercase tracking-[0.12em] text-neutral-400">
					{m.select_floor()}
				</p>
				<div className="flex gap-2 overflow-x-auto">
					{data.floors.map((floor) => {
						const tableCount = data.tables.filter(
							(table) => table.floorId === floor.id,
						).length;
						return (
							<button
								key={floor.id}
								type="button"
								onClick={() => setActiveFloorId(floor.id)}
								className={`shrink-0 rounded-xl px-3 py-2 text-left transition ${
									activeFloorId === floor.id
										? 'bg-neutral-900 text-white shadow-sm'
										: 'border bg-white text-neutral-600'
								}`}
							>
								<span className="block text-xs font-bold">{floor.name}</span>
								<span
									className={`mt-0.5 block text-[10px] ${
										activeFloorId === floor.id
											? 'text-white/55'
											: 'text-neutral-400'
									}`}
								>
									{m.tables_count({ count: tableCount })}
								</span>
							</button>
						);
					})}
				</div>
			</div>
			<div className="max-h-[55vh] min-h-64 overflow-y-auto p-4">
				{floorTables.length ? (
					<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
						{floorTables.map((table) => {
							const selected = table.id === tableId;
							return (
								<button
									key={table.id}
									type="button"
									onClick={() => onSelect(activeFloorId, table.id)}
									className={`relative min-h-28 rounded-2xl border p-3 text-left transition active:scale-[.98] ${
										selected
											? 'border-brand bg-brand/5 ring-2 ring-brand/15'
											: 'border-neutral-200 bg-white hover:border-brand/50 hover:shadow-sm'
									}`}
								>
									<span
										className={`grid size-9 place-items-center rounded-xl ${
											selected
												? 'bg-brand text-white'
												: 'bg-neutral-100 text-neutral-500'
										}`}
									>
										<Armchair size={17} />
									</span>
									<span className="mt-3 block truncate text-sm font-black">
										{table.name}
									</span>
									<span className="mt-0.5 block text-xs text-neutral-400">
										{m.seats_count({ count: table.seats })}
									</span>
									{selected && (
										<span className="absolute right-3 top-3 grid size-6 place-items-center rounded-full bg-brand text-white">
											<Check size={13} />
										</span>
									)}
								</button>
							);
						})}
					</div>
				) : (
					<div className="grid min-h-56 place-items-center text-center">
						<div>
							<span className="mx-auto grid size-14 place-items-center rounded-2xl bg-neutral-100 text-neutral-400">
								<Armchair size={24} />
							</span>
							<p className="mt-3 font-bold">{m.no_tables_on_floor()}</p>
							<p className="mt-1 text-sm text-neutral-400">
								{m.no_tables_on_floor_hint()}
							</p>
						</div>
					</div>
				)}
			</div>
			<div className="flex justify-end border-t bg-neutral-50 p-4">
				<button
					type="button"
					onClick={onClose}
					className="h-10 rounded-xl border bg-white px-4 text-sm font-bold"
				>
					{m.cancel()}
				</button>
			</div>
		</Modal>
	);
}

function ItemOptionsDialog({
	item,
	data,
	onClose,
	onAdd,
}: {
	item: PosItem;
	data: PosData;
	onClose: () => void;
	onAdd: (ids: string[]) => void;
}) {
	const [selected, setSelected] = useState<string[]>([]);
	const groups = data.variantGroups.filter((group) => group.itemId === item.id);
	return (
		<Modal title={contentText(item.name)} onClose={onClose}>
			<div className="max-h-[60vh] space-y-5 overflow-y-auto p-5">
				{groups.map((group) => {
					const options = data.variants.filter(
						(variant) => variant.groupId === group.id && variant.isAvailable,
					);
					return (
						<div key={group.id}>
							<p className="mb-2 text-sm font-black">
								{contentText(group.name) || m.options()}
							</p>
							<div className="grid gap-2">
								{options.map((option) => {
									const active = selected.includes(option.id);
									return (
										<button
											key={option.id}
											type="button"
											onClick={() =>
												setSelected((current) => {
													if (group.displayType === 'checkboxes')
														return active
															? current.filter((id) => id !== option.id)
															: [...current, option.id];
													const groupOptionIds = new Set(
														options.map((candidate) => candidate.id),
													);
													return [
														...current.filter((id) => !groupOptionIds.has(id)),
														option.id,
													];
												})
											}
											className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 text-left text-sm font-bold ${active ? 'border-brand bg-brand/10 text-brand' : ''}`}
										>
											<span
												className={`grid size-5 place-items-center ${group.displayType === 'checkboxes' ? 'rounded' : 'rounded-full'} border`}
											>
												{active && <Check size={13} />}
											</span>
											<span className="flex-1">{contentText(option.name)}</span>
											{option.salePrice !== null && (
												<span>
													{option.isAddonPrice ? '+' : ''}$
													{(option.salePrice / 100).toFixed(2)}
												</span>
											)}
										</button>
									);
								})}
							</div>
						</div>
					);
				})}
			</div>
			<div className="border-t p-4">
				<button
					type="button"
					onClick={() => onAdd(selected)}
					className="h-12 w-full rounded-xl bg-brand text-sm font-black text-white"
				>
					{m.add_to_order()}
				</button>
			</div>
		</Modal>
	);
}

function CustomerDialog({
	repository,
	operatorId,
	selectedCustomerId,
	onClose,
	onClear,
	onSelect,
	onSelectedCustomerChange,
}: {
	repository: PosOfflineRepository | null;
	operatorId: string;
	selectedCustomerId: string | null;
	onClose: () => void;
	onClear: () => void;
	onSelect: (value: PosCustomer) => void;
	onSelectedCustomerChange: (value: PosCustomer | null) => void;
}) {
	const [search, setSearch] = useState('');
	const [editingCustomer, setEditingCustomer] = useState<
		PosCustomer | null | undefined
	>(undefined);
	const [draft, setDraft] = useState({
		name: '',
		email: '',
		phone: '',
		notes: '',
	});
	const [formError, setFormError] = useState('');
	const [saving, setSaving] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const debouncedSearch = useDebouncedValue(search.trim());
	const [, setCustomerVersion] = useState(0);
	useEffect(() => {
		if (!repository) return;
		const subscription = repository.customers.subscribeChanges(() =>
			setCustomerVersion((value) => value + 1),
		);
		return () => subscription.unsubscribe();
	}, [repository]);
	const customerRows = repository
		? repository.listCustomers(debouncedSearch).map((document) => ({
				...document,
				bannedAt: document.bannedAt ? new Date(document.bannedAt) : null,
				createdAt: new Date(document.createdAt),
			}))
		: [];
	const beginCreate = () => {
		setEditingCustomer(null);
		setDraft({ name: '', email: '', phone: '', notes: '' });
		setFormError('');
		setConfirmDelete(false);
	};
	const beginEdit = (customer: PosCustomer) => {
		setEditingCustomer(customer);
		setDraft({
			name: customer.name,
			email: customer.email,
			phone: customer.phone,
			notes: customer.notes,
		});
		setFormError('');
		setConfirmDelete(false);
	};
	const editing = editingCustomer !== undefined;
	const canDelete = Boolean(
		editingCustomer &&
			editingCustomer.createdByUserId === operatorId &&
			!editingCustomer.hasOrders,
	);
	return (
		<Modal
			title={
				editing
					? editingCustomer
						? m.edit_customer()
						: m.new_customer()
					: m.attach_customer()
			}
			onClose={onClose}
			wide
		>
			{editing ? (
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						setFormError('');
						if (!draft.phone.trim() && !draft.email.trim()) {
							setFormError(m.customer_contact_required());
							return;
						}
						try {
							if (!repository)
								throw new Error('Offline customer storage is still starting');
							setSaving(true);
							const input = {
								name: draft.name.trim(),
								email: draft.email.trim().toLowerCase(),
								phone: draft.phone.trim(),
								notes: draft.notes.trim(),
							};
							if (editingCustomer) {
								const document = await repository.updateCustomer(
									editingCustomer.id,
									input,
								);
								if (!document)
									throw new Error('Customer not found on this device');
								const saved = {
									...document,
									bannedAt: document.bannedAt
										? new Date(document.bannedAt)
										: null,
									createdAt: new Date(document.createdAt),
								};
								if (selectedCustomerId === saved.id)
									onSelectedCustomerChange(saved);
							} else {
								const document = await repository.createCustomer({
									operatorId,
									...input,
								});
								const created = {
									...document,
									bannedAt: null,
									createdAt: new Date(document.createdAt),
								};
								onSelect(created);
								return;
							}
							setEditingCustomer(undefined);
						} catch (cause) {
							setFormError(
								cause instanceof Error
									? cause.message
									: m.unable_save_customer(),
							);
						} finally {
							setSaving(false);
						}
					}}
				>
					<div className="max-h-[65vh] space-y-4 overflow-y-auto p-5">
						<p className="text-sm text-neutral-500">
							{m.customer_details_hint()}
						</p>
						<label className="block text-sm font-bold">
							{m.full_name()}
							<input
								autoFocus
								required
								maxLength={100}
								value={draft.name}
								onChange={(event) =>
									setDraft((value) => ({ ...value, name: event.target.value }))
								}
								className="mt-2 h-12 w-full rounded-xl border border-neutral-200 px-3 outline-none focus:border-brand"
							/>
						</label>
						<div className="grid gap-4 sm:grid-cols-2">
							<label className="block text-sm font-bold">
								{m.phone()}
								<input
									maxLength={40}
									value={draft.phone}
									onChange={(event) =>
										setDraft((value) => ({
											...value,
											phone: event.target.value,
										}))
									}
									className="mt-2 h-12 w-full rounded-xl border border-neutral-200 px-3 outline-none focus:border-brand"
								/>
							</label>
							<label className="block text-sm font-bold">
								{m.email()}
								<input
									type="email"
									value={draft.email}
									onChange={(event) =>
										setDraft((value) => ({
											...value,
											email: event.target.value,
										}))
									}
									className="mt-2 h-12 w-full rounded-xl border border-neutral-200 px-3 outline-none focus:border-brand"
								/>
							</label>
						</div>
						<label className="block text-sm font-bold">
							{m.notes()}
							<textarea
								maxLength={500}
								value={draft.notes}
								onChange={(event) =>
									setDraft((value) => ({ ...value, notes: event.target.value }))
								}
								className="mt-2 min-h-24 w-full rounded-xl border border-neutral-200 p-3 outline-none focus:border-brand"
							/>
						</label>
						{editingCustomer && (
							<div className="rounded-xl border border-neutral-200 p-3">
								<div className="flex flex-wrap gap-2">
									<button
										type="button"
										disabled={saving}
										onClick={async () => {
											setFormError('');
											try {
												if (!repository)
													throw new Error(
														'Offline customer storage is still starting',
													);
												setSaving(true);
												const status: PosCustomer['status'] =
													editingCustomer.status === 'banned'
														? 'active'
														: 'banned';
												await repository.setCustomerStatus(
													editingCustomer.id,
													status,
													operatorId,
												);
												const changed = {
													...editingCustomer,
													status,
													bannedAt: status === 'banned' ? new Date() : null,
												};
												setEditingCustomer(changed);
												if (selectedCustomerId === changed.id)
													onSelectedCustomerChange(
														status === 'banned' ? null : changed,
													);
											} catch (cause) {
												setFormError(
													cause instanceof Error
														? cause.message
														: m.unable_save_customer(),
												);
											} finally {
												setSaving(false);
											}
										}}
										className="inline-flex h-10 items-center gap-2 rounded-xl border border-amber-300 px-3 text-xs font-black text-amber-800 disabled:opacity-40"
									>
										<Ban size={15} />
										{editingCustomer.status === 'banned'
											? m.unban_customer()
											: m.ban_customer()}
									</button>
									<button
										type="button"
										disabled={!canDelete}
										onClick={() => setConfirmDelete(true)}
										className="inline-flex h-10 items-center gap-2 rounded-xl border border-red-200 px-3 text-xs font-black text-red-700 disabled:cursor-not-allowed disabled:opacity-35"
									>
										<Trash2 size={15} /> {m.delete_customer()}
									</button>
								</div>
								<p className="mt-2 text-xs text-neutral-500">
									{editingCustomer.hasOrders
										? m.delete_customer_blocked_orders()
										: m.cashier_delete_customer_hint()}
								</p>
								{confirmDelete && canDelete && (
									<div className="mt-3 rounded-xl bg-red-50 p-3">
										<p className="text-xs font-bold text-red-800">
											{m.delete_customer_description()}
										</p>
										<div className="mt-2 flex gap-2">
											<button
												type="button"
												onClick={() => setConfirmDelete(false)}
												className="h-9 rounded-lg border bg-white px-3 text-xs font-bold"
											>
												{m.cancel()}
											</button>
											<button
												type="button"
												disabled={saving}
												onClick={async () => {
													setFormError('');
													try {
														if (!repository)
															throw new Error(
																'Offline customer storage is still starting',
															);
														setSaving(true);
														await repository.deleteCustomer(editingCustomer.id);
														if (selectedCustomerId === editingCustomer.id)
															onSelectedCustomerChange(null);
														setEditingCustomer(undefined);
													} catch (cause) {
														setFormError(
															cause instanceof Error
																? cause.message
																: m.unable_delete_customer(),
														);
													} finally {
														setSaving(false);
													}
												}}
												className="h-9 rounded-lg bg-red-600 px-3 text-xs font-bold text-white disabled:opacity-40"
											>
												{saving ? m.saving() : m.delete()}
											</button>
										</div>
									</div>
								)}
							</div>
						)}
						{formError && (
							<p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
								{formError}
							</p>
						)}
					</div>
					<div className="flex justify-end gap-2 border-t bg-neutral-50 p-4">
						<button
							type="button"
							onClick={() => setEditingCustomer(undefined)}
							className="h-10 rounded-xl border bg-white px-4 text-sm font-bold"
						>
							{m.cancel()}
						</button>
						<button
							type="submit"
							disabled={saving || !draft.name.trim() || !repository}
							className="h-10 rounded-xl bg-brand px-4 text-sm font-black text-white disabled:opacity-40"
						>
							{saving
								? m.saving()
								: editingCustomer
									? m.save_customer()
									: m.add_customer()}
						</button>
					</div>
				</form>
			) : (
				<>
					<div className="border-b bg-neutral-50/70 p-5">
						<div className="mb-3 flex items-center justify-between gap-3">
							<p className="text-sm text-neutral-500">
								{m.find_customer_hint()}
							</p>
							<button
								type="button"
								onClick={beginCreate}
								className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl bg-brand px-3 text-xs font-black text-white"
							>
								<UserPlus size={15} /> {m.add_customer()}
							</button>
						</div>
						<label className="relative block rounded-2xl bg-white shadow-sm">
							<Search
								size={18}
								className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400"
							/>
							<input
								autoFocus
								value={search}
								onChange={(event) => setSearch(event.target.value)}
								placeholder={m.customer_search()}
								className="h-14 w-full rounded-2xl border border-neutral-200 bg-transparent pl-12 pr-11 text-sm outline-none focus:border-brand"
							/>
							{search !== debouncedSearch ? (
								<LoaderCircle
									size={17}
									className="absolute right-4 top-[18px] animate-spin text-neutral-400"
								/>
							) : null}
						</label>
					</div>
					<div className="max-h-[55vh] overflow-y-auto p-3">
						<button
							type="button"
							onClick={onClear}
							className={`mb-2 flex w-full items-center gap-3 rounded-2xl p-3 text-left transition ${selectedCustomerId === null ? 'bg-brand/10 ring-1 ring-brand/20' : 'hover:bg-neutral-50'}`}
						>
							<span className="grid size-11 place-items-center rounded-full bg-neutral-100 text-neutral-500">
								<UserRound size={18} />
							</span>
							<span className="min-w-0 flex-1">
								<span className="block text-sm font-black">{m.walk_in()}</span>
								<span className="mt-0.5 block text-xs text-neutral-400">
									{m.continue_without_customer()}
								</span>
							</span>
							{selectedCustomerId === null && (
								<Check size={18} className="text-brand" />
							)}
						</button>
						<div className="my-2 px-3 text-[11px] font-black uppercase tracking-[.14em] text-neutral-400">
							{search.trim() ? m.search_results() : m.recent_customers()}
						</div>
						{!repository && (
							<p className="m-2 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">
								Offline customer storage is starting…
							</p>
						)}
						<div className="grid gap-1">
							{customerRows.map((customer) => (
								<div
									key={customer.id}
									className={`flex items-center rounded-2xl transition ${customer.status === 'banned' ? 'bg-red-50/70' : selectedCustomerId === customer.id ? 'bg-brand/10 ring-1 ring-brand/20' : 'hover:bg-neutral-50'}`}
								>
									<button
										type="button"
										disabled={customer.status === 'banned'}
										onClick={() => onSelect(customer)}
										className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left disabled:cursor-not-allowed"
									>
										<span className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-orange-100 to-amber-50 text-sm font-black text-brand-dark">
											{customer.name
												.split(/\s+/)
												.slice(0, 2)
												.map((part) => part[0])
												.join('')
												.toUpperCase()}
										</span>
										<span className="min-w-0 flex-1">
											<span className="block truncate text-sm font-black">
												{customer.name}
											</span>
											<span className="mt-1 block truncate text-xs text-neutral-400">
												{[customer.phone, customer.email]
													.filter(Boolean)
													.join(' · ') || m.no_contact_details()}
											</span>
											{(customer.creditBalance > 0 ||
												customer.loyaltyPoints > 0) && (
												<span className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] font-bold">
													{customer.creditBalance > 0 && (
														<span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-violet-700">
															${(customer.creditBalance / 100).toFixed(2)}{' '}
															{m.customer_credit().toLowerCase()}
														</span>
													)}
													{customer.loyaltyPoints > 0 && (
														<span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-700">
															{customer.loyaltyPoints} {m.loyalty_points()}
														</span>
													)}
												</span>
											)}
										</span>
										{customer.status === 'banned' ? (
											<span className="rounded-lg bg-red-100 px-2 py-1 text-[10px] font-black uppercase text-red-700">
												{m.banned_customer()}
											</span>
										) : selectedCustomerId === customer.id ? (
											<Check size={18} className="text-brand" />
										) : null}
									</button>
									<button
										type="button"
										onClick={() => beginEdit(customer)}
										className="mr-2 grid size-9 shrink-0 place-items-center rounded-xl text-neutral-500 hover:bg-white hover:text-neutral-900"
										aria-label={`${m.edit_customer()}: ${customer.name}`}
									>
										<Pencil size={15} />
									</button>
								</div>
							))}
						</div>
						{repository && customerRows.length === 0 && (
							<div className="px-6 py-14 text-center text-neutral-400">
								<UserRound className="mx-auto" size={28} />
								<p className="mt-3 text-sm font-bold">
									{m.no_customers_found()}
								</p>
								<p className="mt-1 text-xs">{m.try_customer_search()}</p>
							</div>
						)}
					</div>
				</>
			)}
		</Modal>
	);
}

function OrdersDrawer({
	orders,
	activeOrderReplicas,
	repository,
	online,
	branchId,
	branchName,
	restaurantName,
	sessionId,
	soundEnabled,
	onClose,
	onRestore,
}: {
	orders: Array<PosActiveOrder | PosOrder>;
	activeOrderReplicas: PosOrderReplicaDocument[];
	repository: PosOfflineRepository | null;
	online: boolean;
	branchId: string;
	branchName: string;
	restaurantName: string;
	sessionId?: string;
	soundEnabled: boolean;
	onClose: () => void;
	onRestore: (id: string) => void;
}) {
	const queryClient = useQueryClient();
	const [tab, setTab] = useState<'active' | 'past'>('active');
	const [search, setSearch] = useState('');
	const [status, setStatus] = useState<
		'all' | 'completed' | 'cancelled' | 'refunded'
	>('all');
	const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
	const [showRefund, setShowRefund] = useState(false);
	const [showCancel, setShowCancel] = useState(false);
	const [showVerifyPayment, setShowVerifyPayment] = useState(false);
	const [refundError, setRefundError] = useState('');
	const [cancelError, setCancelError] = useState('');
	const [verifyPaymentError, setVerifyPaymentError] = useState('');
	const [feedback, setFeedback] = useState('');
	const [workflowPending, setWorkflowPending] = useState(false);
	const [refundReceipt, setRefundReceipt] = useState<RefundReceiptData | null>(
		null,
	);
	const debouncedSearch = useDebouncedValue(search.trim(), 250);
	const pastOrders = useInfiniteQuery(
		orpc.pos.listPastOrders.infiniteOptions({
			input: (cursor: string | null) => ({
				branchId,
				cursor: cursor ?? undefined,
				limit: 20,
				search: debouncedSearch,
				status,
			}),
			initialPageParam: null,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			enabled: tab === 'past' && online,
			retry: false,
			placeholderData: (previous) => previous,
		}),
	);
	const selectedActiveCandidate = orders.find(
		(order) => order.id === selectedOrderId,
	);
	const selectedActiveOrder =
		selectedActiveCandidate && isPosOrder(selectedActiveCandidate)
			? selectedActiveCandidate
			: undefined;
	const selectedLocalDocument = selectedOrderId
		? repository?.order(selectedOrderId)
		: undefined;
	const selectedLocalOrder = selectedLocalDocument
		? decodePosOfflineValue<PosOrder>(selectedLocalDocument.preview)
		: undefined;
	const selectedOrder = useQuery({
		...orpc.pos.getOrder.queryOptions({
			input: {
				branchId,
				orderId: selectedOrderId ?? 'pending',
			},
		}),
		enabled:
			Boolean(selectedOrderId) &&
			!selectedActiveOrder &&
			!selectedLocalOrder &&
			online,
		retry: false,
	});
	const selectedDetail =
		selectedLocalOrder ?? selectedActiveOrder ?? selectedOrder.data;
	const refund = useMutation(orpc.pos.refundOrder.mutationOptions());
	const cancel = useMutation(orpc.pos.cancelOrder.mutationOptions());
	const confirmPayment = useMutation(
		orpc.pos.confirmPendingPayment.mutationOptions(),
	);
	const pastRows = pastOrders.data?.pages.flatMap((page) => page.items) ?? [];
	const ensureLocalOrder = async (orderId: string) => {
		if (!repository)
			throw new Error('Offline storage is still starting. Try again.');
		if (repository.order(orderId)) return;
		const replica = activeOrderReplicas.find((order) => order.id === orderId);
		if (!replica)
			throw new Error('This order is not available offline on this terminal');
		await repository.importOrder(replica);
	};
	const selectTab = (value: 'active' | 'past') => {
		setTab(value);
		setSelectedOrderId(null);
		setShowRefund(false);
		setShowCancel(false);
		setShowVerifyPayment(false);
		setFeedback('');
	};
	const closeRefund = () => {
		if (refund.isPending) return;
		refund.reset();
		setRefundError('');
		setShowRefund(false);
	};
	const closeCancel = () => {
		if (cancel.isPending) return;
		cancel.reset();
		setCancelError('');
		setShowCancel(false);
	};
	const closeVerifyPayment = () => {
		if (confirmPayment.isPending) return;
		confirmPayment.reset();
		setVerifyPaymentError('');
		setShowVerifyPayment(false);
	};
	const showRefundReceipt = (order: PosOrder, refundId: string) => {
		const refundEvent = order.refunds.find((entry) => entry.id === refundId);
		if (!refundEvent) return;
		setRefundReceipt({
			restaurantName,
			branchName,
			orderReference: orderReference(order.orderRef, order.id),
			orderNumber: order.orderNumber,
			orderAlias: order.alias,
			refund: {
				id: refundEvent.id,
				amount: refundEvent.amount,
				destination: refundEvent.destination,
				createdAt: refundEvent.createdAt,
				cashierName: refundEvent.cashier?.name ?? '',
			},
			lines: refundEvent.lines.map((refundLine) => ({
				id: refundLine.id,
				name: contentText(
					order.lines.find((line) => line.id === refundLine.orderLineId)
						?.itemName ?? { en: m.order_refund() },
				),
				quantity: refundLine.quantity,
				amount: refundLine.amount,
			})),
		});
	};
	return (
		<div className="fixed inset-0 z-50">
			<button
				type="button"
				aria-label={m.close()}
				className="absolute inset-0 bg-black/35"
				onClick={onClose}
			/>
			<aside className="relative ml-auto flex h-full w-full max-w-lg flex-col overflow-hidden bg-white text-neutral-950 shadow-2xl">
				<div className="flex items-center justify-between border-b border-neutral-200 p-4">
					<div>
						<h2 className="text-lg font-black">{m.orders()}</h2>
						<p className="text-xs text-neutral-500">
							{tab === 'active'
								? m.held_ongoing()
								: m.past_order_count({
										count: online ? (pastOrders.data?.pages[0]?.total ?? 0) : 0,
									})}
						</p>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="grid size-10 place-items-center rounded-lg bg-neutral-100 text-neutral-700"
					>
						<X size={17} />
					</button>
				</div>

				<div className="grid grid-cols-2 gap-1 border-b border-neutral-200 bg-neutral-50 p-1.5">
					{(
						[
							['active', m.active_orders(), orders.length],
							[
								'past',
								m.past_orders(),
								online ? (pastOrders.data?.pages[0]?.total ?? 0) : 0,
							],
						] as const
					).map(([value, label, count]) => (
						<button
							key={value}
							type="button"
							onClick={() => selectTab(value)}
							className={`flex h-10 items-center justify-center gap-2 rounded-lg text-sm font-black transition ${
								tab === value
									? 'bg-white text-brand shadow-sm'
									: 'text-neutral-600 hover:text-neutral-950'
							}`}
						>
							{label}
							<span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-600">
								{count}
							</span>
						</button>
					))}
				</div>

				{tab === 'past' && !selectedOrderId && (
					<div className="space-y-3 border-b border-neutral-200 p-3">
						<label className="relative block">
							<span className="sr-only">{m.search()}</span>
							<Search
								size={16}
								className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
							/>
							<input
								type="search"
								disabled={!online}
								value={search}
								onChange={(event) => setSearch(event.target.value)}
								placeholder={m.search_past_orders()}
								className="h-11 w-full rounded-lg border border-neutral-300 bg-white pl-10 pr-10 text-sm font-semibold outline-none transition focus:border-brand focus:ring-3 focus:ring-brand/10"
							/>
							{online &&
								pastOrders.isFetching &&
								!pastOrders.isFetchingNextPage && (
									<LoaderCircle
										size={16}
										className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-brand"
									/>
								)}
						</label>
						<div className="flex gap-2 overflow-x-auto pb-1">
							{(
								[
									['all', m.all_past_orders()],
									['completed', m.completed()],
									['cancelled', m.cancelled()],
									['refunded', m.refunded()],
								] as const
							).map(([value, label]) => (
								<button
									key={value}
									type="button"
									onClick={() => setStatus(value)}
									className={`h-9 shrink-0 rounded-lg border px-3 text-xs font-bold transition ${
										status === value
											? 'border-brand bg-brand text-white'
											: 'border-neutral-200 bg-white text-neutral-700 hover:border-brand/40'
									}`}
								>
									{label}
								</button>
							))}
						</div>
					</div>
				)}

				<div className="min-h-0 flex-1 overflow-y-auto">
					{tab === 'active' && !selectedOrderId && (
						<div className="space-y-3 p-4">
							{orders.map((order) => (
								<ActiveOrderCard
									key={order.id}
									order={order}
									onRestore={() => onRestore(order.id)}
									onView={() => {
										setFeedback('');
										setSelectedOrderId(order.id);
									}}
								/>
							))}
							{orders.length === 0 && (
								<OrderDrawerEmpty
									icon={<ReceiptText size={26} />}
									message={m.no_active_orders()}
								/>
							)}
						</div>
					)}

					{selectedOrderId && (
						<>
							{!selectedDetail && selectedOrder.isPending && online && (
								<div className="grid min-h-64 place-items-center">
									<LoaderCircle className="animate-spin text-brand" size={24} />
								</div>
							)}
							{!selectedDetail && !online && (
								<OrderDrawerEmpty
									icon={<WifiOff size={26} />}
									message="No connection. This order is not stored on this terminal."
								/>
							)}
							{!selectedDetail && selectedOrder.isError && online && (
								<OrderDrawerEmpty
									icon={<ReceiptText size={26} />}
									message={selectedOrder.error.message}
								/>
							)}
							{selectedDetail && (
								<PastOrderDetail
									order={selectedDetail}
									feedback={feedback}
									onBack={() => {
										setSelectedOrderId(null);
										setFeedback('');
									}}
									onRefund={() => {
										refund.reset();
										setRefundError('');
										setShowRefund(true);
									}}
									onCancel={() => {
										cancel.reset();
										setCancelError('');
										setShowCancel(true);
									}}
									onVerifyPayment={() => {
										confirmPayment.reset();
										setVerifyPaymentError('');
										setShowVerifyPayment(true);
									}}
									verifyingPayment={confirmPayment.isPending}
									updatingKitchen={workflowPending}
									onKitchenStatus={async (kitchenStatus) => {
										setFeedback('');
										setWorkflowPending(true);
										try {
											const next = nextCashierKitchenState({
												orderStatus: selectedDetail.status,
												paymentStatus: selectedDetail.paymentStatus,
												kitchenStatus: selectedDetail.kitchenStatus,
												nextKitchenStatus: kitchenStatus,
											});
											await ensureLocalOrder(selectedDetail.id);
											await repository?.applyOrderWorkflow(
												selectedDetail.id,
												{ type: 'kitchen', kitchenStatus },
												{
													...selectedDetail,
													...next,
													completedAt:
														next.status === 'completed'
															? (selectedDetail.completedAt ?? new Date())
															: null,
													updatedAt: new Date(),
												},
											);
											setFeedback(m.order_status_updated());
											playPosFeedback('success', soundEnabled);
										} catch (cause) {
											playPosFeedback('error', soundEnabled);
											setFeedback(
												cause instanceof Error
													? cause.message
													: m.unable_update_order(),
											);
										} finally {
											setWorkflowPending(false);
										}
									}}
									serving={workflowPending}
									onServe={async () => {
										setFeedback('');
										setWorkflowPending(true);
										try {
											const next = nextOrderWorkflowState({
												action: 'mark_served',
												orderStatus: selectedDetail.status,
												paymentStatus: selectedDetail.paymentStatus,
												kitchenStatus: selectedDetail.kitchenStatus,
											});
											await ensureLocalOrder(selectedDetail.id);
											await repository?.applyOrderWorkflow(
												selectedDetail.id,
												{ type: 'serve' },
												{
													...selectedDetail,
													...next,
													completedAt: selectedDetail.completedAt ?? new Date(),
													updatedAt: new Date(),
												},
											);
											setFeedback(m.order_status_updated());
											playPosFeedback('success', soundEnabled);
										} catch (cause) {
											playPosFeedback('error', soundEnabled);
											setFeedback(
												cause instanceof Error
													? cause.message
													: m.unable_update_order(),
											);
										} finally {
											setWorkflowPending(false);
										}
									}}
									onPrintRefund={(refundId) =>
										showRefundReceipt(selectedDetail, refundId)
									}
								/>
							)}
						</>
					)}

					{tab === 'past' && !selectedOrderId && (
						<div className="space-y-3 p-4">
							{!online && (
								<OrderDrawerEmpty
									icon={<WifiOff size={26} />}
									message="No connection. Past orders are available when the backend is connected."
								/>
							)}
							{online && pastOrders.isPending && (
								<div className="grid min-h-64 place-items-center">
									<LoaderCircle className="animate-spin text-brand" size={24} />
								</div>
							)}
							{online && pastOrders.isError && (
								<OrderDrawerEmpty
									icon={<History size={26} />}
									message={pastOrders.error.message}
								/>
							)}
							{online &&
								pastRows.map(({ order, cashierName, customerName }) => (
									<button
										key={order.id}
										type="button"
										onClick={() => {
											setFeedback('');
											setSelectedOrderId(order.id);
										}}
										className="w-full rounded-xl border border-neutral-200 bg-white p-4 text-left transition hover:border-brand/40 hover:shadow-sm active:scale-[.99]"
									>
										<div className="flex items-start justify-between gap-3">
											<div className="min-w-0">
												<p className="truncate font-mono text-base font-black">
													{orderQueueReference(order.orderRef, order.id)}
												</p>
												<p className="mt-0.5 truncate font-mono text-[10px] font-bold text-neutral-400">
													{orderReference(order.orderRef, order.id)}
												</p>
												<p className="mt-1 truncate text-xs font-semibold text-neutral-500">
													{order.alias?.trim()
														? `${order.alias.trim()} · `
														: ''}
													{customerName ?? m.walk_in()} · {cashierName}
												</p>
											</div>
											<p className="shrink-0 font-mono font-black">
												${(order.total / 100).toFixed(2)}
											</p>
										</div>
										<div className="mt-3 flex items-center justify-between gap-3">
											<OrderStatusBadges order={order} />
											<span className="text-xs font-semibold text-neutral-500">
												{new Date(order.createdAt).toLocaleString()}
											</span>
										</div>
									</button>
								))}
							{online &&
								!pastOrders.isPending &&
								!pastOrders.isError &&
								pastRows.length === 0 && (
									<OrderDrawerEmpty
										icon={<History size={26} />}
										message={m.no_past_orders()}
									/>
								)}
							{online && pastOrders.hasNextPage && (
								<button
									type="button"
									disabled={pastOrders.isFetchingNextPage}
									onClick={() => void pastOrders.fetchNextPage()}
									className="h-11 w-full rounded-lg border border-neutral-300 bg-white text-sm font-bold text-neutral-800 disabled:opacity-50"
								>
									{pastOrders.isFetchingNextPage
										? m.loading_more()
										: m.load_more()}
								</button>
							)}
						</div>
					)}
				</div>
			</aside>
			{showRefund && selectedDetail && (
				<PosItemRefundDialog
					order={selectedDetail}
					pending={refund.isPending}
					error={refundError}
					onClose={closeRefund}
					onConfirm={async ({ items, confirmation, destination }) => {
						setRefundError('');
						try {
							const result = await refund.mutateAsync({
								id: selectedDetail.id,
								branchId,
								sessionId,
								items,
								confirmation,
								destination,
							});
							await Promise.all([
								queryClient.invalidateQueries({
									queryKey: orpc.pos.listPastOrders.key(),
								}),
								queryClient.invalidateQueries({
									queryKey: orpc.pos.listActiveOrders.key(),
								}),
								queryClient.invalidateQueries({
									queryKey: orpc.pos.registerSummary.key(),
								}),
							]);
							const refreshed = await selectedOrder.refetch();
							setShowRefund(false);
							setFeedback(m.order_refunded());
							if (refreshed.data)
								showRefundReceipt(refreshed.data, result.refundId);
							playPosFeedback('success', soundEnabled);
						} catch (cause) {
							playPosFeedback('error', soundEnabled);
							setRefundError(
								cause instanceof Error ? cause.message : m.payment_failed(),
							);
						}
					}}
				/>
			)}
			{showCancel && selectedDetail && (
				<PosCancelOrderDialog
					order={selectedDetail}
					pending={cancel.isPending}
					error={cancelError}
					onClose={closeCancel}
					onConfirm={async (confirmation) => {
						setCancelError('');
						try {
							await cancel.mutateAsync({
								id: selectedDetail.id,
								branchId,
								sessionId,
								confirmation,
							});
							await Promise.all([
								queryClient.invalidateQueries({
									queryKey: orpc.pos.listPastOrders.key(),
								}),
								queryClient.invalidateQueries({
									queryKey: orpc.pos.listActiveOrders.key(),
								}),
								queryClient.invalidateQueries({
									queryKey: orpc.pos.registerSummary.key(),
								}),
							]);
							await selectedOrder.refetch();
							setShowCancel(false);
							setFeedback(m.order_cancelled());
							playPosFeedback('success', soundEnabled);
						} catch (cause) {
							playPosFeedback('error', soundEnabled);
							setCancelError(
								cause instanceof Error
									? cause.message
									: m.unable_update_order(),
							);
						}
					}}
				/>
			)}
			<DeleteConfirmDialog
				open={showVerifyPayment && Boolean(selectedDetail?.pendingPayment)}
				entityName={
					selectedDetail
						? orderReference(selectedDetail.orderRef, selectedDetail.id)
						: ''
				}
				title={m.verify_payment()}
				description={m.verify_payment_description()}
				pending={confirmPayment.isPending}
				error={verifyPaymentError}
				confirmLabel={m.verify_payment()}
				pendingLabel={m.verifying_payment()}
				icon={<ShieldCheck size={18} />}
				onCancel={closeVerifyPayment}
				onConfirm={async () => {
					const order = selectedDetail;
					if (!order) return;
					setVerifyPaymentError('');
					try {
						await confirmPayment.mutateAsync({
							branchId,
							sessionId,
							orderId: order.id,
							confirmation: orderReference(order.orderRef, order.id),
						});
						await Promise.all([
							queryClient.invalidateQueries({
								queryKey: orpc.pos.listPastOrders.key(),
							}),
							queryClient.invalidateQueries({
								queryKey: orpc.pos.listActiveOrders.key(),
							}),
							queryClient.invalidateQueries({
								queryKey: orpc.pos.registerSummary.key(),
							}),
						]);
						await selectedOrder.refetch();
						setShowVerifyPayment(false);
						setFeedback(m.payment_verified());
						playPosFeedback('payment', soundEnabled);
					} catch (cause) {
						playPosFeedback('error', soundEnabled);
						setVerifyPaymentError(
							cause instanceof Error
								? cause.message
								: m.unable_verify_payment(),
						);
					}
				}}
			/>
			{refundReceipt && (
				<RefundReceiptDialog
					data={refundReceipt}
					onClose={() => setRefundReceipt(null)}
				/>
			)}
		</div>
	);
}

function ActiveOrderCard({
	order,
	onRestore,
	onView,
}: {
	order: Awaited<ReturnType<typeof orpcClient.pos.listActiveOrders>>[number];
	onRestore: () => void;
	onView: () => void;
}) {
	return (
		<div className="rounded-xl border border-neutral-200 bg-white p-4">
			<div className="flex items-start justify-between gap-3">
				<div>
					<p className="font-mono text-lg font-black">
						{orderQueueReference(order.orderRef, order.id)}
					</p>
					<p className="mt-0.5 font-mono text-[10px] font-bold text-neutral-400">
						{orderReference(order.orderRef, order.id)}
					</p>
					<p className="mt-1 text-xs font-semibold text-neutral-500">
						{order.alias?.trim() ? `${order.alias.trim()} · ` : ''}
						{order.type.replace('_', ' ')}
					</p>
				</div>
				<p className="font-mono font-black">
					${(order.total / 100).toFixed(2)}
				</p>
			</div>
			{(order.customerPhone || order.deliveryAddress) && (
				<div className="mt-3 space-y-1 rounded-ui bg-sky-50 p-2 text-xs font-semibold text-sky-900">
					{order.customerPhone && <p>{order.customerPhone}</p>}
					{order.deliveryAddress && (
						<p className="line-clamp-2">{order.deliveryAddress}</p>
					)}
				</div>
			)}
			<div className="mt-3">
				<OrderStatusBadges order={order} />
			</div>
			<div className="mt-3 flex gap-2">
				{order.status === 'held' ? (
					<button
						type="button"
						onClick={onRestore}
						className="h-10 flex-1 rounded-lg bg-neutral-900 text-xs font-black text-white"
					>
						{m.restore()}
					</button>
				) : order.paymentStatus === 'unpaid' ||
					order.paymentStatus === 'awaiting_payment' ? (
					<button
						type="button"
						onClick={onRestore}
						className="h-10 flex-1 rounded-lg bg-brand text-xs font-black text-white"
					>
						{m.load_for_payment()}
					</button>
				) : null}
				<button
					type="button"
					onClick={onView}
					className="h-10 flex-1 rounded-lg border border-neutral-200 bg-white text-xs font-black text-neutral-800 transition hover:border-brand/40 hover:text-brand"
				>
					{m.view_order()}
				</button>
			</div>
		</div>
	);
}

function OrderStatusBadges({
	order,
}: {
	order: {
		status: 'held' | 'open' | 'settling' | 'completed' | 'served' | 'cancelled';
		paymentStatus:
			| 'unpaid'
			| 'awaiting_payment'
			| 'paid'
			| 'partially_refunded'
			| 'refunded';
		kitchenStatus?: 'to_cook' | 'cooking' | 'done' | null;
	};
}) {
	const orderState = {
		held: { label: m.hold(), className: 'bg-neutral-100 text-neutral-700' },
		open: { label: m.open(), className: 'bg-sky-100 text-sky-800' },
		settling: {
			label: m.verifying_payment(),
			className: 'bg-sky-100 text-sky-800',
		},
		completed: {
			label: m.completed(),
			className: 'bg-emerald-100 text-emerald-800',
		},
		served: {
			label: m.served(),
			className: 'bg-emerald-100 text-emerald-800',
		},
		cancelled: {
			label: m.cancelled(),
			className: 'bg-red-100 text-red-800',
		},
	}[order.status];
	const paymentState = {
		unpaid: {
			label: m.not_paid(),
			className: 'bg-neutral-100 text-neutral-700',
		},
		awaiting_payment: {
			label: m.awaiting_payment(),
			className: 'bg-sky-100 text-sky-800',
		},
		paid: {
			label: m.paid(),
			className: 'bg-emerald-100 text-emerald-800',
		},
		partially_refunded: {
			label: m.partially_refunded(),
			className: 'bg-amber-100 text-amber-800',
		},
		refunded: {
			label: m.refunded(),
			className: 'bg-violet-100 text-violet-800',
		},
	}[order.paymentStatus];
	const kitchenState = order.kitchenStatus
		? {
				to_cook: {
					label: m.to_cook(),
					className: 'bg-orange-100 text-orange-800',
				},
				cooking: {
					label: m.cooking(),
					className: 'bg-amber-100 text-amber-800',
				},
				done: {
					label: m.ready(),
					className: 'bg-emerald-100 text-emerald-800',
				},
			}[order.kitchenStatus]
		: { label: m.not_sent(), className: 'bg-neutral-100 text-neutral-700' };
	return (
		<div className="flex flex-wrap gap-1.5">
			<StatusBadge title={m.order_status()} state={orderState} />
			<StatusBadge title={m.payment()} state={paymentState} />
			<StatusBadge title={m.kitchen_status()} state={kitchenState} />
		</div>
	);
}

function StatusBadge({
	title,
	state,
}: {
	title: string;
	state: { label: string; className: string };
}) {
	return (
		<span
			title={`${title}: ${state.label}`}
			className={`inline-flex min-h-7 items-center rounded-lg px-2.5 text-xs font-bold ${state.className}`}
		>
			<span className="mr-1 font-semibold opacity-60">{title}:</span>
			{state.label}
		</span>
	);
}

function PastOrderDetail({
	order,
	feedback,
	onBack,
	onRefund,
	onCancel,
	onVerifyPayment,
	verifyingPayment,
	onKitchenStatus,
	updatingKitchen,
	onServe,
	serving,
	onPrintRefund,
}: {
	order: PosOrder;
	feedback: string;
	onBack: () => void;
	onRefund: () => void;
	onCancel: () => void;
	onVerifyPayment: () => void;
	verifyingPayment: boolean;
	onKitchenStatus: (
		kitchenStatus: 'to_cook' | 'cooking' | 'done',
	) => Promise<void>;
	updatingKitchen: boolean;
	onServe: () => Promise<void>;
	serving: boolean;
	onPrintRefund: (refundId: string) => void;
}) {
	const cancellable =
		(order.paymentStatus === 'unpaid' ||
			order.paymentStatus === 'awaiting_payment') &&
		(order.status === 'held' || order.status === 'open');
	const refundable =
		(order.paymentStatus === 'paid' ||
			order.paymentStatus === 'partially_refunded' ||
			order.paymentStatus === 'refunded') &&
		order.lines.some((line) => line.refundedQuantity < line.quantity);
	const canServe =
		order.status === 'completed' &&
		order.kitchenStatus === 'done' &&
		['paid', 'partially_refunded'].includes(order.paymentStatus);
	const kitchenActions =
		order.status === 'served' ||
		order.status === 'cancelled' ||
		order.paymentStatus === 'refunded'
			? []
			: order.kitchenStatus === 'to_cook'
				? [{ status: 'cooking' as const, label: m.start_cooking() }]
				: order.kitchenStatus === 'cooking'
					? [
							{ status: 'to_cook' as const, label: m.send_back() },
							{ status: 'done' as const, label: m.mark_ready() },
						]
					: order.kitchenStatus === 'done'
						? [{ status: 'cooking' as const, label: m.back_to_cooking() }]
						: [];
	return (
		<div className="p-4">
			<button
				type="button"
				onClick={onBack}
				className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 px-3 text-xs font-bold"
			>
				<ArrowLeft size={14} /> {m.back_to_orders()}
			</button>
			{feedback && (
				<output className="mt-3 flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm font-bold text-emerald-800">
					<Check size={16} /> {feedback}
				</output>
			)}
			<div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
				<div className="flex items-start justify-between gap-3">
					<div>
						<p className="font-mono text-xl font-black">
							{orderQueueReference(order.orderRef, order.id)}
						</p>
						<p className="mt-0.5 font-mono text-[10px] font-bold text-neutral-400">
							{orderReference(order.orderRef, order.id)}
						</p>
						<p className="mt-1 text-xs font-semibold text-neutral-500">
							{order.alias?.trim() ? `${order.alias.trim()} · ` : ''}
							{new Date(order.createdAt).toLocaleString()}
						</p>
					</div>
					<OrderStatusBadges order={order} />
				</div>
				<div className="mt-4 grid grid-cols-2 gap-3 border-t border-neutral-200 pt-4 text-sm">
					<div>
						<p className="text-xs font-semibold text-neutral-500">
							{m.customer()}
						</p>
						<p className="mt-1 font-bold">
							{order.customer?.name ?? m.walk_in()}
						</p>
					</div>
					<div>
						<p className="text-xs font-semibold text-neutral-500">
							{m.cashier()}
						</p>
						<p className="mt-1 font-bold">{order.cashier?.name ?? '—'}</p>
					</div>
				</div>
				{(order.customerPhone || order.deliveryAddress) && (
					<div className="mt-3 space-y-1.5 rounded-ui border border-sky-100 bg-sky-50 p-3 text-xs font-semibold text-sky-900">
						{order.customerPhone && <p>{order.customerPhone}</p>}
						{order.deliveryAddress && (
							<p className="flex items-start gap-2">
								<MapPin size={14} className="mt-0.5 shrink-0" />
								{order.deliveryAddress}
							</p>
						)}
					</div>
				)}
			</div>

			<div className="mt-4 space-y-2">
				<h3 className="text-sm font-black">{m.line_items()}</h3>
				{order.lines.map((line) => (
					<div
						key={line.id}
						className="rounded-xl border border-neutral-200 bg-white p-3"
					>
						<div className="flex items-start justify-between gap-3">
							<div className="min-w-0">
								<p className="font-bold">
									{line.quantity} × {contentText(line.itemName)}
								</p>
								{line.modifiers.length > 0 && (
									<p className="mt-1 text-xs text-neutral-500">
										{line.modifiers
											.map((modifier) => contentText(modifier.variantName))
											.join(', ')}
									</p>
								)}
								{line.refundedQuantity > 0 && (
									<p className="mt-1 text-xs font-bold text-violet-700">
										{m.already_refunded({
											quantity: line.refundedQuantity,
										})}
									</p>
								)}
							</div>
							<p className="shrink-0 font-mono text-sm font-black">
								${(line.lineTotal / 100).toFixed(2)}
							</p>
						</div>
					</div>
				))}
			</div>

			<div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
				<div className="flex justify-between text-sm font-semibold text-neutral-600">
					<span>{m.total()}</span>
					<span className="font-mono">${(order.total / 100).toFixed(2)}</span>
				</div>
				{order.refundedAmount > 0 && (
					<div className="mt-2 flex justify-between text-sm font-bold text-violet-700">
						<span>{m.refund_amount()}</span>
						<span className="font-mono">
							-${(order.refundedAmount / 100).toFixed(2)}
						</span>
					</div>
				)}
			</div>

			{order.pendingPayment ? (
				<div className="mt-4 rounded-ui border border-ui-border bg-surface p-4 text-foreground">
					<div className="flex items-start gap-3">
						<span className="grid size-10 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
							<ShieldCheck size={18} />
						</span>
						<div className="min-w-0 flex-1">
							<p className="font-black">{m.pending_payment_details()}</p>
							<p className="mt-1 text-xs leading-5 text-muted">
								{m.verify_payment_description()}
							</p>
						</div>
					</div>
					<dl className="mt-3 grid gap-3 rounded-ui bg-surface-muted p-3 text-sm sm:grid-cols-2">
						<div>
							<dt className="text-xs font-bold text-muted">
								{m.payment_method()}
							</dt>
							<dd className="mt-1 font-bold">
								{order.pendingPayment.providerLabel}
							</dd>
						</div>
						<div>
							<dt className="text-xs font-bold text-muted">{m.amount()}</dt>
							<dd className="mt-1 font-mono font-black">
								${(order.pendingPayment.amount / 100).toFixed(2)}
							</dd>
						</div>
						<div>
							<dt className="text-xs font-bold text-muted">
								{m.receiving_account()}
							</dt>
							<dd className="mt-1 break-words font-bold">
								{[
									order.pendingPayment.accountLabel,
									order.pendingPayment.accountIdentifier,
								]
									.filter(Boolean)
									.join(' · ')}
							</dd>
						</div>
						<div>
							<dt className="text-xs font-bold text-muted">
								{m.payment_reference()}
							</dt>
							<dd className="mt-1 break-words font-mono font-bold">
								{order.pendingPayment.reference}
							</dd>
						</div>
					</dl>
				</div>
			) : null}

			{order.refunds.length > 0 && (
				<div className="mt-4 space-y-2">
					<h3 className="text-sm font-black">{m.refund_history()}</h3>
					{order.refunds.map((refund) => (
						<div
							key={refund.id}
							className="flex items-center justify-between gap-3 rounded-lg border border-violet-200 bg-violet-50 p-3"
						>
							<div>
								<p className="font-mono text-sm font-black text-violet-900">
									{refund.amount === 0
										? m.record_only_refund()
										: `-$${(refund.amount / 100).toFixed(2)}`}
								</p>
								<p className="mt-0.5 text-xs text-violet-700">
									{new Date(refund.createdAt).toLocaleString()}
								</p>
							</div>
							<button
								type="button"
								onClick={() => onPrintRefund(refund.id)}
								className="inline-flex h-9 items-center gap-2 rounded-lg border border-violet-300 bg-white px-3 text-xs font-bold text-violet-800"
							>
								<Printer size={14} /> {m.print_refund_receipt()}
							</button>
						</div>
					))}
				</div>
			)}

			{(cancellable ||
				refundable ||
				canServe ||
				kitchenActions.length > 0 ||
				Boolean(order.pendingPayment)) && (
				<div className="mt-4 grid gap-2 sm:grid-cols-2">
					{kitchenActions.map((kitchenAction) => (
						<button
							key={kitchenAction.status}
							type="button"
							disabled={updatingKitchen || serving}
							onClick={() => void onKitchenStatus(kitchenAction.status)}
							className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-amber-200 bg-amber-50 text-sm font-black text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
						>
							{updatingKitchen ? (
								<LoaderCircle className="animate-spin" size={17} />
							) : (
								<ChefHat size={17} />
							)}
							{kitchenAction.label}
						</button>
					))}
					{order.pendingPayment && (
						<button
							type="button"
							disabled={verifyingPayment}
							onClick={onVerifyPayment}
							className="ui-button ui-button--primary min-h-12 justify-center"
						>
							{verifyingPayment ? (
								<LoaderCircle className="animate-spin" size={17} />
							) : (
								<ShieldCheck size={17} />
							)}
							{m.verify_payment()}
						</button>
					)}
					{canServe && (
						<button
							type="button"
							disabled={serving}
							onClick={() => void onServe()}
							className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-emerald-600 text-sm font-black text-white shadow-sm disabled:opacity-50"
						>
							{serving ? (
								<LoaderCircle className="animate-spin" size={17} />
							) : (
								<Check size={17} />
							)}
							{m.mark_served()}
						</button>
					)}
					{cancellable && (
						<button
							type="button"
							onClick={onCancel}
							className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 text-sm font-black text-red-700 transition hover:bg-red-100"
						>
							<CircleStop size={17} /> {m.cancel_order()}
						</button>
					)}
					{refundable && (
						<button
							type="button"
							onClick={onRefund}
							className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand text-sm font-black text-white shadow-sm"
						>
							<RotateCcw size={17} /> {m.refund_action()}
						</button>
					)}
				</div>
			)}
			{!cancellable &&
				!refundable &&
				(order.paymentStatus === 'paid' ||
					order.paymentStatus === 'partially_refunded' ||
					order.paymentStatus === 'refunded') && (
					<p className="mt-4 rounded-lg bg-neutral-100 p-3 text-center text-sm font-semibold text-neutral-600">
						{m.no_refundable_items()}
					</p>
				)}
		</div>
	);
}

function PosCancelOrderDialog({
	order,
	pending,
	error,
	onClose,
	onConfirm,
}: {
	order: PosOrder;
	pending: boolean;
	error: string;
	onClose: () => void;
	onConfirm: (confirmation: string) => Promise<void>;
}) {
	const [confirmation, setConfirmation] = useState('');
	const reference = orderReference(order.orderRef, order.id);
	const canConfirm = confirmation === reference && !pending;
	return (
		<div className="fixed inset-0 z-60 grid place-items-center bg-black/55 p-4">
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="pos-cancel-title"
				className="w-full max-w-md overflow-hidden rounded-xl bg-white text-neutral-950 shadow-2xl"
			>
				<div className="flex items-start justify-between gap-4 border-b border-neutral-200 p-5">
					<div>
						<h2 id="pos-cancel-title" className="font-black">
							{m.cancel_order()}
						</h2>
						<p className="mt-1 text-sm text-neutral-600">
							{m.cancel_unpaid_order_hint()}
						</p>
					</div>
					<button
						type="button"
						disabled={pending}
						onClick={onClose}
						className="grid size-9 shrink-0 place-items-center rounded-lg bg-neutral-100 text-neutral-700"
					>
						<X size={16} />
					</button>
				</div>
				<div className="p-5">
					<label className="block text-sm font-bold">
						{m.type_order_reference({ reference })}
						<input
							value={confirmation}
							onChange={(event) =>
								setConfirmation(event.target.value.toUpperCase())
							}
							placeholder={reference}
							autoFocus
							className="mt-2 h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 font-mono font-black uppercase tracking-wider text-neutral-950 outline-none focus:border-brand focus:ring-3 focus:ring-brand/10"
						/>
					</label>
					<p
						role={error ? 'alert' : undefined}
						className="mt-2 min-h-5 text-sm font-bold text-red-700"
					>
						{error}
					</p>
				</div>
				<div className="grid grid-cols-[auto_1fr] gap-2 border-t border-neutral-200 bg-neutral-50 p-4">
					<button
						type="button"
						disabled={pending}
						onClick={onClose}
						className="h-11 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-bold text-neutral-800"
					>
						{m.cancel()}
					</button>
					<button
						type="button"
						disabled={!canConfirm}
						onClick={() => void onConfirm(confirmation)}
						className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-black text-white disabled:opacity-40"
					>
						{pending ? (
							<LoaderCircle size={16} className="animate-spin" />
						) : (
							<CircleStop size={16} />
						)}
						{m.confirm_cancellation()}
					</button>
				</div>
			</div>
		</div>
	);
}

function PosItemRefundDialog({
	order,
	pending,
	error,
	onClose,
	onConfirm,
}: {
	order: PosOrder;
	pending: boolean;
	error: string;
	onClose: () => void;
	onConfirm: (value: {
		items: Array<{ lineId: string; quantity: number }>;
		confirmation: string;
		destination: 'original' | 'customer_credit';
	}) => Promise<void>;
}) {
	const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);
	const [confirmation, setConfirmation] = useState('');
	const [destination, setDestination] = useState<
		'original' | 'customer_credit'
	>('original');
	const allocation = itemRefundAllocation(
		order.total,
		order.lines.map((line) => ({
			id: line.id,
			quantity: line.quantity,
			lineTotal: line.lineTotal,
			refundedQuantity: line.refundedQuantity,
			refundedAmount: line.refundedAmount,
			requestedQuantity: selectedLineIds.includes(line.id)
				? Math.max(0, line.quantity - line.refundedQuantity)
				: 0,
		})),
		order.refundedAmount,
	);
	const reference = orderReference(order.orderRef, order.id);
	const selectedItems = allocation.items.map((item) => ({
		lineId: item.lineId,
		quantity: item.quantity,
	}));
	const canConfirm =
		selectedItems.length > 0 &&
		confirmation === reference &&
		(allocation.amount === 0 ||
			destination === 'original' ||
			Boolean(order.customer)) &&
		!pending;
	return (
		<div className="fixed inset-0 z-60 grid place-items-center bg-black/55 p-4">
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="pos-refund-title"
				className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white text-neutral-950 shadow-2xl"
			>
				<div className="flex items-start justify-between gap-4 border-b border-neutral-200 p-5">
					<div>
						<h2 id="pos-refund-title" className="font-black">
							{m.refund_items()}
						</h2>
						<p className="mt-1 text-sm text-neutral-600">
							{m.select_refund_items()}
						</p>
					</div>
					<button
						type="button"
						disabled={pending}
						onClick={onClose}
						className="grid size-9 place-items-center rounded-lg bg-neutral-100"
					>
						<X size={16} />
					</button>
				</div>

				<div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
					<RefundItemSelector
						lines={order.lines}
						allocations={allocation.lines}
						selectedIds={selectedLineIds}
						disabled={pending}
						onChange={setSelectedLineIds}
					/>

					{allocation.amount > 0 ? (
						<div>
							<p className="text-sm font-bold">{m.refund_destination()}</p>
							<div className="mt-2 grid grid-cols-2 gap-2">
								{(
									[
										['original', m.original_payment()],
										['customer_credit', m.customer_credit()],
									] as const
								).map(([value, label]) => (
									<button
										key={value}
										type="button"
										disabled={value === 'customer_credit' && !order.customer}
										onClick={() => setDestination(value)}
										className={`min-h-11 rounded-lg border px-3 text-sm font-bold transition disabled:opacity-40 ${
											destination === value
												? 'border-brand bg-brand/10 text-brand'
												: 'border-neutral-200 text-neutral-700'
										}`}
									>
										{label}
									</button>
								))}
							</div>
						</div>
					) : selectedItems.length > 0 ? (
						<p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm font-semibold text-sky-900">
							{m.record_only_refund_hint()}
						</p>
					) : null}

					<label className="block text-sm font-bold">
						{m.type_order_reference({ reference })}
						<input
							value={confirmation}
							onChange={(event) =>
								setConfirmation(event.target.value.toUpperCase())
							}
							placeholder={reference}
							className="mt-2 h-11 w-full rounded-lg border border-neutral-300 px-3 font-mono font-black uppercase tracking-wider outline-none focus:border-brand focus:ring-3 focus:ring-brand/10"
						/>
					</label>
					<p
						role={error ? 'alert' : undefined}
						className="min-h-5 text-sm font-bold text-red-700"
					>
						{error}
					</p>
				</div>

				<div className="border-t border-neutral-200 bg-neutral-50 p-4">
					<div className="mb-3 flex items-center justify-between">
						<span className="text-sm font-bold text-neutral-700">
							{m.refund_total()}
						</span>
						<span className="font-mono text-xl font-black">
							${(allocation.amount / 100).toFixed(2)}
						</span>
					</div>
					<div className="grid grid-cols-[auto_1fr] gap-2">
						<button
							type="button"
							disabled={pending}
							onClick={onClose}
							className="h-11 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-bold"
						>
							{m.cancel()}
						</button>
						<button
							type="button"
							disabled={!canConfirm}
							onClick={() =>
								void onConfirm({
									items: selectedItems,
									confirmation,
									destination:
										allocation.amount === 0 ? 'original' : destination,
								})
							}
							className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-black text-white disabled:opacity-40"
						>
							{pending ? (
								<LoaderCircle size={16} className="animate-spin" />
							) : (
								<RotateCcw size={16} />
							)}
							{pending ? m.saving() : m.refund_action()}
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}

function OrderDrawerEmpty({
	icon,
	message,
}: {
	icon: React.ReactNode;
	message: string;
}) {
	return (
		<div className="grid min-h-64 place-items-center px-6 text-center text-neutral-500">
			<div>
				<span className="mx-auto grid size-12 place-items-center rounded-xl bg-neutral-100">
					{icon}
				</span>
				<p className="mt-3 text-sm font-bold">{message}</p>
			</div>
		</div>
	);
}

function PaymentDialog({
	methods,
	total,
	customer,
	preferredPaymentKey,
	onClose,
	onCharge,
}: {
	methods: PosData['paymentMethods'];
	total: number | null;
	customer: { name: string; creditBalance: number } | null;
	preferredPaymentKey: string | null;
	onClose: () => void;
	onCharge: (payments: PaymentAllocation[]) => Promise<void>;
}) {
	const [amounts, setAmounts] = useState<Record<string, string>>(() =>
		preferredPaymentKey && total !== null
			? { [preferredPaymentKey]: (total / 100).toFixed(2) }
			: {},
	);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState('');
	const displayMethods = methods.map((method) => ({
		...method,
		label:
			method.method === 'cash'
				? m.cash()
				: method.method === 'customer_credit'
					? m.customer_credit()
					: method.label,
	}));
	const activeMethods = displayMethods.filter(
		({ key }) => amounts[key] !== undefined,
	);
	const amountInMinorUnits = (value: string | undefined) =>
		Math.round((Number(value) || 0) * 100);
	const allocated = activeMethods.reduce(
		(sum, { key }) => sum + amountInMinorUnits(amounts[key]),
		0,
	);
	const remaining = (total ?? 0) - allocated;
	const addMethod = (option: PosData['paymentMethods'][number]) => {
		if (option.method === 'customer_credit' && !customer?.creditBalance) return;
		setAmounts((current) => {
			if (current[option.key] !== undefined) return current;
			const used = Object.values(current).reduce(
				(sum, value) => sum + amountInMinorUnits(value),
				0,
			);
			return {
				...current,
				[option.key]: (
					Math.min(
						Math.max(0, (total ?? 0) - used),
						option.method === 'customer_credit'
							? (customer?.creditBalance ?? 0)
							: Number.POSITIVE_INFINITY,
					) / 100
				).toFixed(2),
			};
		});
	};
	const canCharge =
		total !== null &&
		activeMethods.length > 0 &&
		remaining === 0 &&
		activeMethods.every(({ method, key }) => {
			const value = Number(amounts[key]);
			return (
				Number.isFinite(value) &&
				value >= 0 &&
				(method !== 'customer_credit' ||
					Math.round(value * 100) <= (customer?.creditBalance ?? 0)) &&
				((total ?? 0) === 0 || value > 0)
			);
		});
	return (
		<Modal title={m.payment()} onClose={onClose}>
			<div className="max-h-[78vh] overflow-y-auto text-neutral-900">
				<div className="border-b border-neutral-200 bg-neutral-50 px-5 py-4">
					<p className="text-xs font-bold uppercase tracking-wider text-neutral-600">
						{m.amount_due()}
					</p>
					<div className="mt-1 flex items-end justify-between gap-4">
						<p className="font-mono text-4xl font-black tracking-tight text-neutral-950">
							${((total ?? 0) / 100).toFixed(2)}
						</p>
						{activeMethods.length > 1 && (
							<span className="rounded-lg bg-violet-100 px-2 py-1 text-xs font-bold text-violet-800">
								{m.split()}
							</span>
						)}
					</div>
				</div>

				<div className="p-4">
					<div>
						<h3 className="text-sm font-black text-neutral-900">
							{m.payment_method()}
						</h3>
						<div className="mt-2 grid grid-cols-2 gap-2">
							{displayMethods.map((option) => {
								const { method, label, key, accountLabel } = option;
								const active = amounts[key] !== undefined;
								return (
									<button
										key={key}
										type="button"
										disabled={
											method === 'customer_credit' && !customer?.creditBalance
										}
										onClick={() => addMethod(option)}
										className={`relative flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2 text-left transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-40 ${
											active
												? 'border-brand bg-brand/10 ring-2 ring-brand/10'
												: 'border-neutral-200 bg-white hover:border-brand/40'
										}`}
									>
										<PaymentMethodMark method={method} />
										<span className="min-w-0">
											<span className="block truncate text-xs font-black">
												{label}
											</span>
											{accountLabel && (
												<span className="block truncate text-[10px] font-semibold text-neutral-600">
													{accountLabel}
												</span>
											)}
											{method === 'customer_credit' && customer && (
												<span className="block text-[10px] font-semibold text-neutral-600">
													${(customer.creditBalance / 100).toFixed(2)}
												</span>
											)}
										</span>
										{active && (
											<span className="absolute right-2 top-2 grid size-5 place-items-center rounded-lg bg-brand text-white">
												<Check size={11} />
											</span>
										)}
									</button>
								);
							})}
						</div>
					</div>

					<div className="mt-4">
						<div className="mb-2 flex items-center justify-between">
							<h3 className="text-sm font-black text-neutral-900">
								{m.payment_breakdown()}
							</h3>
						</div>
						{activeMethods.length ? (
							<div className="space-y-2">
								{activeMethods.map(({ method, label, key, accountLabel }) => {
									const otherAllocated = activeMethods
										.filter((candidate) => candidate.key !== key)
										.reduce(
											(sum, candidate) =>
												sum + amountInMinorUnits(amounts[candidate.key]),
											0,
										);
									const available = Math.min(
										Math.max(0, (total ?? 0) - otherAllocated),
										method === 'customer_credit'
											? (customer?.creditBalance ?? 0)
											: Number.POSITIVE_INFINITY,
									);
									return (
										<div
											key={key}
											className="rounded-xl border border-neutral-200 bg-white p-2.5"
										>
											<div className="flex items-center gap-3">
												<span className="grid size-9 shrink-0 place-items-center rounded-lg bg-neutral-50">
													<PaymentMethodMark method={method} compact />
												</span>
												<div className="min-w-0 flex-1">
													<p className="text-xs font-black">{label}</p>
													{accountLabel && (
														<p className="truncate text-[10px] font-semibold text-neutral-600">
															{accountLabel}
														</p>
													)}
													<button
														type="button"
														onClick={() =>
															setAmounts((current) => ({
																...current,
																[key]: (available / 100).toFixed(2),
															}))
														}
														className="mt-0.5 text-[10px] font-bold text-brand"
													>
														{m.use_remaining()}
													</button>
												</div>
												<label className="relative w-32">
													<span className="absolute left-3 top-2.5 text-sm font-black text-neutral-400">
														$
													</span>
													<input
														type="number"
														min="0"
														step="0.01"
														inputMode="decimal"
														value={amounts[key] ?? ''}
														onChange={(event) =>
															setAmounts((current) => ({
																...current,
																[key]: event.target.value,
															}))
														}
														onBlur={(event) => {
															const value = Number(event.target.value);
															if (Number.isFinite(value) && value >= 0)
																setAmounts((current) => ({
																	...current,
																	[key]: value.toFixed(2),
																}));
														}}
														aria-label={m.payment_amount_for({
															method: label,
														})}
														className="h-10 w-full rounded-xl border bg-white pl-7 pr-2 text-right font-mono text-sm font-black outline-none focus:border-brand focus:ring-3 focus:ring-brand/10"
													/>
												</label>
												<button
													type="button"
													onClick={() =>
														setAmounts((current) => {
															const next = { ...current };
															delete next[key];
															return next;
														})
													}
													aria-label={m.remove_payment_method({
														method: label,
													})}
													className="grid size-9 shrink-0 place-items-center rounded-xl text-neutral-300 hover:bg-red-50 hover:text-red-500"
												>
													<Trash2 size={15} />
												</button>
											</div>
										</div>
									);
								})}
							</div>
						) : (
							<div className="rounded-xl border border-dashed border-neutral-300 p-4 text-center">
								<CreditCard className="mx-auto text-neutral-300" size={25} />
								<p className="mt-2 text-sm font-bold">
									{m.choose_payment_method()}
								</p>
							</div>
						)}
					</div>

					<div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
						<div className="flex justify-between text-sm font-semibold text-neutral-600">
							<span>{m.allocated()}</span>
							<span className="font-mono font-bold">
								${(allocated / 100).toFixed(2)}
							</span>
						</div>
						<div
							className={`mt-2 flex justify-between border-t border-neutral-200 pt-2 font-black ${
								remaining < 0
									? 'text-red-600'
									: remaining > 0
										? 'text-amber-700'
										: 'text-emerald-700'
							}`}
						>
							<span>
								{remaining < 0
									? m.overpaid()
									: remaining > 0
										? m.remaining()
										: m.fully_allocated()}
							</span>
							<span className="font-mono">
								${(Math.abs(remaining) / 100).toFixed(2)}
							</span>
						</div>
					</div>

					{error && (
						<p className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
							{error}
						</p>
					)}
					<button
						type="button"
						disabled={!canCharge || pending}
						onClick={async () => {
							setPending(true);
							setError('');
							try {
								await onCharge(
									activeMethods.map(({ method, key, paymentAccountId }) => ({
										method,
										paymentAccountId,
										amount: Number(amounts[key]) || 0,
									})),
								);
							} catch (cause) {
								setError(
									cause instanceof Error ? cause.message : m.payment_failed(),
								);
							} finally {
								setPending(false);
							}
						}}
						className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-black text-white transition active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-40"
					>
						{pending ? (
							<LoaderCircle size={18} className="animate-spin" />
						) : (
							<Banknote size={18} />
						)}
						{pending
							? m.charging()
							: m.charge_amount({
									amount: `$${((total ?? 0) / 100).toFixed(2)}`,
								})}
					</button>
				</div>
			</div>
		</Modal>
	);
}

function PaymentMethodMark({
	method,
	compact = false,
}: {
	method: PaymentMethod;
	compact?: boolean;
}) {
	if (method === 'cash')
		return (
			<span className="grid size-8 place-items-center rounded-lg bg-emerald-100 text-emerald-700">
				<Banknote size={compact ? 16 : 18} />
			</span>
		);
	if (method === 'evc_plus')
		return (
			<span
				className={`inline-flex items-baseline font-black tracking-tight ${compact ? 'text-[10px]' : 'text-xs'}`}
				role="img"
				aria-label="EVC Plus"
			>
				<span className="text-[#1769aa]">EVC</span>
				<span className="ml-0.5 text-[#58a946]">PLUS</span>
			</span>
		);
	if (method === 'customer_credit')
		return (
			<span className="grid size-8 place-items-center rounded-lg bg-violet-100 text-violet-700">
				<UserRound size={compact ? 16 : 18} />
			</span>
		);
	if (method !== 'edahab')
		return (
			<span className="grid size-8 place-items-center rounded-lg bg-sky-100 text-sky-700">
				<CreditCard size={compact ? 16 : 18} />
			</span>
		);
	return (
		<span
			className={`inline-flex items-baseline font-black tracking-tight ${compact ? 'text-[11px]' : 'text-sm'}`}
			role="img"
			aria-label="eDahab"
		>
			<span className="text-[#0b7654]">e</span>
			<span className="text-[#d7a21a]">Dahab</span>
		</span>
	);
}

function OpenRegisterDialog({
	countingEnabled,
	onClose,
	onSubmit,
}: {
	countingEnabled: boolean;
	onClose: () => void;
	onSubmit: (amount: number) => Promise<void>;
}) {
	const [amount, setAmount] = useState(0);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState('');
	return (
		<Modal title={m.open_register()} onClose={onClose}>
			<form
				className="p-5"
				onSubmit={async (event) => {
					event.preventDefault();
					setPending(true);
					setError('');
					try {
						await onSubmit(amount);
					} catch (cause) {
						setError(cause instanceof Error ? cause.message : 'Unable to save');
					} finally {
						setPending(false);
					}
				}}
			>
				{countingEnabled ? (
					<label className="text-sm font-bold">
						{m.opening_cash_float()}
						<input
							autoFocus
							type="number"
							min={0}
							step="0.01"
							value={amount}
							onChange={(event) => setAmount(Number(event.target.value))}
							className="mt-2 h-14 w-full rounded-xl border px-4 text-2xl font-black"
						/>
					</label>
				) : (
					<div className="rounded-2xl bg-neutral-50 p-4">
						<p className="text-sm font-black">{m.start_pos_session()}</p>
						<p className="mt-1 text-xs leading-5 text-neutral-500">
							{m.cash_counting_disabled_hint()}
						</p>
					</div>
				)}
				{error && (
					<p className="mt-3 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
						{error}
					</p>
				)}
				<button
					type="submit"
					disabled={pending}
					className="mt-5 h-12 w-full rounded-xl bg-brand text-sm font-black text-white disabled:opacity-50"
				>
					{pending ? m.saving() : m.open_register()}
				</button>
			</form>
		</Modal>
	);
}

function CloseRegisterDialog({
	branchId,
	sessionId,
	onClose,
	onSubmit,
}: {
	branchId: string;
	sessionId: string;
	onClose: () => void;
	onSubmit: (actual: CountedBalances | null, pin: string) => Promise<void>;
}) {
	const summary = useQuery(
		orpc.pos.registerSummary.queryOptions({
			input: { branchId, sessionId },
		}),
	);
	const [counted, setCounted] = useState<Record<string, string>>({});
	const [pending, setPending] = useState(false);
	const [pin, setPin] = useState('');
	const [error, setError] = useState('');
	const countingEnabled = summary.data?.countingEnabled ?? false;
	const complete =
		!countingEnabled ||
		(summary.data?.methods.every(({ reconciliationKey }) => {
			const value = counted[reconciliationKey] ?? '';
			const amount = Number(value);
			return value !== '' && Number.isFinite(amount) && amount >= 0;
		}) ??
			false);
	const actualTotal = (summary.data?.methods ?? []).reduce(
		(total, row) =>
			total + Math.round((Number(counted[row.reconciliationKey]) || 0) * 100),
		0,
	);
	const totalVariance = actualTotal - (summary.data?.expectedTotal ?? 0);
	const money = (amount: number) => `$${(amount / 100).toFixed(2)}`;
	return (
		<Modal title={m.close_register()} onClose={onClose} wide>
			{summary.isPending ? (
				<div className="grid min-h-72 place-items-center">
					<LoaderCircle className="animate-spin text-brand" size={28} />
				</div>
			) : summary.isError ? (
				<div className="p-5">
					<p className="rounded-xl bg-red-50 p-4 text-sm font-bold text-red-700">
						{summary.error.message}
					</p>
				</div>
			) : (
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						if (!complete || !/^\d{4,8}$/.test(pin)) return;
						setPending(true);
						setError('');
						try {
							await onSubmit(
								countingEnabled
									? summary.data.methods.map((row) => ({
											reconciliationKey: row.reconciliationKey,
											amount: Number(counted[row.reconciliationKey]) || 0,
										}))
									: null,
								pin,
							);
						} catch (cause) {
							setError(
								cause instanceof Error
									? cause.message
									: 'Unable to close register',
							);
						} finally {
							setPending(false);
						}
					}}
				>
					<div className="flex items-center justify-between gap-4 border-b border-neutral-200 bg-neutral-50 px-5 py-3">
						<div>
							<p className="text-xs font-bold uppercase tracking-wider text-neutral-600">
								{m.session_id()}
							</p>
							<p className="mt-0.5 font-mono text-sm font-black text-neutral-900">
								…{summary.data.session.id.slice(-8)}
							</p>
						</div>
						{summary.data.countingEnabled && (
							<div className="text-right">
								<p className="text-xs font-semibold text-neutral-600">
									{m.opening_cash_float()}
								</p>
								<p className="mt-0.5 font-mono font-black text-neutral-950">
									{money(summary.data.session.openingFloat)}
								</p>
							</div>
						)}
					</div>

					<div className="max-h-[70vh] space-y-4 overflow-y-auto p-4">
						<div className="space-y-3">
							{summary.data.methods.map((row) => {
								const actual = Number(counted[row.reconciliationKey]) || 0;
								const variance = Math.round(actual * 100) - row.expected;
								return (
									<section
										key={row.reconciliationKey}
										className="rounded-xl border border-neutral-200 bg-white p-3 shadow-sm"
									>
										<div className="flex items-center gap-3">
											<span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand">
												{row.method === 'cash' ? (
													<Banknote size={17} />
												) : (
													<CreditCard size={17} />
												)}
											</span>
											<h3 className="flex-1 text-sm font-black text-neutral-950">
												{row.label}
											</h3>
											<p className="text-right">
												<span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-600">
													{m.expected()}
												</span>
												<span className="font-mono text-sm font-black text-neutral-950">
													{money(row.expected)}
												</span>
											</p>
										</div>

										<div className="mt-3 grid grid-cols-2 gap-2">
											<RegisterAmount
												label={m.money_in()}
												value={money(row.incoming)}
											/>
											<RegisterAmount
												label={m.money_out()}
												value={money(row.outgoing)}
											/>
										</div>

										{summary.data.countingEnabled && (
											<div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 border-t border-neutral-200 pt-3">
												<label className="block">
													<span className="text-xs font-black text-neutral-800">
														{m.counted()}
													</span>
													<span className="relative mt-1.5 block">
														<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-black text-neutral-600">
															$
														</span>
														<input
															type="number"
															inputMode="decimal"
															min={0}
															step="0.01"
															required
															value={counted[row.reconciliationKey] ?? ''}
															onChange={(event) => {
																const value = event.target.value;
																if (
																	value === '' ||
																	(Number.isFinite(Number(value)) &&
																		Number(value) >= 0)
																)
																	setCounted((current) => ({
																		...current,
																		[row.reconciliationKey]: value,
																	}));
															}}
															className="h-11 w-full rounded-lg border-2 border-neutral-300 bg-neutral-50 pl-7 pr-3 text-right font-mono text-base font-black text-neutral-950 outline-none transition focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/10"
														/>
													</span>
												</label>
												<div
													className={`min-w-24 rounded-lg px-3 py-2 text-right ${
														(counted[row.reconciliationKey] ?? '') === ''
															? 'bg-neutral-100 text-neutral-700'
															: variance === 0
																? 'bg-emerald-50 text-emerald-800'
																: 'bg-red-50 text-red-800'
													}`}
												>
													<p className="text-[10px] font-bold uppercase tracking-wider">
														{m.difference()}
													</p>
													<p className="mt-0.5 font-mono text-sm font-black">
														{(counted[row.reconciliationKey] ?? '') === ''
															? '—'
															: `${variance > 0 ? '+' : ''}${money(variance)}`}
													</p>
												</div>
											</div>
										)}
									</section>
								);
							})}
						</div>

						{summary.data.countingEnabled ? (
							<div className="grid grid-cols-3 gap-2 rounded-xl border border-brand/20 bg-brand/5 p-3">
								<RegisterAmount
									label={m.expected()}
									value={money(summary.data.expectedTotal)}
									strong
								/>
								<RegisterAmount
									label={m.counted()}
									value={complete ? money(actualTotal) : '—'}
									strong
								/>
								<RegisterAmount
									label={m.difference()}
									value={
										complete
											? `${totalVariance > 0 ? '+' : ''}${money(totalVariance)}`
											: '—'
									}
									strong
									tone={
										!complete
											? 'muted'
											: totalVariance === 0
												? 'success'
												: 'danger'
									}
								/>
							</div>
						) : (
							<p className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-sm font-semibold leading-5 text-neutral-700">
								{m.cash_counting_disabled_hint()}
							</p>
						)}

						<div className="rounded-xl border border-neutral-200 bg-white p-3">
							<PosPinField
								label={m.confirm_with_cashier_pin()}
								value={pin}
								onChange={setPin}
							/>
						</div>

						{error && (
							<p
								role="alert"
								className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-800"
							>
								{error}
							</p>
						)}
					</div>

					<div className="grid grid-cols-[auto_1fr] gap-2 border-t border-neutral-200 bg-white p-4">
						<button
							type="button"
							onClick={onClose}
							className="h-11 rounded-xl border border-neutral-300 bg-white px-4 text-sm font-bold text-neutral-800 transition hover:bg-neutral-50"
						>
							{m.cancel()}
						</button>
						<button
							type="submit"
							disabled={!complete || !/^\d{4,8}$/.test(pin) || pending}
							className="h-11 rounded-xl bg-brand px-4 text-sm font-black text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-45"
						>
							{pending
								? m.saving()
								: summary.data.countingEnabled
									? m.close_and_count()
									: m.close_register()}
						</button>
					</div>
				</form>
			)}
		</Modal>
	);
}

function RegisterAmount({
	label,
	value,
	strong = false,
	tone = 'default',
}: {
	label: string;
	value: string;
	strong?: boolean;
	tone?: 'default' | 'muted' | 'success' | 'danger';
}) {
	return (
		<div className="rounded-lg bg-neutral-50 p-2.5">
			<p className="text-[10px] font-bold uppercase tracking-wider text-neutral-600">
				{label}
			</p>
			<p
				className={`mt-1 font-mono text-sm ${strong ? 'font-black' : 'font-bold'} ${
					tone === 'muted'
						? 'text-neutral-600'
						: tone === 'success'
							? 'text-emerald-800'
							: tone === 'danger'
								? 'text-red-800'
								: 'text-neutral-950'
				}`}
			>
				{value}
			</p>
		</div>
	);
}

function ReceiptDialog({
	order,
	data,
	onClose,
}: {
	order: PosOrder;
	data: PosData;
	onClose: () => void;
}) {
	return (
		<>
			<div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 print:hidden">
				<div className="w-full max-w-sm rounded-3xl bg-white p-5 text-neutral-950 shadow-2xl">
					<PaymentSuccessMark />
					<ReceiptContent order={order} data={data} />
					<div className="mt-5 grid grid-cols-2 gap-2 border-t pt-4">
						<button
							type="button"
							onClick={onClose}
							className="h-11 rounded-xl border text-sm font-bold"
						>
							{m.close()}
						</button>
						<button
							type="button"
							onClick={() => window.print()}
							className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-secondary text-sm font-bold text-white"
						>
							<Printer size={16} /> {m.print()}
						</button>
					</div>
				</div>
			</div>
			<div className="pos-print-only hidden print:block">
				<ReceiptContent order={order} data={data} />
			</div>
		</>
	);
}

function PaymentSuccessMark() {
	return (
		<output
			aria-live="polite"
			className="mb-5 flex items-center justify-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900"
		>
			<span
				aria-hidden="true"
				className="pos-payment-success-mark relative grid size-9 shrink-0 place-items-center rounded-full bg-emerald-600 text-white"
			>
				<span className="pos-payment-success-ring absolute inset-0 rounded-full border-2 border-emerald-500" />
				<Check
					size={20}
					strokeWidth={3}
					className="pos-payment-success-check relative"
				/>
			</span>
			<span className="text-sm font-black">{m.paid()}</span>
		</output>
	);
}

function ReceiptContent({ order, data }: { order: PosOrder; data: PosData }) {
	return (
		<div className="receipt-paper mx-auto max-w-sm bg-white text-sm text-black">
			<div className="text-center">
				<h2 className="text-xl font-black">{data.business.name}</h2>
				<p>{data.branch.name}</p>
				{data.business.receiptHeader && (
					<p className="mt-2 whitespace-pre-line text-xs">
						{data.business.receiptHeader}
					</p>
				)}
				<p className="mt-2 break-all font-mono text-2xl font-black tracking-tight">
					{orderQueueReference(order.orderRef, order.id)}
				</p>
				<p className="mt-0.5 break-all font-mono text-[10px] font-bold tracking-wide text-neutral-500">
					{orderReference(order.orderRef, order.id)}
				</p>
				{order.alias?.trim() && (
					<p className="mt-1 text-xs font-bold">{order.alias.trim()}</p>
				)}
				<p className="text-xs">
					{new Date(order.createdAt).toLocaleString()} ·{' '}
					{order.cashier?.name ?? data.operator.name}
				</p>
				{order.table && (
					<p className="text-xs">
						{order.floor?.name ? `${order.floor.name} · ` : ''}
						{order.table.name}
					</p>
				)}
			</div>
			<div className="my-4 border-y border-dashed py-3">
				{order.lines.map((line) => (
					<div key={line.id} className="mb-2 flex justify-between gap-3">
						<span>
							{line.quantity} × {contentText(line.itemName)}
							{line.modifiers.length ? (
								<small className="block text-neutral-500">
									{line.modifiers
										.map((modifier) => contentText(modifier.variantName))
										.join(', ')}
								</small>
							) : null}
						</span>
						<span>${(line.lineTotal / 100).toFixed(2)}</span>
					</div>
				))}
			</div>
			<div className="space-y-1">
				<div className="flex justify-between">
					<span>{m.subtotal()}</span>
					<span>${(order.subtotal / 100).toFixed(2)}</span>
				</div>
				{order.discountAmount > 0 && (
					<div className="flex justify-between">
						<span>{m.discount()}</span>
						<span>-${(order.discountAmount / 100).toFixed(2)}</span>
					</div>
				)}
				<div className="flex justify-between text-lg font-black">
					<span>{m.total()}</span>
					<span>${(order.total / 100).toFixed(2)}</span>
				</div>
				{order.payments.length > 0 && (
					<div className="mt-2 space-y-1 border-t border-dashed pt-2">
						{order.payments.map((payment) => (
							<div key={payment.id} className="flex justify-between text-xs">
								<span className="capitalize">
									{payment.method.replace('_', ' ')}
								</span>
								<span>${(payment.amount / 100).toFixed(2)}</span>
							</div>
						))}
					</div>
				)}
				<p className="pt-2 text-center text-xs uppercase">
					{order.paymentMethod?.replace('_', ' ')}
				</p>
				{data.business.receiptFooter && (
					<p className="mt-3 whitespace-pre-line border-t border-dashed pt-3 text-center text-xs normal-case">
						{data.business.receiptFooter}
					</p>
				)}
			</div>
		</div>
	);
}

function Modal({
	title,
	onClose,
	children,
	wide = false,
}: {
	title: string;
	onClose: () => void;
	children: React.ReactNode;
	wide?: boolean;
}) {
	return (
		<div className="fixed inset-0 z-50 grid place-items-center p-4">
			<button
				type="button"
				aria-label={`Close ${title}`}
				className="absolute inset-0 bg-black/45"
				onClick={onClose}
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className={`relative w-full overflow-hidden rounded-3xl bg-white text-neutral-950 shadow-2xl ${wide ? 'max-w-xl' : 'max-w-md'}`}
			>
				<div className="flex min-h-14 items-center justify-between border-b px-5">
					<h2 className="font-black">{title}</h2>
					<button
						type="button"
						onClick={onClose}
						className="grid size-10 place-items-center rounded-xl bg-neutral-100"
					>
						<X size={17} />
					</button>
				</div>
				{children}
			</div>
		</div>
	);
}
