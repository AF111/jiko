import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
	createFileRoute,
	getRouteApi,
	redirect,
	useNavigate,
} from '@tanstack/react-router';
import {
	endOfMonth,
	endOfYear,
	format,
	parseISO,
	startOfMonth,
	startOfYear,
	subDays,
	subMonths,
	subYears,
} from 'date-fns';
import {
	ArrowDownRight,
	ArrowUpRight,
	CalendarDays,
	Check,
	ChevronDown,
	CircleDollarSign,
	Loader2,
	ReceiptText,
	ShoppingBag,
	TrendingUp,
	UtensilsCrossed,
	X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type DateRange, DayPicker } from 'react-day-picker';
import {
	Area,
	AreaChart,
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	Pie,
	PieChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from 'recharts';
import { z } from 'zod';
import {
	Card,
	CardHeader,
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import {
	orderDateInTimeZone,
	resolvedIsoDateRange,
} from '#/lib/business-rules';
import { localizedText } from '#/lib/localized-text';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const dashboardSearchSchema = z.object({
	range: z
		.enum([
			'today',
			'yesterday',
			'last_7_days',
			'last_month',
			'last_year',
			'custom',
		])
		.optional()
		.catch(undefined),
	from: z.string().regex(datePattern).optional().catch(undefined),
	to: z.string().regex(datePattern).optional().catch(undefined),
});

type RangePreset = Exclude<
	z.infer<typeof dashboardSearchSchema>['range'],
	undefined
>;

const chartColors = {
	primary: 'var(--ui-interactive)',
	accent: 'var(--ui-accent)',
	success: 'var(--ui-success)',
	info: 'var(--ui-info)',
	border: 'var(--ui-border)',
	muted: 'var(--ui-text-muted)',
	text: 'var(--ui-text)',
	surface: 'var(--ui-surface)',
	surfaceMuted: 'var(--ui-surface-muted)',
} as const;
type OverviewData = Awaited<ReturnType<typeof orpcClient.admin.overview>>;

export const Route = createFileRoute('/dashboard/')({
	validateSearch: dashboardSearchSchema,
	component: OverviewPage,
	beforeLoad({ context }) {
		if (!context.dashboard.restaurant) {
			throw redirect({ to: '/dashboard/setup' });
		}
	},
});

function isoDate(date: Date) {
	return format(date, 'yyyy-MM-dd');
}

function presetDateRange(
	preset: RangePreset,
	todayValue: string,
	customFrom?: string,
	customTo?: string,
) {
	const today = parseISO(todayValue);
	if (preset === 'yesterday') {
		const yesterday = isoDate(subDays(today, 1));
		return { from: yesterday, to: yesterday };
	}
	if (preset === 'last_7_days')
		return { from: isoDate(subDays(today, 6)), to: todayValue };
	if (preset === 'last_month') {
		const month = subMonths(today, 1);
		return {
			from: isoDate(startOfMonth(month)),
			to: isoDate(endOfMonth(month)),
		};
	}
	if (preset === 'last_year') {
		const year = subYears(today, 1);
		return { from: isoDate(startOfYear(year)), to: isoDate(endOfYear(year)) };
	}
	if (preset === 'custom' && customFrom && customTo) {
		try {
			resolvedIsoDateRange(customFrom, customTo);
			return { from: customFrom, to: customTo };
		} catch {
			return { from: todayValue, to: todayValue };
		}
	}
	return { from: todayValue, to: todayValue };
}

function OverviewPage() {
	const parent = getRouteApi('/dashboard').useLoaderData();

	if (!parent.restaurant) {
		return null;
	}

	return (
		<RestaurantOverview
			timeZone={parent.activeBranch?.timeZone ?? parent.restaurant.timeZone}
			activeBranchId={parent.activeBranch?.id}
		/>
	);
}

function RestaurantOverview({
	timeZone,
	activeBranchId,
}: {
	timeZone: string;
	activeBranchId?: string;
}) {
	const search = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const preset = search.range ?? 'today';
	const today = orderDateInTimeZone(new Date(), timeZone);
	const range = presetDateRange(preset, today, search.from, search.to);
	const query = useQuery({
		...orpc.admin.overview.queryOptions({
			input: {
				...range,
				branchId: activeBranchId,
			},
		}),
		placeholderData: keepPreviousData,
	});

	if (query.isPending) return <PageLoading />;
	if (query.isError) {
		return (
			<EmptyState
				icon={<UtensilsCrossed />}
				title={m.unable_load_overview()}
				description={query.error.message}
				action={
					<button
						type="button"
						onClick={() => query.refetch()}
						className="rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white"
					>
						{m.try_again()}
					</button>
				}
			/>
		);
	}

	const data = query.data;
	const setPreset = (nextRange: RangePreset) => {
		if (nextRange === 'custom') return;
		void navigate({
			search: (previous) => ({
				...previous,
				range: nextRange,
				from: undefined,
				to: undefined,
			}),
			replace: true,
		});
	};
	const setCustomRange = (from: string, to: string) =>
		navigate({
			search: (previous) => ({
				...previous,
				range: 'custom',
				from,
				to,
			}),
			replace: true,
		});

	return (
		<>
			<PageHeader
				eyebrow={m.overview()}
				title={m.good_to_see({ name: data.restaurant.name })}
				description={m.dashboard_insights_description()}
				action={
					query.isFetching ? (
						<output className="inline-flex items-center gap-2 text-xs font-bold text-brand">
							<Loader2 size={15} className="animate-spin" />
							{m.updating_results()}
						</output>
					) : undefined
				}
			/>

			<DashboardFilters
				preset={preset}
				from={range.from}
				to={range.to}
				today={today}
				onPresetChange={setPreset}
				onCustomRange={setCustomRange}
			/>

			<div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
				<MetricCard
					label={m.revenue_collected()}
					value={money(data.summary.netSales, data.restaurant.currency)}
					icon={CircleDollarSign}
					change={percentageChange(
						data.summary.netSales,
						data.previous.netSales,
					)}
				/>
				<MetricCard
					label={m.cost_of_goods_sold()}
					value={money(data.summary.costOfGoodsSold, data.restaurant.currency)}
					icon={ShoppingBag}
					change={percentageChange(
						data.summary.costOfGoodsSold,
						data.previous.costOfGoodsSold,
					)}
					inverse
				/>
				<MetricCard
					label={m.gross_profit()}
					value={money(data.summary.grossProfit, data.restaurant.currency)}
					icon={TrendingUp}
					change={percentageChange(
						data.summary.grossProfit,
						data.previous.grossProfit,
					)}
				/>
				<MetricCard
					label={m.taxes_collected()}
					value={money(data.summary.taxes, data.restaurant.currency)}
					icon={ReceiptText}
					change={percentageChange(data.summary.taxes, data.previous.taxes)}
				/>
			</div>

			<div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
				<SalesTrend data={data} />
				<PaymentMix data={data} />
			</div>

			<div className="mt-6 grid gap-6 xl:grid-cols-2">
				<TopItems data={data} />
				<OrderTypeBreakdown data={data} />
			</div>
		</>
	);
}

function DashboardFilters({
	preset,
	from,
	to,
	today,
	onPresetChange,
	onCustomRange,
}: {
	preset: RangePreset;
	from: string;
	to: string;
	today: string;
	onPresetChange: (preset: RangePreset) => void;
	onCustomRange: (from: string, to: string) => void;
}) {
	const [calendarOpen, setCalendarOpen] = useState(false);
	const presets: Array<{ value: RangePreset; label: string }> = [
		{ value: 'today', label: m.today() },
		{ value: 'yesterday', label: m.yesterday() },
		{ value: 'last_7_days', label: m.last_7_days() },
		{ value: 'last_month', label: m.last_month() },
		{ value: 'last_year', label: m.last_year() },
		{ value: 'custom', label: m.custom_range() },
	];
	return (
		<>
			<div className="ui-card flex flex-col gap-2 p-2 sm:w-fit sm:flex-row sm:items-center">
				<PeriodSelector
					preset={preset}
					presets={presets}
					onChange={(nextPreset) => {
						if (nextPreset === 'custom') setCalendarOpen(true);
						else onPresetChange(nextPreset);
					}}
				/>
				<button
					type="button"
					disabled={preset !== 'custom'}
					onClick={() => {
						if (preset === 'custom') setCalendarOpen(true);
					}}
					className="inline-flex h-10 w-full items-center gap-2 rounded-ui border border-ui-border bg-surface px-3 text-left text-xs font-bold text-foreground transition enabled:hover:border-ui-border-strong enabled:hover:bg-surface-muted disabled:cursor-default disabled:bg-surface-muted disabled:text-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/15 sm:min-w-64 sm:w-auto"
				>
					<CalendarDays size={16} className="shrink-0 text-brand" />
					<span className="min-w-0 flex-1 truncate">
						{formatRangeLabel(from, to)}
					</span>
					{preset === 'custom' && (
						<span className="text-[10px] font-black uppercase tracking-wider text-brand">
							{m.edit()}
						</span>
					)}
				</button>
			</div>
			{calendarOpen && (
				<DateRangeDialog
					from={from}
					to={to}
					today={today}
					onClose={() => setCalendarOpen(false)}
					onApply={(nextFrom, nextTo) => {
						onCustomRange(nextFrom, nextTo);
						setCalendarOpen(false);
					}}
				/>
			)}
		</>
	);
}

function PeriodSelector({
	preset,
	presets,
	onChange,
}: {
	preset: RangePreset;
	presets: Array<{ value: RangePreset; label: string }>;
	onChange: (preset: RangePreset) => void;
}) {
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const selected = presets.find((option) => option.value === preset);

	useEffect(() => {
		if (!open) return;
		const closeOnOutsideClick = (event: PointerEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		};
		const closeOnEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setOpen(false);
		};
		document.addEventListener('pointerdown', closeOnOutsideClick);
		document.addEventListener('keydown', closeOnEscape);
		return () => {
			document.removeEventListener('pointerdown', closeOnOutsideClick);
			document.removeEventListener('keydown', closeOnEscape);
		};
	}, [open]);

	return (
		<div ref={rootRef} className="relative w-full sm:w-auto">
			<button
				type="button"
				aria-label={m.reporting_period()}
				aria-haspopup="menu"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				className="inline-flex h-10 w-full items-center gap-2 rounded-ui border border-ui-border bg-surface px-3 text-sm font-semibold text-foreground transition hover:border-ui-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand/15 sm:min-w-44"
			>
				<CalendarDays size={16} className="shrink-0 text-brand" />
				<span className="flex-1 text-left">{selected?.label}</span>
				<ChevronDown
					size={14}
					className={`text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`}
				/>
			</button>
			{open && (
				<div
					role="menu"
					aria-label={m.reporting_period()}
					className="absolute left-0 top-full z-40 mt-2 w-full min-w-56 overflow-hidden rounded-ui border border-ui-border bg-surface p-1.5 text-foreground shadow-xl"
				>
					{presets.map((option) => {
						const isSelected = option.value === preset;
						return (
							<button
								key={option.value}
								type="button"
								role="menuitemradio"
								aria-checked={isSelected}
								onClick={() => {
									setOpen(false);
									if (!isSelected || option.value === 'custom')
										onChange(option.value);
								}}
								className={`flex w-full items-center gap-3 rounded-ui px-2.5 py-2 text-left text-sm transition ${
									isSelected
										? 'bg-info-tint font-semibold text-foreground'
										: 'text-muted hover:bg-surface-muted hover:text-foreground'
								}`}
							>
								<span className="grid size-7 place-items-center rounded-ui border border-ui-border bg-surface text-muted">
									<CalendarDays aria-hidden="true" size={13} />
								</span>
								<span className="flex-1">{option.label}</span>
								{isSelected && <Check aria-hidden="true" size={15} />}
							</button>
						);
					})}
				</div>
			)}
		</div>
	);
}

function DateRangeDialog({
	from,
	to,
	today,
	onClose,
	onApply,
}: {
	from: string;
	to: string;
	today: string;
	onClose: () => void;
	onApply: (from: string, to: string) => void;
}) {
	const [selected, setSelected] = useState<DateRange | undefined>({
		from: parseISO(from),
		to: parseISO(to),
	});
	return (
		<div className="fixed inset-0 z-50 grid place-items-end bg-black/30 p-3 backdrop-blur-sm sm:place-items-center">
			<button
				type="button"
				aria-label={m.close()}
				onClick={onClose}
				className="absolute inset-0"
			/>
			<section
				role="dialog"
				aria-modal="true"
				aria-label={m.select_date_range()}
				className="relative w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl"
			>
				<div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
					<div>
						<h2 className="font-black">{m.select_date_range()}</h2>
						<p className="mt-0.5 text-xs text-neutral-500">
							{m.select_date_range_hint()}
						</p>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="grid size-9 place-items-center rounded-xl bg-neutral-100 text-neutral-500"
						aria-label={m.close()}
					>
						<X size={17} />
					</button>
				</div>
				<div className="overflow-x-auto p-4">
					<DayPicker
						mode="range"
						selected={selected}
						onSelect={setSelected}
						disabled={[
							{ before: subDays(parseISO(today), 730) },
							{ after: parseISO(today) },
						]}
						startMonth={subDays(parseISO(today), 730)}
						endMonth={parseISO(today)}
						defaultMonth={selected?.from}
						captionLayout="dropdown"
						navLayout="around"
						reverseYears
						showOutsideDays
						classNames={{
							root: 'relative mx-auto w-fit',
							month_caption:
								'relative mb-4 flex h-9 items-center justify-center',
							caption_label: 'text-sm font-black',
							dropdowns: 'flex items-center justify-center gap-2',
							dropdown_root: 'relative',
							dropdown:
								'h-9 rounded-xl border border-neutral-200 bg-white px-2 text-xs font-black outline-none focus:border-brand',
							nav: 'absolute inset-x-0 top-0 z-10 flex justify-between',
							button_previous:
								'grid size-9 place-items-center rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50',
							button_next:
								'grid size-9 place-items-center rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50',
							month_grid: 'border-collapse',
							weekdays: 'text-neutral-400',
							weekday: 'size-10 text-center text-[11px] font-bold uppercase',
							week: 'mt-1',
							day: 'relative size-10 p-0 text-center text-sm',
							day_button:
								'grid size-10 place-items-center rounded-xl font-semibold transition hover:bg-brand/10',
							today: 'font-black text-brand',
							selected: 'rounded-xl bg-brand text-white',
							range_start: 'rounded-l-xl bg-brand text-white',
							range_middle: 'rounded-none bg-brand/10 text-brand-dark',
							range_end: 'rounded-r-xl bg-brand text-white',
							outside: 'text-neutral-300',
							disabled: 'cursor-not-allowed text-neutral-200 opacity-50',
						}}
					/>
				</div>
				<div className="flex items-center justify-between gap-3 border-t border-neutral-100 bg-neutral-50 px-5 py-4">
					<p className="text-xs font-bold text-neutral-500">
						{selected?.from
							? formatRangeLabel(
									isoDate(selected.from),
									isoDate(selected.to ?? selected.from),
								)
							: m.choose_dates()}
					</p>
					<button
						type="button"
						disabled={!selected?.from || !selected.to}
						onClick={() => {
							if (selected?.from && selected.to)
								onApply(isoDate(selected.from), isoDate(selected.to));
						}}
						className="h-10 rounded-xl bg-brand px-4 text-sm font-black text-white transition disabled:cursor-not-allowed disabled:opacity-40"
					>
						{m.apply_range()}
					</button>
				</div>
			</section>
		</div>
	);
}

function MetricCard({
	label,
	value,
	icon: Icon,
	change,
	inverse = false,
}: {
	label: string;
	value: string;
	icon: typeof CircleDollarSign;
	change: number | null;
	inverse?: boolean;
}) {
	const positive = (change ?? 0) >= 0;
	const favorable = inverse ? !positive : positive;
	return (
		<Card className="overflow-hidden p-5">
			<div className="flex items-start justify-between gap-4">
				<div className="min-w-0">
					<p className="text-sm font-bold text-neutral-500">{label}</p>
					<p className="mt-2 truncate text-2xl font-black tracking-tight">
						{value}
					</p>
				</div>
				<span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand">
					<Icon size={20} />
				</span>
			</div>
			<div className="mt-4 flex items-center gap-2 text-xs font-bold">
				{change === null ? (
					<span className="text-neutral-400">{m.no_previous_data()}</span>
				) : (
					<>
						<span
							className={`inline-flex items-center gap-1 rounded-full px-2 py-1 ${
								favorable
									? 'bg-emerald-50 text-emerald-700'
									: 'bg-red-50 text-red-700'
							}`}
						>
							{positive ? (
								<ArrowUpRight size={13} />
							) : (
								<ArrowDownRight size={13} />
							)}
							{Math.abs(change).toFixed(1)}%
						</span>
						<span className="text-neutral-400">{m.vs_previous_period()}</span>
					</>
				)}
			</div>
		</Card>
	);
}

function SalesTrend({ data }: { data: OverviewData }) {
	const hasEnoughData =
		data.trend.filter((point) => point.sales > 0).length >= 2;
	return (
		<Card>
			<CardHeader
				title={m.sales_trend()}
				description={m.sales_trend_description()}
				action={
					<span className="ui-badge bg-info-tint text-brand">
						{formatRangeLabel(data.range.from, data.range.to)}
					</span>
				}
			/>
			{hasEnoughData ? (
				<div
					className="ui-chart-large px-2 pb-4 pt-4"
					role="img"
					aria-label={m.sales_trend()}
				>
					<ResponsiveContainer width="100%" height="100%">
						<AreaChart
							data={data.trend}
							margin={{ top: 10, right: 18, left: 4, bottom: 0 }}
						>
							<defs>
								<linearGradient id="sales-fill" x1="0" y1="0" x2="0" y2="1">
									<stop
										offset="0%"
										stopColor={chartColors.success}
										stopOpacity={0.3}
									/>
									<stop
										offset="100%"
										stopColor={chartColors.success}
										stopOpacity={0.02}
									/>
								</linearGradient>
							</defs>
							<CartesianGrid
								stroke={chartColors.border}
								strokeDasharray="4 4"
								vertical={false}
							/>
							<XAxis
								dataKey="date"
								axisLine={false}
								tickLine={false}
								minTickGap={32}
								tick={{
									fill: chartColors.muted,
									fontSize: 12,
									fontWeight: 600,
								}}
								tickFormatter={shortDate}
							/>
							<YAxis
								axisLine={false}
								tickLine={false}
								width={54}
								tick={{
									fill: chartColors.muted,
									fontSize: 12,
									fontWeight: 600,
								}}
								tickFormatter={compactMoney}
							/>
							<Tooltip
								cursor={{
									stroke: chartColors.success,
									strokeDasharray: '4 4',
								}}
								content={<SalesTooltip currency={data.restaurant.currency} />}
							/>
							<Area
								type="monotone"
								dataKey="sales"
								stroke={chartColors.success}
								strokeWidth={3}
								fill="url(#sales-fill)"
								activeDot={{
									r: 5,
									strokeWidth: 3,
									fill: chartColors.surface,
								}}
							/>
						</AreaChart>
					</ResponsiveContainer>
				</div>
			) : (
				<ChartEmpty insufficient />
			)}
		</Card>
	);
}

function SalesTooltip({
	active,
	payload,
	label,
	currency,
}: {
	active?: boolean;
	payload?: ReadonlyArray<{ payload?: { sales: number; orders: number } }>;
	label?: string | number;
	currency: string;
}) {
	const point = payload?.[0]?.payload;
	if (!active || !point) return null;
	return (
		<div className="ui-card p-3 shadow-xl">
			<p className="text-xs font-bold text-muted">
				{typeof label === 'string' ? longDate(label) : label}
			</p>
			<p className="mt-1 text-base font-black">
				{money(point.sales, currency)}
			</p>
			<p className="mt-1 text-xs font-semibold text-muted">
				{m.orders_count({ count: point.orders })}
			</p>
		</div>
	);
}

const paymentColors = {
	cash: chartColors.primary,
	evc_plus: chartColors.info,
	edahab: chartColors.success,
	customer_credit: chartColors.accent,
} as const;
function paymentColor(method: string) {
	const colors: Record<string, string> = paymentColors;
	return colors[method] ?? chartColors.muted;
}

function PaymentMix({ data }: { data: OverviewData }) {
	const total = data.payments.reduce((sum, row) => sum + row.amount, 0);
	return (
		<Card>
			<CardHeader
				title={m.payment_mix()}
				description={m.payment_mix_description()}
			/>
			{data.payments.length >= 2 ? (
				<div className="p-4">
					<div className="relative mx-auto h-48 max-w-64">
						<ResponsiveContainer width="100%" height="100%">
							<PieChart>
								<Pie
									data={data.payments}
									dataKey="amount"
									nameKey="method"
									innerRadius={58}
									outerRadius={82}
									paddingAngle={3}
									stroke="none"
								>
									{data.payments.map((entry) => (
										<Cell
											key={entry.method}
											fill={paymentColor(entry.method)}
										/>
									))}
								</Pie>
							</PieChart>
						</ResponsiveContainer>
						<div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
							<div>
								<p className="text-xs font-bold uppercase tracking-wider text-muted">
									{m.collected()}
								</p>
								<p className="mt-1 text-lg font-black">
									{money(total, data.restaurant.currency)}
								</p>
							</div>
						</div>
					</div>
					<div className="mt-2 space-y-3">
						{data.payments.map((row) => (
							<div key={row.method} className="flex items-center gap-3">
								<span
									className="size-2 rounded-full"
									style={{ backgroundColor: paymentColor(row.method) }}
								/>
								<p className="flex-1 text-sm font-bold">
									{paymentMethodLabel(row.method)}
								</p>
								<div className="text-right">
									<p className="text-sm font-black">
										{money(row.amount, data.restaurant.currency)}
									</p>
									<p className="text-xs font-semibold text-muted">
										{total ? Math.round((row.amount / total) * 100) : 0}%
									</p>
								</div>
							</div>
						))}
					</div>
				</div>
			) : (
				<ChartEmpty insufficient />
			)}
		</Card>
	);
}

function TopItems({ data }: { data: OverviewData }) {
	const chartData = data.topItems.map((row) => ({
		...row,
		name: localizedText(row.name, getLocale() === 'so' ? 'so' : 'en'),
	}));
	return (
		<Card>
			<CardHeader
				title={m.top_selling_items()}
				description={m.top_selling_items_description()}
			/>
			{chartData.length >= 2 ? (
				<div
					className="ui-chart-medium p-4"
					role="img"
					aria-label={m.top_selling_items()}
				>
					<ResponsiveContainer width="100%" height="100%">
						<BarChart
							data={chartData}
							layout="vertical"
							margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
						>
							<CartesianGrid
								horizontal={false}
								stroke={chartColors.border}
								strokeDasharray="4 4"
							/>
							<XAxis
								type="number"
								axisLine={false}
								tickLine={false}
								tick={{ fill: chartColors.muted, fontSize: 12 }}
								allowDecimals={false}
							/>
							<YAxis
								type="category"
								dataKey="name"
								axisLine={false}
								tickLine={false}
								width={108}
								tick={{
									fill: chartColors.text,
									fontSize: 12,
									fontWeight: 700,
								}}
							/>
							<Tooltip
								cursor={{ fill: chartColors.surfaceMuted }}
								formatter={(value) => [
									number(Number(value ?? 0)),
									m.units_sold(),
								]}
							/>
							<Bar
								dataKey="quantity"
								fill={chartColors.success}
								radius={[0, 6, 6, 0]}
							/>
						</BarChart>
					</ResponsiveContainer>
				</div>
			) : (
				<ChartEmpty insufficient />
			)}
		</Card>
	);
}

function OrderTypeBreakdown({ data }: { data: OverviewData }) {
	const total = data.orderTypes.reduce((sum, row) => sum + row.orders, 0);
	const colors = {
		dine_in: 'bg-brand',
		takeaway: 'bg-accent',
		delivery: 'bg-info',
	} as const;
	return (
		<Card>
			<CardHeader
				title={m.sales_by_order_type()}
				description={m.sales_by_order_type_description()}
			/>
			{data.orderTypes.length >= 2 ? (
				<div className="p-4">
					<div className="flex h-3 overflow-hidden rounded-ui bg-surface-muted">
						{data.orderTypes.map((row) => (
							<div
								key={row.type}
								className={colors[row.type]}
								style={{ width: `${total ? (row.orders / total) * 100 : 0}%` }}
							/>
						))}
					</div>
					<div className="mt-6 divide-y divide-neutral-100">
						{data.orderTypes.map((row) => (
							<div
								key={row.type}
								className="grid grid-cols-[1fr_auto_auto] items-center gap-5 py-4"
							>
								<div className="flex items-center gap-3">
									<span
										className={`size-2.5 rounded-full ${colors[row.type]}`}
									/>
									<p className="text-sm font-bold">
										{orderTypeLabel(row.type)}
									</p>
								</div>
								<p className="text-sm font-black">{number(row.orders)}</p>
								<div className="min-w-24 text-right">
									<p className="text-sm font-black">
										{money(row.sales, data.restaurant.currency)}
									</p>
									<p className="text-[11px] font-semibold text-neutral-400">
										{total ? Math.round((row.orders / total) * 100) : 0}%
									</p>
								</div>
							</div>
						))}
					</div>
				</div>
			) : (
				<ChartEmpty insufficient />
			)}
		</Card>
	);
}

function ChartEmpty({ insufficient = false }: { insufficient?: boolean }) {
	return (
		<div className="grid min-h-64 place-items-center p-6 text-center">
			<div>
				<span className="mx-auto grid size-11 place-items-center rounded-2xl bg-neutral-100 text-neutral-400">
					<TrendingUp size={19} />
				</span>
				<p className="mt-3 text-sm font-black">
					{insufficient ? m.not_enough_data() : m.no_sales_data()}
				</p>
				<p className="mt-1 text-xs text-neutral-400">
					{insufficient
						? m.not_enough_data_description()
						: m.no_sales_data_description()}
				</p>
			</div>
		</div>
	);
}

function money(amount: number, currency: string) {
	return new Intl.NumberFormat(getLocale(), {
		style: 'currency',
		currency,
		minimumFractionDigits: 2,
	}).format(amount / 100);
}

function number(value: number) {
	return new Intl.NumberFormat(getLocale()).format(value);
}

function percentageChange(current: number, previous: number) {
	if (!previous) return current ? null : 0;
	return ((current - previous) / previous) * 100;
}

function compactMoney(value: number) {
	return new Intl.NumberFormat(getLocale(), {
		notation: 'compact',
		maximumFractionDigits: 1,
	}).format(value / 100);
}

function shortDate(value: string) {
	return new Intl.DateTimeFormat(getLocale(), {
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC',
	}).format(parseISO(value));
}

function longDate(value: string) {
	return new Intl.DateTimeFormat(getLocale(), {
		month: 'short',
		day: 'numeric',
		year: 'numeric',
		timeZone: 'UTC',
	}).format(parseISO(value));
}

function formatRangeLabel(from: string, to: string) {
	return from === to ? longDate(from) : `${longDate(from)} – ${longDate(to)}`;
}

function paymentMethodLabel(
	method: OverviewData['payments'][number]['method'],
) {
	if (method === 'cash') return m.cash();
	if (method === 'evc_plus') return 'EVC Plus';
	if (method === 'customer_credit') return m.customer_credit_title();
	return 'eDahab';
}

function orderTypeLabel(type: OverviewData['orderTypes'][number]['type']) {
	if (type === 'dine_in') return m.dine_in();
	if (type === 'takeaway') return m.takeaway();
	return m.delivery();
}
