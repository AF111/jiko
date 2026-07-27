import {
	useInfiniteQuery,
	useMutation,
	useQueryClient,
} from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { MapPin, Pencil, Plus, Search, Trash2, UserCog } from 'lucide-react';
import { useState } from 'react';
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
	buttonClassName,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { requireDashboardRole } from '#/lib/dashboard-route-access';
import { destructiveFeedback } from '#/lib/feedback';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/staff/')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['super_admin']),
	validateSearch: z.object({
		q: z.string().optional().catch(''),
		role: z
			.enum(['all', 'cashier', 'sales_manager', 'admin', 'super_admin'])
			.optional()
			.catch('all'),
	}),
	component: StaffPage,
});

type StaffMember = Awaited<
	ReturnType<typeof orpcClient.admin.listStaff>
>['items'][number];

function StaffPage() {
	const client = useQueryClient();
	const routeSearch = Route.useSearch();
	const search = {
		q: routeSearch.q ?? '',
		role: routeSearch.role ?? 'all',
	};
	const navigate = Route.useNavigate();
	const debouncedSearch = useDebouncedValue(search.q);
	const query = useInfiniteQuery(
		orpc.admin.listStaff.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 20,
				search: debouncedSearch,
				role: search.role,
			}),
			initialPageParam: null,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			placeholderData: (previous) => previous,
		}),
	);
	const remove = useMutation(orpc.admin.deleteStaff.mutationOptions());
	const [deleting, setDeleting] = useState<StaffMember | null>(null);
	const refresh = () =>
		client.invalidateQueries({ queryKey: orpc.admin.listStaff.key() });
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<UserCog />}
				title={m.staff_access()}
				description={query.error.message}
			/>
		);
	const rows = query.data.pages.flatMap((page) => page.items);
	const filtered = Boolean(search.q || search.role !== 'all');
	return (
		<>
			<PageHeader
				eyebrow={m.staff_access()}
				title={m.staff_permissions()}
				description={m.staff_permissions_description()}
				action={
					<Link
						to="/dashboard/staff/new"
						className={buttonClassName({ variant: 'primary' })}
					>
						<Plus size={16} /> {m.add_user()}
					</Link>
				}
			/>
			<Card>
				<CardHeader
					title={m.users()}
					description={`${query.data.pages[0]?.total ?? 0} users`}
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
					placeholder={m.search_staff()}
					filters={[
						{
							label: m.all_roles(),
							value: search.role,
							onChange: (role) =>
								void navigate({
									search: (previous) => ({
										...previous,
										role: role as typeof search.role,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_roles() },
								{ value: 'cashier', label: m.cashier() },
								{ value: 'sales_manager', label: m.sales_manager() },
								{ value: 'admin', label: m.admin() },
								{ value: 'super_admin', label: m.super_admin() },
							],
						},
					]}
					onReset={() =>
						void navigate({ search: { q: '', role: 'all' }, replace: true })
					}
				/>
				{rows.length ? (
					<div className="divide-y divide-ui-border">
						{rows.map((member) => (
							<div
								key={member.id}
								className="flex flex-wrap items-center gap-3 p-4"
							>
								<span className="grid size-10 place-items-center rounded-ui bg-brand text-sm font-bold text-white">
									{member.name.charAt(0).toUpperCase()}
								</span>
								<div className="min-w-40 flex-1">
									<p className="font-bold">{member.name}</p>
									<p className="text-xs text-muted">
										{member.role === 'cashier' ? m.cashier() : member.email}
									</p>
								</div>
								<StatusBadge>{member.role.replace('_', ' ')}</StatusBadge>
								<StatusBadge tone="info">
									<MapPin size={12} />
									{member.allBranches ? m.all_locations() : m.location_access()}
								</StatusBadge>
								<Link
									to="/dashboard/staff/$staffId"
									params={{ staffId: member.id }}
									className="ui-icon-button size-9"
								>
									<Pencil size={14} />
								</Link>
								{member.role !== 'super_admin' && (
									<button
										type="button"
										onClick={() => setDeleting(member)}
										className="ui-icon-button size-9 border-accent/40 text-accent"
									>
										<Trash2 size={14} />
									</button>
								)}
							</div>
						))}
					</div>
				) : (
					<EmptyState
						icon={filtered ? <Search /> : <UserCog />}
						title={filtered ? m.no_filtered_results() : m.users()}
						description={
							filtered
								? m.adjust_filters_hint()
								: m.staff_permissions_description()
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
			{deleting && (
				<DeleteConfirmDialog
					open
					entityName={deleting.name}
					title="Remove staff user"
					description="This removes their access to the restaurant."
					pending={remove.isPending}
					onCancel={() => setDeleting(null)}
					onConfirm={async () => {
						await remove.mutateAsync({ id: deleting.id });
						await refresh();
						destructiveFeedback();
						setDeleting(null);
					}}
				/>
			)}
		</>
	);
}
