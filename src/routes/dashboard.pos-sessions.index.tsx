import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, getRouteApi, Link } from '@tanstack/react-router';
import { ArrowRight, Clock3, History, Search } from 'lucide-react';
import { z } from 'zod';
import {
	Card,
	CardHeader,
	EmptyState,
	InfiniteListFooter,
	ListToolbar,
	PageHeader,
	PageLoading,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/pos-sessions/')({
	validateSearch: z.object({
		q: z.string().optional().catch(''),
		status: z.enum(['all', 'open', 'closed']).optional().catch('all'),
		variance: z.enum(['all', 'balanced', 'difference']).optional().catch('all'),
	}),
	component: PosSessionsPage,
});

function durationLabel(openedAt: Date, closedAt: Date | null) {
	const end = closedAt ?? new Date();
	const minutes = Math.max(
		0,
		Math.floor((end.getTime() - openedAt.getTime()) / 60000),
	);
	const hours = Math.floor(minutes / 60);
	const remaining = minutes % 60;
	return hours ? `${hours}h ${remaining}m` : `${remaining}m`;
}

function PosSessionsPage() {
	const params = Route.useSearch();
	const dashboard = getRouteApi('/dashboard').useLoaderData();
	const navigate = Route.useNavigate();
	const search = {
		q: params.q ?? '',
		branch: dashboard.activeBranch?.id,
		status: params.status ?? 'all',
		variance: params.variance ?? 'all',
	};
	const debounced = useDebouncedValue(search.q);
	const query = useInfiniteQuery(
		orpc.pos.listPosSessions.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 20,
				search: debounced,
				branchId: search.branch,
				status: search.status,
				variance: search.variance,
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
				icon={<History />}
				title={m.unable_load_pos_sessions()}
				description={query.error.message}
			/>
		);
	const rows = query.data.pages.flatMap((page) => page.items);
	return (
		<>
			<PageHeader
				eyebrow={m.point_of_sale()}
				title={m.pos_sessions()}
				description={m.pos_sessions_description()}
			/>
			<Card>
				<CardHeader
					title={m.session_history()}
					description={m.sessions_count({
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
					placeholder={m.search_pos_sessions()}
					filters={[
						{
							label: m.status(),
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
								{ value: 'open', label: m.open() },
								{ value: 'closed', label: m.closed() },
							],
						},
						{
							label: m.difference(),
							value: search.variance,
							onChange: (variance) =>
								void navigate({
									search: (previous) => ({
										...previous,
										variance: variance as typeof search.variance,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all() },
								{ value: 'balanced', label: m.balanced() },
								{ value: 'difference', label: m.has_difference() },
							],
						},
					]}
					onReset={() =>
						void navigate({
							search: {
								q: '',
								status: 'all',
								variance: 'all',
							},
							replace: true,
						})
					}
				/>
				{rows.length ? (
					<div className="divide-y divide-ui-border">
						{rows.map((row) => (
							<Link
								key={row.session.id}
								to="/dashboard/pos-sessions/$sessionId"
								params={{ sessionId: row.session.id }}
								className="grid gap-4 px-4 py-4 transition hover:bg-surface-muted sm:grid-cols-4 sm:items-center"
							>
								<div className="min-w-0">
									<div className="flex items-center gap-2">
										<span
											className={`size-2 rounded-full ${row.session.status === 'open' ? 'bg-success' : 'bg-ui-border-strong'}`}
										/>
										<p className="truncate font-black">{row.cashierName}</p>
									</div>
									<p className="mt-1 truncate font-mono text-xs text-muted">
										{row.session.id}
									</p>
								</div>
								<div>
									<p className="text-sm font-bold">{row.branchName}</p>
									<p className="mt-1 text-xs text-muted">
										{new Date(row.session.openedAt).toLocaleString()}
									</p>
								</div>
								<div>
									<p className="flex items-center gap-1.5 text-sm font-bold">
										<Clock3 size={14} className="text-muted" />
										{durationLabel(
											new Date(row.session.openedAt),
											row.session.closedAt
												? new Date(row.session.closedAt)
												: null,
										)}
									</p>
									<p
										className={`mt-1 text-xs font-bold ${row.session.totalVariance === null ? 'text-muted' : row.session.totalVariance === 0 ? 'text-success' : 'text-accent'}`}
									>
										{row.session.totalVariance === null
											? row.session.cashCountingEnabled
												? m.not_counted()
												: m.counting_disabled()
											: `${row.session.totalVariance > 0 ? '+' : ''}$${(row.session.totalVariance / 100).toFixed(2)}`}
									</p>
								</div>
								<ArrowRight size={17} className="text-muted" />
							</Link>
						))}
					</div>
				) : (
					<EmptyState
						icon={search.q ? <Search /> : <History />}
						title={m.no_pos_sessions()}
						description={m.no_pos_sessions_hint()}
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
