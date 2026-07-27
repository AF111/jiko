import { useQuery } from '@tanstack/react-query';
import { createFileRoute, getRouteApi, Link } from '@tanstack/react-router';
import {
	ArrowLeft,
	Banknote,
	Clock3,
	CreditCard,
	History,
	ReceiptText,
	ShoppingBag,
	UserRound,
} from 'lucide-react';
import {
	buttonClassName,
	Card,
	CardHeader,
	DataTable,
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/pos-sessions/$sessionId')({
	component: PosSessionDetailPage,
});

const money = (amount: number) => `$${(amount / 100).toFixed(2)}`;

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

function PosSessionDetailPage() {
	const { sessionId } = Route.useParams();
	const dashboard = getRouteApi('/dashboard').useLoaderData();
	const query = useQuery(
		orpc.pos.getPosSession.queryOptions({
			input: {
				id: sessionId,
				branchId: dashboard.activeBranch?.id,
			},
		}),
	);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<History />}
				title={m.unable_load_pos_session()}
				description={query.error.message}
			/>
		);
	const data = query.data;
	const { session } = data;
	const openedAt = new Date(session.openedAt);
	const closedAt = session.closedAt ? new Date(session.closedAt) : null;
	return (
		<>
			<PageHeader
				eyebrow={m.pos_sessions()}
				title={`${data.openedBy?.name ?? m.cashier()} · ${data.branch?.name ?? m.branch()}`}
				description={session.id}
				action={
					<Link to="/dashboard/pos-sessions" className={buttonClassName()}>
						<ArrowLeft size={16} /> {m.all_sessions()}
					</Link>
				}
			/>
			<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
				<MetricCard
					icon={<Clock3 size={18} />}
					label={m.duration()}
					value={durationLabel(openedAt, closedAt)}
					hint={
						session.status === 'open'
							? m.currently_open()
							: `${openedAt.toLocaleString()} – ${closedAt?.toLocaleString()}`
					}
				/>
				<MetricCard
					icon={<ShoppingBag size={18} />}
					label={m.orders()}
					value={String(data.orderCount)}
					hint={m.orders_created_in_session()}
				/>
				<MetricCard
					icon={<Banknote size={18} />}
					label={m.session_sales()}
					value={money(data.orderTotal)}
					hint={m.order_value_in_session()}
				/>
				<MetricCard
					icon={<ReceiptText size={18} />}
					label={m.payments()}
					value={String(data.paymentCount)}
					hint={
						session.cashCountingEnabled
							? m.cash_counting_enabled()
							: m.counting_disabled()
					}
				/>
			</div>

			<div className="mt-6 grid gap-6 lg:grid-cols-3">
				<Card className="lg:col-span-2">
					<CardHeader
						title={m.payment_reconciliation()}
						description={m.payment_reconciliation_hint()}
					/>
					<DataTable
						ariaLabel={m.payment_reconciliation()}
						rows={data.methods}
						rowKey={(method) => method.reconciliationKey}
						columns={[
							{
								key: 'method',
								header: m.payment_method(),
								render: (method) => (
									<span className="inline-flex items-center gap-2 font-bold">
										{method.method === 'cash' ? (
											<Banknote size={16} className="text-brand" />
										) : (
											<CreditCard size={16} className="text-brand" />
										)}
										{method.method === 'cash' ? m.cash() : method.label}
									</span>
								),
							},
							{
								key: 'incoming',
								header: m.money_in(),
								align: 'right',
								className: 'font-mono',
								render: (method) => money(method.incoming),
							},
							{
								key: 'outgoing',
								header: m.money_out(),
								align: 'right',
								className: 'font-mono',
								render: (method) => money(method.outgoing),
							},
							{
								key: 'expected',
								header: m.expected(),
								align: 'right',
								className: 'font-mono font-bold',
								render: (method) => money(method.expected),
							},
							{
								key: 'actual',
								header: m.counted(),
								align: 'right',
								className: 'font-mono',
								render: (method) =>
									method.actual === null ? '—' : money(method.actual),
							},
							{
								key: 'variance',
								header: m.difference(),
								align: 'right',
								className: 'font-mono font-bold',
								render: (method) => (
									<span
										className={
											method.variance === null
												? 'text-muted'
												: method.variance === 0
													? 'text-success'
													: 'text-accent'
										}
									>
										{method.variance === null
											? '—'
											: `${method.variance > 0 ? '+' : ''}${money(method.variance)}`}
									</span>
								),
							},
						]}
					/>
				</Card>
				<div className="space-y-4">
					<Card className="p-4">
						<h2 className="flex items-center gap-2 font-black">
							<UserRound size={17} /> {m.session_people()}
						</h2>
						<DetailRow
							label={m.opened_by()}
							value={data.openedBy?.name ?? '—'}
							hint={data.openedBy?.email}
						/>
						<DetailRow
							label={m.closed_by()}
							value={data.closedBy?.name ?? '—'}
							hint={data.closedBy?.email}
						/>
					</Card>
					<Card className="p-4">
						<h2 className="font-black">{m.balance_summary()}</h2>
						<DetailRow
							label={m.opening_cash_float()}
							value={
								session.cashCountingEnabled
									? money(session.openingFloat)
									: m.counting_disabled()
							}
						/>
						<DetailRow
							label={m.expected()}
							value={money(
								session.expectedTotal ??
									data.methods.reduce(
										(total, method) => total + method.expected,
										0,
									),
							)}
						/>
						<DetailRow
							label={m.counted()}
							value={
								session.actualTotal === null ? '—' : money(session.actualTotal)
							}
						/>
						<DetailRow
							label={m.difference()}
							value={
								session.totalVariance === null
									? '—'
									: `${session.totalVariance > 0 ? '+' : ''}${money(session.totalVariance)}`
							}
						/>
					</Card>
				</div>
			</div>
		</>
	);
}

function MetricCard({
	icon,
	label,
	value,
	hint,
}: {
	icon: React.ReactNode;
	label: string;
	value: string;
	hint: string;
}) {
	return (
		<Card className="p-5">
			<div className="flex items-center gap-2 text-neutral-400">
				{icon}
				<p className="text-xs font-black uppercase tracking-wider">{label}</p>
			</div>
			<p className="mt-3 text-2xl font-black">{value}</p>
			<p className="mt-1 text-xs text-neutral-400">{hint}</p>
		</Card>
	);
}

function DetailRow({
	label,
	value,
	hint,
}: {
	label: string;
	value: string;
	hint?: string;
}) {
	return (
		<div className="mt-4 border-t pt-4">
			<p className="text-xs font-bold text-neutral-400">{label}</p>
			<p className="mt-1 font-mono text-sm font-black">{value}</p>
			{hint && <p className="mt-1 text-xs text-neutral-400">{hint}</p>}
		</div>
	);
}
