import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, getRouteApi } from '@tanstack/react-router';
import {
	ChefHat,
	Copy,
	ExternalLink,
	MonitorUp,
	Plus,
	ShieldX,
	Tv,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
	Card,
	EmptyState,
	Feedback,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { BrandedQrCode } from '#/components/admin/branded-qr-code';
import { requireDashboardRole } from '#/lib/dashboard-route-access';
import { errorMessage } from '#/lib/errors';
import { successFeedback } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

export const Route = createFileRoute('/dashboard/settings_/display-links')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['admin', 'super_admin']),
	component: DisplayLinksPage,
});

type DisplayType = 'customer_orders' | 'kitchen';

function DisplayLinksPage() {
	const client = useQueryClient();
	const dashboard = getRouteApi('/dashboard').useLoaderData();
	const branchId = dashboard.activeBranch?.id ?? '';
	const links = useQuery(
		orpc.pos.listDisplayLinks.queryOptions({
			input: { branchId: branchId || undefined },
		}),
	);
	const create = useMutation(orpc.pos.createDisplayLink.mutationOptions());
	const revoke = useMutation(orpc.pos.revokeDisplayLink.mutationOptions());
	const revokeAll = useMutation(
		orpc.pos.revokeAllDisplayLinks.mutationOptions(),
	);
	const [origin, setOrigin] = useState('');
	const [type, setType] = useState<DisplayType>('kitchen');
	const [name, setName] = useState('');
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);

	useEffect(() => setOrigin(window.location.origin), []);
	useEffect(() => {
		setName(
			type === 'kitchen'
				? m.kitchen_display_default_name()
				: m.customer_display_default_name(),
		);
	}, [type]);

	const refresh = () =>
		client.invalidateQueries({ queryKey: orpc.pos.listDisplayLinks.key() });
	if (links.isPending) return <PageLoading />;
	if (links.isError)
		return (
			<EmptyState
				icon={<MonitorUp />}
				title={m.unable_load_display_links()}
				description={links.error.message}
			/>
		);
	const active = links.data.filter((link) => !link.revokedAt);
	return (
		<>
			<PageHeader
				eyebrow={m.settings()}
				title={m.display_links()}
				description={m.display_links_management_description()}
				action={
					active.length > 1 ? (
						<button
							type="button"
							disabled={revokeAll.isPending}
							onClick={async () => {
								if (!window.confirm(m.revoke_display_link_confirm())) return;
								await revokeAll.mutateAsync({});
								await refresh();
								setFeedback({ kind: 'success', message: m.revoked() });
							}}
							className="inline-flex h-10 items-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-bold text-red-600 disabled:opacity-50"
						>
							<ShieldX size={16} /> {m.revoke_all()}
						</button>
					) : undefined
				}
			/>
			{feedback && <Feedback {...feedback} />}
			<Card>
				<div className="border-b border-ui-border bg-surface-muted p-5">
					<div className="grid grid-cols-2 gap-2 rounded-ui border border-ui-border bg-canvas p-1.5">
						<TypeButton
							active={type === 'kitchen'}
							icon={<ChefHat size={17} />}
							label={m.kitchen_display()}
							onClick={() => setType('kitchen')}
						/>
						<TypeButton
							active={type === 'customer_orders'}
							icon={<Tv size={17} />}
							label={m.customer_order_display()}
							onClick={() => setType('customer_orders')}
						/>
					</div>
					<div className="mt-4 grid gap-3 md:grid-cols-[1fr_auto]">
						<label className="text-xs font-bold text-muted">
							{m.display_name()}
							<input
								value={name}
								maxLength={80}
								onChange={(event) => setName(event.target.value)}
								className="ui-control mt-1.5 font-semibold"
							/>
						</label>
						<button
							type="button"
							disabled={!branchId || !name.trim() || create.isPending}
							onClick={async () => {
								setFeedback(null);
								try {
									await create.mutateAsync({
										branchId,
										type,
										name: name.trim(),
									});
									await refresh();
									successFeedback();
									setFeedback({
										kind: 'success',
										message: m.display_link_created(),
									});
								} catch (cause) {
									setFeedback({
										kind: 'error',
										message: errorMessage(cause, m.unable_create_display()),
									});
								}
							}}
							className="mt-auto inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-black text-white disabled:opacity-40"
						>
							<Plus size={17} />{' '}
							{create.isPending ? m.saving() : m.create_display_link()}
						</button>
					</div>
					<p className="mt-3 text-xs leading-5 text-muted">
						{type === 'kitchen'
							? m.kitchen_link_scope_hint()
							: m.customer_link_scope_hint()}
					</p>
					<p className="mt-1 text-xs font-semibold leading-5 text-amber-700 dark:text-amber-300">
						{m.display_link_bearer_warning()}
					</p>
				</div>
			</Card>

			<div className="mt-6 grid gap-5 xl:grid-cols-2">
				{links.data.map((link) => {
					const url =
						origin && link.token
							? `${origin}/display/${encodeURIComponent(link.token)}`
							: null;
					return (
						<Card key={link.id}>
							<div className="flex flex-wrap items-start gap-4 p-5">
								<span
									className={`grid size-11 shrink-0 place-items-center rounded-2xl ${
										link.revokedAt
											? 'bg-neutral-100 text-neutral-400'
											: link.type === 'kitchen'
												? 'bg-orange-50 text-orange-700'
												: 'bg-emerald-50 text-emerald-700'
									}`}
								>
									{link.type === 'kitchen' ? (
										<ChefHat size={19} />
									) : (
										<Tv size={19} />
									)}
								</span>
								<div className="min-w-0 flex-1">
									<div className="flex flex-wrap items-center gap-2">
										<h2 className="truncate font-black">{link.name}</h2>
										<span
											className={`rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-wide ${
												link.revokedAt
													? 'bg-neutral-100 text-neutral-500'
													: 'bg-emerald-50 text-emerald-700'
											}`}
										>
											{link.revokedAt ? m.revoked() : m.live()}
										</span>
									</div>
									<p className="mt-1 text-xs text-neutral-500">
										{link.branchName} ·{' '}
										{link.type === 'kitchen'
											? m.kitchen_status_scope()
											: m.read_only_scope()}
									</p>
									<p className="mt-1 text-[11px] text-neutral-400">
										{m.created()}{' '}
										{new Date(link.createdAt).toLocaleDateString(getLocale())}
									</p>
								</div>
							</div>
							{url && !link.revokedAt ? (
								<div className="grid gap-5 border-t p-5 sm:grid-cols-[1fr_auto] sm:items-center">
									<div className="min-w-0">
										<code className="block truncate rounded-xl bg-neutral-50 px-3 py-2.5 text-xs text-neutral-600">
											{url}
										</code>
										<div className="mt-3 flex gap-2">
											<button
												type="button"
												onClick={async () => {
													await navigator.clipboard.writeText(url);
													setFeedback({
														kind: 'success',
														message: m.link_copied(),
													});
												}}
												className="inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-black"
											>
												<Copy size={14} /> {m.copy_link()}
											</button>
											<a
												href={url}
												target="_blank"
												rel="noreferrer"
												className="inline-flex h-10 items-center gap-2 rounded-ui bg-secondary px-3 text-xs font-bold text-white"
											>
												<ExternalLink size={14} /> {m.open_display()}
											</a>
										</div>
									</div>
									<BrandedQrCode
										value={url}
										name={`jiko-${link.type}-${link.branchName}`}
										size={164}
									/>
								</div>
							) : (
								<div className="border-t bg-neutral-50 p-4 text-xs font-semibold text-neutral-500">
									{link.revokedAt
										? m.revoked_display_hint()
										: m.legacy_display_link_hint()}
								</div>
							)}
							{!link.revokedAt && (
								<div className="flex justify-end border-t px-5 py-3">
									<button
										type="button"
										disabled={revoke.isPending}
										onClick={async () => {
											if (!window.confirm(m.revoke_display_link_confirm()))
												return;
											await revoke.mutateAsync({ id: link.id });
											await refresh();
											setFeedback({
												kind: 'success',
												message: m.revoked(),
											});
										}}
										className="inline-flex h-9 items-center gap-2 rounded-xl text-xs font-black text-red-600"
									>
										<ShieldX size={14} /> {m.revoke()}
									</button>
								</div>
							)}
						</Card>
					);
				})}
			</div>
			{!links.data.length && (
				<div className="mt-6">
					<EmptyState
						icon={<MonitorUp />}
						title={m.no_display_links()}
						description={m.no_display_links_hint()}
					/>
				</div>
			)}
		</>
	);
}

function TypeButton({
	active,
	icon,
	label,
	onClick,
}: {
	active: boolean;
	icon: React.ReactNode;
	label: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-ui border px-3 text-sm font-black transition ${
				active
					? 'border-ui-border bg-surface text-foreground shadow-sm'
					: 'border-transparent text-muted hover:border-ui-border hover:bg-surface-muted hover:text-foreground'
			}`}
		>
			{icon} {label}
		</button>
	);
}
