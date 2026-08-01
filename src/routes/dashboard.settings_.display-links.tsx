import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, getRouteApi } from '@tanstack/react-router';
import {
	ChefHat,
	Copy,
	Eye,
	EyeOff,
	ExternalLink,
	KeyRound,
	MonitorUp,
	Plus,
	Trash2,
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
	const remove = useMutation(orpc.pos.deleteDisplayLink.mutationOptions());
	const changePassword = useMutation(
		orpc.pos.updateDisplayPassword.mutationOptions(),
	);
	const removeAll = useMutation(
		orpc.pos.deleteAllDisplayLinks.mutationOptions(),
	);
	const [origin, setOrigin] = useState('');
	const [type, setType] = useState<DisplayType>('kitchen');
	const [name, setName] = useState('');
	const [passwordDrafts, setPasswordDrafts] = useState<Record<string, string>>(
		{},
	);
	const [visiblePasswords, setVisiblePasswords] = useState<Set<string>>(
		() => new Set(),
	);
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
	return (
		<>
			<PageHeader
				eyebrow={m.settings()}
				title={m.display_links()}
				description={m.display_links_management_description()}
				action={
					links.data.length > 1 ? (
						<button
							type="button"
							disabled={removeAll.isPending}
							onClick={async () => {
								if (!window.confirm(m.delete_display_link_confirm())) return;
								await removeAll.mutateAsync({});
								await refresh();
								setFeedback({ kind: 'success', message: m.deleted() });
							}}
							className="inline-flex h-10 items-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-bold text-red-600 disabled:opacity-50"
						>
							<Trash2 size={16} /> {m.delete_all()}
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
										link.type === 'kitchen'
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
										<span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-emerald-700">
											{m.live()}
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
							{url ? (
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
									{m.legacy_display_link_hint()}
								</div>
							)}
							<div className="border-t bg-neutral-50/60 p-5">
								<div className="flex items-center gap-2 text-xs font-black text-neutral-700">
									<KeyRound size={15} /> {m.display_password()}
								</div>
								<div className="mt-2 flex flex-wrap gap-2">
									<code className="flex h-10 min-w-40 items-center rounded-xl border bg-white px-3 font-mono text-sm font-black tracking-[0.18em]">
										{link.password
											? visiblePasswords.has(link.id)
												? link.password
												: '•'.repeat(link.password.length)
											: '—'}
									</code>
									{link.password && (
										<>
											<button
												type="button"
												onClick={() =>
													setVisiblePasswords((current) => {
														const next = new Set(current);
														if (next.has(link.id)) next.delete(link.id);
														else next.add(link.id);
														return next;
													})
												}
												aria-label={
													visiblePasswords.has(link.id)
														? m.hide_password()
														: m.show_password()
												}
												className="grid size-10 place-items-center rounded-xl border bg-white"
											>
												{visiblePasswords.has(link.id) ? (
													<EyeOff size={15} />
												) : (
													<Eye size={15} />
												)}
											</button>
											<button
												type="button"
												onClick={async () => {
													await navigator.clipboard.writeText(
														link.password ?? '',
													);
													setFeedback({
														kind: 'success',
														message: m.copied(),
													});
												}}
												className="inline-flex h-10 items-center gap-2 rounded-xl border bg-white px-3 text-xs font-black"
											>
												<Copy size={14} /> {m.copy_password()}
											</button>
										</>
									)}
								</div>
								<div className="mt-3 flex flex-col gap-2 sm:flex-row">
									<input
										type="password"
										autoComplete="new-password"
										minLength={8}
										maxLength={32}
										placeholder={m.display_password_requirement()}
										value={passwordDrafts[link.id] ?? ''}
										onChange={(event) =>
											setPasswordDrafts((current) => ({
												...current,
												[link.id]: event.target.value.slice(0, 32),
											}))
										}
										className="ui-control font-mono tracking-widest"
									/>
									<button
										type="button"
										disabled={
											changePassword.isPending ||
											(passwordDrafts[link.id]?.length ?? 0) < 8
										}
										onClick={async () => {
											try {
												await changePassword.mutateAsync({
													id: link.id,
													password: passwordDrafts[link.id] ?? '',
												});
												setPasswordDrafts((current) => ({
													...current,
													[link.id]: '',
												}));
												await refresh();
												setFeedback({
													kind: 'success',
													message: m.display_password_changed(),
												});
											} catch (cause) {
												setFeedback({
													kind: 'error',
													message: errorMessage(
														cause,
														m.unable_create_display(),
													),
												});
											}
										}}
										className="h-10 shrink-0 rounded-xl bg-secondary px-4 text-xs font-black text-white disabled:opacity-40"
									>
										{m.change_display_password()}
									</button>
								</div>
							</div>
							<div className="flex justify-end border-t px-5 py-3">
								<button
									type="button"
									disabled={remove.isPending}
									onClick={async () => {
										if (!window.confirm(m.delete_display_link_confirm()))
											return;
										await remove.mutateAsync({ id: link.id });
										await refresh();
										setFeedback({
											kind: 'success',
											message: m.deleted(),
										});
									}}
									className="inline-flex h-9 items-center gap-2 rounded-xl text-xs font-black text-red-600"
								>
									<Trash2 size={14} /> {m.delete()}
								</button>
							</div>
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
