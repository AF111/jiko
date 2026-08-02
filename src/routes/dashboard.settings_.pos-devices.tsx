import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, getRouteApi } from '@tanstack/react-router';
import {
	Copy,
	Eye,
	EyeOff,
	MonitorSmartphone,
	Pencil,
	Plus,
	RefreshCw,
	ShieldOff,
	Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
	Button,
	Card,
	CardHeader,
	EmptyState,
	Feedback,
	PageHeader,
	PageLoading,
	Switch,
} from '#/components/admin/admin-ui';
import { requireDashboardRole } from '#/lib/dashboard-route-access';
import { errorMessage } from '#/lib/errors';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/settings_/pos-devices')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['admin', 'super_admin']),
	component: PosDevicesPage,
});

function PosDevicesPage() {
	const dashboard = getRouteApi('/dashboard').useLoaderData();
	const client = useQueryClient();
	const query = useQuery(orpc.pos.listTerminals.queryOptions());
	const create = useMutation(orpc.pos.createTerminal.mutationOptions());
	const regenerate = useMutation(
		orpc.pos.regenerateTerminalActivationCode.mutationOptions(),
	);
	const revoke = useMutation(
		orpc.pos.revokeTerminalRegistration.mutationOptions(),
	);
	const update = useMutation(orpc.pos.updateTerminal.mutationOptions());
	const remove = useMutation(orpc.pos.deleteTerminal.mutationOptions());
	const [code, setCode] = useState('');
	const [name, setName] = useState('');
	const [editingTerminalId, setEditingTerminalId] = useState<string | null>(
		null,
	);
	const [editCode, setEditCode] = useState('');
	const [editName, setEditName] = useState('');
	const [branchId, setBranchId] = useState(
		dashboard.activeBranch?.id ?? dashboard.branches[0]?.id ?? '',
	);
	const [visibleCodes, setVisibleCodes] = useState<Set<string>>(
		() => new Set(),
	);
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const refresh = () =>
		client.invalidateQueries({ queryKey: orpc.pos.listTerminals.key() });
	const run = async (action: () => Promise<unknown>, success: string) => {
		setFeedback(null);
		try {
			await action();
			await refresh();
			setFeedback({ kind: 'success', message: success });
		} catch (cause) {
			setFeedback({ kind: 'error', message: errorMessage(cause) });
		}
	};
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<MonitorSmartphone />}
				title={m.unable_load_pos_devices()}
				description={query.error.message}
			/>
		);
	return (
		<>
			<PageHeader
				eyebrow={m.settings()}
				title={m.pos_devices()}
				description={m.pos_devices_description()}
			/>
			{feedback && <Feedback {...feedback} />}
			<Card>
				<CardHeader
					title={m.add_pos_device()}
					description={m.add_pos_device_description()}
				/>
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						if (create.isPending || !name.trim() || !branchId) return;
						setFeedback(null);
						try {
							const result = await create.mutateAsync({
								code: code.trim() || undefined,
								name: name.trim(),
								branchId,
							});
							setVisibleCodes((current) =>
								new Set(current).add(result.terminal.id),
							);
							setCode('');
							setName('');
							await refresh();
							setFeedback({
								kind: 'success',
								message: m.terminal_created({ code: result.terminal.code }),
							});
						} catch (cause) {
							setFeedback({ kind: 'error', message: errorMessage(cause) });
						}
					}}
					className="grid gap-4 p-5 md:grid-cols-3"
				>
					{/* Terminal-code customization is temporarily hidden.
					<label className="text-sm font-semibold">
						{m.terminal_code()}{' '}
						<span className="font-normal text-muted">({m.optional()})</span>
						<input
							value={code}
							onChange={(event) => setCode(event.target.value)}
							maxLength={20}
							className="ui-control mt-2"
							placeholder="T1"
						/>
					</label>
					*/}
					<label className="text-sm font-semibold">
						{m.terminal_name()}
						<input
							value={name}
							onChange={(event) => setName(event.target.value)}
							maxLength={80}
							className="ui-control mt-2"
							placeholder="Front Counter"
						/>
					</label>
					<label className="text-sm font-semibold">
						{m.branch()}
						<select
							value={branchId}
							onChange={(event) => setBranchId(event.target.value)}
							className="ui-control mt-2"
						>
							{dashboard.branches.map((branch) => (
								<option key={branch.id} value={branch.id}>
									{branch.name}
								</option>
							))}
						</select>
					</label>
					<p className="text-xs text-muted md:col-span-3">
						{m.terminal_code_generated()}
					</p>
					<div className="md:col-span-3">
						<Button
							type="submit"
							variant="primary"
							disabled={create.isPending || !name.trim() || !branchId}
						>
							<Plus size={16} /> {m.create_terminal()}
						</Button>
					</div>
				</form>
			</Card>

			<div className="mt-6 space-y-4">
				{query.data.length === 0 ? (
					<EmptyState
						icon={<MonitorSmartphone />}
						title={m.no_pos_devices()}
						description={m.no_pos_devices_description()}
					/>
				) : (
					query.data.map((terminal) => {
						const registration = terminal.deviceRegistration;
						const codeVisible = visibleCodes.has(terminal.id);
						const isEditing = editingTerminalId === terminal.id;
						return (
							<Card key={terminal.id}>
								<div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start">
									<span className="grid size-11 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
										<MonitorSmartphone size={20} />
									</span>
									<div className="min-w-0 flex-1">
										{isEditing ? (
											<div className="grid gap-3 sm:grid-cols-2">
												{/* Terminal-code editing is temporarily hidden.
											<label className="text-xs font-semibold">
												{m.terminal_code()}
												<input
													value={editCode}
													onChange={(event) =>
														setEditCode(event.target.value)
													}
													maxLength={20}
													className="ui-control mt-1"
												/>
											</label>
											*/}
												<label className="text-xs font-semibold">
													{m.terminal_name()}
													<input
														value={editName}
														onChange={(event) =>
															setEditName(event.target.value)
														}
														maxLength={80}
														className="ui-control mt-1"
													/>
												</label>
											</div>
										) : (
											<div className="flex flex-wrap items-center gap-2">
												<h2 className="font-bold">{terminal.code}</h2>
												<span className="text-sm text-muted">
													{terminal.name}
												</span>
											</div>
										)}
										<p className="mt-1 text-xs font-semibold text-muted">
											{terminal.branchName} ·{' '}
											{registration?.active
												? m.device_registered()
												: terminal.activationCodeAvailable
													? m.awaiting_activation()
													: registration
														? m.registration_revoked_status()
														: m.activation_code_expired()}
										</p>
										{terminal.activeOrderCount > 0 && (
											<p className="mt-1 text-xs font-semibold text-accent">
												{m.terminal_active_orders({
													count: terminal.activeOrderCount,
												})}
											</p>
										)}
										<div className="mt-4 rounded-ui border border-ui-border bg-surface-muted p-3">
											<div className="flex flex-wrap items-center justify-between gap-3">
												<div>
													<p className="text-xs font-bold uppercase tracking-wide text-muted">
														{m.activation_code()}
													</p>
													<code className="mt-1 block font-mono text-base font-bold tracking-widest">
														{codeVisible
															? (terminal.activationCode ??
																m.activation_code_unavailable())
															: '••••••••••••'}
													</code>
												</div>
												<div className="flex gap-2">
													<Button
														type="button"
														size="small"
														variant="ghost"
														disabled={!terminal.activationCode}
														aria-label={
															codeVisible
																? m.hide_activation_code()
																: m.show_activation_code()
														}
														onClick={() =>
															setVisibleCodes((current) => {
																const next = new Set(current);
																if (next.has(terminal.id))
																	next.delete(terminal.id);
																else next.add(terminal.id);
																return next;
															})
														}
													>
														{codeVisible ? (
															<EyeOff size={15} />
														) : (
															<Eye size={15} />
														)}
													</Button>
													<Button
														type="button"
														size="small"
														disabled={!terminal.activationCode}
														onClick={() =>
															void navigator.clipboard.writeText(
																terminal.activationCode ?? '',
															)
														}
													>
														<Copy size={15} /> {m.copy_activation_code()}
													</Button>
												</div>
											</div>
											<p className="mt-2 text-xs text-muted">
												{terminal.activationCodeUsedAt
													? m.activation_code_used_on({
															date: terminal.activationCodeUsedAt.toLocaleString(),
														})
													: m.activation_code_unused({
															date: terminal.activationCodeExpiresAt.toLocaleString(),
														})}
											</p>
										</div>
										{registration && (
											<div className="mt-3 grid gap-2 rounded-ui border border-ui-border p-3 text-xs sm:grid-cols-2">
												<p>
													<strong>{m.device_type()}:</strong>{' '}
													{registration.deviceType}
												</p>
												<p>
													<strong>{m.operating_system()}:</strong>{' '}
													{registration.platform}
													{registration.platformVersion
														? ` ${registration.platformVersion}`
														: ''}
												</p>
												<p>
													<strong>{m.browser()}:</strong> {registration.browser}
													{registration.browserVersion
														? ` ${registration.browserVersion}`
														: ''}
												</p>
												{registration.model && (
													<p>
														<strong>{m.device_model()}:</strong>{' '}
														{registration.model}
													</p>
												)}
												<p>
													<strong>{m.registered_on()}:</strong>{' '}
													{registration.createdAt.toLocaleString()}
												</p>
												<p>
													<strong>{m.last_seen()}:</strong>{' '}
													{registration.lastSeenAt.toLocaleString()}
												</p>
												{registration.clientMetadata.timezone && (
													<p>
														<strong>{m.timezone()}:</strong>{' '}
														{registration.clientMetadata.timezone}
													</p>
												)}
												{registration.clientMetadata.screenWidth &&
													registration.clientMetadata.screenHeight && (
														<p>
															<strong>{m.screen_size()}:</strong>{' '}
															{registration.clientMetadata.screenWidth} ×{' '}
															{registration.clientMetadata.screenHeight}
														</p>
													)}
											</div>
										)}
									</div>
									<div className="flex flex-wrap items-center gap-2">
										{isEditing ? (
											<>
												<Button
													size="small"
													variant="primary"
													disabled={
														update.isPending ||
														!editCode.trim() ||
														!editName.trim()
													}
													onClick={async () => {
														setFeedback(null);
														try {
															await update.mutateAsync({
																terminalId: terminal.id,
																code: editCode.trim(),
																name: editName.trim(),
															});
															await refresh();
															setEditingTerminalId(null);
															setFeedback({
																kind: 'success',
																message: m.terminal_updated(),
															});
														} catch (cause) {
															setFeedback({
																kind: 'error',
																message: errorMessage(cause),
															});
														}
													}}
												>
													{m.save_changes()}
												</Button>
												<Button
													size="small"
													variant="ghost"
													onClick={() => setEditingTerminalId(null)}
												>
													{m.cancel()}
												</Button>
											</>
										) : (
											<Button
												size="small"
												onClick={() => {
													setEditingTerminalId(terminal.id);
													setEditCode(terminal.code);
													setEditName(terminal.name);
												}}
											>
												<Pencil size={15} /> {m.edit()}
											</Button>
										)}
										<Switch
											checked={terminal.enabled}
											disabled={update.isPending}
											label={m.enable_terminal()}
											onCheckedChange={(enabled) =>
												void run(
													() =>
														update.mutateAsync({
															terminalId: terminal.id,
															enabled,
														}),
													m.terminal_updated(),
												)
											}
										/>
										<Button
											size="small"
											disabled={regenerate.isPending}
											onClick={async () => {
												if (
													!window.confirm(m.replace_activation_code_confirm())
												)
													return;
												try {
													await regenerate.mutateAsync({
														terminalId: terminal.id,
													});
													setVisibleCodes((current) =>
														new Set(current).add(terminal.id),
													);
													await refresh();
												} catch (cause) {
													setFeedback({
														kind: 'error',
														message: errorMessage(cause),
													});
												}
											}}
										>
											<RefreshCw size={15} /> {m.replacement_code()}
										</Button>
										{registration?.active && (
											<Button
												size="small"
												disabled={revoke.isPending}
												onClick={() =>
													void run(
														() =>
															revoke.mutateAsync({
																terminalId: terminal.id,
															}),
														m.registration_revoked(),
													)
												}
											>
												<ShieldOff size={15} /> {m.revoke()}
											</Button>
										)}
										{terminal.activeOrderCount === 0 && (
											<Button
												size="small"
												variant="danger"
												disabled={remove.isPending}
												onClick={async () => {
													if (!window.confirm(m.delete_terminal_confirm()))
														return;
													setFeedback(null);
													try {
														const result = await remove.mutateAsync({
															terminalId: terminal.id,
														});
														await refresh();
														setFeedback({
															kind: 'success',
															message: result.deleted
																? m.deleted()
																: m.terminal_disabled_active_orders(),
														});
													} catch (cause) {
														setFeedback({
															kind: 'error',
															message: errorMessage(cause),
														});
													}
												}}
											>
												<Trash2 size={15} />
											</Button>
										)}
									</div>
								</div>
							</Card>
						);
					})
				)}
			</div>
		</>
	);
}
