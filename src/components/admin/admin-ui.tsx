import { AlertCircle, CheckCircle2, Loader2, Search, X } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { useEffect, useRef, useState } from 'react';
import { ChoiceMenu } from '#/components/admin/choice-menu';
import { m } from '#/paraglide/messages';

type IntersectionObserverRootMargin = `${number}px` | `${number}%`;
const paginationPreloadMargin =
	'240px' satisfies IntersectionObserverRootMargin;

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'default' | 'small';

export function buttonClassName({
	variant = 'secondary',
	size = 'default',
	className = '',
}: {
	variant?: ButtonVariant;
	size?: ButtonSize;
	className?: string;
} = {}) {
	return `ui-button ui-button--${variant} ${
		size === 'small' ? 'ui-button--small' : ''
	} ${className}`.trim();
}

export function Button({
	variant = 'secondary',
	size = 'default',
	className = '',
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: ButtonVariant;
	size?: ButtonSize;
}) {
	return (
		<button
			className={buttonClassName({ variant, size, className })}
			{...props}
		/>
	);
}

export function Switch({
	checked,
	disabled,
	onCheckedChange,
	label,
}: {
	checked: boolean;
	disabled?: boolean;
	onCheckedChange: (checked: boolean) => void;
	label: string;
}) {
	return (
		<button
			type="button"
			role="switch"
			aria-label={label}
			aria-checked={checked}
			disabled={disabled}
			onClick={() => onCheckedChange(!checked)}
			className={`relative h-7 w-12 shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-50 ${
				checked
					? 'border-brand bg-brand'
					: 'border-ui-border-strong bg-surface-muted'
			}`}
		>
			<span
				className={`absolute left-0 top-1 size-5 rounded-full bg-white shadow-sm transition-transform ${
					checked ? 'translate-x-6' : 'translate-x-1'
				}`}
			/>
		</button>
	);
}

export function PageHeader({
	eyebrow,
	title,
	description,
	action,
}: {
	eyebrow: string;
	title: string;
	description: string;
	action?: React.ReactNode;
}) {
	return (
		<div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
			<div>
				<p className="text-xs font-bold uppercase tracking-wider text-brand">
					{eyebrow}
				</p>
				<h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground md:text-3xl">
					{title}
				</h1>
				<p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
					{description}
				</p>
			</div>
			{action}
		</div>
	);
}

export function Card({
	children,
	className = '',
}: {
	children: React.ReactNode;
	className?: string;
}) {
	return <section className={`ui-card ${className}`}>{children}</section>;
}

export function CardHeader({
	title,
	description,
	action,
}: {
	title: string;
	description?: string;
	action?: React.ReactNode;
}) {
	return (
		<div className="flex items-start justify-between gap-4 border-b border-ui-border px-4 py-4">
			<div className="min-w-0">
				<h2 className="font-bold text-foreground">{title}</h2>
				{description && (
					<p className="mt-1 text-sm leading-5 text-muted">{description}</p>
				)}
			</div>
			{action}
		</div>
	);
}

export function Feedback({
	kind,
	message,
}: {
	kind: 'success' | 'error';
	message: string;
}) {
	return (
		<output
			className={`mb-4 flex items-start gap-2 whitespace-pre-line rounded-ui border p-3 text-sm font-semibold ${
				kind === 'success'
					? 'border-success/50 bg-success-tint text-foreground'
					: 'border-accent/50 bg-danger-tint text-foreground'
			}`}
		>
			{kind === 'success' ? (
				<CheckCircle2 className="mt-0.5 shrink-0 text-success" size={17} />
			) : (
				<AlertCircle className="mt-0.5 shrink-0 text-accent" size={17} />
			)}
			{message}
		</output>
	);
}

export function FormError({ message }: { message?: string | null }) {
	if (!message) return null;
	return (
		<div
			role="alert"
			className="mx-4 mt-4 flex items-start gap-2 rounded-ui border border-accent/40 bg-danger-tint p-3 text-sm font-semibold text-accent"
		>
			<AlertCircle className="mt-0.5 shrink-0" size={17} />
			{message}
		</div>
	);
}

export function PageLoading() {
	return (
		<div className="grid min-h-64 place-items-center">
			<div className="text-center text-sm font-medium text-muted">
				<Loader2 className="mx-auto mb-3 animate-spin text-brand" size={26} />
				{m.loading_workspace()}
			</div>
		</div>
	);
}

export function EmptyState({
	icon,
	title,
	description,
	action,
}: {
	icon: React.ReactNode;
	title: string;
	description: string;
	action?: React.ReactNode;
}) {
	return (
		<div className="px-6 py-16 text-center">
			<div className="mx-auto grid size-12 place-items-center rounded-ui bg-info-tint text-brand">
				{icon}
			</div>
			<h3 className="mt-4 font-bold text-foreground">{title}</h3>
			<p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted">
				{description}
			</p>
			{action && <div className="mt-5">{action}</div>}
		</div>
	);
}

export type ListFilter = {
	label: string;
	value: string;
	onChange: (value: string) => void;
	options: Array<{ value: string; label: string }>;
};

export function useDebouncedValue<T>(value: T, delay = 250) {
	const [debounced, setDebounced] = useState(value);
	useEffect(() => {
		const timeout = window.setTimeout(() => setDebounced(value), delay);
		return () => window.clearTimeout(timeout);
	}, [delay, value]);
	return debounced;
}

