import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, getRouteApi, Link } from '@tanstack/react-router';
import {
	BadgeCheck,
	CalendarClock,
	ChevronRight,
	Clock3,
	CreditCard,
	Gift,
	Headphones,
	LoaderCircle,
	LogOut,
	MessageCircle,
	Phone,
	ReceiptText,
	Sparkles,
	WalletCards,
	XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { ResponsiveImage } from '#/components/responsive-image';
import { CustomerPhoneSignIn } from '#/components/storefront/customer-checkout';
import { orderReference } from '#/lib/business-rules';
import { errorMessage } from '#/lib/errors';
import { notifyError, notifySuccess } from '#/lib/feedback';
import { localizedText } from '#/lib/localized-text';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

export const Route = createFileRoute('/r/$restaurantSlug/account')({
	component: CustomerAccountPage,
	head: () => ({
		meta: [{ title: `${m.my_account()} | Jiko` }],
	}),
});

const parentRoute = getRouteApi('/r/$restaurantSlug');

function CustomerAccountPage() {
	const restaurant = parentRoute.useLoaderData();
	const session = useQuery(
		orpc.customer.session.queryOptions({
			input: { restaurantSlug: restaurant.slug },
		}),
	);
	const overview = useQuery({
		...orpc.customer.accountOverview.queryOptions({
			input: { restaurantSlug: restaurant.slug },
		}),
		enabled: session.data?.authenticated ?? false,
		retry: false,
		refetchInterval: 10_000,
	});
	if (session.isPending)
		return (
			<div className="grid min-h-72 place-items-center">
				<LoaderCircle className="animate-spin text-brand" size={24} />
			</div>
		);
	if (!session.data?.authenticated)
		return (
			<div className="mx-auto max-w-lg px-4 py-10">
				<div className="mb-6 text-center">
					<h2 className="text-2xl font-black">{m.my_account()}</h2>
					<p className="mt-2 text-sm text-muted">{m.orders_rewards()}</p>
				</div>
				<CustomerPhoneSignIn restaurantSlug={restaurant.slug} />
			</div>
		);
	if (overview.isPending)
		return (
			<div className="grid min-h-72 place-items-center">
				<LoaderCircle className="animate-spin text-brand" size={24} />
			</div>
		);
	if (overview.isError)
		return (
			<div className="mx-auto max-w-lg px-4 py-12 text-center">
				<ReceiptText className="mx-auto text-accent" size={28} />
				<p className="mt-3 font-bold">{overview.error.message}</p>
			</div>
		);
	return (
		<AuthenticatedAccount
			data={overview.data}
			helpChannels={restaurant.helpChannels}
		/>
	);
}

function AuthenticatedAccount({
	data,
	helpChannels,
}: {
	data: Awaited<ReturnType<typeof orpcClient.customer.accountOverview>>;
	helpChannels: Array<{
		id: string;
		type: 'phone' | 'whatsapp';
		label: string;
		value: string;
		href: string;
	}>;
}) {
	const client = useQueryClient();
	const [name, setName] = useState(data.customer.name);
	const [editing, setEditing] = useState(false);
	const [error, setError] = useState('');
	const update = useMutation(orpc.customer.updateProfile.mutationOptions());
	const redeem = useMutation(
		orpc.customer.redeemLoyaltyPoints.mutationOptions(),
	);
	const cancelOrder = useMutation(orpc.customer.cancelOrder.mutationOptions());
	const signOut = useMutation(orpc.customer.signOut.mutationOptions());
	const [cancellingOrder, setCancellingOrder] = useState<{
		id: string;
		reference: string;
	} | null>(null);
	const [cancelError, setCancelError] = useState('');
	const money = (amount: number) =>
		new Intl.NumberFormat(undefined, {
			style: 'currency',
			currency: data.restaurant.currency,
		}).format(amount / 100);
	const refresh = async () => {
		await Promise.all([
			client.invalidateQueries({
				queryKey: orpc.customer.accountOverview.key(),
			}),
			client.invalidateQueries({ queryKey: orpc.customer.session.key() }),
		]);
	};
	const canRedeem =
		data.loyalty.enabled &&
		data.loyalty.redemptionEnabled &&
		data.customer.loyaltyPoints >= data.loyalty.threshold;
	return (
		<div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
			<div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
				<div>
					<p className="text-xs font-bold uppercase tracking-widest text-brand">
						{m.customer_membership()}
					</p>
					<h2 className="mt-2 text-2xl font-black sm:text-3xl">
						{m.my_account()}
					</h2>
					<p className="mt-2 text-sm text-muted">{m.orders_rewards()}</p>
				</div>
				<button
					type="button"
					onClick={async () => {
						await signOut.mutateAsync(undefined);
						await refresh();
					}}
					className="ui-button ui-button--secondary self-start"
				>
					<LogOut size={15} /> {m.sign_out()}
				</button>
			</div>

			<div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.6fr)]">
				<section className="relative min-h-64 overflow-hidden rounded-ui bg-gradient-to-br from-brand-dark via-brand to-accent p-6 text-white shadow-xl sm:p-8">
					<div className="absolute -right-16 -top-16 size-56 rounded-full bg-white/10 blur-2xl" />
					<div className="relative flex h-full flex-col">
						<div className="flex items-start justify-between gap-4">
							<div className="flex items-center gap-3">
								{data.restaurant.logoUrl ? (
									<span className="grid size-12 place-items-center rounded-ui bg-white p-1.5">
										<ResponsiveImage
											src={data.restaurant.logoUrl}
											imageSlot="logo-small"
											alt=""
											className="size-full object-contain"
										/>
									</span>
								) : (
									<span className="grid size-12 place-items-center rounded-ui bg-white/15 text-xl font-black">
										{data.restaurant.name.charAt(0)}
									</span>
								)}
								<div>
									<p className="text-xs font-bold uppercase tracking-widest text-white/70">
										{data.restaurant.name}
									</p>
									<p className="mt-1 text-sm font-bold">
										{m.customer_membership()}
									</p>
								</div>
							</div>
							<Sparkles className="text-white/70" size={22} />
						</div>
						<div className="mt-auto pt-10">
							<p className="text-xs font-semibold uppercase tracking-widest text-white/65">
								{m.name()}
							</p>
							<p className="mt-1 truncate text-2xl font-black">
								{data.customer.name}
							</p>
							<div className="mt-5 flex items-end justify-between gap-4">
								<p className="font-mono text-sm tracking-wider text-white/80">
									{data.customer.phone}
								</p>
								<p className="text-right text-[10px] font-semibold uppercase tracking-wider text-white/60">
									{m.customer_account_fine_print()}
								</p>
							</div>
						</div>
					</div>
				</section>

				<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
					<div className="rounded-ui border border-ui-border bg-surface p-5">
						<span className="grid size-10 place-items-center rounded-ui bg-info-tint text-brand">
							<CreditCard size={18} />
						</span>
						<p className="mt-4 text-xs font-bold text-muted">
							{m.available_credit()}
						</p>
						<p className="mt-1 font-mono text-2xl font-black">
							{money(data.customer.creditBalance)}
						</p>
					</div>
					<div className="rounded-ui border border-ui-border bg-surface p-5">
						<div className="flex items-start justify-between gap-3">
							<span className="grid size-10 place-items-center rounded-ui bg-success-tint text-success">
								<Gift size={18} />
							</span>
							{canRedeem ? (
								<button
									type="button"
									disabled={redeem.isPending}
									onClick={async () => {
										try {
											await redeem.mutateAsync({
												restaurantSlug: data.restaurant.slug,
												redemptions: 1,
											});
											await refresh();
											notifySuccess(m.points_redeemed());
										} catch (cause) {
											notifyError(cause, m.unable_redeem_points());
										}
									}}
									className="ui-button ui-button--primary ui-button--small"
								>
									{redeem.isPending ? (
										<LoaderCircle size={13} className="animate-spin" />
									) : null}
									{m.redeem_points()}
								</button>
							) : null}
						</div>
						<p className="mt-4 text-xs font-bold text-muted">
							{m.loyalty_points()}
						</p>
						<p className="mt-1 font-mono text-2xl font-black">
							{data.customer.loyaltyPoints}
						</p>
						{data.loyalty.enabled && data.loyalty.redemptionEnabled ? (
							<p className="mt-2 text-xs text-muted">
								{m.points_exchange({
									points: data.loyalty.threshold,
									credit: money(data.loyalty.rewardCredit),
								})}
							</p>
						) : null}
					</div>
				</div>
			</div>

			<section className="mt-6 rounded-ui border border-ui-border bg-surface">
				<div className="flex items-center justify-between gap-4 border-b border-ui-border p-4">
					<div>
						<h3 className="font-bold">{m.account()}</h3>
						<p className="mt-1 text-xs text-muted">{data.customer.phone}</p>
					</div>
					<button
						type="button"
						onClick={() => setEditing((value) => !value)}
						className="ui-button ui-button--secondary ui-button--small"
					>
						{editing ? m.cancel() : m.edit()}
					</button>
				</div>
				{editing ? (
					<div className="p-4">
						<label className="block text-sm font-bold">
							{m.name()}
							<input
								value={name}
								onChange={(event) => setName(event.target.value)}
								className="ui-control mt-2"
							/>
						</label>
						<p role={error ? 'alert' : undefined} className="ui-field-feedback">
							{error || '\u00A0'}
						</p>
						<button
							type="button"
							disabled={update.isPending || name.trim().length < 2}
							onClick={async () => {
								setError('');
								try {
									await update.mutateAsync({
										restaurantSlug: data.restaurant.slug,
										displayName: name,
									});
									await refresh();
									setEditing(false);
									notifySuccess(m.account_details_saved());
								} catch (cause) {
									setError(
										errorMessage(cause, m.unable_save_account_details()),
									);
								}
							}}
							className="ui-button ui-button--primary"
						>
							{update.isPending ? (
								<LoaderCircle size={15} className="animate-spin" />
							) : null}
							{m.save()}
						</button>
					</div>
				) : null}
			</section>

			{helpChannels.length ? (
				<section className="mt-6 rounded-ui border border-ui-border bg-surface">
					<div className="flex items-start gap-3 border-b border-ui-border p-4">
						<span className="grid size-10 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
							<Headphones size={18} />
						</span>
						<div>
							<h3 className="font-bold">{m.contact_support()}</h3>
							<p className="mt-1 text-xs text-muted">
								{m.support_channels_description()}
							</p>
						</div>
					</div>
					<div className="grid gap-2 p-4 sm:grid-cols-2">
						{helpChannels.map((channel) => {
							const Icon = channel.type === 'whatsapp' ? MessageCircle : Phone;
							return (
								<a
									key={channel.id}
									href={channel.href}
									target={channel.type === 'whatsapp' ? '_blank' : undefined}
									rel={
										channel.type === 'whatsapp'
											? 'noopener noreferrer'
											: undefined
									}
									className="flex min-h-14 items-center gap-3 rounded-ui border border-ui-border bg-surface-muted p-3 transition hover:border-ui-border-strong hover:bg-info-tint"
								>
									<span className="grid size-9 shrink-0 place-items-center rounded-ui bg-surface text-brand">
										<Icon size={16} />
									</span>
									<span className="min-w-0">
										<span className="block truncate text-sm font-bold">
											{channel.label ||
												(channel.type === 'whatsapp'
													? m.message_on_whatsapp()
													: m.call_restaurant())}
										</span>
										<span className="mt-0.5 block truncate text-xs text-muted">
											{channel.value}
										</span>
									</span>
								</a>
							);
						})}
					</div>
				</section>
			) : null}

			<section className="mt-10">
				<div className="flex items-end justify-between gap-4">
					<div>
						<h3 className="text-xl font-black">{m.order_history()}</h3>
						<p className="mt-1 text-sm text-muted">{m.orders_rewards()}</p>
					</div>
					<Link
						to="/r/$restaurantSlug/menu"
						params={{ restaurantSlug: data.restaurant.slug }}
						search={{ branch: undefined }}
						className="ui-button ui-button--secondary ui-button--small"
					>
						{m.menu()} <ChevronRight size={14} />
					</Link>
				</div>
				{data.orders.length ? (
					<div className="mt-4 grid gap-3">
						{data.orders.map((order) => (
							<CustomerOrderCard
								key={order.id}
								order={order}
								money={money}
								showBranchName={data.restaurant.branchCount > 1}
								onCancel={
									order.cancellation.allowed
										? () => {
												setCancelError('');
												setCancellingOrder({
													id: order.id,
													reference: orderReference(order.orderRef, order.id),
												});
											}
										: undefined
								}
							/>
						))}
					</div>
				) : (
					<div className="mt-4 rounded-ui border border-dashed border-ui-border p-10 text-center">
						<ReceiptText className="mx-auto text-muted" size={28} />
						<p className="mt-3 font-bold">{m.no_orders_yet()}</p>
						<p className="mt-1 text-sm text-muted">
							{m.no_orders_yet_description()}
						</p>
					</div>
				)}
			</section>
			<DeleteConfirmDialog
				open={Boolean(cancellingOrder)}
				entityName={cancellingOrder?.reference ?? ''}
				title={m.cancel_order()}
				description={m.customer_cancel_order_description()}
				pending={cancelOrder.isPending}
				error={cancelError}
				confirmLabel={m.cancel_order()}
				pendingLabel={m.cancelling_order()}
				icon={<XCircle size={18} />}
				onCancel={() => {
					if (cancelOrder.isPending) return;
					setCancelError('');
					setCancellingOrder(null);
				}}
				onConfirm={async () => {
					if (!cancellingOrder) return;
					setCancelError('');
					try {
						await cancelOrder.mutateAsync({
							restaurantSlug: data.restaurant.slug,
							orderId: cancellingOrder.id,
							confirmation: cancellingOrder.reference,
						});
						setCancellingOrder(null);
						await refresh();
						notifySuccess(m.order_cancelled());
					} catch (cause) {
						setCancelError(errorMessage(cause, m.unable_cancel_order()));
					}
				}}
			/>
		</div>
	);
}

