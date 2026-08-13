import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Outlet } from '@tanstack/react-router';
import {
	AlertTriangle,
	CircleDollarSign,
	LoaderCircle,
	LogOut,
	PackageOpen,
	ReceiptText,
	RefreshCw,
	ShoppingBag,
	UtensilsCrossed,
	WifiOff,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { orpc, type client as orpcClient } from '#/orpc/client';
import {
	isTerminalActivationCode,
	TERMINAL_ACTIVATION_ALPHABET,
	TERMINAL_ACTIVATION_CODE_LENGTH,
} from '#/lib/terminal-activation-code-format';
import { ORGANIZATION_ID_LENGTH } from '#/lib/terminal-organization-id';

export const Route = createFileRoute('/pos')({
	component: PosLayout,
});

type PosData = Awaited<ReturnType<typeof orpcClient.pos.bootstrap>>;
type PosItem = PosData['items'][number];
type CartLine = { item: PosItem; quantity: number };

function PosLayout() {
	return <Outlet />;
}

type ConnectionState = 'checking' | 'online' | 'offline';

function useConnection() {
	const [connection, setConnection] = useState<ConnectionState>('checking');
	useEffect(() => {
		let offlineTimer: number | undefined;
		const update = () => {
			window.clearTimeout(offlineTimer);
			if (navigator.onLine) {
				setConnection('online');
				return;
			}
			// Browsers can briefly report offline while restoring their network.
			// Keep the neutral loading view during that grace period.
			offlineTimer = window.setTimeout(() => setConnection('offline'), 900);
		};
		update();
		window.addEventListener('online', update);
		window.addEventListener('offline', update);
		return () => {
			window.clearTimeout(offlineTimer);
			window.removeEventListener('online', update);
			window.removeEventListener('offline', update);
		};
	}, []);
	return connection;
}

function errorText(cause: unknown) {
	return cause instanceof Error
		? cause.message
		: 'The request could not be completed.';
}

function itemName(value: { en: string; so?: string | null }) {
	return value.en || value.so || 'Unnamed item';
}

function money(value: number) {
	return new Intl.NumberFormat(undefined, {
		style: 'currency',
		currency: 'USD',
	}).format(value / 100);
}

function OfflineBlocker({ onRetry }: { onRetry: () => void }) {
	return (
		<div className="fixed inset-0 z-[100] grid place-items-center bg-canvas p-5 text-center text-foreground">
			<div className="w-full max-w-md rounded-ui border border-ui-border bg-surface p-7 shadow-2xl">
				<span className="mx-auto grid size-14 place-items-center rounded-ui bg-info-tint text-brand">
					<WifiOff size={28} />
				</span>
				<h1 className="mt-4 text-xl font-black">
					Internet connection required
				</h1>
				<p className="mt-2 text-sm leading-6 text-muted">
					This POS works online only. Orders, payments, and changes are disabled
					until the device reconnects.
				</p>
				<button
					type="button"
					onClick={onRetry}
					className="ui-button ui-button--primary mt-5 min-h-12"
				>
					<RefreshCw size={17} /> Check connection
				</button>
			</div>
		</div>
	);
}

function TerminalActivation({
	onActivated,
}: {
	onActivated: () => Promise<unknown>;
}) {
	const activate = useMutation(orpc.pos.activateTerminal.mutationOptions());
	const [organizationCode, setOrganizationCode] = useState('');
	const [activationCode, setActivationCode] = useState('');
	const ready =
		organizationCode.length === ORGANIZATION_ID_LENGTH &&
		isTerminalActivationCode(activationCode);
	return (
		<main className="relative grid min-h-dvh place-items-center overflow-hidden bg-canvas p-4 text-foreground">
			<div
				aria-hidden="true"
				className="absolute -left-24 top-10 size-80 rounded-full bg-primary/10 blur-3xl"
			/>
			<div
				aria-hidden="true"
				className="absolute -bottom-32 -right-20 size-96 rounded-full bg-secondary/10 blur-3xl"
			/>
			<section className="relative w-full max-w-lg rounded-ui border border-ui-border bg-surface/95 p-6 shadow-2xl backdrop-blur sm:p-8">
				<div className="flex items-center gap-3">
					<span className="grid size-12 place-items-center rounded-ui bg-secondary text-white shadow-lg shadow-secondary/20">
						<UtensilsCrossed size={23} />
					</span>
					<div>
						<p className="text-xs font-black uppercase tracking-[0.18em] text-primary">
							Jiko terminal setup
						</p>
						<h1 className="text-xl font-black">Activate this POS terminal</h1>
					</div>
				</div>
				<form
					className="mt-7 space-y-4"
					onSubmit={async (event) => {
						event.preventDefault();
						if (!ready || activate.isPending) return;
						try {
							await activate.mutateAsync({
								organizationCode,
								activationCode,
								device: {
									timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
									language: navigator.language,
									screenWidth: window.screen.width,
									screenHeight: window.screen.height,
									pixelRatio: window.devicePixelRatio,
									touchPoints: navigator.maxTouchPoints,
								},
							});
							await onActivated();
						} catch {
							// The mutation renders its sanitized server error below the fields.
						}
					}}
				>
					<p className="text-sm leading-6 text-muted">
						Enter the organization code and the one-time activation code
						provided by your restaurant administrator.
					</p>
					<div className="grid gap-4 sm:grid-cols-2">
						<label className="block text-sm font-bold">
							Organization code
							<input
								value={organizationCode}
								onChange={(event) => {
									const next = event.target.value
										.toUpperCase()
										.replace(/[^A-Z0-9]/g, '')
										.slice(0, ORGANIZATION_ID_LENGTH);
									activate.reset();
									setOrganizationCode(next);
								}}
								autoCapitalize="characters"
								autoCorrect="off"
								spellCheck={false}
								maxLength={ORGANIZATION_ID_LENGTH}
								placeholder="ABC123"
								className="ui-control mt-2 min-h-12 font-mono text-lg font-black uppercase tracking-[0.2em] focus:border-brand"
							/>
						</label>
						<label className="block text-sm font-bold">
							Activation code
							<input
								value={activationCode}
								onChange={(event) => {
									const next = [...event.target.value.toUpperCase()]
										.filter((character) =>
											TERMINAL_ACTIVATION_ALPHABET.includes(character),
										)
										.join('')
										.slice(0, TERMINAL_ACTIVATION_CODE_LENGTH);
									activate.reset();
									setActivationCode(next);
								}}
								autoCapitalize="characters"
								autoCorrect="off"
								spellCheck={false}
								maxLength={TERMINAL_ACTIVATION_CODE_LENGTH}
								placeholder="A2B3C4D5"
								className="ui-control mt-2 min-h-12 font-mono text-lg font-black uppercase tracking-[0.14em] focus:border-brand"
							/>
						</label>
					</div>
					{activate.isError && (
						<p
							role="alert"
							className="rounded-ui border border-primary/30 bg-danger-tint p-3 text-sm font-semibold text-accent"
						>
							{errorText(activate.error)}
						</p>
					)}
					<button
						type="submit"
						disabled={!ready || activate.isPending}
						className="ui-button ui-button--primary min-h-12 w-full disabled:cursor-not-allowed disabled:opacity-50"
					>
						{activate.isPending ? (
							<>
								<LoaderCircle className="animate-spin" size={17} /> Activating…
							</>
						) : (
							'Activate terminal'
						)}
					</button>
				</form>
			</section>
		</main>
	);
}

function CashierLogin({ onSuccess }: { onSuccess: () => Promise<unknown> }) {
	const status = useQuery({
		...orpc.pos.cashierSessionStatus.queryOptions(),
		retry: false,
	});
	const login = useMutation(orpc.pos.cashierLogin.mutationOptions());
	const [username, setUsername] = useState('');
	const [pin, setPin] = useState('');
	if (status.isPending) return <LoadingScreen label="Opening terminal…" />;
	if (status.isError)
		return (
			<RetryScreen
				message={errorText(status.error)}
				onRetry={() => void status.refetch()}
			/>
		);
	return (
		<main className="grid min-h-dvh place-items-center bg-canvas p-4 text-foreground">
			<form
				className="w-full max-w-md rounded-ui border border-ui-border bg-surface p-6 shadow-2xl sm:p-8"
				onSubmit={(event) => {
					event.preventDefault();
					if (!username.trim() || !/^\d{4,8}$/.test(pin) || login.isPending)
						return;
					void login
						.mutateAsync({ username: username.trim(), pin })
						.then(onSuccess);
				}}
			>
				<p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
					{status.data.organization.id}
				</p>
				<h1 className="mt-2 text-2xl font-black">Cashier sign in</h1>
				<p className="mt-2 text-sm text-muted">
					{status.data.terminal.name} · {status.data.branch.name}
				</p>
				<label className="mt-6 block text-sm font-bold">
					Username
					<input
						value={username}
						onChange={(event) => setUsername(event.target.value)}
						autoComplete="username"
						className="ui-control mt-2 min-h-12 focus:border-brand"
					/>
				</label>
				<label className="mt-4 block text-sm font-bold">
					PIN
					<input
						value={pin}
						onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
						type="password"
						inputMode="numeric"
						autoComplete="current-password"
						maxLength={8}
						className="ui-control mt-2 min-h-14 text-center font-mono text-xl tracking-[0.3em] focus:border-brand"
					/>
				</label>
				{login.isError && (
					<p
						role="alert"
						className="mt-4 rounded-ui bg-danger-tint p-3 text-sm font-semibold text-accent"
					>
						{errorText(login.error)}
					</p>
				)}
				<button
					type="submit"
					disabled={
						login.isPending || !username.trim() || !/^\d{4,8}$/.test(pin)
					}
					className="ui-button ui-button--primary mt-6 min-h-14 w-full text-base"
				>
					{login.isPending && (
						<LoaderCircle className="animate-spin" size={18} />
					)}{' '}
					Unlock POS
				</button>
			</form>
		</main>
	);
}

function LoadingScreen({ label }: { label: string }) {
	return (
		<div className="grid min-h-dvh place-items-center bg-canvas p-6 text-center text-foreground">
			<div>
				<span className="mx-auto grid size-14 place-items-center rounded-ui bg-info-tint text-brand">
					<LoaderCircle className="animate-spin" size={28} />
				</span>
				<p className="mt-3 font-bold">{label}</p>
			</div>
		</div>
	);
}

function RetryScreen({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<main className="grid min-h-dvh place-items-center bg-canvas p-5 text-foreground">
			<div className="w-full max-w-md rounded-ui border border-ui-border bg-surface p-7 text-center shadow-xl">
				<span className="mx-auto grid size-14 place-items-center rounded-ui bg-danger-tint text-accent">
					<AlertTriangle size={28} />
				</span>
				<h1 className="mt-4 text-xl font-black">Unable to open the POS</h1>
				<p className="mt-2 text-sm text-muted">{message}</p>
				<button
					type="button"
					onClick={onRetry}
					className="ui-button ui-button--primary mt-5 min-h-12"
				>
					Try again
				</button>
			</div>
		</main>
	);
}

export function PosWorkspace({ sessionId }: { sessionId?: string }) {
	const connection = useConnection();
	const client = useQueryClient();
	const registration = useQuery({
		...orpc.pos.deviceRegistration.queryOptions(),
		enabled: connection !== 'offline',
		retry: false,
		refetchInterval: 4_000,
	});
	const cashier = useQuery({
		...orpc.pos.cashierSessionStatus.queryOptions(),
		enabled: connection === 'online' && Boolean(registration.data?.registered),
		retry: false,
	});
	const bootstrap = useQuery({
		...orpc.pos.bootstrap.queryOptions({ input: { sessionId } }),
		enabled:
			connection === 'online' &&
			Boolean(registration.data?.registered && cashier.data?.cashier),
		retry: 1,
	});
	const activeOrders = useQuery({
		...orpc.pos.listActiveOrders.queryOptions({ input: { status: 'all' } }),
		enabled: connection === 'online' && Boolean(bootstrap.data?.register),
	});
	const openRegister = useMutation(orpc.pos.openRegister.mutationOptions());
	const saveOrder = useMutation(orpc.pos.saveOrder.mutationOptions());
	const logout = useMutation(orpc.pos.cashierLogout.mutationOptions());
	const [cart, setCart] = useState<CartLine[]>([]);
	const [category, setCategory] = useState('all');
	const [search, setSearch] = useState('');
	const [notice, setNotice] = useState('');
	const [showRegister, setShowRegister] = useState(false);
	const [openingFloat, setOpeningFloat] = useState('0');
	const refresh = async () => {
		await Promise.all([
			client.invalidateQueries({ queryKey: orpc.pos.deviceRegistration.key() }),
			client.invalidateQueries({
				queryKey: orpc.pos.cashierSessionStatus.key(),
			}),
			client.invalidateQueries({ queryKey: orpc.pos.bootstrap.key() }),
			client.invalidateQueries({ queryKey: orpc.pos.listActiveOrders.key() }),
		]);
	};
	if (connection === 'checking')
		return <LoadingScreen label="Checking terminal connection…" />;
	if (connection === 'offline')
		return <OfflineBlocker onRetry={() => window.location.reload()} />;
	if (registration.isPending)
		return <LoadingScreen label="Checking terminal registration…" />;
	if (registration.isError)
		return (
			<RetryScreen
				message={errorText(registration.error)}
				onRetry={() => void registration.refetch()}
			/>
		);
	if (!registration.data.registered)
		return <TerminalActivation onActivated={refresh} />;
	if (cashier.isPending)
		return <LoadingScreen label="Checking cashier session…" />;
	if (cashier.isError)
		return (
			<RetryScreen
				message={errorText(cashier.error)}
				onRetry={() => void cashier.refetch()}
			/>
		);
	if (!cashier.data?.cashier) return <CashierLogin onSuccess={refresh} />;
	if (bootstrap.isPending) return <LoadingScreen label="Loading POS data…" />;
	if (bootstrap.isError || !bootstrap.data)
		return (
			<RetryScreen
				message={
					bootstrap.isError
						? errorText(bootstrap.error)
						: 'POS data is unavailable.'
				}
				onRetry={() => void bootstrap.refetch()}
			/>
		);
	const data = bootstrap.data;
	const lines = cart;
	const items = data.items.filter((item) => {
		const categoryMatches =
			category === 'all' ||
			data.categoryAssignments.some(
				(link) => link.itemId === item.id && link.categoryId === category,
			);
		return (
			categoryMatches &&
			itemName(item.name).toLowerCase().includes(search.toLowerCase())
		);
	});
	const total = cart.reduce(
		(sum, line) => sum + line.item.salePrice * line.quantity,
		0,
	);
	const updateCart = (item: PosItem, quantity: number) =>
		setCart((current) => {
			const existing = current.find((line) => line.item.id === item.id);
			if (quantity <= 0)
				return current.filter((line) => line.item.id !== item.id);
			if (existing)
				return current.map((line) =>
					line.item.id === item.id ? { ...line, quantity } : line,
				);
			return [...current, { item, quantity }];
		});
	const submit = async (action: 'hold' | 'send' | 'pay') => {
		if (!data.register) {
			setShowRegister(true);
			return;
		}
		if (!cart.length) {
			setNotice('Add at least one item first.');
			return;
		}
		const paymentMethod = data.paymentMethods[0];
		if (action === 'pay' && !paymentMethod) {
			setNotice('No payment method is configured for this restaurant.');
			return;
		}
		try {
			const result = await saveOrder.mutateAsync({
				branchId: data.branch.id,
				sessionId: data.register.id,
				action,
				type: 'takeaway',
				payments:
					action === 'pay' && paymentMethod
						? [
								{
									method: paymentMethod.method,
									paymentAccountId: paymentMethod.paymentAccountId,
									amount: total / 100,
								},
							]
						: [],
				lines: cart.map((line) => ({
					itemId: line.item.id,
					quantity: line.quantity,
					variantIds: [],
					priceOverride: null,
					notes: '',
				})),
			});
			setNotice(
				`${action === 'hold' ? 'Order held' : action === 'send' ? 'Order sent to kitchen' : 'Payment accepted'}: ${result.orderRef ?? result.id}`,
			);
			setCart([]);
			await refresh();
		} catch (cause) {
			setNotice(errorText(cause));
		}
	};
	return (
		<div className="min-h-dvh bg-slate-100 text-slate-950">
			<header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-3 py-2 shadow-sm sm:px-5">
				<div className="min-w-0 flex-1">
					<p className="truncate text-sm font-black">{data.business.name}</p>
					<p className="truncate text-xs text-slate-500">
						{data.terminal.name} · {cashier.data.cashier.name}
					</p>
				</div>
				{data.register ? (
					<span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
						Register open
					</span>
				) : (
					<button
						type="button"
						onClick={() => setShowRegister(true)}
						className="min-h-11 rounded-xl bg-orange-600 px-4 text-sm font-bold text-white"
					>
						Open register
					</button>
				)}
				<button
					type="button"
					onClick={() => void logout.mutateAsync({}).then(refresh)}
					className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-bold"
				>
					<LogOut size={16} /> Sign out
				</button>
			</header>
			{notice && (
				<output className="mx-auto mt-3 block max-w-7xl px-3">
					<span className="block rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white">
						{notice}
					</span>
				</output>
			)}
			<div className="mx-auto grid max-w-7xl gap-4 p-3 lg:grid-cols-[minmax(0,1fr)_380px] lg:p-5">
				<main className="min-w-0 rounded-3xl bg-white p-4 shadow-sm sm:p-5">
					<div className="flex flex-col gap-3 sm:flex-row">
						<input
							value={search}
							onChange={(event) => setSearch(event.target.value)}
							placeholder="Search menu"
							className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-300 px-4 text-base outline-none focus:border-orange-600"
						/>
						<span className="inline-flex min-h-12 items-center rounded-xl bg-slate-100 px-4 text-sm font-bold">
							{items.length} items
						</span>
					</div>
					<div className="mt-4 flex gap-2 overflow-x-auto pb-1">
						<button
							type="button"
							onClick={() => setCategory('all')}
							className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-bold ${category === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}
						>
							All
						</button>
						{data.categories.map((entry) => (
							<button
								key={entry.id}
								type="button"
								onClick={() => setCategory(entry.id)}
								className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-bold ${category === entry.id ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}
							>
								{itemName(entry.name)}
							</button>
						))}
					</div>
					<div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
						{items.map((item) => (
							<button
								key={item.id}
								type="button"
								disabled={
									item.isOutOfStock ||
									(item.branchTracksInventory && item.branchStock <= 0)
								}
								onClick={() =>
									updateCart(
										item,
										(cart.find((line) => line.item.id === item.id)?.quantity ??
											0) + 1,
									)
								}
								className="min-h-36 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-orange-400 active:scale-[.98] disabled:opacity-40"
							>
								<PackageOpen className="text-orange-600" size={22} />
								<span className="mt-4 block line-clamp-2 text-sm font-black">
									{itemName(item.name)}
								</span>
								<span className="mt-1 block text-sm font-bold text-orange-700">
									{money(item.salePrice)}
								</span>
							</button>
						))}
					</div>
				</main>
				<aside className="lg:sticky lg:top-20 lg:self-start">
					<section className="rounded-3xl bg-slate-950 p-4 text-white shadow-xl sm:p-5">
						<div className="flex items-center justify-between">
							<h2 className="text-lg font-black">Current order</h2>
							<ShoppingBag size={20} className="text-orange-400" />
						</div>
						<div className="mt-4 max-h-[34dvh] space-y-2 overflow-y-auto">
							{lines.length ? (
								lines.map((line) => (
									<div
										key={line.item.id}
										className="flex items-center gap-2 rounded-xl bg-white/10 p-2"
									>
										<span className="min-w-0 flex-1 truncate text-sm font-semibold">
											{itemName(line.item.name)}
										</span>
										<button
											type="button"
											onClick={() => updateCart(line.item, line.quantity - 1)}
											className="grid size-10 place-items-center rounded-lg bg-white/10 text-lg"
											aria-label={`Remove one ${itemName(line.item.name)}`}
										>
											−
										</button>
										<span className="w-5 text-center font-black">
											{line.quantity}
										</span>
										<button
											type="button"
											onClick={() => updateCart(line.item, line.quantity + 1)}
											className="grid size-10 place-items-center rounded-lg bg-orange-600 text-lg"
											aria-label={`Add one ${itemName(line.item.name)}`}
										>
											+
										</button>
									</div>
								))
							) : (
								<p className="rounded-xl border border-dashed border-white/20 p-4 text-sm text-slate-300">
									Tap a menu item to add it.
								</p>
							)}
						</div>
						<div className="mt-5 flex items-end justify-between border-t border-white/15 pt-4">
							<span className="text-sm font-semibold text-slate-300">
								Total
							</span>
							<strong className="text-2xl">{money(total)}</strong>
						</div>
						<div className="mt-4 grid grid-cols-3 gap-2">
							<button
								type="button"
								disabled={saveOrder.isPending}
								onClick={() => void submit('hold')}
								className="min-h-12 rounded-xl bg-white/10 px-2 text-sm font-bold"
							>
								Hold
							</button>
							<button
								type="button"
								disabled={saveOrder.isPending}
								onClick={() => void submit('send')}
								className="min-h-12 rounded-xl bg-orange-600 px-2 text-sm font-bold"
							>
								Send
							</button>
							<button
								type="button"
								disabled={saveOrder.isPending}
								onClick={() => void submit('pay')}
								className="inline-flex min-h-12 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-2 text-sm font-bold"
							>
								<CircleDollarSign size={16} /> Pay
							</button>
						</div>
					</section>
					<section className="mt-4 rounded-3xl bg-white p-4 shadow-sm">
						<h2 className="flex items-center gap-2 font-black">
							<ReceiptText size={18} /> Active orders
						</h2>
						<div className="mt-3 space-y-2">
							{activeOrders.isPending ? (
								<p className="text-sm text-slate-500">Loading…</p>
							) : activeOrders.data?.length ? (
								activeOrders.data.slice(0, 8).map((order) => (
									<div
										key={order.id}
										className="flex justify-between rounded-xl bg-slate-100 p-3 text-sm"
									>
										<span className="font-bold">
											{order.orderRef ?? order.id.slice(-6)}
										</span>
										<span className="capitalize text-slate-600">
											{order.status}
										</span>
									</div>
								))
							) : (
								<p className="text-sm text-slate-500">No active orders.</p>
							)}
						</div>
					</section>
				</aside>
			</div>
			{showRegister && (
				<div className="fixed inset-0 z-50 grid place-items-end bg-slate-950/50 p-3 sm:place-items-center">
					<form
						onSubmit={(event) => {
							event.preventDefault();
							void openRegister
								.mutateAsync({
									branchId: data.branch.id,
									openingFloat: Number(openingFloat) || 0,
								})
								.then(() => {
									setShowRegister(false);
									return refresh();
								})
								.catch((cause) => setNotice(errorText(cause)));
						}}
						className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl"
					>
						<h2 className="text-xl font-black">Open register</h2>
						<p className="mt-1 text-sm text-slate-600">
							Start a cashier shift for this terminal before taking orders.
						</p>
						{data.posCashCountingEnabled && (
							<label className="mt-5 block text-sm font-bold">
								Opening cash float
								<input
									value={openingFloat}
									onChange={(event) => setOpeningFloat(event.target.value)}
									inputMode="decimal"
									className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-3"
								/>
							</label>
						)}
						<div className="mt-5 flex gap-2">
							<button
								type="button"
								onClick={() => setShowRegister(false)}
								className="min-h-12 flex-1 rounded-xl border border-slate-300 font-bold"
							>
								Cancel
							</button>
							<button
								type="submit"
								disabled={openRegister.isPending}
								className="min-h-12 flex-1 rounded-xl bg-orange-600 font-bold text-white"
							>
								{openRegister.isPending ? 'Opening…' : 'Open register'}
							</button>
						</div>
					</form>
				</div>
			)}
		</div>
	);
}