export function ListToolbar({
	search,
	onSearchChange,
	placeholder,
	filters = [],
	onReset,
	pending = false,
}: {
	search: string;
	onSearchChange: (value: string) => void;
	placeholder: string;
	filters?: ListFilter[];
	onReset?: () => void;
	pending?: boolean;
}) {
	const hasFilters = Boolean(
		search || filters.some((filter) => filter.value !== 'all'),
	);
	return (
		<div className="ui-list-toolbar flex flex-col gap-2 p-4 sm:flex-row sm:flex-wrap sm:items-center">
			<label className="relative min-w-0 flex-1 sm:min-w-64">
				<span className="sr-only">{m.search()}</span>
				<Search
					size={16}
					className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
				/>
				<input
					type="search"
					value={search}
					onChange={(event) => onSearchChange(event.target.value)}
					placeholder={placeholder}
					className="ui-control pl-10 pr-10"
				/>
				{pending && (
					<output
						aria-label={m.updating_results()}
						className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
					>
						<Loader2 size={15} className="animate-spin text-brand" />
						<span className="sr-only">{m.updating_results()}</span>
					</output>
				)}
			</label>
			{filters.map((filter) => (
				<div key={filter.label} className="min-w-36">
					<ChoiceMenu
						label={filter.label}
						value={filter.value}
						options={filter.options}
						onChange={filter.onChange}
						align="left"
						fullWidth
					/>
				</div>
			))}
			{onReset && (
				<Button
					type="button"
					onClick={onReset}
					disabled={!hasFilters}
					aria-hidden={!hasFilters}
					tabIndex={hasFilters ? 0 : -1}
					className={`shrink-0 ${hasFilters ? '' : 'invisible'}`}
				>
					<X size={14} /> {m.clear_filters()}
				</Button>
			)}
		</div>
	);
}

export function InfiniteListFooter({
	hasNextPage,
	isFetchingNextPage,
	fetchNextPage,
	shown,
	total,
}: {
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	fetchNextPage: () => Promise<unknown>;
	shown: number;
	total: number;
}) {
	const sentinel = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const target = sentinel.current;
		if (!target || !hasNextPage || isFetchingNextPage) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries[0]?.isIntersecting) void fetchNextPage();
			},
			{ rootMargin: paginationPreloadMargin },
		);
		observer.observe(target);
		return () => observer.disconnect();
	}, [fetchNextPage, hasNextPage, isFetchingNextPage]);

	if (!total) return null;
	return (
		<div
			ref={sentinel}
			className="flex flex-col items-center gap-2 border-t border-ui-border px-4 py-4"
		>
			<p className="text-xs font-medium text-muted">
				{m.showing_results({ shown, total })}
			</p>
			{hasNextPage && (
				<Button
					type="button"
					onClick={() => void fetchNextPage()}
					disabled={isFetchingNextPage}
					size="small"
				>
					{isFetchingNextPage && <Loader2 size={14} className="animate-spin" />}
					{isFetchingNextPage ? m.loading_more() : m.load_more()}
				</Button>
			)}
		</div>
	);
}

export function StatusBadge({
	children,
	tone = 'neutral',
}: {
	children: React.ReactNode;
	tone?: 'neutral' | 'accent' | 'success' | 'info';
}) {
	const tones = {
		neutral: 'bg-surface-muted text-muted',
		accent: 'bg-danger-tint text-accent',
		success: 'bg-success-tint text-success',
		info: 'bg-info-tint text-brand',
	};
	return <span className={`ui-badge ${tones[tone]}`}>{children}</span>;
}

export type DataTableColumn<Row> = {
	key: string;
	header: React.ReactNode;
	render: (row: Row) => React.ReactNode;
	align?: 'left' | 'right';
	className?: string;
};

export function DataTable<Row>({
	ariaLabel,
	rows,
	columns,
	rowKey,
	tableClassName = '',
	loading = false,
	error,
	emptyTitle = m.no_filtered_results(),
}: {
	ariaLabel: string;
	rows: readonly Row[];
	columns: readonly DataTableColumn<Row>[];
	rowKey: (row: Row) => string;
	tableClassName?: string;
	loading?: boolean;
	error?: string | null;
	emptyTitle?: string;
}) {
	const state = error
		? { icon: <AlertCircle size={20} />, message: error }
		: loading
			? {
					icon: <Loader2 size={20} className="animate-spin" />,
					message: m.please_wait(),
				}
			: rows.length === 0
				? { icon: <Search size={20} />, message: emptyTitle }
				: null;

	return (
		<div className="ui-table-viewport">
			<table className={`ui-table ${tableClassName}`} aria-label={ariaLabel}>
				<thead>
					<tr>
						{columns.map((column) => (
							<th
								key={column.key}
								className={`${column.align === 'right' ? 'text-right' : ''} ${
									column.className ?? ''
								}`}
							>
								{column.header}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{state ? (
						<tr>
							<td className="ui-table-state" colSpan={columns.length}>
								<span className="inline-flex items-center gap-2">
									{state.icon}
									{state.message}
								</span>
							</td>
						</tr>
					) : (
						rows.map((row) => (
							<tr key={rowKey(row)}>
								{columns.map((column) => (
									<td
										key={column.key}
										className={`${column.align === 'right' ? 'text-right' : ''} ${
											column.className ?? ''
										}`}
									>
										{column.render(row)}
									</td>
								))}
							</tr>
						))
					)}
				</tbody>
			</table>
		</div>
	);
}