function CustomerOrderCard({
	order,
	money,
	showBranchName,
	onCancel,
}: {
	order: {
		id: string;
		orderRef: string | null;
		orderNumber: number;
		branchName: string;
		status: string;
		kitchenStatus: string | null;
		paymentStatus: string;
		isComplete: boolean;
		total: number;
		refundedAmount: number;
		scheduledFor: Date | null;
		createdAt: Date;
		lines: Array<{
			id: string;
			name: { en: string; so?: string };
			quantity: number;
			lineTotal: number;
			modifiers: Array<{
				id: string;
				groupName: { en: string; so?: string };
				variantName: { en: string; so?: string };
			}>;
		}>;
		instruction: {
			type: string;
			label: string;
			dialUri?: string;
			dialCode?: string;
		} | null;
		cancellation: {
			allowed: boolean;
			reason: string | null;
		};
	};
	money: (amount: number) => string;
	showBranchName: boolean;
	onCancel?: () => void;
}) {
	const presentation = orderPresentation(order);
	const Icon = presentation.icon;
	return (
		<article className="rounded-ui border border-ui-border bg-surface p-4 sm:p-5">
			<div className="flex items-start gap-3">
				<span
					className={`grid size-10 shrink-0 place-items-center rounded-ui ${presentation.className}`}
				>
					<Icon size={18} />
				</span>
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<p className="font-mono text-sm font-black">
								{order.orderRef ?? order.id.slice(-8)}
							</p>
							{showBranchName && (
								<p className="mt-1 text-xs text-muted">{order.branchName}</p>
							)}
						</div>
						<span
							className={`rounded-ui px-2 py-1 text-xs font-bold ${presentation.className}`}
						>
							{presentation.label}
						</span>
					</div>
					<div className="mt-4 space-y-2 border-t border-ui-border pt-3">
						{order.lines.map((line) => (
							<div
								key={line.id}
								className="flex items-start justify-between gap-3 text-sm"
							>
								<div className="min-w-0">
									<p className="truncate">
										{line.quantity} × {localizedText(line.name, getLocale())}
									</p>
									{line.modifiers.length ? (
										<p className="mt-0.5 truncate text-xs text-muted">
											{line.modifiers
												.map((modifier) => {
													const groupName = localizedText(
														modifier.groupName,
														getLocale(),
													);
													const variantName = localizedText(
														modifier.variantName,
														getLocale(),
													);
													return groupName
														? `${groupName}: ${variantName}`
														: variantName;
												})
												.join(' · ')}
										</p>
									) : null}
								</div>
								<span className="shrink-0 font-mono font-semibold">
									{money(line.lineTotal)}
								</span>
							</div>
						))}
					</div>
					<div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-ui-border pt-3">
						<div>
							<p className="text-xs text-muted">
								{order.scheduledFor
									? new Intl.DateTimeFormat(undefined, {
											weekday: 'short',
											month: 'short',
											day: 'numeric',
											hour: 'numeric',
											minute: '2-digit',
										}).format(new Date(order.scheduledFor))
									: new Intl.DateTimeFormat(undefined, {
											dateStyle: 'medium',
											timeStyle: 'short',
										}).format(new Date(order.createdAt))}
							</p>
							<p className="mt-1 text-xs font-bold text-muted">
								{m.order_value()}
							</p>
							<p className="font-mono text-lg font-black">
								{money(order.total)}
							</p>
							{order.refundedAmount > 0 ? (
								<p className="mt-1 text-xs font-bold text-brand">
									{order.paymentStatus === 'refunded'
										? m.refunded()
										: m.partially_refunded()}
									: {money(order.refundedAmount)}
								</p>
							) : null}
						</div>
						<div className="flex flex-wrap justify-end gap-2">
							{onCancel ? (
								<button
									type="button"
									onClick={onCancel}
									className="ui-button ui-button--danger ui-button--small"
								>
									<XCircle size={14} /> {m.cancel_order()}
								</button>
							) : null}
							{order.instruction?.type === 'ussd' &&
							order.instruction.dialUri ? (
								<a
									href={order.instruction.dialUri}
									className="ui-button ui-button--primary ui-button--small"
								>
									<WalletCards size={14} /> {m.dial_to_pay()}
								</a>
							) : null}
						</div>
					</div>
				</div>
			</div>
		</article>
	);
}

