import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, getRouteApi, Link } from '@tanstack/react-router';
import {
	ArrowLeft,
	ChefHat,
	CheckCircle2,
	Clock3,
	Hash,
	MapPin,
	Printer,
	ReceiptText,
	RotateCcw,
	Search,
	ShieldCheck,
	UserRound,
	Utensils,
	XCircle,
} from 'lucide-react';
import { useState } from 'react';
import {
	Card,
	EmptyState,
	Feedback,
	PageLoading,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { RefundItemSelector } from '#/components/orders/refund-item-selector';
import {
	RefundReceiptDialog,
	type RefundReceiptData,
} from '#/components/orders/refund-receipt';
import {
	itemRefundAllocation,
	isOrderLocked,
	orderDisplayName,
	orderQueueReference,
	orderReference,
} from '#/lib/business-rules';
import { errorMessage } from '#/lib/errors';
import { notifyError } from '#/lib/feedback';
import { type LocalizedText, localizedText } from '#/lib/localized-text';
import { paymentStatusLabel } from '#/lib/order-status-labels';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

export const Route = createFileRoute('/dashboard/orders/$orderId')({
	component: OrderDetailPage,
});

const contentText = (value: LocalizedText) =>
	localizedText(value, getLocale() === 'so' ? 'so' : 'en');
type AdminOrder = Awaited<
	ReturnType<typeof import('#/orpc/client').client.pos.getAdminOrder>
>['detail'];

function OrderDetailPage() {
	const { orderId } = Route.useParams();
	const dashboard = getRouteApi('/dashboard').useLoaderData();
	const client = useQueryClient();
	const query = useQuery(
		orpc.pos.getAdminOrder.queryOptions({
			input: {
				id: orderId,
				branchId: dashboard.activeBranch?.id,
			},
		}),
	);
	const update = useMutation(orpc.pos.updateOrderStatus.mutationOptions());
	const cancel = useMutation(orpc.pos.cancelOrder.mutationOptions());
	const refund = useMutation(orpc.pos.refundOrder.mutationOptions());
	const confirmPayment = useMutation(
		orpc.pos.confirmPendingPayment.mutationOptions(),
	);
	const [action, setAction] = useState<'cancel' | 'refund' | null>(null);
	const [verifyPaymentOpen, setVerifyPaymentOpen] = useState(false);
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const [refundReceipt, setRefundReceipt] = useState<RefundReceiptData | null>(
		null,
	);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<ReceiptText />}
				title={m.unable_load_orders()}
				description={query.error.message}
			/>
		);
	const { detail: order } = query.data;
	const financials = query.data.financials;
	const locked = isOrderLocked(order.status, order.paymentStatus);
	const immutable = locked;
	const reference = orderReference(order.orderRef, order.id);
	const refundableAmount = order.total - order.refundedAmount;
	const hasReturnableItems = order.lines.some(
		(line) => line.refundedQuantity < line.quantity,
	);
	const cancellable =
		(order.paymentStatus === 'unpaid' ||
			order.paymentStatus === 'awaiting_payment') &&
		(order.status === 'held' || order.status === 'open');
	const refundable =
		(order.paymentStatus === 'paid' ||
			order.paymentStatus === 'partially_refunded' ||
			order.paymentStatus === 'refunded') &&
		hasReturnableItems;
	const nextWorkflowAction =
		order.kitchenStatus === null
			? ('send_to_kitchen' as const)
			: order.kitchenStatus === 'to_cook'
				? ('start_cooking' as const)
				: order.kitchenStatus === 'cooking'
					? ('finish_cooking' as const)
					: order.status === 'completed' &&
							['paid', 'partially_refunded', 'refunded'].includes(
								order.paymentStatus,
							)
						? ('mark_served' as const)
						: null;
	const canRecallToCooking = !immutable && order.kitchenStatus === 'done';
	const canReturnToQueue = !immutable && order.kitchenStatus === 'cooking';
	const refresh = async () => {
		await Promise.all([
			client.invalidateQueries({ queryKey: orpc.pos.getAdminOrder.key() }),
			client.invalidateQueries({ queryKey: orpc.pos.listOrders.key() }),
		]);
	};
	const showRefundReceipt = (
		refreshedOrder: typeof order,
		refundId: string,
	) => {
		const refundEvent = refreshedOrder.refunds.find(
			(entry) => entry.id === refundId,
		);
		if (!refundEvent) return;
		setRefundReceipt({
			restaurantName: query.data.business.name,
			branchName: query.data.branchName,
			orderReference: orderReference(
				refreshedOrder.orderRef,
				refreshedOrder.id,
			),
			orderNumber: refreshedOrder.orderNumber,
			orderAlias: refreshedOrder.alias,
			refund: {
				id: refundEvent.id,
				amount: refundEvent.amount,
				destination: refundEvent.destination,
				createdAt: refundEvent.createdAt,
				cashierName: refundEvent.cashier?.name ?? '',
			},
			lines: refundEvent.lines.map((refundLine) => ({
				id: refundLine.id,
				name: contentText(
					refreshedOrder.lines.find(
						(line) => line.id === refundLine.orderLineId,
					)?.itemName ?? { en: m.order_refund() },
				),
				quantity: refundLine.quantity,
				amount: refundLine.amount,
			})),
		});
	};
	const applyStatus = async (
		action:
			| 'send_to_kitchen'
			| 'start_cooking'
			| 'return_to_queue'
			| 'finish_cooking'
			| 'recall_to_cooking'
			| 'mark_served',
	) => {
		setFeedback(null);
		try {
			await update.mutateAsync({
				id: order.id,
				branchId: dashboard.activeBranch?.id,
				action,
			});
			await refresh();
			setFeedback({ kind: 'success', message: m.order_status_updated() });
		} catch (cause) {
			const message = errorMessage(cause, m.order_status_update_failed());
			setFeedback({
				kind: 'error',
				message,
			});
			notifyError(message, m.order_status_update_failed());
		}
	};
	return (
		<>
			<div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
				<Link
					to="/dashboard/orders"
					className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-bold text-neutral-600 shadow-sm"
				>
					<ArrowLeft size={16} /> {m.back_to_orders()}
				</Link>
				<button
					type="button"
					onClick={() => window.print()}
					className="inline-flex h-10 items-center gap-2 rounded-xl bg-secondary px-4 text-sm font-bold text-white"
				>
					<Printer size={16} /> {m.print_receipt()}
				</button>
			</div>
			{feedback && <Feedback {...feedback} />}
			<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
				<div className="space-y-5 print:hidden">
					<Card>
						<div className="flex flex-wrap items-start justify-between gap-4 p-5">
							<div>
								<p className="text-xs font-black uppercase tracking-wider text-brand">
									{query.data.branchName}
								</p>
								<h1 className="mt-1 font-mono text-3xl font-black tracking-tight">
									{reference}
								</h1>
								<p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-neutral-400">
									<span className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1 font-bold text-neutral-600">
										<Hash size={13} />
										{m.queue_number()}{' '}
										{orderDisplayName(order.orderNumber, order.alias)}
									</span>
									<span>
										{new Date(order.createdAt).toLocaleString()} ·{' '}
										{order.cashier?.name}
									</span>
								</p>
							</div>
							<div className="flex flex-wrap gap-2 text-xs font-bold capitalize">
								<span className="rounded-full bg-neutral-100 px-3 py-1.5">
									{order.type.replace('_', ' ')}
								</span>
								<span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-800">
									{order.status === 'served'
										? m.served()
										: (order.kitchenStatus?.replace('_', ' ') ?? order.status)}
								</span>
								<span
									className={`rounded-full px-3 py-1.5 ${
										order.paymentStatus === 'paid'
											? 'bg-green-50 text-green-700'
											: order.paymentStatus === 'partially_refunded'
												? 'bg-amber-50 text-amber-700'
												: order.paymentStatus === 'refunded'
													? 'bg-neutral-100 text-neutral-600'
													: 'bg-red-50 text-red-700'
									}`}
								>
									{paymentStatusLabel(order.paymentStatus)}
								</span>
							</div>
						</div>
						<div className="grid gap-3 border-t bg-neutral-50/60 p-4 sm:grid-cols-2">
							{order.lines.map((line) => (
								<div
									key={line.id}
									className="flex min-h-28 gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm"
								>
									<span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-sm font-black text-white">
										{line.quantity}×
									</span>
									<div className="flex min-w-0 flex-1 flex-col">
										{line.itemSlug ? (
											<Link
												from={Route.fullPath}
												to="/dashboard/items/$itemSlug"
												params={{ itemSlug: line.itemSlug }}
												className="font-black text-foreground underline-offset-4 hover:text-brand hover:underline"
											>
												{contentText(line.itemName)}
											</Link>
										) : (
											<p className="font-black">{contentText(line.itemName)}</p>
										)}
										{line.modifiers.length > 0 && (
											<div className="mt-2 flex flex-wrap gap-1">
												{line.modifiers.map((modifier) => (
													<span
														key={modifier.id}
														className="rounded-full bg-orange-50 px-2 py-1 text-[10px] font-bold text-orange-800"
													>
														{contentText(modifier.variantName)}
													</span>
												))}
											</div>
										)}
										{line.notes && (
											<p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs italic text-amber-900">
												{line.notes}
											</p>
										)}
										{line.refundedQuantity > 0 && (
											<p className="mt-2 text-xs font-bold text-violet-700">
												{m.already_refunded({
													quantity: line.refundedQuantity,
												})}
											</p>
										)}
										<p className="mt-auto pt-2 text-xs text-neutral-400">
											${(line.unitPrice / 100).toFixed(2)} × {line.quantity}
										</p>
										<p className="mt-1 text-[11px] font-semibold text-neutral-500">
											{m.unit_cost()}: ${(line.unitCost / 100).toFixed(2)} ·{' '}
											{m.line_cost()}: $
											{((line.unitCost * line.quantity) / 100).toFixed(2)}
										</p>
									</div>
									<span className="font-mono text-base font-black">
										${(line.lineTotal / 100).toFixed(2)}
									</span>
								</div>
							))}
						</div>
						<div className="border-t border-neutral-200 bg-white p-4">
							<div className="flex flex-wrap items-end justify-between gap-2">
								<div>
									<h2 className="text-sm font-black">{m.order_financials()}</h2>
									<p className="mt-0.5 text-xs text-neutral-500">
										{m.order_financials_hint()}
									</p>
								</div>
							</div>
							<dl className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
								<FinancialMetric
									label={m.net_revenue()}
									value={`$${(financials.netRevenue / 100).toFixed(2)}`}
								/>
								<FinancialMetric
									label={m.total_cost()}
									value={`$${(financials.costOfGoodsSold / 100).toFixed(2)}`}
									detail={
										financials.returnedCostOfGoodsSold > 0
											? `${m.returned()}: $${(
													financials.returnedCostOfGoodsSold / 100
												).toFixed(2)}`
											: undefined
									}
								/>
								<FinancialMetric
									label={m.gross_profit()}
									value={`$${(financials.grossProfit / 100).toFixed(2)}`}
									tone={financials.grossProfit < 0 ? 'negative' : 'positive'}
								/>
								<FinancialMetric
									label={m.profit_margin()}
									value={
										financials.grossMarginPercentage === null
											? '—'
											: `${financials.grossMarginPercentage.toFixed(2)}%`
									}
									tone={financials.grossProfit < 0 ? 'negative' : 'positive'}
								/>
							</dl>
						</div>
					</Card>
					<div className="grid gap-5 md:grid-cols-2">
						<Card>
							<div className="p-5">
								<p className="flex items-center gap-2 text-sm font-black">
									<UserRound size={16} /> {m.customer()}
								</p>
								<p className="mt-3 font-bold">
									{order.customer?.name ?? m.walk_in()}
								</p>
								<p className="mt-1 text-sm text-neutral-400">
									{[
										order.customer?.phone || order.customerPhone,
										order.customer?.email,
									]
										.filter(Boolean)
										.join(' · ')}
								</p>
								{order.deliveryAddress && (
									<p className="mt-3 flex items-start gap-2 rounded-ui bg-info-tint p-3 text-sm font-semibold">
										<MapPin size={15} className="mt-0.5 shrink-0 text-brand" />
										{order.deliveryAddress}
									</p>
								)}
								{order.customer && (
									<div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
										<span className="rounded-lg bg-violet-50 px-2 py-1 text-violet-700">
											{m.customer_credit()}: $
											{(order.customer.creditBalance / 100).toFixed(2)}
										</span>
										<span className="rounded-lg bg-amber-50 px-2 py-1 text-amber-700">
											{order.customer.loyaltyPoints} {m.loyalty_points()}
										</span>
									</div>
								)}
							</div>
						</Card>
						<Card>
							<div className="p-5">
								<p className="flex items-center gap-2 text-sm font-black">
									<Utensils size={16} /> {m.order_notes()}
								</p>
								<p className="mt-3 text-sm">
									{order.notes || m.no_order_notes()}
								</p>
								{order.kitchenNotes && (
									<p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">
										{order.kitchenNotes}
									</p>
								)}
								{order.table && (
									<p className="mt-3 text-xs font-bold">
										{order.floor?.name ? `${order.floor.name} · ` : ''}
										{order.table.name}
									</p>
								)}
							</div>
						</Card>
					</div>
					{order.refunds.length > 0 && (
						<Card>
							<div className="p-5">
								<h2 className="font-black">{m.refund_history()}</h2>
								<div className="mt-3 space-y-2">
									{order.refunds.map((refundEvent) => (
										<div
											key={refundEvent.id}
											className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50 p-3"
										>
											<div>
												<p className="font-mono font-black text-violet-900">
													{refundEvent.amount === 0
														? m.record_only_refund()
														: `-$${(refundEvent.amount / 100).toFixed(2)}`}
												</p>
												<p className="mt-1 text-xs text-violet-700">
													{new Date(refundEvent.createdAt).toLocaleString()} ·{' '}
													{refundEvent.lines.length}{' '}
													{m.line_items().toLowerCase()}
												</p>
											</div>
											<button
												type="button"
												onClick={() => showRefundReceipt(order, refundEvent.id)}
												className="inline-flex h-9 items-center gap-2 rounded-lg border border-violet-300 bg-white px-3 text-xs font-bold text-violet-800"
											>
												<Printer size={14} /> {m.print_refund_receipt()}
											</button>
										</div>
									))}
								</div>
							</div>
						</Card>
					)}
					{order.pendingPayment ? (
						<Card>
							<div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
								<span className="grid size-11 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
									<ShieldCheck size={20} />
								</span>
								<div className="min-w-0 flex-1">
									<h2 className="font-black text-foreground">
										{m.pending_payment_details()}
									</h2>
									<p className="mt-1 text-sm leading-6 text-muted">
										{m.verify_payment_description()}
									</p>
									<dl className="mt-4 grid gap-3 rounded-ui border border-ui-border bg-surface-muted p-4 sm:grid-cols-2">
										<div>
											<dt className="text-xs font-bold uppercase tracking-wider text-muted">
												{m.payment_method()}
											</dt>
											<dd className="mt-1 font-bold text-foreground">
												{order.pendingPayment.providerLabel}
											</dd>
										</div>
										<div>
											<dt className="text-xs font-bold uppercase tracking-wider text-muted">
												{m.amount()}
											</dt>
											<dd className="mt-1 font-mono font-black text-foreground">
												${(order.pendingPayment.amount / 100).toFixed(2)}
											</dd>
										</div>
										<div>
											<dt className="text-xs font-bold uppercase tracking-wider text-muted">
												{m.receiving_account()}
											</dt>
											<dd className="mt-1 text-sm font-bold text-foreground">
												{[
													order.pendingPayment.accountLabel,
													order.pendingPayment.accountIdentifier,
												]
													.filter(Boolean)
													.join(' · ')}
											</dd>
										</div>
										<div>
											<dt className="text-xs font-bold uppercase tracking-wider text-muted">
												{m.payment_reference()}
											</dt>
											<dd className="mt-1 font-mono text-sm font-bold text-foreground">
												{order.pendingPayment.reference}
											</dd>
										</div>
									</dl>
								</div>
								<button
									type="button"
									onClick={() => {
										setFeedback(null);
										setVerifyPaymentOpen(true);
									}}
									className="ui-button ui-button--primary shrink-0"
								>
									<ShieldCheck size={16} /> {m.verify_payment()}
								</button>
							</div>
						</Card>
					) : null}
					<Card>
						<div className="p-5">
							<p className="flex items-center gap-2 font-black">
								<ChefHat size={17} /> {m.order_progress()}
							</p>
							{immutable ? (
								<div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
									<p className="text-sm font-semibold text-amber-900">
										{order.status === 'served'
											? m.served_order_final()
											: m.order_changes_unavailable()}
									</p>
								</div>
							) : (
								<div className="mt-4">
									<div className="grid gap-3 sm:grid-cols-2">
										<div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
											<p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
												{m.order_status()}
											</p>
											<p className="mt-1 text-sm font-black capitalize">
												{order.status === 'served' ? m.served() : order.status}
											</p>
										</div>
										<div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
											<p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
												{m.kitchen_status()}
											</p>
											<p className="mt-1 text-sm font-black capitalize">
												{order.kitchenStatus?.replace('_', ' ') ?? m.not_sent()}
											</p>
										</div>
									</div>
									{nextWorkflowAction ||
									canRecallToCooking ||
									canReturnToQueue ? (
										<div className="mt-3 flex flex-wrap gap-2">
											{canReturnToQueue && (
												<button
													type="button"
													disabled={update.isPending}
													onClick={() => void applyStatus('return_to_queue')}
													className="inline-flex h-11 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-sm font-bold text-neutral-700 disabled:opacity-50"
												>
													<ArrowLeft size={17} /> {m.send_back()}
												</button>
											)}
											{canRecallToCooking && (
												<button
													type="button"
													disabled={update.isPending}
													onClick={() => void applyStatus('recall_to_cooking')}
													className="inline-flex h-11 items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 text-sm font-bold text-amber-900 disabled:opacity-50"
												>
													<RotateCcw size={17} /> {m.back_to_cooking()}
												</button>
											)}
											{nextWorkflowAction && (
												<button
													type="button"
													disabled={update.isPending}
													onClick={() => void applyStatus(nextWorkflowAction)}
													className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white disabled:opacity-50"
												>
													{nextWorkflowAction === 'mark_served' ? (
														<CheckCircle2 size={17} />
													) : (
														<ChefHat size={17} />
													)}
													{nextWorkflowAction === 'send_to_kitchen'
														? m.send_to_kitchen()
														: nextWorkflowAction === 'start_cooking'
															? m.start_cooking()
															: nextWorkflowAction === 'finish_cooking'
																? m.mark_ready()
																: m.mark_served()}
												</button>
											)}
										</div>
									) : order.kitchenStatus === 'done' &&
										order.paymentStatus !== 'paid' ? (
										<p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
											{m.awaiting_payment_to_serve()}
										</p>
									) : null}
								</div>
							)}
							{(cancellable || refundable) && (
								<div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
									{cancellable ? (
										<button
											type="button"
											onClick={() => {
												setFeedback(null);
												setAction('cancel');
											}}
											className="inline-flex h-10 items-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-bold text-red-700"
										>
											<XCircle size={16} /> {m.cancel_order()}
										</button>
									) : refundable ? (
										<button
											type="button"
											onClick={() => {
												setFeedback(null);
												setAction('refund');
											}}
											className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-bold text-white"
										>
											<RotateCcw size={16} />{' '}
											{refundableAmount > 0
												? `${m.refund_order()} · $${(
														refundableAmount / 100
													).toFixed(2)}`
												: m.record_only_refund()}
										</button>
									) : null}
								</div>
							)}
						</div>
					</Card>
					<Card>
						<div className="grid gap-3 p-5 text-sm sm:grid-cols-2">
							<p className="flex items-center gap-2 text-neutral-500">
								<Clock3 size={15} /> {m.created()}:{' '}
								{new Date(order.createdAt).toLocaleString()}
							</p>
							{order.paidAt && (
								<p className="text-neutral-500">
									{m.paid()}: {new Date(order.paidAt).toLocaleString()}
								</p>
							)}
						</div>
					</Card>
				</div>
				<div>
					<p className="mb-3 text-sm font-black uppercase tracking-wider text-neutral-400 print:hidden">
						{m.receipt_preview()}
					</p>
					<div className="receipt-paper rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm print:border-0 print:shadow-none">
						<OrderReceipt data={query.data} />
					</div>
				</div>
			</div>
			{action === 'cancel' && (
				<OrderActionDialog
					action="cancel"
					orderReference={reference}
					refundableAmount={refundableAmount}
					customerName={order.customer?.name ?? null}
					error={feedback?.kind === 'error' ? feedback.message : ''}
					pending={cancel.isPending || refund.isPending}
					onClose={() => setAction(null)}
					onConfirm={async (value) => {
						setFeedback(null);
						try {
							await cancel.mutateAsync({
								id: order.id,
								confirmation: value.confirmation,
							});
							setFeedback({
								kind: 'success',
								message: m.order_cancelled(),
							});
							setAction(null);
							await refresh();
						} catch (cause) {
							setFeedback({
								kind: 'error',
								message:
									cause instanceof Error
										? cause.message
										: m.order_status_update_failed(),
							});
						}
					}}
				/>
			)}
			{action === 'refund' && (
				<AdminItemRefundDialog
					order={order}
					pending={refund.isPending}
					error={feedback?.kind === 'error' ? feedback.message : ''}
					onClose={() => setAction(null)}
					onConfirm={async (value) => {
						setFeedback(null);
						try {
							const result = await refund.mutateAsync({
								id: order.id,
								confirmation: value.confirmation,
								items: value.items,
								destination: value.destination,
								customerId: value.customerId,
							});
							await refresh();
							const refreshed = await query.refetch();
							setAction(null);
							setFeedback({
								kind: 'success',
								message: m.order_refunded(),
							});
							if (refreshed.data)
								showRefundReceipt(refreshed.data.detail, result.refundId);
						} catch (cause) {
							setFeedback({
								kind: 'error',
								message:
									cause instanceof Error
										? cause.message
										: m.order_status_update_failed(),
							});
						}
					}}
				/>
			)}
			<DeleteConfirmDialog
				open={verifyPaymentOpen}
				entityName={reference}
				title={m.verify_payment()}
				description={m.verify_payment_description()}
				pending={confirmPayment.isPending}
				error={feedback?.kind === 'error' ? feedback.message : ''}
				confirmLabel={m.verify_payment()}
				pendingLabel={m.verifying_payment()}
				icon={<ShieldCheck size={18} />}
				onCancel={() => {
					if (confirmPayment.isPending) return;
					setVerifyPaymentOpen(false);
				}}
				onConfirm={async () => {
					setFeedback(null);
					try {
						await confirmPayment.mutateAsync({
							orderId: order.id,
							branchId: dashboard.activeBranch?.id,
							confirmation: reference,
						});
						setVerifyPaymentOpen(false);
						await refresh();
						setFeedback({
							kind: 'success',
							message: m.payment_verified(),
						});
					} catch (cause) {
						setFeedback({
							kind: 'error',
							message:
								cause instanceof Error
									? cause.message
									: m.unable_verify_payment(),
						});
					}
				}}
			/>
			{refundReceipt && (
				<RefundReceiptDialog
					data={refundReceipt}
					onClose={() => setRefundReceipt(null)}
				/>
			)}
		</>
	);
}

