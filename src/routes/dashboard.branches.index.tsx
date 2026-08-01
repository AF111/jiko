import {
	useInfiniteQuery,
	useMutation,
	useQueryClient,
} from '@tanstack/react-query';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { Building2, MapPin, Pencil, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import {
	Button,
	Card,
	CardHeader,
	EmptyState,
	Feedback,
	InfiniteListFooter,
	ListToolbar,
	PageHeader,
	PageLoading,
	StatusBadge,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { BranchForm, type BranchInput } from './dashboard.settings';

const branchSearchSchema = z.object({
	q: z.string().optional().catch(''),
	inventory: z.enum(['all', 'tracked', 'untracked']).optional().catch('all'),
});

export const Route = createFileRoute('/dashboard/branches/')({
	validateSearch: branchSearchSchema,
	component: BranchesPage,
});

function BranchesPage() {
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const router = useRouter();
	const client = useQueryClient();
	const [branchForm, setBranchForm] = useState<BranchInput | null>(null);
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const debouncedSearch = useDebouncedValue(search.q ?? '');
	const query = useInfiniteQuery(
		orpc.admin.listBranches.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 20,
				search: debouncedSearch,
				inventory: search.inventory ?? 'all',
			}),
			initialPageParam: null,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			placeholderData: (previous) => previous,
		}),
	);
	const create = useMutation(orpc.admin.createBranch.mutationOptions());
	const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
	const refresh = async () => {
		await client.invalidateQueries({
			queryKey: orpc.admin.listBranches.key(),
		});
		await client.invalidateQueries({
			queryKey: orpc.admin.restaurantSettings.key(),
		});
		await router.invalidate();
	};

	return (
		<>
			<PageHeader
				eyebrow={m.settings()}
				title={m.branches()}
				description={m.branches_description()}
				action={
					<Button
						type="button"
						onClick={() =>
							setBranchForm({
								name: '',
								address: '',
								phone: '',
								trackInventory: false,
							})
						}
						variant="primary"
					>
						<Plus size={16} /> {m.add_branch()}
					</Button>
				}
			/>
			{feedback && <Feedback {...feedback} />}
			<Card>
				<CardHeader
					title={m.branches()}
					description={`${query.data?.pages[0]?.total ?? 0} ${m.branches().toLowerCase()}`}
				/>
				<ListToolbar
					pending={query.isFetching && !query.isFetchingNextPage}
					search={search.q ?? ''}
					onSearchChange={(q) =>
						void navigate({
							search: (previous) => ({ ...previous, q }),
							replace: true,
						})
					}
					placeholder={m.search_branches()}
					filters={[
						{
							label: m.all_inventory(),
							value: search.inventory ?? 'all',
							onChange: (inventory) =>
								void navigate({
									search: (previous) => ({
										...previous,
										inventory: inventory as 'all' | 'tracked' | 'untracked',
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_inventory() },
								{ value: 'tracked', label: m.stock_tracked() },
								{ value: 'untracked', label: m.stock_not_tracked() },
							],
						},
					]}
					onReset={() =>
						void navigate({
							search: (previous) => ({
								...previous,
								q: '',
								inventory: 'all',
							}),
							replace: true,
						})
					}
				/>
				{query.isPending ? (
					<PageLoading />
				) : query.isError ? (
					<EmptyState
						icon={<Building2 />}
						title={m.unable_load_branches()}
						description={query.error.message}
					/>
				) : rows.length ? (
					<div className="grid gap-4 p-4 md:grid-cols-2">
						{rows.map((branch) => (
							<Link
								key={branch.id}
								to="/dashboard/branches/$branchId"
								params={{ branchId: branch.id }}
								className="group rounded-ui border border-ui-border bg-surface p-4 shadow-sm transition hover:border-ui-border-strong"
							>
								<div className="flex items-start gap-3">
									<span className="grid size-10 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
										<MapPin size={19} />
									</span>
									<div className="min-w-0 flex-1">
										<div className="flex items-center gap-2">
											<h2 className="truncate font-bold">{branch.name}</h2>
											{branch.isPrimary && (
												<StatusBadge tone="info">{m.primary()}</StatusBadge>
											)}
											{branch.disabledAt && (
												<StatusBadge tone="accent">{m.disabled()}</StatusBadge>
											)}
										</div>
										<p className="mt-1 text-xs font-semibold text-muted">
											{branch.trackInventory
												? m.tracks_stock()
												: m.no_stock_tracking()}
										</p>
										<p className="mt-4 line-clamp-2 text-sm text-muted">
											{branch.address || m.no_address()}
										</p>
										{branch.phone && (
											<p className="mt-1 text-xs text-muted">{branch.phone}</p>
										)}
									</div>
									<span className="ui-icon-button size-9 shrink-0 group-hover:text-brand">
										<Pencil size={14} />
									</span>
								</div>
							</Link>
						))}
					</div>
				) : (
					<EmptyState
						icon={search.q ? <Search /> : <MapPin />}
						title={m.no_filtered_results()}
						description={m.adjust_filters_hint()}
					/>
				)}
				{!query.isPending && !query.isError && (
					<InfiniteListFooter
						hasNextPage={query.hasNextPage}
						isFetchingNextPage={query.isFetchingNextPage}
						fetchNextPage={query.fetchNextPage}
						shown={rows.length}
						total={query.data.pages[0]?.total ?? 0}
					/>
				)}
			</Card>
			{branchForm && (
				<BranchForm
					value={branchForm}
					onCancel={() => setBranchForm(null)}
					onSubmit={async (value) => {
						await create.mutateAsync(value);
						await refresh();
						setBranchForm(null);
						setFeedback({ kind: 'success', message: m.branch_saved() });
					}}
				/>
			)}
		</>
	);
}
