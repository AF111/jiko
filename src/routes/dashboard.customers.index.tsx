import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
	Mail,
	Pencil,
	Phone,
	Plus,
	Search,
	UserPlus,
	Users,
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
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/customers/')({
	validateSearch: z.object({
		q: z.string().optional().catch(''),
		activity: z.enum(['all', 'new', 'repeat']).optional().catch('all'),
	}),
	component: CustomersPage,
});

function CustomersPage() {
	const routeSearch = Route.useSearch();
	const search = {
		q: routeSearch.q ?? '',
		activity: routeSearch.activity ?? 'all',
	};
	const navigate = Route.useNavigate();
	const debouncedSearch = useDebouncedValue(search.q);
	const query = useInfiniteQuery(
		orpc.admin.listCustomers.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 20,
				search: debouncedSearch,
				activity: search.activity,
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
				icon={<Users />}
				title={m.unable_load_customers()}
				description={query.error.message}
			/>
		);
	const rows = query.data.pages.flatMap((page) => page.items);
	const filtered = Boolean(search.q || search.activity !== 'all');
	return (
		<>
			<PageHeader
				eyebrow={m.customers()}
				title={m.customer_directory()}
				description={m.customer_directory_description()}
				action={
					<Link
						to="/dashboard/customers/new"
						className={buttonClassName({ variant: 'primary' })}
					>
						<Plus size={16} /> {m.add_customer()}
					</Link>
				}
			/>
			<Card>
				<CardHeader
					title={m.all_customers()}
					description={`${query.data.pages[0]?.total ?? 0} customers`}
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
					placeholder={m.search_customers()}
					filters={[
						{
							label: m.all_statuses(),
							value: search.activity,
							onChange: (activity) =>
								void navigate({
									search: (previous) => ({
										...previous,
										activity: activity as typeof search.activity,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_statuses() },
								{ value: 'new', label: m.new_customers() },
								{ value: 'repeat', label: m.repeat_customers() },
							],
						},
					]}
					onReset={() =>
						void navigate({
							search: { q: '', activity: 'all' },
							replace: true,
						})
					}
				/>
				{rows.length ? (
					<div className="divide-y divide-ui-border">
						{rows.map((customer) => (
							<div
								key={customer.id}
								className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center"
							>
								<span className="grid size-10 shrink-0 place-items-center rounded-ui bg-brand text-sm font-bold text-white">
									{customer.name
										.split(' ')
										.map((part) => part[0])
										.slice(0, 2)
										.join('')
										.toUpperCase()}
								</span>
								<div className="min-w-0 flex-1">
									<div className="flex flex-wrap items-center gap-2">
										<p className="font-bold">{customer.name}</p>
										{customer.status === 'banned' && (
											<span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-black uppercase text-red-700">
												{m.banned_customer()}
											</span>
										)}
									</div>
									<div className="mt-1 flex flex-wrap gap-3 text-xs text-muted">
										{customer.email && (
											<span className="flex items-center gap-1">
												<Mail size={12} /> {customer.email}
											</span>
										)}
										{customer.phone && (
											<span className="flex items-center gap-1">
												<Phone size={12} /> {customer.phone}
											</span>
										)}
									</div>
								</div>
								<div className="text-left sm:text-right">
									<p className="text-sm font-bold">
										{customer.orderCount} orders
									</p>
									<p className="text-xs text-muted">
										${(customer.totalSpentInCents / 100).toFixed(2)} spent
									</p>
								</div>
								<Link
									to="/dashboard/customers/$customerId"
									params={{ customerId: customer.id }}
									className="ui-icon-button size-9"
									aria-label={`Edit ${customer.name}`}
								>
									<Pencil size={14} />
								</Link>
							</div>
						))}
					</div>
				) : (
					<EmptyState
						icon={filtered ? <Search /> : <UserPlus />}
						title={filtered ? m.no_filtered_results() : m.no_customers()}
						description={
							filtered
								? m.adjust_filters_hint()
								: 'Add your first customer to start building the directory.'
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
