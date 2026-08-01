import { useQuery } from '@tanstack/react-query';
import { createFileRoute, getRouteApi, redirect } from '@tanstack/react-router';
import { History, Search } from 'lucide-react';
import { z } from 'zod';
import {
	Card,
	CardHeader,
	Button,
	DataTable,
	EmptyState,
	ListToolbar,
	PageHeader,
	PageLoading,
	StatusBadge,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/audit-log')({
	validateSearch: z.object({
		q: z.string().optional().catch(''),
		branch: z.string().optional().catch('all'),
		page: z.number().int().positive().optional().catch(1),
	}),
	beforeLoad: ({ context }) => {
		const role = context.dashboard.role;
		if (role !== 'sales_manager' && role !== 'admin' && role !== 'super_admin')
			throw redirect({ to: '/dashboard' });
	},
	component: AuditLogPage,
});

function AuditLogPage() {
	const dashboard = getRouteApi('/dashboard').useLoaderData();
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const debounced = useDebouncedValue(search.q ?? '');
	const page = search.page ?? 1;
	const branch =
		dashboard.branches.length <= 1
			? 'all'
			: search.branch === 'all' ||
					dashboard.branches.some((item) => item.id === search.branch)
				? (search.branch ?? 'all')
				: 'all';
	const query = useQuery(
		orpc.activity.listAuditLogs.queryOptions({
			input: {
				page,
				limit: 25,
				search: debounced,
				branchId: branch === 'all' ? undefined : branch,
			},
			placeholderData: (previous) => previous,
		}),
	);

	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<History />}
				title={m.unable_load_audit_log()}
				description={query.error.message}
			/>
		);
	const rows = query.data.items;
	const total = query.data.total;

	return (
		<>
			<PageHeader
				eyebrow={m.security()}
				title={m.audit_log()}
				description={m.audit_log_description()}
			/>
			<Card>
				<CardHeader
					title={m.activity_history()}
					description={m.audit_events_count({ count: total })}
				/>
				<ListToolbar
					pending={query.isFetching}
					search={search.q ?? ''}
					onSearchChange={(q) =>
						void navigate({
							search: (previous) => ({ ...previous, q, page: 1 }),
							replace: true,
						})
					}
					placeholder={m.search_audit_log()}
					filters={
						dashboard.branches.length > 1
							? [
									{
										label: m.branch(),
										value: branch,
										onChange: (value) =>
											void navigate({
												search: (previous) => ({
													...previous,
													branch: value,
													page: 1,
												}),
												replace: true,
											}),
										options: [
											{ value: 'all', label: m.all_branches() },
											...dashboard.branches.map((item) => ({
												value: item.id,
												label: item.name,
											})),
										],
									},
								]
							: []
					}
					onReset={() =>
						void navigate({
							search: { q: '', branch: 'all', page: 1 },
							replace: true,
						})
					}
				/>
				<DataTable
					ariaLabel={m.audit_log()}
					rows={rows}
					rowKey={(row) => row.id}
					emptyTitle={m.no_audit_events()}
					tableClassName="audit-log-table table-fixed"
					columns={[
						{
							key: 'time',
							header: m.time(),
							className: 'w-1/6',
							render: (row) => (
								<div>
									<p className="whitespace-nowrap font-semibold text-foreground">
										{new Date(row.createdAt).toLocaleDateString()}
									</p>
									<p className="mt-1 whitespace-nowrap text-xs text-muted">
										{new Date(row.createdAt).toLocaleTimeString()}
									</p>
								</div>
							),
						},
						{
							key: 'event',
							header: m.action(),
							className: 'w-1/4',
							render: (row) => (
								<div className="space-y-2">
									<StatusBadge tone="info">
										<span className="capitalize">
											{row.action.replaceAll('.', ' ')}
										</span>
									</StatusBadge>
									<div>
										<p className="font-semibold capitalize text-foreground">
											{row.entityType.replaceAll('_', ' ')}
										</p>
										{row.entityId && (
											<p className="mt-1 break-all font-mono text-xs text-muted">
												{row.entityId}
											</p>
										)}
									</div>
								</div>
							),
						},
						{
							key: 'context',
							header: m.actor(),
							className: 'w-1/4',
							render: (row) => (
								<div className="space-y-3">
									<div>
										<p className="font-semibold text-foreground">
											{row.actorName ?? m.system()}
										</p>
										<p className="mt-1 text-xs capitalize text-muted">
											{row.actorType}
										</p>
									</div>
									<div>
										<p className="text-xs font-semibold uppercase tracking-wide text-muted">
											{m.branch()}
										</p>
										<p className="mt-1 break-words text-sm text-foreground">
											{row.branchName ?? m.all_branches()}
										</p>
									</div>
								</div>
							),
						},
						{
							key: 'details',
							header: m.details(),
							render: (row) => <AuditDetails metadata={row.metadata} />,
						},
					]}
				/>
				<div className="flex flex-wrap items-center justify-between gap-3 border-t border-ui-border px-4 py-4">
					<p className="text-xs font-semibold text-muted">
						Page {query.data.page} of {query.data.pageCount} · {total} events
					</p>
					<div className="flex gap-2">
						<Button
							type="button"
							disabled={page <= 1 || query.isFetching}
							onClick={() =>
								void navigate({
									search: (previous) => ({
										...previous,
										page: Math.max(1, page - 1),
									}),
								})
							}
						>
							Previous
						</Button>
						<Button
							type="button"
							disabled={page >= query.data.pageCount || query.isFetching}
							onClick={() =>
								void navigate({
									search: (previous) => ({
										...previous,
										page: Math.min(query.data.pageCount, page + 1),
									}),
								})
							}
						>
							Next
						</Button>
					</div>
				</div>
			</Card>
		</>
	);
}

function AuditDetails({ metadata }: { metadata: Record<string, unknown> }) {
	const entries = Object.entries(metadata);
	if (!entries.length)
		return (
			<span className="inline-flex items-center gap-1.5 text-xs text-muted">
				<Search size={13} /> {m.no_additional_details()}
			</span>
		);
	return (
		<dl className="space-y-3 text-xs">
			{entries.map(([key, value]) => (
				<div key={key}>
					<dt className="font-semibold capitalize text-muted">
						{key.replaceAll('_', ' ')}
					</dt>
					<dd className="mt-1 break-words font-medium leading-5 text-foreground">
						{typeof value === 'string' || typeof value === 'number'
							? String(value)
							: JSON.stringify(value)}
					</dd>
				</div>
			))}
		</dl>
	);
}
