import { ORPCError } from '@orpc/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
	BellRing,
	Check,
	ChefHat,
	Flame,
	LoaderCircle,
	ShieldCheck,
	Sparkles,
	UtensilsCrossed,
	Volume2,
	VolumeX,
	WifiOff,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DisplayHeader } from '#/components/display-header';
import { orderQueueReference } from '#/lib/business-rules';
import { playPosFeedback } from '#/lib/pos-feedback';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import {
	KitchenOrderCard,
	type KitchenStatus,
	kitchenStatusStyles,
} from './kitchen';
import { useFeedback } from '#/hooks/use-feedback';
import clsx from 'clsx';
import { motion, AnimatePresence } from 'framer-motion';

export const Route = createFileRoute('/display/$token')({
	head: () => ({
		meta: [
			{ title: `${m.customer_order_display()} · Jiko` },
			{ name: 'robots', content: 'noindex, nofollow, noarchive' },
			{ name: 'referrer', content: 'no-referrer' },
		],
	}),
	component: TokenDisplay,
});

type DisplayData = Awaited<ReturnType<typeof orpcClient.pos.displayData>>;
type KitchenData = Extract<DisplayData, { type: 'kitchen' }>;

function isDisplayAuthenticationError(error: unknown) {
	return error instanceof ORPCError && error.code === 'UNAUTHORIZED';
}

