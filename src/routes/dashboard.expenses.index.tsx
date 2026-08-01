import { useInfiniteQuery } from '@tanstack/react-query';
import { createFileRoute, getRouteApi, Link } from '@tanstack/react-router';
import { Banknote, Plus, ReceiptText, TrendingDown } from 'lucide-react';
import { z } from 'zod';
import {
	Button,
	Card,
	CardHeader,
	DataTable,
	EmptyState,
	InfiniteListFooter,
	ListToolbar,
	PageHeader,
	PageLoading,
	StatusBadge,
	buttonClassName,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

const categorySchema = z.enum([
	'all',
	'ingredients',
	'payroll',
	'rent',
	'utilities',
	'marketing',
	'maintenance',
	'transport',
	'equipment',
	'tax',
	'other',
]);
const paymentSchema = z.enum([
	'all',
	'cash',
	'evc_plus',
	'edahab',
	'bank_transfer',
	'other',
]);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export const Route = createFileRoute('/dashboard/expenses/')({
	validateSearch: z.object({
		q: z.string().optional().catch(''),
		scope: z.string().optional().catch('active'),
		category: categorySchema.optional().catch('all'),
		payment: paymentSchema.optional().catch('all'),
		status: z.enum(['active', 'voided', 'all']).optional().catch('active'),
		from: z.string().regex(datePattern).optional().catch(undefined),
		to: z.string().regex(datePattern).optional().catch(undefined),
	}),
	component: ExpensesPage,
});

const categoryLabels: Record<
	Exclude<z.infer<typeof categorySchema>, 'all'>,
	() => string
> = {
	ingredients: m.expense_ingredients,
	payroll: m.expense_payroll,
	rent: m.expense_rent,
	utilities: m.expense_utilities,
	marketing: m.expense_marketing,
	maintenance: m.expense_maintenance,
	transport: m.expense_transport,
	equipment: m.expense_equipment,
	tax: m.expense_tax,
	other: m.expense_other,
};

function currency(value: number) {
	return new Intl.NumberFormat(undefined, {
		style: 'currency',
		currency: 'USD',
	}).format(value / 100);
}

function ExpensesPage() {
	const routeSearch = Route.useSearch();
	const navigate = Route.useNavigate();
	const { financialBranches, activeBranch } =
		getRouteApi('/dashboard').useLoaderData();
	const requestedScope = routeSearch.scope ?? 'active';
	const scope =
		financialBranches.length <= 1
			? 'active'
			: requestedScope === 'active' ||
					requestedScope === 'all' ||
					financialBranches.some((branch) => branch.id === requestedScope)
				? requestedScope
				: 'active';
	const search = {
		q: routeSearch.q ?? '',
		scope,
		category: routeSearch.category ?? 'all',
		payment: routeSearch.payment ?? 'all',
		status: routeSearch.status ?? 'active',
		from: routeSearch.from,
		to: routeSearch.to,
	};
	const completeDateRange = Boolean(search.from && search.to);
	const debouncedSearch = useDebouncedValue(search.q);
	const query = useInfiniteQuery(
		orpc.finance.listExpenses.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 25,
				search: debouncedSearch,
				scope: search.scope,
				category: search.category,
				paymentMethod: search.payment,
				status: search.status,
				from: completeDateRange ? search.from : undefined,
				to: completeDateRange ? search.to : undefined,
			}),
			initialPageParam: null,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			placeholderData: (previous) => previous,
		}),
	);
	if (query.isPending) return <PageLoading />;
	const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
	const total = query.data?.pages[0]?.total ?? 0;
	const totalAmount = query.data?.pages[0]?.activeAmount ?? 0;
	const filtered =
		Boolean(search.q) ||
		search.scope !== 'active' ||
		search.category !== 'all' ||
		search.payment !== 'all' ||
		search.status !== 'active' ||
		Boolean(search.from || search.to);
	const scopeOptions = [
		{
			value: 'active',
			label: `${m.active_branch()}: ${activeBranch?.name ?? m.location()}`,
		},
		{ value: 'all', label: m.all_locations() },
		...financialBranches.map((branch) => ({
			value: branch.id,
			label: branch.disabledAt
				? `${branch.name} (${m.disabled()})`
				: branch.name,
		})),
	];

	return (
		<>
			<PageHeader
				eyebrow={m.expenses()}
				title={m.expenses()}
				description={m.expense_tracker_description()}
				action={
					<Link
						to="/dashboard/expenses/new"
						className={buttonClassName({ variant: 'primary' })}
					>
						<Plus size={16} /> {m.new_expense()}
					</Link>
				}
			/>
			<div className="mb-4 grid gap-4 sm:grid-cols-2">
				<Card className="p-4">
					<div className="flex items-center gap-3">
						<span className="grid size-10 place-items-center rounded-ui bg-danger-tint text-primary">
							<TrendingDown size={19} />
						</span>
						<div>
							<p className="text-xs font-semibold uppercase tracking-wide text-muted">
								{m.total_expenses()}
							</p>
							<p className="mt-1 text-2xl font-bold">{currency(totalAmount)}</p>
						</div>
					</div>
				</Card>
				<Card className="p-4">
					<div className="flex items-center gap-3">
						<span className="grid size-10 place-items-center rounded-ui bg-info-tint text-brand">
							<ReceiptText size={19} />
						</span>
						<div>
							<p className="text-xs font-semibold uppercase tracking-wide text-muted">
								{m.all_records()}
							</p>
							<p className="mt-1 text-2xl font-bold">{total}</p>
						</div>
					</div>
				</Card>
			</div>
			<Card>
				<CardHeader
					title={m.expenses()}
					description={`${total} ${m.all_records().toLowerCase()}`}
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
					placeholder={m.search()}
					filters={[
						...(financialBranches.length > 1
							? [
									{
										label: m.report_scope(),
										value: search.scope,
										onChange: (scope: string) =>
											void navigate({
												search: (previous) => ({ ...previous, scope }),
												replace: true,
											}),
										options: scopeOptions,
									},
								]
							: []),
						{
							label: m.expense_category(),
							value: search.category,
							onChange: (category) =>
								void navigate({
									search: (previous) => ({
										...previous,
										category: category as typeof search.category,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_types() },
								...Object.entries(categoryLabels).map(([value, label]) => ({
									value,
									label: label(),
								})),
							],
						},
						{
							label: m.payment_method(),
							value: search.payment,
							onChange: (payment) =>
								void navigate({
									search: (previous) => ({
										...previous,
										payment: payment as typeof search.payment,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_types() },
								{ value: 'cash', label: m.cash() },
								{ value: 'evc_plus', label: 'EVC Plus' },
								{ value: 'edahab', label: 'eDahab' },
								{ value: 'bank_transfer', label: m.bank_transfer() },
								{ value: 'other', label: m.expense_other() },
							],
						},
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
								{ value: 'active', label: m.active_only() },
								{ value: 'voided', label: m.voided_only() },
								{ value: 'all', label: m.all_records() },
							],
						},
					]}
					onReset={() =>
						void navigate({
							search: {
								q: '',
								scope: 'active',
								category: 'all',
								payment: 'all',
								status: 'active',
								from: undefined,
								to: undefined,
							},
							replace: true,
						})
					}
				/>
				<div className="grid gap-3 border-t border-ui-border bg-surface-muted p-4 sm:grid-cols-2">
					<label className="text-xs font-semibold text-muted">
						{m.from_date()}
						<input
							type="date"
							value={search.from ?? ''}
							max={search.to}
							onChange={(event) =>
								void navigate({
									search: (previous) => ({
										...previous,
										from: event.target.value || undefined,
									}),
									replace: true,
								})
							}
							className="ui-control mt-2"
						/>
					</label>
					<label className="text-xs font-semibold text-muted">
						{m.to_date()}
						<input
							type="date"
							value={search.to ?? ''}
							min={search.from}
							onChange={(event) =>
								void navigate({
									search: (previous) => ({
										...previous,
										to: event.target.value || undefined,
									}),
									replace: true,
								})
							}
							className="ui-control mt-2"
						/>
					</label>
				</div>
				{query.isError ? (
					<EmptyState
						icon={<Banknote />}
						title={m.unable_load_expenses()}
						description={query.error.message}
						action={
							<Button type="button" onClick={() => void query.refetch()}>
								{m.try_again()}
							</Button>
						}
					/>
				) : rows.length || filtered ? (
					<DataTable
						ariaLabel={m.expenses()}
						rows={rows}
						rowKey={(row) => row.id}
						emptyTitle={m.no_filtered_results()}
						columns={[
							{
								key: 'expense',
								header: m.expense_description(),
								render: (row) => (
									<div>
										<Link
											to="/dashboard/expenses/$expenseId"
											params={{ expenseId: row.id }}
											className="font-semibold text-foreground hover:text-brand"
										>
											{row.description}
										</Link>
										<p className="mt-1 text-xs text-muted">
											{row.payee || categoryLabels[row.category]()}
										</p>
									</div>
								),
							},
							{
								key: 'location',
								header: m.location(),
								render: (row) => row.branchName,
							},
							{
								key: 'date',
								header: m.expense_date(),
								render: (row) => row.expenseDate,
							},
							{
								key: 'status',
								header: m.all_statuses(),
								render: (row) => (
									<StatusBadge tone={row.voidedAt ? 'accent' : 'success'}>
										{row.voidedAt ? m.voided_only() : m.active()}
									</StatusBadge>
								),
							},
							{
								key: 'amount',
								header: m.value(),
								align: 'right',
								render: (row) => (
									<span className="font-mono font-bold">
										{currency(row.amount)}
									</span>
								),
							},
						]}
					/>
				) : (
					<EmptyState
						icon={<ReceiptText />}
						title={m.no_expenses()}
						description={m.no_expenses_description()}
						action={
							<Link
								to="/dashboard/expenses/new"
								className={buttonClassName({ variant: 'primary' })}
							>
								<Plus size={16} /> {m.new_expense()}
							</Link>
						}
					/>
				)}
				{query.data ? (
					<InfiniteListFooter
						hasNextPage={query.hasNextPage}
						isFetchingNextPage={query.isFetchingNextPage}
						fetchNextPage={query.fetchNextPage}
						shown={rows.length}
						total={total}
					/>
				) : null}
			</Card>
		</>
	);
}
