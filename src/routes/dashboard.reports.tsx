import { useQuery } from '@tanstack/react-query';
import { createFileRoute, getRouteApi, redirect } from '@tanstack/react-router';
import {
	endOfMonth,
	endOfYear,
	format,
	startOfMonth,
	startOfYear,
	subDays,
	subMonths,
	subYears,
} from 'date-fns';
import {
	BarChart3,
	CalendarRange,
	Download,
	PackageSearch,
	ReceiptText,
	TrendingUp,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
	Area,
	AreaChart,
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	Legend,
	Pie,
	PieChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from 'recharts';
import { z } from 'zod';
import {
	Button,
	Card,
	CardHeader,
	DataTable,
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { ChoiceMenu } from '#/components/admin/choice-menu';
import { roleHasPermission } from '#/lib/business-rules';
import { notifyError, notifySuccess } from '#/lib/feedback';
import { localizedText } from '#/lib/localized-text';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

const presetSchema = z.enum([
	'today',
	'yesterday',
	'last_7_days',
	'last_month',
	'last_year',
	'custom',
]);

export const Route = createFileRoute('/dashboard/reports')({
	validateSearch: z.object({
		preset: presetSchema.optional().catch('last_7_days'),
		from: z.string().optional().catch(''),
		to: z.string().optional().catch(''),
		scope: z.string().optional().catch('active'),
	}),
	beforeLoad: ({ context }) => {
		if (!roleHasPermission(context.dashboard.role, 'reports'))
			throw redirect({ to: '/dashboard' });
	},
	component: ReportsPage,
});

function iso(date: Date) {
	return format(date, 'yyyy-MM-dd');
}

function reportRange(
	preset: z.infer<typeof presetSchema>,
	customFrom: string,
	customTo: string,
) {
	const today = new Date();
	if (preset === 'today') return { from: iso(today), to: iso(today) };
	if (preset === 'yesterday') {
		const yesterday = subDays(today, 1);
		return { from: iso(yesterday), to: iso(yesterday) };
	}
	if (preset === 'last_month') {
		const month = subMonths(today, 1);
		return { from: iso(startOfMonth(month)), to: iso(endOfMonth(month)) };
	}
	if (preset === 'last_year') {
		const year = subYears(today, 1);
		return { from: iso(startOfYear(year)), to: iso(endOfYear(year)) };
	}
	if (preset === 'custom')
		return {
			from: customFrom || iso(subDays(today, 6)),
			to: customTo || iso(today),
		};
	return { from: iso(subDays(today, 6)), to: iso(today) };
}

function money(value: number) {
	return new Intl.NumberFormat(getLocale(), {
		style: 'currency',
		currency: 'USD',
		maximumFractionDigits: 2,
	}).format(value / 100);
}

function percentage(value: number | null) {
	return value === null ? '—' : `${value.toFixed(1)}%`;
}

function compactMoney(value: number) {
	return new Intl.NumberFormat(getLocale(), {
		notation: 'compact',
		maximumFractionDigits: 1,
	}).format(value / 100);
}

function readableValue(value: string | null) {
	if (!value) return m.no_status();
	if (value === 'cash') return m.cash();
	if (value === 'evc_plus') return 'EVC Plus';
	if (value === 'edahab') return 'eDahab';
	if (value === 'customer_credit') return m.customer_credit();
	if (value === 'split') return m.split();
	if (value === 'dine_in') return m.dine_in();
	if (value === 'takeaway') return m.takeaway();
	if (value === 'delivery') return m.delivery();
	if (value === 'cancelled') return m.cancelled();
	if (value === 'refunded') return m.refunded();
	if (value === 'partially_refunded') return m.partially_refunded();
	if (value === 'awaiting_payment') return m.awaiting_payment();
	if (value === 'unpaid') return m.unpaid();
	if (value === 'paid') return m.paid();
	if (value === 'completed') return m.completed();
	if (value === 'served') return m.served();
	if (value === 'open') return m.open();
	if (value === 'held') return m.hold();
	if (value === 'to_cook') return m.to_cook();
	if (value === 'cooking') return m.cooking();
	if (value === 'done') return m.done();
	if (value === 'pos') return 'POS';
	return value.replaceAll('_', ' ');
}

function expenseCategoryLabel(value: string) {
	if (value === 'ingredients') return m.expense_ingredients();
	if (value === 'payroll') return m.expense_payroll();
	if (value === 'rent') return m.expense_rent();
	if (value === 'utilities') return m.expense_utilities();
	if (value === 'marketing') return m.expense_marketing();
	if (value === 'maintenance') return m.expense_maintenance();
	if (value === 'transport') return m.expense_transport();
	if (value === 'equipment') return m.expense_equipment();
	if (value === 'tax') return m.expense_tax();
	return m.expense_other();
}

const chartColors = {
	secondary: 'var(--ui-interactive)',
	primary: 'var(--ui-accent)',
	success: 'var(--ui-success)',
	info: 'var(--ui-info)',
	muted: 'var(--ui-text-muted)',
};

function MetricCard({
	label,
	value,
	detail,
	tone = 'brand',
}: {
	label: string;
	value: string;
	detail?: string;
	tone?: 'brand' | 'success' | 'accent' | 'info';
}) {
	const tones = {
		brand: 'bg-info-tint text-brand',
		success: 'bg-success-tint text-success',
		accent: 'bg-danger-tint text-primary',
		info: 'bg-ui-tint text-foreground',
	};
	return (
		<Card className="p-4">
			<div className="flex items-start gap-3">
				<span
					className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-ui ${tones[tone]}`}
				>
					<TrendingUp size={17} />
				</span>
				<div className="min-w-0">
					<p className="text-xs font-semibold uppercase tracking-wide text-muted">
						{label}
					</p>
					<p className="mt-1 truncate text-xl font-bold text-foreground">
						{value}
					</p>
					{detail ? <p className="mt-1 text-xs text-muted">{detail}</p> : null}
				</div>
			</div>
		</Card>
	);
}

function ChartEmpty() {
	return (
		<div className="grid h-72 place-items-center px-6 text-center">
			<div>
				<BarChart3 className="mx-auto text-muted" size={30} />
				<p className="mt-3 font-semibold">{m.not_enough_data()}</p>
				<p className="mt-1 text-sm text-muted">
					{m.not_enough_data_description()}
				</p>
			</div>
		</div>
	);
}

async function exportReport(node: HTMLDivElement, fileName: string) {
	node.dataset.exporting = 'true';
	try {
		const [{ toPng }, { jsPDF }] = await Promise.all([
			import('html-to-image'),
			import('jspdf'),
		]);
		const dataUrl = await toPng(node, {
			backgroundColor: '#ffffff',
			pixelRatio: 1.35,
			cacheBust: true,
			filter: (element) =>
				!(
					element instanceof HTMLElement &&
					element.dataset.pdfExclude === 'true'
				),
		});
		const image = new Image();
		image.src = dataUrl;
		await image.decode();
		const pdf = new jsPDF({
			unit: 'pt',
			format: 'a4',
			orientation: 'portrait',
		});
		const pageWidth = pdf.internal.pageSize.getWidth();
		const pageHeight = pdf.internal.pageSize.getHeight();
		const margin = 24;
		const width = pageWidth - margin * 2;
		const height = (image.height * width) / image.width;
		let offset = 0;
		do {
			if (offset > 0) pdf.addPage();
			pdf.addImage(dataUrl, 'PNG', margin, margin - offset, width, height);
			offset += pageHeight - margin * 2;
		} while (offset < height);
		pdf.save(fileName);
	} finally {
		delete node.dataset.exporting;
	}
}

function ReportsPage() {
	const search = Route.useSearch();
	const navigate = Route.useNavigate();
	const { financialBranches, activeBranch, restaurant } =
		getRouteApi('/dashboard').useLoaderData();
	const preset = search.preset ?? 'last_7_days';
	const range = reportRange(preset, search.from ?? '', search.to ?? '');
	const requestedScope = search.scope ?? 'active';
	const scope =
		financialBranches.length <= 1
			? 'active'
			: requestedScope === 'active' ||
					requestedScope === 'all' ||
					financialBranches.some((branch) => branch.id === requestedScope)
				? requestedScope
				: 'active';
	const reportNode = useRef<HTMLDivElement>(null);
	const [exporting, setExporting] = useState(false);
	const query = useQuery(
		orpc.finance.report.queryOptions({
			input: { from: range.from, to: range.to, scope },
		}),
	);
	const scopeOptions = [
		{
			value: 'active',
			label: `${m.active_branch()}: ${activeBranch?.name ?? m.location()}`,
		},
		{ value: 'all', label: m.all_branches() },
		...financialBranches.map((branch) => ({
			value: branch.id,
			label: branch.disabledAt
				? `${branch.name} (${m.disabled()})`
				: branch.name,
		})),
	];
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<BarChart3 />}
				title={m.unable_load_overview()}
				description={query.error.message}
				action={
					<Button type="button" onClick={() => void query.refetch()}>
						{m.try_again()}
					</Button>
				}
			/>
		);
	const report = query.data;
	const summary = report.summary;
	const previous = report.previous;
	const comparative = (current: number, prior: number) => {
		if (!prior) return m.no_previous_data();
		const change = ((current - prior) / Math.abs(prior)) * 100;
		return `${change >= 0 ? '+' : ''}${change.toFixed(1)}% ${m.vs_previous_period()}`;
	};
	const chartDays = report.daily.filter(
		(day) => day.netCollected || day.operatingExpenses || day.orders,
	);
	const paymentChart = report.payments.map((payment) => ({
		...payment,
		label: readableValue(payment.method),
	}));
	const expenseChart = report.expenses.categories.map((expense) => ({
		...expense,
		label: expenseCategoryLabel(expense.category),
	}));
	const orderTypeChart = report.orderTypes.map((orderType) => ({
		...orderType,
		label: readableValue(orderType.type),
	}));
	const fileName = `jiko-${restaurant?.slug ?? 'report'}-${range.from}-${range.to}.pdf`;

	return (
		<>
			<PageHeader
				eyebrow={m.advanced_reports()}
				title={m.advanced_reports()}
				description={m.advanced_reports_description()}
				action={
					<button
						type="button"
						disabled={exporting}
						className="ui-button ui-button--primary"
						onClick={async () => {
							if (!reportNode.current) return;
							setExporting(true);
							try {
								await exportReport(reportNode.current, fileName);
								notifySuccess(m.report_exported());
							} catch (cause) {
								notifyError(
									cause instanceof Error
										? cause.message
										: m.unable_export_report(),
								);
							} finally {
								setExporting(false);
							}
						}}
					>
						<Download size={16} />
						{exporting ? m.exporting_pdf() : m.export_pdf()}
					</button>
				}
			/>
			<div
				data-pdf-exclude="true"
				className="mb-4 grid gap-x-4 gap-y-3 rounded-ui border border-ui-border bg-surface p-4 md:grid-cols-2 xl:grid-cols-4"
			>
				<div>
					<label
						className="block min-h-5 text-sm font-semibold text-foreground"
						htmlFor="report-preset"
					>
						{m.reporting_period()}
					</label>
					<div className="mt-2">
						<ChoiceMenu
							id="report-preset"
							label={m.reporting_period()}
							value={preset}
							fullWidth
							align="left"
							options={[
								{ value: 'today', label: m.today() },
								{ value: 'yesterday', label: m.yesterday() },
								{ value: 'last_7_days', label: m.last_7_days() },
								{ value: 'last_month', label: m.last_month() },
								{ value: 'last_year', label: m.last_year() },
								{ value: 'custom', label: m.custom_range() },
							]}
							onChange={(value) =>
								void navigate({
									search: (previous) => ({
										...previous,
										preset: value as z.infer<typeof presetSchema>,
										...(value === 'custom'
											? {
													from: previous.from || range.from,
													to: previous.to || range.to,
												}
											: {}),
									}),
									replace: true,
								})
							}
						/>
					</div>
				</div>
				{financialBranches.length > 1 && (
					<div>
						<label
							className="block min-h-5 text-sm font-semibold text-foreground"
							htmlFor="report-scope"
						>
							{m.report_scope()}
						</label>
						<div className="mt-2">
							<ChoiceMenu
								id="report-scope"
								label={m.report_scope()}
								value={scope}
								fullWidth
								align="left"
								options={scopeOptions}
								onChange={(value) =>
									void navigate({
										search: (previous) => ({
											...previous,
											scope: value,
										}),
										replace: true,
									})
								}
							/>
						</div>
					</div>
				)}
				<div>
					<label
						htmlFor="report-range-from"
						className="block min-h-5 text-sm font-semibold text-foreground"
					>
						{m.from_date()}
					</label>
					<input
						id="report-range-from"
						type="date"
						disabled={preset !== 'custom'}
						value={range.from}
						onChange={(event) => {
							const from = event.target.value;
							void navigate({
								search: (previous) => ({
									...previous,
									preset: 'custom',
									from,
									to:
										(previous.to || range.to) < from
											? from
											: previous.to || range.to,
								}),
								replace: true,
							});
						}}
						className="ui-control mt-2 disabled:cursor-not-allowed disabled:opacity-60"
					/>
				</div>
				<div>
					<label
						htmlFor="report-range-to"
						className="block min-h-5 text-sm font-semibold text-foreground"
					>
						{m.to_date()}
					</label>
					<input
						id="report-range-to"
						type="date"
						disabled={preset !== 'custom'}
						value={range.to}
						onChange={(event) => {
							const to = event.target.value;
							void navigate({
								search: (previous) => ({
									...previous,
									preset: 'custom',
									from:
										(previous.from || range.from) > to
											? to
											: previous.from || range.from,
									to,
								}),
								replace: true,
							});
						}}
						className="ui-control mt-2 disabled:cursor-not-allowed disabled:opacity-60"
					/>
				</div>
				<div className="flex min-h-10 items-center gap-2 border-t border-ui-border pt-3 text-sm font-medium text-muted md:col-span-2 xl:col-span-4">
					<CalendarRange aria-hidden="true" size={16} className="text-brand" />
					<span>
						{new Intl.DateTimeFormat(getLocale(), {
							dateStyle: 'medium',
						}).format(new Date(`${range.from}T12:00:00`))}{' '}
						–{' '}
						{new Intl.DateTimeFormat(getLocale(), {
							dateStyle: 'medium',
						}).format(new Date(`${range.to}T12:00:00`))}
					</span>
				</div>
			</div>

			<div ref={reportNode} className="report-export space-y-4">
				<div className="hidden report-export-heading">
					<p className="text-sm font-semibold text-muted">
						{m.generated_report()}
					</p>
					<h1 className="mt-1 text-2xl font-bold">{report.business.name}</h1>
					<p className="mt-1 text-sm text-muted">
						{report.scope.branches.map((branch) => branch.name).join(', ')} ·{' '}
						{range.from} – {range.to}
					</p>
				</div>
				<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
					<MetricCard
						label={m.gross_sales()}
						value={money(summary.grossSales)}
						detail={comparative(summary.grossSales, previous.grossSales)}
					/>
					<MetricCard
						label={m.collected_payments()}
						value={money(summary.netCollected)}
						detail={`${summary.orderCount} ${m.paid_orders().toLowerCase()}`}
						tone="info"
					/>
					<MetricCard
						label={m.taxes_collected()}
						value={money(summary.netTax)}
						detail={m.reporting_period()}
					/>
					<MetricCard
						label={m.net_revenue()}
						value={money(summary.netRevenue)}
						detail={comparative(summary.netRevenue, previous.netRevenue)}
						tone="success"
					/>
					<MetricCard
						label={m.cost_of_goods_sold()}
						value={money(summary.costOfGoodsSold)}
						detail={`${percentage(summary.grossMarginPercentage)} ${m.margin().toLowerCase()}`}
						tone="accent"
					/>
					<MetricCard
						label={m.gross_profit()}
						value={money(summary.grossProfit)}
						detail={comparative(summary.grossProfit, previous.grossProfit)}
						tone="success"
					/>
					<MetricCard
						label={m.operating_expenses()}
						value={money(summary.operatingExpenses)}
						detail={`${money(summary.cashOutflow)} ${m.cash_outflow().toLowerCase()}`}
						tone="accent"
					/>
					<MetricCard
						label={m.operating_profit()}
						value={money(summary.operatingProfit)}
						detail={`${percentage(summary.operatingMarginPercentage)} ${m.margin().toLowerCase()}`}
						tone={summary.operatingProfit >= 0 ? 'success' : 'accent'}
					/>
				</div>

				<Card>
					<CardHeader
						title={m.sales_reconciliation()}
						description={m.sales_reconciliation_description()}
					/>
					<div className="grid gap-px border-t border-ui-border bg-ui-border sm:grid-cols-2 xl:grid-cols-6">
						{[
							[m.gross_sales(), summary.grossSales],
							[`− ${m.discounts_given()}`, -summary.discounts],
							[`− ${m.refunds()}`, -summary.refunds],
							[m.expected_collected(), summary.expectedNetCollected],
							[m.recorded_collected(), summary.netCollected],
							[`− ${m.taxes_collected()}`, -summary.netTax],
						].map(([label, value]) => (
							<div key={String(label)} className="bg-surface p-4">
								<p className="text-xs font-semibold text-muted">{label}</p>
								<p className="mt-1 font-mono text-base font-bold">
									{money(Number(value))}
								</p>
							</div>
						))}
					</div>
					{summary.salesReconciliationDifference !== 0 ? (
						<p
							role="alert"
							className="border-t border-ui-border bg-danger-tint p-3 text-sm font-semibold text-primary"
						>
							{m.sales_reconciliation_mismatch({
								amount: money(Math.abs(summary.salesReconciliationDifference)),
							})}
						</p>
					) : null}
				</Card>

				<div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]">
					<Card>
						<CardHeader
							title={m.daily_performance()}
							description={m.daily_performance_description()}
						/>
						{chartDays.length < 2 ? (
							<ChartEmpty />
						) : (
							<div className="h-80 p-4">
								<ResponsiveContainer width="100%" height="100%">
									<AreaChart data={report.daily}>
										<defs>
											<linearGradient
												id="revenueFill"
												x1="0"
												y1="0"
												x2="0"
												y2="1"
											>
												<stop
													offset="5%"
													stopColor={chartColors.secondary}
													stopOpacity={0.35}
												/>
												<stop
													offset="95%"
													stopColor={chartColors.secondary}
													stopOpacity={0.03}
												/>
											</linearGradient>
										</defs>
										<CartesianGrid
											strokeDasharray="3 3"
											stroke="var(--ui-border)"
										/>
										<XAxis dataKey="date" tick={{ fontSize: 11 }} />
										<YAxis
											tickFormatter={compactMoney}
											tick={{ fontSize: 11 }}
										/>
										<Tooltip formatter={(value) => money(Number(value))} />
										<Legend />
										<Area
											type="monotone"
											dataKey="netRevenue"
											name={m.net_revenue()}
											stroke={chartColors.secondary}
											fill="url(#revenueFill)"
											strokeWidth={2}
										/>
										<Area
											type="monotone"
											dataKey="operatingProfit"
											name={m.operating_profit()}
											stroke={chartColors.success}
											fill="transparent"
											strokeWidth={2}
										/>
										<Area
											type="monotone"
											dataKey="operatingExpenses"
											name={m.expenses()}
											stroke={chartColors.primary}
											fill="transparent"
											strokeWidth={2}
										/>
									</AreaChart>
								</ResponsiveContainer>
							</div>
						)}
					</Card>
					<Card>
						<CardHeader
							title={m.payment_mix()}
							description={m.payment_mix_description()}
						/>
						{report.payments.length ? (
							<div className="h-80 p-4">
								<ResponsiveContainer width="100%" height="100%">
									<PieChart>
										<Pie
											data={paymentChart}
											dataKey="net"
											nameKey="label"
											innerRadius={54}
											outerRadius={88}
											paddingAngle={3}
										>
											{paymentChart.map((payment, index) => (
												<Cell
													key={payment.method}
													fill={
														[
															chartColors.secondary,
															chartColors.primary,
															chartColors.success,
															chartColors.info,
														][index % 4]
													}
												/>
											))}
										</Pie>
										<Tooltip formatter={(value) => money(Number(value))} />
										<Legend />
									</PieChart>
								</ResponsiveContainer>
							</div>
						) : (
							<ChartEmpty />
						)}
					</Card>
				</div>

				<Card>
					<CardHeader
						title={m.branch_performance()}
						description={m.branch_performance_description()}
					/>
					<DataTable
						ariaLabel={m.branch_performance()}
						rows={report.branchPerformance}
						rowKey={(row) => row.id}
						columns={[
							{ key: 'name', header: m.location(), render: (row) => row.name },
							{
								key: 'orders',
								header: m.orders(),
								render: (row) => row.orderCount,
							},
							{
								key: 'revenue',
								header: m.net_revenue(),
								render: (row) => money(row.netRevenue),
								align: 'right',
							},
							{
								key: 'expenses',
								header: m.expenses(),
								render: (row) => money(row.operatingExpenses),
								align: 'right',
							},
							{
								key: 'profit',
								header: m.operating_profit(),
								render: (row) => money(row.operatingProfit),
								align: 'right',
							},
							{
								key: 'margin',
								header: m.margin(),
								render: (row) => percentage(row.operatingMarginPercentage),
								align: 'right',
							},
						]}
					/>
				</Card>

				<div className="grid gap-4">
					<Card>
						<CardHeader
							title={m.payment_reconciliation()}
							description={m.payment_reconciliation_description()}
						/>
						<DataTable
							ariaLabel={m.payment_reconciliation()}
							rows={report.payments}
							rowKey={(row) => row.method}
							columns={[
								{
									key: 'method',
									header: m.payment_method(),
									render: (row) => (
										<span className="capitalize">
											{readableValue(row.method)}
										</span>
									),
								},
								{
									key: 'incoming',
									header: m.incoming_payments(),
									render: (row) => money(row.incoming),
									align: 'right',
								},
								{
									key: 'refunded',
									header: m.refunds(),
									render: (row) => money(row.refunded),
									align: 'right',
								},
								{
									key: 'net',
									header: m.net_payments(),
									render: (row) => money(row.net),
									align: 'right',
								},
							]}
						/>
						<p
							className={`border-t border-ui-border p-3 text-sm font-semibold ${
								report.paymentReconciliation.difference === 0
									? 'text-success'
									: 'bg-danger-tint text-primary'
							}`}
						>
							{report.paymentReconciliation.difference === 0
								? m.payment_records_balanced()
								: m.payment_reconciliation_mismatch({
										amount: money(
											Math.abs(report.paymentReconciliation.difference),
										),
									})}
						</p>
					</Card>
					<Card>
						<CardHeader
							title={m.expense_payment_methods()}
							description={m.expense_tracker_description()}
						/>
						<DataTable
							ariaLabel={m.expense_payment_methods()}
							rows={report.expenses.paymentMethods}
							rowKey={(row) => row.method}
							columns={[
								{
									key: 'method',
									header: m.payment_method(),
									render: (row) => (
										<span className="capitalize">
											{readableValue(row.method)}
										</span>
									),
								},
								{
									key: 'records',
									header: m.record_count(),
									render: (row) => row.count,
									align: 'right',
								},
								{
									key: 'amount',
									header: m.value(),
									render: (row) => money(row.amount),
									align: 'right',
								},
							]}
						/>
					</Card>
					<Card>
						<CardHeader
							title={m.sales_channels()}
							description={m.sales_channels_description()}
						/>
						<DataTable
							ariaLabel={m.sales_channels()}
							rows={report.sources}
							rowKey={(row) => row.source}
							columns={[
								{
									key: 'source',
									header: m.sales_channel(),
									render: (row) => (
										<span className="uppercase">
											{readableValue(row.source)}
										</span>
									),
								},
								{
									key: 'orders',
									header: m.orders(),
									render: (row) => row.orders,
									align: 'right',
								},
								{
									key: 'net',
									header: m.collected_payments(),
									render: (row) => money(row.netCollected),
									align: 'right',
								},
							]}
						/>
					</Card>
				</div>

				<div className="grid gap-4">
					<Card>
						<CardHeader
							title={m.top_selling_items()}
							description={m.top_selling_items_description()}
						/>
						<DataTable
							ariaLabel={m.top_selling_items()}
							rows={report.items}
							rowKey={(row) => row.itemId ?? JSON.stringify(row.name)}
							columns={[
								{
									key: 'name',
									header: m.items(),
									render: (row) => localizedText(row.name, getLocale()),
								},
								{
									key: 'units',
									header: m.units_sold(),
									render: (row) =>
										`${row.netQuantity}${row.refundedQuantity ? ` (${row.refundedQuantity} ${m.returned()})` : ''}`,
									align: 'right',
								},
								{
									key: 'sales',
									header: m.net_sales(),
									render: (row) => money(row.netSales),
									align: 'right',
								},
								{
									key: 'cost',
									header: m.net_cost_of_goods(),
									render: (row) => money(row.costOfGoodsSold),
									align: 'right',
								},
							]}
						/>
					</Card>
					<Card>
						<CardHeader
							title={m.cashier_performance()}
							description={m.advanced_reports_description()}
						/>
						<DataTable
							ariaLabel={m.cashier_performance()}
							rows={report.cashiers}
							rowKey={(row) => row.cashierId ?? 'online'}
							columns={[
								{
									key: 'name',
									header: m.staff_member(),
									render: (row) => row.cashierName,
								},
								{
									key: 'orders',
									header: m.orders(),
									render: (row) => row.orders,
									align: 'right',
								},
								{
									key: 'average',
									header: m.average_order_value(),
									render: (row) => money(row.averageOrderValue),
									align: 'right',
								},
								{
									key: 'sales',
									header: m.collected(),
									render: (row) => money(row.netCollected),
									align: 'right',
								},
							]}
						/>
					</Card>
				</div>

				<div className="grid gap-4 xl:grid-cols-2">
					<Card>
						<CardHeader
							title={m.expense_breakdown()}
							description={m.expense_tracker_description()}
						/>
						{report.expenses.categories.length ? (
							<div className="h-72 p-4">
								<ResponsiveContainer width="100%" height="100%">
									<BarChart data={expenseChart} layout="vertical">
										<CartesianGrid
											strokeDasharray="3 3"
											stroke="var(--ui-border)"
										/>
										<XAxis type="number" tickFormatter={compactMoney} />
										<YAxis type="category" dataKey="label" width={110} />
										<Tooltip formatter={(value) => money(Number(value))} />
										<Bar
											dataKey="amount"
											fill={chartColors.primary}
											radius={[0, 4, 4, 0]}
										/>
									</BarChart>
								</ResponsiveContainer>
							</div>
						) : (
							<ChartEmpty />
						)}
					</Card>
					<Card>
						<CardHeader
							title={m.sales_by_order_type()}
							description={m.sales_by_order_type_description()}
						/>
						{report.orderTypes.length ? (
							<div className="h-72 p-4">
								<ResponsiveContainer width="100%" height="100%">
									<BarChart data={orderTypeChart}>
										<CartesianGrid
											strokeDasharray="3 3"
											stroke="var(--ui-border)"
										/>
										<XAxis dataKey="label" />
										<YAxis tickFormatter={compactMoney} />
										<Tooltip formatter={(value) => money(Number(value))} />
										<Bar
											dataKey="netCollected"
											fill={chartColors.secondary}
											radius={[4, 4, 0, 0]}
										/>
									</BarChart>
								</ResponsiveContainer>
							</div>
						) : (
							<ChartEmpty />
						)}
					</Card>
				</div>

				<div className="grid gap-4">
					<Card>
						<CardHeader title={m.customer_metrics()} />
						<div className="grid grid-cols-2 gap-3 p-4">
							<MetricCard
								label={m.customers()}
								value={String(report.customers.knownCustomers)}
							/>
							<MetricCard
								label={m.repeat_customers()}
								value={String(report.customers.repeatCustomers)}
								tone="success"
							/>
							<MetricCard
								label={m.known_orders()}
								value={String(report.customers.knownCustomerOrders)}
							/>
							<MetricCard
								label={m.anonymous_orders()}
								value={String(report.customers.anonymousOrders)}
								tone="info"
							/>
						</div>
					</Card>
					<Card>
						<CardHeader title={m.inventory_health()} />
						<div className="grid grid-cols-2 gap-3 p-4">
							<MetricCard
								label={m.tracked_items()}
								value={String(report.inventory.summary.trackedItems)}
							/>
							<MetricCard
								label={m.low_stock_items()}
								value={String(report.inventory.summary.lowStockItems)}
								tone="accent"
							/>
							<MetricCard
								label={m.out_of_stock()}
								value={String(report.inventory.summary.outOfStockItems)}
								tone="accent"
							/>
							<MetricCard
								label={m.stock_value()}
								value={money(report.inventory.summary.inventoryValueAtBaseCost)}
								tone="info"
							/>
						</div>
					</Card>
					<Card>
						<CardHeader title={m.order_progress()} />
						<div className="space-y-3 p-4">
							{report.statuses.orders.map((status) => (
								<div
									key={status.value ?? 'none'}
									className="flex items-center justify-between rounded-ui bg-surface-muted px-3 py-2 text-sm"
								>
									<span className="capitalize">
										{readableValue(status.value)}
									</span>
									<strong>{status.count}</strong>
								</div>
							))}
							<div className="grid grid-cols-2 gap-2 pt-1">
								<div className="rounded-ui border border-ui-border p-3">
									<p className="text-xs text-muted">{m.refund_rate()}</p>
									<p className="mt-1 font-bold">
										{summary.refundRatePercentage.toFixed(1)}%
									</p>
								</div>
								<div className="rounded-ui border border-ui-border p-3">
									<p className="text-xs text-muted">{m.cancellation_rate()}</p>
									<p className="mt-1 font-bold">
										{summary.orderCount + summary.cancelledOrders
											? (
													(summary.cancelledOrders /
														(summary.orderCount + summary.cancelledOrders)) *
													100
												).toFixed(1)
											: '0.0'}
										%
									</p>
								</div>
							</div>
						</div>
					</Card>
				</div>

				<div className="grid gap-4">
					<Card>
						<CardHeader title={m.discount_performance()} />
						<DataTable
							ariaLabel={m.discount_performance()}
							rows={report.discounts}
							rowKey={(row) => row.code ?? row.name}
							columns={[
								{
									key: 'code',
									header: m.discounts(),
									render: (row) => (
										<div>
											<p className="font-semibold">{row.name}</p>
											<p className="text-xs text-muted">{row.code}</p>
										</div>
									),
								},
								{
									key: 'uses',
									header: m.uses(),
									render: (row) => row.uses,
									align: 'right',
								},
								{
									key: 'discount',
									header: m.discounts_given(),
									render: (row) => money(row.discountAmount),
									align: 'right',
								},
							]}
						/>
					</Card>
					<Card>
						<CardHeader title={m.low_stock_items()} />
						{report.inventory.lowStock.length ? (
							<DataTable
								ariaLabel={m.low_stock_items()}
								rows={report.inventory.lowStock}
								rowKey={(row) => `${row.branchId}:${row.itemId}`}
								columns={[
									{
										key: 'item',
										header: m.items(),
										render: (row) => localizedText(row.itemName, getLocale()),
									},
									{
										key: 'branch',
										header: m.location(),
										render: (row) => row.branchName,
									},
									{
										key: 'stock',
										header: m.stock(),
										render: (row) => row.stock,
										align: 'right',
									},
								]}
							/>
						) : (
							<EmptyState
								icon={<PackageSearch />}
								title={m.no_filtered_results()}
								description={m.inventory_health()}
							/>
						)}
					</Card>
				</div>

				<Card>
					<CardHeader
						title={m.inventory_by_location()}
						description={m.inventory_by_location_description()}
					/>
					<DataTable
						ariaLabel={m.inventory_by_location()}
						rows={report.inventory.branches}
						rowKey={(row) => row.branchId}
						columns={[
							{
								key: 'branch',
								header: m.location(),
								render: (row) => row.branchName,
							},
							{
								key: 'tracked',
								header: m.tracked_items(),
								render: (row) => row.trackedItems,
								align: 'right',
							},
							{
								key: 'units',
								header: m.units_on_hand(),
								render: (row) => row.unitsOnHand,
								align: 'right',
							},
							{
								key: 'low',
								header: m.low_stock_items(),
								render: (row) => row.lowStockItems,
								align: 'right',
							},
							{
								key: 'online',
								header: m.online_items(),
								render: (row) => row.onlineItems,
								align: 'right',
							},
							{
								key: 'value',
								header: m.stock_value(),
								render: (row) => money(row.inventoryValueAtBaseCost),
								align: 'right',
							},
						]}
					/>
				</Card>

				<div className="grid gap-4 xl:grid-cols-3">
					{[
						{ title: m.order_status(), rows: report.statuses.orders },
						{ title: m.payment_status(), rows: report.statuses.payments },
						{ title: m.kitchen_status(), rows: report.statuses.kitchen },
					].map((group) => (
						<Card key={group.title}>
							<CardHeader title={group.title} />
							<div className="space-y-2 p-4">
								{group.rows.map((status) => (
									<div
										key={status.value ?? 'none'}
										className="flex items-center justify-between rounded-ui border border-ui-border bg-surface-muted px-3 py-2 text-sm"
									>
										<span className="capitalize">
											{readableValue(status.value)}
										</span>
										<strong>{status.count}</strong>
									</div>
								))}
								{group.rows.length === 0 ? (
									<p className="py-6 text-center text-sm text-muted">
										{m.no_filtered_results()}
									</p>
								) : null}
							</div>
						</Card>
					))}
				</div>

				<div className="grid gap-4 sm:grid-cols-3">
					<MetricCard
						label={m.average_order_value()}
						value={money(summary.averageOrderValue)}
					/>
					<MetricCard
						label={m.refunds()}
						value={money(summary.refunds)}
						detail={`${summary.refundedOrders} ${m.orders().toLowerCase()}`}
						tone="accent"
					/>
					<MetricCard
						label={m.capital_inventory_outflow()}
						value={money(summary.capitalSpend + summary.inventoryPurchases)}
						tone="info"
					/>
				</div>
				<div className="grid gap-4 sm:grid-cols-3">
					<MetricCard
						label={m.gross_cost_of_goods()}
						value={money(summary.grossCostOfGoodsSold)}
						tone="accent"
					/>
					<MetricCard
						label={m.returned_cost_of_goods()}
						value={money(summary.returnedCostOfGoodsSold)}
						tone="success"
					/>
					<MetricCard
						label={m.net_cost_of_goods()}
						value={money(summary.costOfGoodsSold)}
						tone="info"
					/>
				</div>
				<p className="flex items-center gap-2 text-xs text-muted">
					<ReceiptText size={14} />
					{m.report_accounting_basis()}
				</p>
			</div>
		</>
	);
}
