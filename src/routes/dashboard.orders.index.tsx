import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, getRouteApi, Link } from '@tanstack/react-router';
import { ArrowRight, ListOrdered, Search } from 'lucide-react';
import { z } from 'zod';
import {
	Card,
	CardHeader,
	EmptyState,
	InfiniteListFooter,
	ListToolbar,
	PageHeader,
	PageLoading,
	StatusBadge,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import { orderDisplayName, orderReference } from '#/lib/business-rules';
import { paymentStatusLabel } from '#/lib/order-status-labels';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/orders/')({
	validateSearch: z.object({
		q: z.string().optional().catch(''),
		status: z
			.enum(['all', 'held', 'open', 'completed', 'served', 'cancelled'])
			.optional()
			.catch('all'),
		payment: z
			.enum([
				'all',
				'unpaid',
				'awaiting_payment',
				'paid',
				'partially_refunded',
				'refunded',
			])
			.optional()
			.catch('all'),
		method: z
			.enum(['all', 'cash', 'evc_plus', 'edahab', 'customer_credit', 'split'])
			.optional()
			.catch('all'),
		kitchen: z
			.enum(['all', 'to_cook', 'cooking', 'done'])
			.optional()
			.catch('all'),
	}),
	component: OrdersPage,
});

function OrdersPage() {
	const params = Route.useSearch();
	const dashboard = getRouteApi('/dashboard').useLoaderData();
	const navigate = Route.useNavigate();
	const search = {
		q: params.q ?? '',
		branch: dashboard.activeBranch?.id,
		status: params.status ?? 'all',
		payment: params.payment ?? 'all',
		method: params.method ?? 'all',
		kitchen: params.kitchen ?? 'all',
	};
	const debounced = useDebouncedValue(search.q);
	const query = useInfiniteQuery(
		orpc.pos.listOrders.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 20,
				search: debounced,
				branchId: search.branch,
				status: search.status,
				paymentStatus: search.payment,
				paymentMethod: search.method,
				kitchenStatus: search.kitchen,
			}),
			initialPageParam: null,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			placeholderData: (previous) => previous,
		}),
	);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<ListOrdered />}
				title={m.unable_load_orders()}
				description={query.error.message}
				action={
					<button
						type="button"
						className="ui-button ui-button--secondary"
						onClick={() => void query.refetch()}
						disabled={query.isFetching}
					>
						{query.isFetching ? m.refreshing() : m.try_again()}
					</button>
				}
			/>
		);
	const rows = query.data.pages.flatMap((page) => page.items);
	const filter = (
		key: 'status' | 'payment' | 'method' | 'kitchen',
		label: string,
		values: string[],
		allLabel: string,
	) => ({
		label,
		value: search[key],
		onChange: (value: string) =>
			void navigate({
				search: (previous) => ({ ...previous, [key]: value }),
				replace: true,
			}),
		options: values.map((value) => ({
			value,
			label: value === 'all' ? allLabel : value.replace('_', ' '),
		})),
	});
	return (
		<>
			<PageHeader
				eyebrow={m.sales()}
				title={m.orders()}
				description={m.orders_description()}
			/>
			<Card>
				<CardHeader
					title={m.order_history()}
					description={m.orders_count({
						count: query.data.pages[0]?.total ?? 0,
					})}
				/>
				<ListToolbar
					pending={query.isFetching && !query.isFetchingNextPage}
					search={search.q}
					onSearchChange={(q) =>
						void navigate({
							search: (previous) => ({ ...previous, q }),
							replace: true,
						})
					}
					placeholder={m.order_search()}
					filters={[
						filter(
							'status',
							m.order_status(),
							['all', 'held', 'open', 'completed', 'served', 'cancelled'],
							m.all_order_statuses(),
						),
						filter(
							'payment',
							m.payment(),
							[
								'all',
								'unpaid',
								'awaiting_payment',
								'paid',
								'partially_refunded',
								'refunded',
							],
							m.all_payment_statuses(),
						),
						filter(
							'kitchen',
							m.kitchen(),
							['all', 'to_cook', 'cooking', 'done'],
							m.all_kitchen_statuses(),
						),
						filter(
							'method',
							m.payment_method(),
							['all', 'cash', 'evc_plus', 'edahab', 'customer_credit', 'split'],
							m.all_payment_methods(),
						),
					]}
					onReset={() =>
						void navigate({
							search: {
								q: '',
								status: 'all',
								payment: 'all',
								method: 'all',
								kitchen: 'all',
							},
							replace: true,
						})
					}
				/>
				{rows.length ? (
					<div className="divide-y divide-ui-border">
						{rows.map((row) => (
							<Link
								key={row.order.id}
								to="/dashboard/orders/$orderId"
								params={{ orderId: row.order.id }}
								className="group grid gap-4 px-4 py-4 transition hover:bg-surface-muted sm:grid-cols-[1fr_1fr_auto_auto] sm:items-center"
							>
								<div className="min-w-0">
									<p className="font-mono font-black tracking-wide">
										<OrderReference
											value={orderReference(row.order.orderRef, row.order.id)}
										/>
									</p>
									<p className="mt-1 truncate text-xs text-muted">
										{m.queue_number()}{' '}
										{orderDisplayName(row.order.orderNumber, row.order.alias)} ·{' '}
										{row.branchName} · {row.cashierName} ·{' '}
										{new Date(row.order.createdAt).toLocaleString()}
									</p>
								</div>
								<div className="flex flex-wrap gap-2 capitalize">
									<StatusBadge>{row.order.type.replace('_', ' ')}</StatusBadge>
									<StatusBadge
										tone={row.order.status === 'served' ? 'success' : 'info'}
									>
										{row.order.status === 'served'
											? m.served()
											: (row.order.kitchenStatus?.replace('_', ' ') ??
												row.order.status)}
									</StatusBadge>
									<StatusBadge
										tone={
											row.order.paymentStatus === 'paid'
												? 'success'
												: row.order.paymentStatus === 'refunded'
													? 'neutral'
													: 'accent'
										}
									>
										{paymentStatusLabel(row.order.paymentStatus)}
									</StatusBadge>
								</div>
								<p className="font-mono text-lg font-black">
									${(row.order.total / 100).toFixed(2)}
								</p>
								<ArrowRight
									aria-label={m.view_order()}
									className="text-muted transition group-hover:text-brand"
									size={18}
								/>
							</Link>
						))}
					</div>
				) : (
					<EmptyState
						icon={search.q ? <Search /> : <ListOrdered />}
						title={m.no_orders_found()}
						description={m.another_search_filter()}
					/>
				)}
				<InfiniteListFooter
					hasNextPage={query.hasNextPage}
					isFetchingNextPage={query.isFetchingNextPage}
					fetchNextPage={query.fetchNextPage}
					shown={rows.length}
					total={query.data.pages[0]?.total ?? 0}
				/>
			</Card>
		</>
	);
}

function OrderReference({ value }: { value: string }) {
	const datedReference = /^(\d{6})-(\d+)$/.exec(value);
	if (!datedReference) return value;
	return (
		<>
			<span className="font-semibold text-muted">{datedReference[1]}</span>
			<span className="text-neutral-400">-</span>
			<span>{datedReference[2]}</span>
		</>
	);
}