function FinancialMetric({
	label,
	value,
	detail,
	tone = 'neutral',
}: {
	label: string;
	value: string;
	detail?: string;
	tone?: 'neutral' | 'positive' | 'negative';
}) {
	return (
		<div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5">
			<dt className="text-[10px] font-black uppercase tracking-wider text-neutral-500">
				{label}
			</dt>
			<dd
				className={`mt-1 font-mono text-base font-black ${
					tone === 'positive'
						? 'text-emerald-700'
						: tone === 'negative'
							? 'text-red-700'
							: 'text-neutral-900'
				}`}
			>
				{value}
			</dd>
			{detail && (
				<p className="mt-0.5 text-[10px] text-neutral-500">{detail}</p>
			)}
		</div>
	);
}

function AdminItemRefundDialog({
	order,
	pending,
	error,
	onClose,
	onConfirm,
}: {
	order: AdminOrder;
	pending: boolean;
	error: string;
	onClose: () => void;
	onConfirm: (value: {
		items: Array<{ lineId: string; quantity: number }>;
		confirmation: string;
		destination: 'original' | 'customer_credit';
		customerId?: string;
	}) => Promise<void>;
}) {
	const [selectedLineIds, setSelectedLineIds] = useState<string[]>([]);
	const [confirmation, setConfirmation] = useState('');
	const [customerSearch, setCustomerSearch] = useState('');
	const [creditCustomer, setCreditCustomer] = useState(
		order.customer
			? {
					id: order.customer.id,
					name: order.customer.name,
					email: order.customer.email,
					phone: order.customer.phone,
				}
			: null,
	);
	const [destination, setDestination] = useState<
		'original' | 'customer_credit'
	>('original');
	const debouncedCustomerSearch = useDebouncedValue(customerSearch.trim());
	const customersQuery = useQuery({
		...orpc.admin.listCustomers.queryOptions({
			input: {
				limit: 12,
				search: debouncedCustomerSearch,
				activity: 'all',
			},
		}),
		enabled: destination === 'customer_credit' && !order.customer,
	});
	const reference = orderReference(order.orderRef, order.id);
	const allocation = itemRefundAllocation(
		order.total,
		order.lines.map((line) => ({
			id: line.id,
			quantity: line.quantity,
			lineTotal: line.lineTotal,
			refundedQuantity: line.refundedQuantity,
			refundedAmount: line.refundedAmount,
			requestedQuantity: selectedLineIds.includes(line.id)
				? Math.max(0, line.quantity - line.refundedQuantity)
				: 0,
		})),
		order.refundedAmount,
	);
	const items = allocation.items.map((item) => ({
		lineId: item.lineId,
		quantity: item.quantity,
	}));
	const canSubmit =
		items.length > 0 &&
		confirmation === reference &&
		(allocation.amount === 0 ||
			destination === 'original' ||
			Boolean(creditCustomer)) &&
		!pending;
	return (
		<div className="fixed inset-0 z-50 grid place-items-center bg-overlay p-4 print:hidden">
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="admin-item-refund-title"
				className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-ui border border-ui-border bg-surface text-foreground shadow-2xl"
			>
				<div className="border-b border-ui-border p-5">
					<h2 id="admin-item-refund-title" className="font-black">
						{m.refund_items()}
					</h2>
					<p className="mt-1 text-sm text-muted">{m.select_refund_items()}</p>
				</div>
				<div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
					<RefundItemSelector
						lines={order.lines}
						allocations={allocation.lines}
						selectedIds={selectedLineIds}
						disabled={pending}
						onChange={setSelectedLineIds}
					/>
					{allocation.amount > 0 ? (
						<div>
							<p className="text-sm font-bold">{m.refund_destination()}</p>
							<div className="mt-2 grid grid-cols-2 gap-2">
								{(
									[
										['original', m.original_payment()],
										['customer_credit', m.customer_credit()],
									] as const
								).map(([value, label]) => (
									<button
										key={value}
										type="button"
										onClick={() => setDestination(value)}
										className={`h-11 rounded-lg border text-sm font-bold ${
											destination === value
												? 'border-brand bg-info-tint text-brand'
												: 'border-ui-border bg-surface text-foreground hover:bg-surface-muted'
										}`}
									>
										{label}
									</button>
								))}
							</div>
						</div>
					) : items.length > 0 ? (
						<p className="rounded-ui border border-info/30 bg-info-tint p-3 text-sm font-semibold text-foreground">
							{m.record_only_refund_hint()}
						</p>
					) : null}
					{allocation.amount > 0 && destination === 'customer_credit' && (
						<div className="rounded-ui border border-ui-border bg-surface-muted p-3">
							<p className="text-sm font-bold">{m.refund_credit_customer()}</p>
							<p className="mt-1 text-xs leading-5 text-muted">
								{m.refund_credit_customer_hint()}
							</p>
							{creditCustomer ? (
								<div className="mt-3 flex items-center gap-3 rounded-ui border border-success/30 bg-success-tint p-3">
									<span className="grid size-9 shrink-0 place-items-center rounded-ui bg-success text-sm font-black text-white">
										{creditCustomer.name
											.split(' ')
											.map((part) => part[0])
											.slice(0, 2)
											.join('')
											.toUpperCase()}
									</span>
									<div className="min-w-0 flex-1">
										<p className="truncate text-sm font-bold">
											{creditCustomer.name}
										</p>
										<p className="truncate text-xs text-muted">
											{creditCustomer.phone ||
												creditCustomer.email ||
												m.customer()}
										</p>
									</div>
									{!order.customer && (
										<button
											type="button"
											onClick={() => setCreditCustomer(null)}
											className="ui-icon-button size-8"
											aria-label={m.clear_customer()}
										>
											<XCircle size={15} />
										</button>
									)}
								</div>
							) : (
								<>
									<label className="relative mt-3 block">
										<Search
											size={16}
											className="pointer-events-none absolute left-3 top-3 text-muted"
										/>
										<input
											value={customerSearch}
											onChange={(event) =>
												setCustomerSearch(event.target.value)
											}
											placeholder={m.search_customers()}
											className="ui-control pl-9"
										/>
									</label>
									<div className="mt-2 max-h-44 space-y-1 overflow-y-auto">
										{customersQuery.isPending ||
										customerSearch.trim() !== debouncedCustomerSearch ? (
											<p className="min-h-10 px-3 py-2 text-sm text-muted">
												{m.updating_results()}
											</p>
										) : customersQuery.isError ? (
											<p
												role="alert"
												className="min-h-10 px-3 py-2 text-sm font-bold text-accent"
											>
												{customersQuery.error.message}
											</p>
										) : customersQuery.data.items.length ? (
											customersQuery.data.items.map((customer) => (
												<button
													key={customer.id}
													type="button"
													onClick={() =>
														setCreditCustomer({
															id: customer.id,
															name: customer.name,
															email: customer.email,
															phone: customer.phone,
														})
													}
													className="flex min-h-11 w-full items-center gap-3 rounded-ui px-3 py-2 text-left transition hover:bg-surface"
												>
													<span className="grid size-8 shrink-0 place-items-center rounded-ui bg-brand text-xs font-black text-white">
														{customer.name
															.split(' ')
															.map((part) => part[0])
															.slice(0, 2)
															.join('')
															.toUpperCase()}
													</span>
													<span className="min-w-0">
														<span className="block truncate text-sm font-bold">
															{customer.name}
														</span>
														<span className="block truncate text-xs text-muted">
															{customer.phone || customer.email}
														</span>
													</span>
												</button>
											))
										) : (
											<p className="min-h-10 px-3 py-2 text-sm text-muted">
												{m.no_customers_found()}
											</p>
										)}
									</div>
								</>
							)}
						</div>
					)}
					<label className="block text-sm font-bold">
						{m.type_order_reference({ reference })}
						<input
							value={confirmation}
							onChange={(event) =>
								setConfirmation(event.target.value.toUpperCase())
							}
							placeholder={reference}
							className="ui-control mt-2 font-mono font-black uppercase"
						/>
					</label>
					<p
						role={error ? 'alert' : undefined}
						className="min-h-5 text-sm font-bold text-accent"
					>
						{error}
					</p>
				</div>
				<div className="border-t border-ui-border bg-surface-muted p-4">
					<div className="mb-3 flex justify-between">
						<span className="text-sm font-bold">{m.refund_total()}</span>
						<span className="font-mono text-xl font-black">
							${(allocation.amount / 100).toFixed(2)}
						</span>
					</div>
					<div className="grid grid-cols-[auto_1fr] gap-2">
						<button
							type="button"
							disabled={pending}
							onClick={onClose}
							className="h-11 rounded-ui border border-ui-border bg-surface px-4 text-sm font-bold text-foreground transition hover:bg-surface-muted"
						>
							{m.cancel()}
						</button>
						<button
							type="button"
							disabled={!canSubmit}
							onClick={() =>
								void onConfirm({
									items,
									confirmation,
									destination:
										allocation.amount === 0 ? 'original' : destination,
									customerId:
										allocation.amount > 0 && destination === 'customer_credit'
											? creditCustomer?.id
											: undefined,
								})
							}
							className="h-11 rounded-ui bg-accent px-4 text-sm font-black text-white disabled:opacity-40"
						>
							{pending ? m.saving() : m.refund_action()}
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}

function OrderActionDialog({
	action,
	orderReference: reference,
	refundableAmount,
	customerName,
	error,
	pending,
	onClose,
	onConfirm,
}: {
	action: 'cancel' | 'refund';
	orderReference: string;
	refundableAmount: number;
	customerName: string | null;
	error: string;
	pending: boolean;
	onClose: () => void;
	onConfirm: (value: {
		confirmation: string;
		amount: number;
		destination: 'original' | 'customer_credit';
	}) => Promise<void>;
}) {
	const [confirmation, setConfirmation] = useState('');
	const [amount, setAmount] = useState((refundableAmount / 100).toFixed(2));
	const [destination, setDestination] = useState<
		'original' | 'customer_credit'
	>('original');
	const amountValue = Number(amount);
	const validAmount =
		action === 'cancel' ||
		(Number.isFinite(amountValue) &&
			amountValue > 0 &&
			Math.round(amountValue * 100) <= refundableAmount);
	const canConfirm = confirmation === reference && validAmount;
	return (
		<div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4 print:hidden">
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="order-action-title"
				className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl"
			>
				<div className="flex items-start gap-3 border-b p-5">
					<span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-red-50 text-red-600">
						{action === 'cancel' ? (
							<XCircle size={20} />
						) : (
							<RotateCcw size={20} />
						)}
					</span>
					<div>
						<h2 id="order-action-title" className="font-black">
							{action === 'cancel' ? m.cancel_order() : m.refund_order()}
						</h2>
						<p className="mt-1 text-sm leading-6 text-neutral-500">
							{action === 'cancel'
								? m.cancel_unpaid_order_hint()
								: m.partial_refund_hint()}
						</p>
					</div>
				</div>
				<div className="space-y-5 p-5">
					{action === 'refund' && (
						<>
							<label className="block text-sm font-bold">
								{m.refund_amount()}
								<span className="float-right text-xs font-semibold text-neutral-400">
									{m.refundable()} ${(refundableAmount / 100).toFixed(2)}
								</span>
								<div className="relative mt-2">
									<span className="absolute left-3 top-3 text-neutral-400">
										$
									</span>
									<input
										type="number"
										min="0.01"
										max={(refundableAmount / 100).toFixed(2)}
										step="0.01"
										value={amount}
										onChange={(event) => setAmount(event.target.value)}
										className="h-12 w-full rounded-xl border pl-8 pr-3 font-mono text-lg font-black outline-none focus:border-brand"
									/>
								</div>
							</label>
							<div>
								<p className="text-sm font-bold">{m.refund_destination()}</p>
								<div className="mt-2 grid gap-2 sm:grid-cols-2">
									{(
										[
											[
												'original',
												m.original_payment(),
												m.original_payment_hint(),
											],
											[
												'customer_credit',
												m.customer_credit(),
												customerName
													? m.credit_customer_hint({ customer: customerName })
													: m.customer_required_for_credit(),
											],
										] as const
									).map(([value, label, hint]) => (
										<button
											key={value}
											type="button"
											disabled={value === 'customer_credit' && !customerName}
											onClick={() => setDestination(value)}
											className={`rounded-2xl border p-3 text-left transition disabled:opacity-40 ${
												destination === value
													? 'border-brand bg-brand/5 ring-2 ring-brand/10'
													: 'border-neutral-200'
											}`}
										>
											<span className="block text-sm font-black">{label}</span>
											<span className="mt-1 block text-xs leading-5 text-neutral-400">
												{hint}
											</span>
										</button>
									))}
								</div>
							</div>
						</>
					)}
					<label className="block text-sm font-bold">
						{m.type_order_reference({ reference })}
						<input
							autoFocus
							value={confirmation}
							onChange={(event) =>
								setConfirmation(event.target.value.toUpperCase())
							}
							placeholder={reference}
							className="mt-2 h-12 w-full rounded-xl border px-3 font-mono font-black uppercase tracking-wider outline-none focus:border-red-400 focus:ring-3 focus:ring-red-100"
						/>
					</label>
					{error && (
						<p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
							{error}
						</p>
					)}
				</div>
				<div className="flex justify-end gap-2 border-t bg-neutral-50 p-4">
					<button
						type="button"
						onClick={onClose}
						className="h-11 rounded-xl border bg-white px-4 text-sm font-bold"
					>
						{m.cancel()}
					</button>
					<button
						type="button"
						disabled={!canConfirm || pending}
						onClick={() =>
							void onConfirm({
								confirmation,
								amount: action === 'refund' ? amountValue : 0,
								destination,
							})
						}
						className="h-11 rounded-xl bg-red-600 px-5 text-sm font-bold text-white disabled:opacity-40"
					>
						{pending
							? m.saving()
							: action === 'cancel'
								? m.confirm_cancellation()
								: m.confirm_refund()}
					</button>
				</div>
			</div>
		</div>
	);
}

function OrderReceipt({
	data,
}: {
	data: Awaited<
		ReturnType<typeof import('#/orpc/client').client.pos.getAdminOrder>
	>;
}) {
	const order = data.detail;
	return (
		<div className="receipt-paper pos-print-only mx-auto max-w-sm bg-white text-sm text-black">
			<div className="text-center">
				<h2 className="text-xl font-black">{data.business.name}</h2>
				<p>{data.branchName}</p>
				{data.business.receiptHeader && (
					<p className="mt-2 whitespace-pre-line text-xs">
						{data.business.receiptHeader}
					</p>
				)}
				<p className="mt-2 break-all font-mono text-2xl font-black tracking-tight">
					{orderQueueReference(order.orderRef, order.id)}
				</p>
				<p className="mt-0.5 break-all font-mono text-[10px] font-bold tracking-wide text-neutral-500">
					{orderReference(order.orderRef, order.id)}
				</p>
				{order.alias?.trim() && (
					<p className="mt-1 text-xs font-bold">{order.alias.trim()}</p>
				)}
				<p className="text-xs">
					{new Date(order.createdAt).toLocaleString()} · {order.cashier?.name}
				</p>
			</div>
			<div className="my-4 border-y border-dashed py-3">
				{order.lines.map((line) => (
					<div key={line.id} className="mb-2 flex justify-between gap-3">
						<span>
							{line.quantity} × {contentText(line.itemName)}
							{line.modifiers.length > 0 && (
								<small className="block text-neutral-500">
									{line.modifiers
										.map((modifier) => contentText(modifier.variantName))
										.join(', ')}
								</small>
							)}
						</span>
						<span>${(line.lineTotal / 100).toFixed(2)}</span>
					</div>
				))}
			</div>
			<div className="space-y-1">
				<p className="flex justify-between">
					<span>{m.subtotal()}</span>
					<span>${(order.subtotal / 100).toFixed(2)}</span>
				</p>
				{order.discountAmount > 0 && (
					<p className="flex justify-between">
						<span>{m.discount()}</span>
						<span>-${(order.discountAmount / 100).toFixed(2)}</span>
					</p>
				)}
				<p className="flex justify-between text-lg font-black">
					<span>{m.total()}</span>
					<span>${(order.total / 100).toFixed(2)}</span>
				</p>
				{order.refundedAmount > 0 && (
					<p className="flex justify-between font-bold text-red-700">
						<span>{m.refund_amount()}</span>
						<span>-${(order.refundedAmount / 100).toFixed(2)}</span>
					</p>
				)}
				{order.payments.map((payment) => (
					<p
						key={payment.id}
						className="flex justify-between border-t border-dashed pt-2 text-xs capitalize"
					>
						<span>
							{payment.kind === 'refund' ? `${payment.kind} · ` : ''}
							{payment.method.replace('_', ' ')}
						</span>
						<span>${(payment.amount / 100).toFixed(2)}</span>
					</p>
				))}
				{data.business.receiptFooter && (
					<p className="mt-3 whitespace-pre-line border-t border-dashed pt-3 text-center text-xs">
						{data.business.receiptFooter}
					</p>
				)}
			</div>
		</div>
	);
}