function TokenDisplay() {
	const { token } = Route.useParams();
	const [now, setNow] = useState(() => new Date());
	const [password, setPassword] = useState('');
	const login = useMutation(orpc.pos.displayLogin.mutationOptions());
	const query = useQuery({
		...orpc.pos.displayData.queryOptions({ input: { token } }),
		refetchInterval: (displayQuery) =>
			isDisplayAuthenticationError(displayQuery.state.error) ? false : 2500,
		refetchIntervalInBackground: true,
		retry: false,
	});
	const authenticationRequired = isDisplayAuthenticationError(query.error);

	useEffect(() => {
		const interval = window.setInterval(() => setNow(new Date()), 1000);
		return () => window.clearInterval(interval);
	}, []);

	if (query.isPending)
		return (
			<div className="grid min-h-screen place-items-center bg-[var(--bg-dark)] text-white">
				<div className="text-center">
					<LoaderCircle className="mx-auto animate-spin text-brand" size={38} />
					<p className="mt-4 text-sm font-bold text-white/50">
						{m.refreshing()}
					</p>
				</div>
			</div>
		);

	if (authenticationRequired)
		return (
			<div className="grid min-h-screen place-items-center bg-[var(--bg-dark)] p-6 text-white">
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						try {
							await login.mutateAsync({ token, password });
							setPassword('');
							await query.refetch();
						} catch {}
					}}
					className="w-full max-w-md rounded-[1.75rem] border border-white/10 bg-white/8 p-6 shadow-2xl backdrop-blur-xl sm:p-8"
				>
					<span className="mx-auto grid size-16 place-items-center rounded-2xl bg-white/8">
						<ShieldCheck className="text-brand" size={30} />
					</span>
					<h1 className="mt-5 text-center text-2xl font-black">
						{m.display_password()}
					</h1>
					<p className="mt-2 text-center text-sm leading-6 text-white/55">
						{m.display_password_hint()}
					</p>
					<input
						autoFocus
						type="password"
						autoComplete="current-password"
						minLength={8}
						maxLength={32}
						required
						value={password}
						onChange={(event) => setPassword(event.target.value.slice(0, 32))}
						className="mt-5 h-14 w-full rounded-xl border border-white/15 bg-black/20 px-4 text-center font-mono text-2xl tracking-[0.22em] outline-none focus:border-brand"
					/>
					{login.isError && (
						<p className="mt-3 text-center text-sm font-semibold text-red-300">
							{login.error.message}
						</p>
					)}
					<button
						type="submit"
						disabled={login.isPending || password.length < 8}
						className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand font-black text-white disabled:opacity-40"
					>
						{login.isPending && (
							<LoaderCircle size={17} className="animate-spin" />
						)}
						{m.display_password_login()}
					</button>
				</form>
			</div>
		);

	if (!query.data)
		return (
			<div className="grid min-h-screen place-items-center bg-[var(--bg-dark)] p-6 text-white">
				<div className="w-full max-w-md rounded-[1.75rem] border border-white/10 bg-white/8 p-8 text-center shadow-2xl backdrop-blur-xl">
					<WifiOff className="mx-auto text-rose-300" size={36} />
					<h1 className="mt-5 text-2xl font-black">
						{m.invalid_display_link()}
					</h1>
					<p className="mt-2 text-sm leading-6 text-white/55">
						{query.error?.message ?? m.invalid_display_link_hint()}
					</p>
					<button
						type="button"
						onClick={() => query.refetch()}
						className="mt-5 h-11 rounded-xl bg-white px-5 text-sm font-black text-neutral-900"
					>
						{m.try_again()}
					</button>
				</div>
			</div>
		);

	if (query.data.type === 'kitchen')
		return (
			<KitchenTokenDisplay
				token={token}
				data={query.data}
				hasConnectionError={query.isError}
				now={now}
			/>
		);

	const restaurant = query.data.restaurant;
	return (
		<div className="min-h-screen overflow-hidden bg-[var(--bg-dark)] text-white">
			<div className="pointer-events-none fixed inset-0 opacity-30">
				<div className="absolute -left-40 -top-40 size-[34rem] rounded-full bg-orange-500/30 blur-[120px]" />
				<div className="absolute -bottom-48 -right-40 size-[38rem] rounded-full bg-emerald-500/25 blur-[130px]" />
			</div>
			<DisplayHeader
				logoUrl={restaurant.logoUrl}
				fallbackIcon={<UtensilsCrossed size={22} />}
				title={restaurant.name}
				subtitle={`${
					query.data.branch.showBranchName ? `${query.data.branch.name} · ` : ''
				}${m.customer_order_display()}`}
				now={now}
				timeZone={query.data.branch.timeZone}
				timeFormat={query.data.branch.timeFormat}
				hasConnectionError={query.isError}
			/>

			<main className="relative z-10 mx-auto grid max-w-[1600px] gap-5 p-4 sm:p-7 lg:grid-cols-2">
				<DisplayColumn
					title={m.preparing_orders()}
					hint={m.preparing_hint()}
					icon={<ChefHat size={24} />}
					orders={query.data.preparing}
					tone="preparing"
				/>
				<DisplayColumn
					title={m.ready_orders()}
					hint={m.ready_hint()}
					icon={<Check size={24} />}
					orders={query.data.ready}
					tone="ready"
				/>
			</main>
			<footer className="relative z-10 flex items-center justify-center gap-2 px-5 pb-5 text-xs font-semibold text-white/25">
				<ShieldCheck size={14} /> {m.powered_by()} · Jiko
			</footer>
		</div>
	);
}

