import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, getRouteApi, Link } from '@tanstack/react-router';
import { Bell, CheckCheck, ShoppingBag } from 'lucide-react';
import {
	Button,
	Card,
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { notificationPresentation } from '#/components/admin/notification-center';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/notifications')({
	component: NotificationsPage,
});

function NotificationsPage() {
	const dashboard = getRouteApi('/dashboard').useLoaderData();
	const branchId = dashboard.activeBranch?.id;
	const queryClient = useQueryClient();
	const query = useQuery({
		...orpc.activity.pollNotifications.queryOptions({
			input: { branchId, limit: 50 },
		}),
		enabled: Boolean(branchId),
		refetchInterval: 5_000,
	});
	const markRead = useMutation(
		orpc.activity.markNotificationsRead.mutationOptions(),
	);
	const refresh = () =>
		queryClient.invalidateQueries({
			queryKey: orpc.activity.pollNotifications.key(),
		});
	const markAll = async () => {
		if (!branchId) return;
		await markRead.mutateAsync({ branchId });
		await refresh();
	};
	const markOne = async (id: string) => {
		if (!branchId) return;
		await markRead.mutateAsync({ branchId, notificationIds: [id] });
		await refresh();
	};

	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Bell />}
				title={m.unable_load_notifications()}
				description={query.error.message}
			/>
		);

	return (
		<>
			<PageHeader
				eyebrow={m.workspace()}
				title={m.notifications()}
				description={m.notifications_description()}
				action={
					query.data.unreadCount > 0 ? (
						<Button
							type="button"
							size="small"
							disabled={markRead.isPending}
							onClick={() => void markAll()}
						>
							<CheckCheck size={15} /> {m.mark_all_read()}
						</Button>
					) : undefined
				}
			/>
			<Card>
				{query.data.items.length ? (
					<div className="divide-y divide-ui-border">
						{query.data.items.map((item) => {
							const presentation = notificationPresentation(item);
							const content = (
								<>
									<span className="grid size-10 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
										<ShoppingBag size={17} />
									</span>
									<span className="min-w-0 flex-1">
										<span className="flex items-start justify-between gap-3">
											<span className="font-bold text-foreground">
												{presentation.title}
											</span>
											<span className="shrink-0 text-xs text-muted">
												{new Date(item.createdAt).toLocaleString()}
											</span>
										</span>
										<span className="mt-1 block text-sm leading-6 text-muted">
											{presentation.message}
										</span>
									</span>
									{!item.readAt && (
										<span className="mt-2 shrink-0">
											<span
												aria-hidden="true"
												className="block size-2 rounded-full bg-brand"
											/>
											<span className="sr-only">{m.unread()}</span>
										</span>
									)}
								</>
							);
							return item.entityType === 'order' && item.entityId ? (
								<Link
									key={item.id}
									to="/dashboard/orders/$orderId"
									params={{ orderId: item.entityId }}
									onClick={() => void markOne(item.id)}
									className={`flex gap-3 px-4 py-4 transition hover:bg-surface-muted ${
										item.readAt ? '' : 'bg-info-tint/30'
									}`}
								>
									{content}
								</Link>
							) : (
								<button
									key={item.id}
									type="button"
									onClick={() => void markOne(item.id)}
									className={`flex w-full gap-3 px-4 py-4 text-left transition hover:bg-surface-muted ${
										item.readAt ? '' : 'bg-info-tint/30'
									}`}
								>
									{content}
								</button>
							);
						})}
					</div>
				) : (
					<EmptyState
						icon={<Bell />}
						title={m.no_notifications()}
						description={m.no_notifications_description()}
					/>
				)}
			</Card>
		</>
	);
}
