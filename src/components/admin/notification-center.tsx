import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Bell, BellRing, CheckCheck, ShoppingBag } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { initializePosAudio, playPosFeedback } from '#/lib/pos-feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export function notificationPresentation(notification: {
	type: string;
	title: string;
	message: string;
	data: Record<string, unknown>;
}) {
	const orderRef =
		typeof notification.data.orderRef === 'string'
			? notification.data.orderRef
			: '';
	if (notification.type === 'order.created' && orderRef)
		return {
			title: m.new_order(),
			message: m.new_order_notification({ orderRef }),
		};
	if (notification.type === 'order.payment_confirmed' && orderRef)
		return {
			title: m.payment_confirmed_notification_title(),
			message: m.payment_confirmed_notification({ orderRef }),
		};
	if (notification.type === 'order.cancelled' && orderRef)
		return {
			title: m.order_cancelled(),
			message: m.order_cancelled_notification({ orderRef }),
		};
	return { title: notification.title, message: notification.message };
}

export function useOrderNotificationFeed({
	branchId,
	onOrdersPage = false,
	audible = false,
	enabled = true,
	onNewOrder,
}: {
	branchId?: string;
	onOrdersPage?: boolean;
	audible?: boolean;
	enabled?: boolean;
	onNewOrder?: () => void | Promise<void>;
}) {
	const queryClient = useQueryClient();
	const seenIds = useRef<Set<string> | null>(null);
	const previousBranch = useRef(branchId);
	const markingPageRead = useRef(false);
	const markRead = useMutation(
		orpc.activity.markNotificationsRead.mutationOptions(),
	);
	const query = useQuery({
		...orpc.activity.pollNotifications.queryOptions({
			input: { branchId, limit: 30 },
		}),
		enabled: enabled && Boolean(branchId),
		refetchInterval: 5_000,
		refetchIntervalInBackground: false,
		staleTime: 2_000,
	});

	useEffect(() => initializePosAudio(), []);

	useEffect(() => {
		if (previousBranch.current === branchId) return;
		previousBranch.current = branchId;
		seenIds.current = null;
	}, [branchId]);

	useEffect(() => {
		const items = query.data?.items;
		if (!items) return;
		const currentIds = new Set(items.map((item) => item.id));
		if (!seenIds.current) {
			seenIds.current = currentIds;
			return;
		}
		const newOrders = items.filter(
			(item) => item.type === 'order.created' && !seenIds.current?.has(item.id),
		);
		seenIds.current = currentIds;
		if (!newOrders.length) return;
		for (const notification of newOrders.slice().reverse()) {
			const presentation = notificationPresentation(notification);
			toast.info(presentation.title, {
				description: presentation.message,
				action:
					notification.entityId && !location.pathname.startsWith('/pos')
						? {
								label: m.view_order(),
								onClick: () => {
									location.href = `/dashboard/orders/${notification.entityId}`;
								},
							}
						: undefined,
			});
		}
		if (audible) playPosFeedback('kitchen', true);
		void onNewOrder?.();
	}, [audible, onNewOrder, query.data?.items]);

	useEffect(() => {
		if (
			!onOrdersPage ||
			!branchId ||
			!query.data?.unreadOrderCount ||
			markingPageRead.current
		)
			return;
		markingPageRead.current = true;
		void markRead
			.mutateAsync({
				branchId,
				orderNotificationsOnly: true,
			})
			.then(() =>
				queryClient.invalidateQueries({
					queryKey: orpc.activity.pollNotifications.key(),
				}),
			)
			.finally(() => {
				markingPageRead.current = false;
			});
	}, [
		branchId,
		markRead,
		onOrdersPage,
		query.data?.unreadOrderCount,
		queryClient,
	]);

	const markAllRead = async () => {
		if (!branchId) return;
		await markRead.mutateAsync({ branchId });
		await queryClient.invalidateQueries({
			queryKey: orpc.activity.pollNotifications.key(),
		});
	};

	return {
		...query,
		unreadCount: query.data?.unreadCount ?? 0,
		unreadOrderCount: onOrdersPage ? 0 : (query.data?.unreadOrderCount ?? 0),
		markAllRead,
		markingRead: markRead.isPending,
	};
}

export type OrderNotificationFeed = ReturnType<typeof useOrderNotificationFeed>;

