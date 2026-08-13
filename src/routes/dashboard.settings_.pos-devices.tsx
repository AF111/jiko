import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, getRouteApi } from '@tanstack/react-router';
import {
	ClipboardCopy,
	MonitorSmartphone,
	Pencil,
	Plus,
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
import { shortOrganizationId } from '#/lib/terminal-organization-id';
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
	const rotate = useMutation(
		orpc.pos.rotateTerminalActivation.mutationOptions(),
	);
	const revoke = useMutation(
		orpc.pos.revokeTerminalRegistration.mutationOptions(),
	);
	const update = useMutation(orpc.pos.updateTerminal.mutationOptions());
	const remove = useMutation(orpc.pos.deleteTerminal.mutationOptions());
	const [name, setName] = useState('');
	const [createdActivation, setCreatedActivation] = useState<{
		terminalCode: string;
		terminalName: string;
		organizationCode: string;
		activationCode: string;
		expiresAt: Date;
	} | null>(null);
	const [editingTerminalId, setEditingTerminalId] = useState<string | null>(
		null,
	);
	const [editName, setEditName] = useState('');
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const refresh = () =>
		client.invalidateQueries({ queryKey: orpc.pos.listTerminals.key() });
	const revealActivation = (result: {
		code: string;
		name: string;
		organizationCode: string;
		activationCode: string;
		expiresAt: Date;
	}) =>
		setCreatedActivation({
			terminalCode: result.code,
			terminalName: result.name,
			organizationCode: result.organizationCode,
			activationCode: result.activationCode,
			expiresAt: result.expiresAt,
		});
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
					title="Create a POS terminal"
					description="Name the terminal. Jiko will generate its one-time activation code."
				/>
				<div className="mx-5 mt-5 rounded-ui border border-ui-border bg-surface-muted p-4">
					<p className="text-xs font-bold uppercase tracking-wide text-muted">
						Organization code
					</p>
					<code className="mt-1 block text-lg font-black tracking-wider">
						{dashboard.restaurant
							? shortOrganizationId(dashboard.restaurant.id)
							: 'Unavailable'}
					</code>
					<p className="mt-1 text-xs text-muted">
						The POS device will need this code and the one-time activation code
						generated after creation. The terminal will be assigned to{' '}
						<strong>
							{dashboard.activeBranch?.name ?? 'the active location'}
						</strong>
						.
					</p>
				</div>
				{createdActivation && (
					<div className="mx-5 mt-4 rounded-ui border border-brand/30 bg-info-tint p-5">
						<p className="text-sm font-black text-foreground">
							{createdActivation.terminalName} ({createdActivation.terminalCode}
							)
						</p>
						<p className="mt-1 text-xs text-muted">
							Enter these details on `/pos`. This activation code is displayed
							only now and expires{' '}
							{createdActivation.expiresAt.toLocaleString()}.
						</p>
						<div className="mt-4 grid gap-3 sm:grid-cols-2">
							<div className="rounded-ui bg-surface p-3">
								<p className="text-[11px] font-bold uppercase tracking-wide text-muted">
									Organization code
								</p>
								<code className="mt-1 block text-xl font-black tracking-widest">
									{createdActivation.organizationCode}
								</code>
							</div>
							<div className="rounded-ui bg-surface p-3">
								<p className="text-[11px] font-bold uppercase tracking-wide text-muted">
									Activation code
								</p>
								<code className="mt-1 block text-xl font-black tracking-widest text-brand">
									{createdActivation.activationCode}
								</code>
							</div>
						</div>
						<Button
							size="small"
							className="mt-3"
							onClick={() =>
								void navigator.clipboard.writeText(
									`Organization: ${createdActivation.organizationCode}\nActivation: ${createdActivation.activationCode}`,
								)
							}
						>
							<ClipboardCopy size={15} /> Copy setup codes
						</Button>
					</div>
				)}
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						if (create.isPending || !name.trim()) return;
						setFeedback(null);
						try {
							const result = await create.mutateAsync({ name: name.trim() });
							setName('');
							revealActivation(result);
							await refresh();
							setFeedback({
								kind: 'success',
								message: `Terminal ${result.code} created for ${result.branch.name}.`,
							});
						} catch (cause) {
							setFeedback({ kind: 'error', message: errorMessage(cause) });
						}
					}}
					className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end"
				>
					<label className="min-w-0 flex-1 text-sm font-semibold">
						{m.terminal_name()}
						<input
							value={name}
							onChange={(event) => setName(event.target.value)}
							maxLength={80}
							className="ui-control mt-2"
							placeholder="Front Counter"
						/>
					</label>
					<Button
						type="submit"
						variant="primary"
						disabled={create.isPending || !name.trim()}
					>
						<Plus size={16} />{' '}
						{create.isPending ? 'Creating…' : 'Create terminal'}
					</Button>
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
						const isEditing = editingTerminalId === terminal.id;
						const activationExpired =
							!terminal.activationCodeUsedAt &&
							terminal.activationCodeExpiresAt <= new Date();
						const status = registration?.active
							? m.device_registered()
							: !terminal.enabled
								? 'Terminal disabled'
								: !terminal.activationCodeUsedAt
									? activationExpired
										? 'Activation code expired'
										: 'Awaiting activation on a POS device'
									: m.registration_revoked_status();
						return (
							<Card key={terminal.id}>
								<div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start">
									<span className="grid size-11 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
										<MonitorSmartphone size={20} />
									</span>
									<div className="min-w-0 flex-1">
										{isEditing ? (
											<div>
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
											{terminal.branchName} · {status}
										</p>
										<p className="mt-1 text-xs text-muted">
											Created on {terminal.createdAt.toLocaleString()}
										</p>
										{terminal.activeOrderCount > 0 && (
											<p className="mt-1 text-xs font-semibold text-accent">
												{m.terminal_active_orders({
													count: terminal.activeOrderCount,
												})}
											</p>
										)}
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
													disabled={update.isPending || !editName.trim()}
													onClick={async () => {
														setFeedback(null);
														try {
															await update.mutateAsync({
																terminalId: terminal.id,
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
										{terminal.enabled && !registration?.active && (
											<Button
												size="small"
												disabled={rotate.isPending}
												onClick={async () => {
													setFeedback(null);
													try {
														const result = await rotate.mutateAsync({
															terminalId: terminal.id,
														});
														revealActivation(result);
														await refresh();
														setFeedback({
															kind: 'success',
															message: `New activation code issued for ${result.name}.`,
														});
													} catch (cause) {
														setFeedback({
															kind: 'error',
															message: errorMessage(cause),
														});
													}
												}}
											>
												Issue new activation code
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
