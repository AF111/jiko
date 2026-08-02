import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	createFileRoute,
	Link,
	redirect,
	useNavigate,
} from '@tanstack/react-router';
import {
	ArrowLeft,
	BellRing,
	Check,
	ChefHat,
	Clock3,
	Flame,
	LoaderCircle,
	RotateCcw,
	UtensilsCrossed,
	Volume2,
	VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { DisplayHeader } from '#/components/display-header';
import { getSessionUser } from '#/data/restaurants.functions';
import { orderQueueReference } from '#/lib/business-rules';
import { kitchenOrderAge } from '#/lib/kitchen-time';
import { localizedText } from '#/lib/localized-text';
import { playPosFeedback } from '#/lib/pos-feedback';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';
import { useFeedback } from '#/hooks/use-feedback';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';

export const Route = createFileRoute('/kitchen')({
	validateSearch: z.object({
		branch: z.string().optional().catch(undefined),
	}),
	beforeLoad: async () => {
		if (!(await getSessionUser())) throw redirect({ to: '/login' });
	},
	head: () => ({
		meta: [{ title: `${m.kitchen_display()} · Jiko` }],
	}),
	component: KitchenDisplay,
});

export type KitchenResponse = Awaited<
	ReturnType<typeof orpcClient.pos.listKitchenOrders>
>;
export type KitchenOrder = KitchenResponse['orders'][number];
export type KitchenStatus = NonNullable<KitchenOrder['kitchenStatus']>;

export const kitchenStatusStyles: Record<KitchenStatus, string> = {
	to_cook: 'border-rose-200 bg-rose-50/60',
	cooking: 'border-amber-200 bg-amber-50/60',
	done: 'border-emerald-200 bg-emerald-50/60',
};

function KitchenDisplay() {
	const { branch } = Route.useSearch();
	const navigate = useNavigate({ from: '/kitchen' });
	const client = useQueryClient();
	const [sound, setSound] = useState(true);
	const [now, setNow] = useState(() => new Date());
	const [feedback, setFeedback] = useFeedback(null);
	const seenOrders = useRef<Set<string> | null>(null);
	const query = useQuery({
		...orpc.pos.listKitchenOrders.queryOptions({
			input: { branchId: branch },
		}),
		refetchInterval: 2500,
		refetchIntervalInBackground: true,
	});
	const update = useMutation(orpc.pos.updateKitchenStatus.mutationOptions());

	useEffect(() => {
		const interval = window.setInterval(() => setNow(new Date()), 1000);
		return () => window.clearInterval(interval);
	}, []);

	useEffect(() => {
		if (!query.data) return;
		const current = new Set(query.data.orders.map((order) => order.id));
		if (seenOrders.current) {
			const hasNewOrder = query.data.orders.some(
				(order) =>
					order.kitchenStatus === 'to_cook' &&
					!seenOrders.current?.has(order.id),
			);
			if (hasNewOrder) playPosFeedback('kitchen', sound);
		}
		seenOrders.current = current;
	}, [query.data, sound]);

	const moveOrder = async (order: KitchenOrder, status: KitchenStatus) => {
		if (!query.data) return;
		setFeedback(null);
		try {
			await update.mutateAsync({
				branchId: query.data.branch.id,
				orderId: order.id,
				kitchenStatus: status,
			});
			playPosFeedback(status === 'done' ? 'success' : 'tap', sound);
			setFeedback(
				order.kitchenStatus === 'done' && status === 'cooking'
					? m.order_recalled()
					: m.order_updated(),
			);
			await client.invalidateQueries({
				queryKey: orpc.pos.listKitchenOrders.key(),
			});
		} catch (cause) {
			playPosFeedback('error', sound);
			setFeedback(
				cause instanceof Error ? cause.message : m.unable_update_order(),
			);
		}
	};

	if (query.isPending)
		return (
			<div className="grid min-h-screen place-items-center bg-[var(--bg-dark)] text-white">
				<LoaderCircle className="animate-spin text-brand" size={34} />
			</div>
		);
	if (query.isError)
		return (
			<div className="grid min-h-screen place-items-center bg-[var(--bg-dark)] p-6 text-white">
				<div className="max-w-md text-center">
					<ChefHat className="mx-auto text-brand" size={42} />
					<h1 className="mt-5 text-2xl font-black">{m.unable_load_orders()}</h1>
					<p className="mt-2 text-sm text-white/60">{query.error.message}</p>
					<Link
						to="/dashboard"
						className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-neutral-900"
					>
						<ArrowLeft size={16} /> {m.exit_kitchen()}
					</Link>
				</div>
			</div>
		);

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
				fallbackIcon={<ChefHat size={22} />}
				title={`${query.data.restaurant.name} · ${m.kitchen()}`}
				subtitle={m.kitchen_display_description()}
				now={now}
				timeZone={query.data.branch.timeZone}
				timeFormat={query.data.branch.timeFormat}
				hasConnectionError={query.isError}
				controls={
					<>
						{query.data.branches.length > 1 && (
							<label className="relative">
								<span className="sr-only">{m.select_branch()}</span>
								<select
									value={query.data.branch.id}
									onChange={(event) =>
										navigate({
											search: { branch: event.target.value },
											replace: true,
										})
									}
									className="h-11 max-w-48 appearance-none rounded-xl border border-white/10 bg-white/10 px-3 pr-8 text-sm font-bold text-white outline-none"
								>
									{query.data.branches.map((candidate) => (
										<option
											key={candidate.id}
											value={candidate.id}
											className="bg-[var(--bg-dark)]"
										>
											{candidate.name}
										</option>
									))}
								</select>
							</label>
						)}
						<button
							type="button"
							onClick={() => {
								setSound((value) => !value);
								playPosFeedback('tap', !sound);
							}}
							className="grid size-11 place-items-center rounded-xl border border-white/10 bg-white/10 text-white"
							aria-label={sound ? m.disable_sounds() : m.enable_sounds()}
						>
							{sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
						</button>
						<Link
							to="/dashboard"
							className="hidden h-11 items-center gap-2 rounded-xl border border-white/10 px-3 text-sm font-bold text-white/70 hover:bg-white/10 sm:inline-flex"
						>
							<ArrowLeft size={16} /> {m.exit_kitchen()}
						</Link>
					</>
				}
			/>

			<main className="mx-auto max-w-[1800px] p-3 sm:p-5">
				<div
					className={clsx(
						'mb-3 flex min-h-6 justify-end px-1',
						'transition-opacity duration-200',
						feedback ? 'opacity-100' : 'pointer-events-none opacity-0',
					)}
					aria-live="polite"
					aria-hidden={!feedback}
				>
					<p
						className={clsx(
							'grid min-w-24 place-items-center',
							'rounded-full bg-white/10 px-3 py-1',
							'text-xs font-semibold text-white/75',
						)}
					>
						<AnimatePresence initial={false} mode="sync">
							{feedback && (
								<motion.span
									key={feedback}
									className="col-start-1 row-start-1 whitespace-nowrap"
									initial={{ opacity: 0 }}
									animate={{ opacity: 1 }}
									exit={{ opacity: 0 }}
									transition={{ duration: 0.15 }}
								>
									{feedback}
								</motion.span>
							)}
						</AnimatePresence>

						{!feedback && (
							<span className="col-start-1 row-start-1" aria-hidden>
								&nbsp;
							</span>
						)}
					</p>
				</div>
				<div className="grid items-start gap-3 xl:grid-cols-3">
					{columns.map(({ status, title, icon: Icon }) => {
						const columnOrders = query.data.orders.filter(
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
										{columnOrders.length}
									</span>
								</div>
								<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
									{columnOrders.map((order) => (
										<KitchenOrderCard
											key={order.id}
											order={order}
											pending={update.isPending}
											onMove={moveOrder}
										/>
									))}
								</div>
								{!columnOrders.length && (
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
		</div>
	);
}

export function KitchenOrderCard({
	order,
	pending,
	onMove,
}: {
	order: KitchenOrder;
	pending: boolean;
	onMove: (order: KitchenOrder, status: KitchenStatus) => Promise<void>;
}) {
	const status = order.kitchenStatus as KitchenStatus;
	const age = kitchenOrderAge(new Date(order.sentAt ?? order.createdAt));
	const alias = order.alias?.trim();
	const queueReference = orderQueueReference(order.orderRef, order.id);
	const typeLabel =
		order.type === 'dine_in'
			? m.dine_in()
			: order.type === 'takeaway'
				? m.takeaway()
				: m.delivery();
	return (
		<article className="overflow-hidden rounded-2xl border border-black/8 bg-white shadow-sm">
			<div className="border-b border-neutral-100 p-4">
				<div className="flex items-start justify-between gap-3">
					<div className="min-w-0">
						<span className="block truncate font-mono text-2xl font-black tracking-tight">
							{queueReference}
						</span>
						{(queueReference !== order.orderRef || alias) && (
							<span className="mt-0.5 block truncate text-xs font-bold text-neutral-400">
								{queueReference !== order.orderRef ? order.orderRef : ''}
								{queueReference !== order.orderRef && alias ? ' · ' : ''}
								{alias}
							</span>
						)}
					</div>
					<span
						className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-xs font-black ${
							age.totalMinutes >= 15
								? 'bg-rose-100 text-rose-700'
								: 'bg-neutral-100 text-neutral-500'
						}`}
					>
						<Clock3 size={12} /> {age.label}
					</span>
				</div>
				<div className="mt-2 flex min-w-0 items-center gap-2">
					<span className="shrink-0 rounded-full bg-neutral-100 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-neutral-500">
						{typeLabel}
					</span>
					<p className="min-w-0 truncate text-xs font-semibold text-neutral-400">
						{order.table
							? `${order.floor?.name ?? ''} · ${m.table()} ${order.table.name}`
							: order.cashier?.name}
					</p>
				</div>
			</div>
			<div className="space-y-3 p-4">
				{order.lines.map((line) => (
					<KitchenOrderLine key={line.id} line={line} />
				))}
				{order.kitchenNotes && (
					<div className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm font-bold text-rose-800">
						{order.kitchenNotes}
					</div>
				)}
			</div>
			<div className="flex gap-2 border-t border-neutral-100 bg-neutral-50 p-3">
				{status === 'to_cook' && (
					<button
						type="button"
						disabled={pending}
						onClick={() => onMove(order, 'cooking')}
						className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-black text-white shadow-sm disabled:opacity-50"
					>
						<Flame size={17} /> {m.start_cooking()}
					</button>
				)}
				{status === 'cooking' && (
					<>
						<button
							type="button"
							disabled={pending}
							onClick={() => onMove(order, 'to_cook')}
							className="grid size-12 shrink-0 place-items-center rounded-xl border bg-white text-neutral-500 disabled:opacity-50"
							aria-label={m.send_back()}
						>
							<ArrowLeft size={17} />
						</button>
						<button
							type="button"
							disabled={pending}
							onClick={() => onMove(order, 'done')}
							className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-black text-white shadow-sm disabled:opacity-50"
						>
							<Check size={17} /> {m.mark_ready()}
						</button>
					</>
				)}
				{status === 'done' && (
					<button
						type="button"
						disabled={pending}
						onClick={() => onMove(order, 'cooking')}
						className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 text-sm font-black text-emerald-700 disabled:opacity-50"
					>
						<RotateCcw size={17} /> {m.recall_order()}
					</button>
				)}
			</div>
		</article>
	);
}

function KitchenOrderLine({ line }: { line: KitchenOrder['lines'][number] }) {
	const groups = Array.from(
		line.modifiers.reduce((result, modifier) => {
			const group =
				localizedText(modifier.groupName, getLocale()).trim() || m.options();
			const current = result.get(group) ?? [];
			current.push(localizedText(modifier.variantName, getLocale()));
			result.set(group, current);
			return result;
		}, new Map<string, string[]>()),
	);
	return (
		<div className="flex items-start gap-3">
			<span className="grid size-7 shrink-0 place-items-center rounded-lg bg-secondary text-xs font-black text-white">
				{line.quantity}
			</span>
			<div className="min-w-0 flex-1">
				<p className="font-extrabold leading-6">
					{localizedText(line.itemName, getLocale())}
				</p>
				{groups.length > 0 && (
					<div className="mt-2 rounded-xl border border-orange-100 bg-orange-50/80 px-3 py-2.5">
						<p className="mb-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-orange-700/60">
							{m.selected_options()}
						</p>
						<div className="space-y-1">
							{groups.map(([group, options]) => (
								<div
									key={group}
									className="grid grid-cols-[minmax(70px,0.7fr)_1.3fr] gap-2 text-xs leading-5"
								>
									<span className="font-bold text-neutral-500">{group}</span>
									<span className="font-black text-neutral-900">
										{options.join(', ')}
									</span>
								</div>
							))}
						</div>
					</div>
				)}
				{line.notes && (
					<p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs font-bold text-amber-800">
						{line.notes}
					</p>
				)}
			</div>
		</div>
	);
}