export function PosOrderNotificationListener({
	branchId,
	soundEnabled,
	enabled,
	onNewOrder,
}: {
	branchId?: string;
	soundEnabled: boolean;
	enabled: boolean;
	onNewOrder: () => void | Promise<void>;
}) {
	useOrderNotificationFeed({
		branchId,
		audible: soundEnabled,
		enabled,
		onNewOrder,
	});
	return null;
}

export function NotificationCenterButton({
	feed,
}: {
	feed: OrderNotificationFeed;
}) {
	const [open, setOpen] = useState(false);
	const container = useRef<HTMLDivElement>(null);
	const items = feed.data?.items ?? [];

	useEffect(() => {
		if (!open) return;
		const close = (event: MouseEvent) => {
			if (!container.current?.contains(event.target as Node)) setOpen(false);
		};
		document.addEventListener('mousedown', close);
		return () => document.removeEventListener('mousedown', close);
	}, [open]);

	return (
		<div ref={container} className="relative">
			<button
				type="button"
				aria-label={m.notifications()}
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				className="relative grid size-9 place-items-center rounded-ui border border-ui-border bg-surface text-muted transition hover:bg-surface-muted hover:text-foreground"
			>
				{feed.unreadCount ? <BellRing size={17} /> : <Bell size={17} />}
				{feed.unreadCount > 0 && (
					<span className="absolute -right-1.5 -top-1.5 grid min-h-5 min-w-5 place-items-center rounded-ui bg-accent px-1 text-[0.625rem] font-black text-white">
						{feed.unreadCount > 99 ? '99+' : feed.unreadCount}
					</span>
				)}
			</button>
			{open && (
				<div className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-ui border border-ui-border bg-surface shadow-xl">
					<div className="flex items-center justify-between gap-3 border-b border-ui-border px-4 py-3">
						<div>
							<p className="text-sm font-bold text-foreground">
								{m.notifications()}
							</p>
							<p className="text-xs text-muted">
								{m.unread_notifications({ count: feed.unreadCount })}
							</p>
						</div>
						{feed.unreadCount > 0 && (
							<button
								type="button"
								disabled={feed.markingRead}
								onClick={() => void feed.markAllRead()}
								className="inline-flex min-h-8 items-center gap-1.5 rounded-ui px-2 text-xs font-bold text-brand hover:bg-info-tint disabled:opacity-50"
							>
								<CheckCheck size={14} /> {m.mark_all_read()}
							</button>
						)}
					</div>
					<div className="max-h-80 overflow-y-auto">
						{items.length ? (
							items.slice(0, 6).map((item) => {
								const presentation = notificationPresentation(item);
								const content = (
									<>
										<span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
											<ShoppingBag size={15} />
										</span>
										<span className="min-w-0">
											<span className="block truncate text-sm font-bold text-foreground">
												{presentation.title}
											</span>
											<span className="mt-0.5 block text-xs leading-5 text-muted">
												{presentation.message}
											</span>
											<span className="mt-1 block text-[0.6875rem] text-muted">
												{new Date(item.createdAt).toLocaleString()}
											</span>
										</span>
									</>
								);
								const className = `flex gap-3 border-b border-ui-border px-4 py-3 transition hover:bg-surface-muted ${
									item.readAt ? '' : 'bg-info-tint/40'
								}`;
								return item.entityType === 'order' && item.entityId ? (
									<Link
										key={item.id}
										to="/dashboard/orders/$orderId"
										params={{ orderId: item.entityId }}
										onClick={() => setOpen(false)}
										className={className}
									>
										{content}
									</Link>
								) : (
									<Link
										key={item.id}
										to="/dashboard/notifications"
										onClick={() => setOpen(false)}
										className={className}
									>
										{content}
									</Link>
								);
							})
						) : (
							<div className="px-4 py-8 text-center text-sm text-muted">
								<Bell className="mx-auto mb-2" size={20} />
								{m.no_notifications()}
							</div>
						)}
					</div>
					<Link
						to="/dashboard/notifications"
						onClick={() => setOpen(false)}
						className="flex min-h-10 items-center justify-center border-t border-ui-border px-4 text-xs font-bold text-brand hover:bg-info-tint"
					>
						{m.view_all_notifications()}
					</Link>
				</div>
			)}
		</div>
	);
}