function KitchenTokenDisplay({
	token,
	data,
	hasConnectionError,
	now,
}: {
	token: string;
	data: KitchenData;
	hasConnectionError: boolean;
	now: Date;
}) {
	const client = useQueryClient();
	const [sound, setSound] = useState(true);
	const [feedback, setFeedback] = useFeedback(null);
	const seenOrders = useRef<Set<string> | null>(null);
	const update = useMutation(
		orpc.pos.updateDisplayKitchenStatus.mutationOptions(),
	);

	useEffect(() => {
		const current = new Set(data.orders.map((order) => order.id));
		if (
			seenOrders.current &&
			data.orders.some(
				(order) =>
					order.kitchenStatus === 'to_cook' &&
					!seenOrders.current?.has(order.id),
			)
		)
			playPosFeedback('kitchen', sound);
		seenOrders.current = current;
	}, [data.orders, sound]);

	const moveOrder = async (
		order: KitchenData['orders'][number],
		kitchenStatus: KitchenStatus,
	) => {
		setFeedback(null);
		try {
			await update.mutateAsync({
				token,
				orderId: order.id,
				kitchenStatus,
			});
			playPosFeedback(kitchenStatus === 'done' ? 'success' : 'tap', sound);
			setFeedback(
				order.kitchenStatus === 'done' && kitchenStatus === 'cooking'
					? m.order_recalled()
					: m.order_updated(),
			);
			await client.invalidateQueries({
				queryKey: orpc.pos.displayData.key(),
			});
		} catch (cause) {
			playPosFeedback('error', sound);
			setFeedback(
				cause instanceof Error ? cause.message : m.unable_update_order(),
			);
		}
	};

	const columns: Array<{
		status: KitchenStatus;
		title: string;
		icon: typeof BellRing;
	}> = [
		{ status: 'to_cook', title: m.to_cook(), icon: BellRing },
		{ status: 'cooking', title: m.cooking(), icon: Flame },
		{ status: 'done', title: m.ready(), icon: Check },
	];

	return (
		<div className="min-h-screen bg-[var(--bg-dark)] text-neutral-900">
			<DisplayHeader
				logoUrl={data.restaurant.logoUrl}
				fallbackIcon={<ChefHat size={22} />}
				title={`${data.restaurant.name} · ${m.kitchen()}`}
				subtitle={`${
					data.branch.showBranchName ? `${data.branch.name} · ` : ''
				}${m.kitchen_display_description()}`}
				now={now}
				timeZone={data.branch.timeZone}
				timeFormat={data.branch.timeFormat}
				hasConnectionError={hasConnectionError}
				controls={
					<button
						type="button"
						onClick={() => {
							setSound((value) => !value);
							playPosFeedback('tap', !sound);
						}}
						className="grid size-11 place-items-center rounded-xl border border-white/10 bg-white/10"
						aria-label={sound ? m.disable_sounds() : m.enable_sounds()}
					>
						{sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
					</button>
				}
			/>
			<main className="mx-auto max-w-[1800px] p-3 sm:p-5">
				<div
					className={clsx(
						'mb-3 flex min-h-6 justify-end px-1 transition-opacity duration-200',
						feedback ? 'opacity-100' : 'pointer-events-none opacity-0',
					)}
					aria-live="polite"
					aria-hidden={!feedback}
				>
					<div className="grid min-w-32 place-items-center rounded-full bg-white/10 px-3 py-1">
						<AnimatePresence initial={false} mode="popLayout">
							{feedback && (
								<motion.p
									key={feedback}
									className="col-start-1 row-start-1 whitespace-nowrap text-xs font-semibold text-white/75"
									initial={{ opacity: 0, y: 2 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, y: -2 }}
									transition={{ duration: 0.15, ease: 'easeOut' }}
								>
									{feedback}
								</motion.p>
							)}
						</AnimatePresence>
					</div>
				</div>
				<div className="grid items-start gap-3 xl:grid-cols-3">
					{columns.map(({ status, title, icon: Icon }) => {
						const orders = data.orders.filter(
							(order) => order.kitchenStatus === status,
						);
						return (
							<section
								key={status}
								className={`min-h-[32rem] rounded-[1.5rem] border p-3 ${kitchenStatusStyles[status]}`}
							>
								<div className="mb-3 flex items-center gap-2 px-2 py-1">
									<span className="grid size-9 place-items-center rounded-xl bg-white shadow-sm">
										<Icon size={17} />
									</span>
									<h2 className="text-sm font-black uppercase tracking-[0.14em]">
										{title}
									</h2>
									<span className="ml-auto grid min-w-8 place-items-center rounded-full bg-white px-2 py-1 text-xs font-black shadow-sm">
										{orders.length}
									</span>
								</div>
								<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
									{orders.map((order) => (
										<KitchenOrderCard
											key={order.id}
											order={order}
											pending={update.isPending}
											onMove={moveOrder}
										/>
									))}
								</div>
								{!orders.length && (
									<div className="grid min-h-56 place-items-center rounded-2xl border border-dashed border-black/10 bg-white/30 p-6 text-center">
										<div>
											<UtensilsCrossed
												className="mx-auto text-black/20"
												size={28}
											/>
											<p className="mt-3 text-sm font-bold text-black/35">
												{m.waiting_for_orders()}
											</p>
										</div>
									</div>
								)}
							</section>
						);
					})}
				</div>
			</main>
			<footer className="flex items-center justify-center gap-2 px-5 pb-5 text-xs font-semibold text-white/25">
				<ShieldCheck size={14} /> {m.kitchen_status_access_only()} · Jiko
			</footer>
		</div>
	);
}

function DisplayColumn({
	title,
	hint,
	icon,
	orders,
	tone,
}: {
	title: string;
	hint: string;
	icon: React.ReactNode;
	orders: Array<{
		id: string;
		orderNumber: number;
		orderRef: string | null;
		alias: string | null;
	}>;
	tone: 'preparing' | 'ready';
}) {
	const ready = tone === 'ready';
	return (
		<section
			className={`min-h-[34rem] rounded-[2rem] border p-4 shadow-2xl backdrop-blur sm:p-6 ${
				ready
					? 'border-emerald-400/20 bg-emerald-400/8'
					: 'border-orange-400/20 bg-orange-400/8'
			}`}
		>
			<div className="flex items-center gap-4">
				<span
					className={`grid size-14 place-items-center rounded-2xl ${
						ready
							? 'bg-emerald-400 text-neutral-950'
							: 'bg-orange-500 text-white'
					}`}
				>
					{icon}
				</span>
				<div>
					<h2 className="text-xl font-black sm:text-2xl">{title}</h2>
					<p className="mt-0.5 text-sm font-medium text-white/45">{hint}</p>
				</div>
				<span className="ml-auto grid min-w-11 place-items-center rounded-full bg-white/10 px-3 py-2 text-base font-black">
					{orders.length}
				</span>
			</div>
			{orders.length ? (
				<div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
					{orders.map((order) => {
						const alias = order.alias?.trim();
						const reference =
							order.orderRef ?? String(order.orderNumber).padStart(3, '0');
						const queueReference = orderQueueReference(reference, order.id);
						return (
							<div
								key={order.id}
								className={`relative grid min-h-28 place-items-center overflow-hidden rounded-2xl border text-center shadow-lg transition ${
									ready
										? 'animate-[pulse_2.5s_ease-in-out_1] border-emerald-300/30 bg-emerald-400 text-neutral-950'
										: 'border-white/10 bg-white/8'
								}`}
							>
								{ready && (
									<Sparkles
										className="absolute right-2 top-2 opacity-50"
										size={16}
									/>
								)}
								<div className="min-w-0 px-2">
									<span className="block break-all font-mono text-2xl font-black tracking-tight sm:text-3xl">
										{queueReference}
									</span>
									{queueReference !== reference && (
										<span className="mt-1 block break-all font-mono text-[10px] font-bold opacity-55">
											{reference}
										</span>
									)}
									{alias && (
										<span className="mt-1 block truncate text-xs font-bold opacity-65">
											{alias}
										</span>
									)}
								</div>
							</div>
						);
					})}
				</div>
			) : (
				<div className="grid min-h-[26rem] place-items-center text-center">
					<div>
						<span className="mx-auto grid size-16 place-items-center rounded-2xl bg-white/5 text-white/20">
							{ready ? <Check size={27} /> : <ChefHat size={27} />}
						</span>
						<p className="mt-4 text-sm font-bold text-white/30">
							{m.orders_will_appear()}
						</p>
					</div>
				</div>
			)}
		</section>
	);
}
