import {
	useInfiniteQuery,
	useMutation,
	useQueryClient,
} from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
	BadgePercent,
	Pause,
	Pencil,
	Play,
	Plus,
	Search,
	TicketPercent,
} from 'lucide-react';
import { z } from 'zod';
import {
	Card,
	CardHeader,
	EmptyState,
	InfiniteListFooter,
	ListToolbar,
	PageHeader,
	PageLoading,
	buttonClassName,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import { notifyError, selectionFeedback } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/discounts/')({
	validateSearch: z.object({
		q: z.string().optional().catch(''),
		status: z.enum(['all', 'active', 'inactive']).optional().catch('all'),
		type: z.enum(['all', 'percentage', 'fixed']).optional().catch('all'),
	}),
	component: DiscountsPage,
});

function DiscountsPage() {
	const queryClient = useQueryClient();
	const routeSearch = Route.useSearch();
	const search = {
		q: routeSearch.q ?? '',
		status: routeSearch.status ?? 'all',
		type: routeSearch.type ?? 'all',
	};
	const navigate = Route.useNavigate();
	const debouncedSearch = useDebouncedValue(search.q);
	const query = useInfiniteQuery(
		orpc.admin.listDiscounts.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 20,
				search: debouncedSearch,
				status: search.status,
				type: search.type,
			}),
			initialPageParam: null,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			placeholderData: (previous) => previous,
		}),
	);
	const toggle = useMutation(orpc.admin.toggleDiscount.mutationOptions());
	const invalidate = () =>
		queryClient.invalidateQueries({ queryKey: orpc.admin.listDiscounts.key() });
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<BadgePercent />}
				title="Unable to load discounts"
				description={query.error.message}
			/>
		);
	const rows = query.data.pages.flatMap((page) => page.items);
	const filtered = Boolean(
		search.q || search.status !== 'all' || search.type !== 'all',
	);
	return (
		<>
			<PageHeader
				eyebrow={m.discounts()}
				title="Promotions & offers"
				description="Create and manage customer discount codes."
				action={
					<Link
						to="/dashboard/discounts/new"
						className={buttonClassName({ variant: 'primary' })}
					>
						<Plus size={16} /> {m.new_discount()}
					</Link>
				}
			/>
			<Card>
				<CardHeader
					title="All discounts"
					description={`${query.data.pages[0]?.total ?? 0} discounts`}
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
					placeholder={m.search_discounts()}
					filters={[
						{
							label: m.all_statuses(),
							value: search.status,
							onChange: (status) =>
								void navigate({
									search: (previous) => ({
										...previous,
										status: status as typeof search.status,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_statuses() },
								{ value: 'active', label: m.active() },
								{ value: 'inactive', label: m.inactive() },
							],
						},
						{
							label: m.all_types(),
							value: search.type,
							onChange: (type) =>
								void navigate({
									search: (previous) => ({
										...previous,
										type: type as typeof search.type,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_types() },
								{ value: 'percentage', label: m.percentage() },
								{ value: 'fixed', label: m.fixed_amount() },
							],
						},
					]}
					onReset={() =>
						void navigate({
							search: { q: '', status: 'all', type: 'all' },
							replace: true,
						})
					}
				/>
				{rows.length ? (
					<div className="grid gap-4 p-4 md:grid-cols-2">
						{rows.map((discount) => (
							<div
								key={discount.id}
								className="flex items-center gap-3 rounded-ui border border-ui-border p-4"
							>
								<span className="grid size-10 place-items-center rounded-ui bg-info-tint text-brand">
									<TicketPercent size={19} />
								</span>
								<div className="min-w-0 flex-1">
									<p className="truncate font-bold">{discount.name}</p>
									<p className="mt-1 text-xs text-muted">
										<span className="font-mono font-bold text-foreground">
											{discount.code}
										</span>{' '}
										·{' '}
										{discount.type === 'percentage'
											? `${discount.value}%`
											: `$${(discount.value / 100).toFixed(2)}`}{' '}
										off · {discount.usageCount} uses ·{' '}
										{discount.allBranches
											? m.all_locations()
											: `${discount.branchCount} ${m.location().toLowerCase()}${discount.branchCount === 1 ? '' : 's'}`}
									</p>
								</div>
								<button
									type="button"
									disabled={toggle.isPending || !discount.canManage}
									onClick={async () => {
										if (!discount.canManage) return;
										try {
											await toggle.mutateAsync({ id: discount.id });
											await invalidate();
											selectionFeedback();
										} catch (cause) {
											notifyError(cause, m.unable_save_discount());
										}
									}}
									className={`ui-icon-button size-9 disabled:cursor-not-allowed disabled:opacity-40 ${
										discount.isActive
											? 'border-success/40 bg-success-tint text-success'
											: ''
									}`}
									title={
										discount.canManage
											? undefined
											: m.discount_read_only_description()
									}
									aria-label={
										discount.isActive ? 'Pause discount' : 'Activate discount'
									}
								>
									{discount.isActive ? <Pause size={14} /> : <Play size={14} />}
								</button>
								<Link
									to="/dashboard/discounts/$discountId"
									params={{ discountId: discount.id }}
									className="ui-icon-button size-9"
									aria-label={`Edit ${discount.name}`}
								>
									<Pencil size={14} />
								</Link>
							</div>
						))}
					</div>
				) : (
					<EmptyState
						icon={filtered ? <Search /> : <BadgePercent />}
						title={filtered ? m.no_filtered_results() : 'No discounts yet'}
						description={
							filtered
								? m.adjust_filters_hint()
								: 'Create an offer when you are ready to run a promotion.'
						}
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