function orderPresentation(order: {
	status: string;
	kitchenStatus: string | null;
	paymentStatus: string;
	isComplete: boolean;
	scheduledFor: Date | null;
}) {
	if (order.status === 'cancelled')
		return {
			label: m.cancelled(),
			icon: ReceiptText,
			className: 'bg-danger-tint text-accent',
		};
	if (order.paymentStatus === 'refunded')
		return {
			label: m.refunded(),
			icon: ReceiptText,
			className: 'bg-info-tint text-brand',
		};
	if (order.paymentStatus === 'partially_refunded')
		return {
			label: m.partially_refunded(),
			icon: ReceiptText,
			className: 'bg-info-tint text-brand',
		};
	if (order.isComplete)
		return {
			label: m.completed(),
			icon: BadgeCheck,
			className: 'bg-success-tint text-success',
		};
	if (order.scheduledFor && new Date(order.scheduledFor) > new Date())
		return {
			label: m.prebooked(),
			icon: CalendarClock,
			className: 'bg-info-tint text-brand',
		};
	if (order.paymentStatus === 'awaiting_payment')
		return {
			label: m.awaiting_payment(),
			icon: WalletCards,
			className: 'bg-info-tint text-brand',
		};
	if (order.kitchenStatus === 'done')
		return {
			label: m.ready(),
			icon: BadgeCheck,
			className: 'bg-success-tint text-success',
		};
	if (order.kitchenStatus === 'to_cook' || order.kitchenStatus === 'cooking')
		return {
			label: m.preparing(),
			icon: Clock3,
			className: 'bg-info-tint text-brand',
		};
	return {
		label: m.order_received(),
		icon: Clock3,
		className: 'bg-surface-muted text-muted',
	};
}
