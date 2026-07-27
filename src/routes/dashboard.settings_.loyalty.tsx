import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Gift, RefreshCcw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
	Button,
	Card,
	CardHeader,
	EmptyState,
	FormError,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { requireDashboardRole } from '#/lib/dashboard-route-access';
import { errorMessage } from '#/lib/errors';
import { notifyError, notifySuccess } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/settings_/loyalty')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['admin', 'super_admin']),
	component: LoyaltySettingsPage,
});

function LoyaltySettingsPage() {
	const client = useQueryClient();
	const query = useQuery(orpc.admin.loyaltySettings.queryOptions());
	const update = useMutation(
		orpc.admin.updateLoyaltySettings.mutationOptions(),
	);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Gift />}
				title={m.unable_load_loyalty_settings()}
				description={query.error.message}
				action={
					<Button type="button" onClick={() => void query.refetch()}>
						{m.try_again()}
					</Button>
				}
			/>
		);
	return (
		<>
			<PageHeader
				eyebrow={m.settings()}
				title={m.loyalty_system()}
				description={m.loyalty_system_description()}
			/>
			<LoyaltySettingsForm
				key={JSON.stringify(query.data)}
				value={query.data}
				onSubmit={async (value) => {
					try {
						await update.mutateAsync(value);
						await client.invalidateQueries({
							queryKey: orpc.admin.loyaltySettings.key(),
						});
						notifySuccess(m.loyalty_settings_saved());
					} catch (cause) {
						notifyError(cause, m.unable_save_loyalty_settings());
						throw cause;
					}
				}}
			/>
		</>
	);
}

function LoyaltySettingsForm({
	value,
	onSubmit,
}: {
	value: {
		enabled: boolean;
		pointsPerOrder: number;
		redemptionEnabled: boolean;
		redemptionThreshold: number;
		rewardCredit: number;
	};
	onSubmit: (value: {
		enabled: boolean;
		pointsPerOrder: number;
		redemptionEnabled: boolean;
		redemptionThreshold: number;
		rewardCredit: number;
	}) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useAppForm({
		defaultValues: value,
		onSubmit: async ({ value: input }) => {
			setSubmitError(null);
			try {
				await onSubmit(input);
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_loyalty_settings()));
			}
		},
	});
	return (
		<Card>
			<CardHeader
				title={m.loyalty_program()}
				description={m.loyalty_program_hint()}
			/>
			<FormError message={submitError} />
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<div className="space-y-5 p-5">
					<form.AppField
						name="enabled"
						children={(field) => (
							<SettingsSwitch
								checked={field.state.value}
								onChange={field.handleChange}
								icon={<Sparkles size={18} />}
								title={m.enable_loyalty_system()}
								description={m.enable_loyalty_system_hint()}
							/>
						)}
					/>
					<form.Subscribe selector={(state) => state.values.enabled}>
						{(enabled) =>
							enabled ? (
								<div className="space-y-5">
									<div className="grid gap-4 rounded-ui border border-ui-border bg-surface-muted p-4 md:grid-cols-2">
										<div className="md:col-span-2">
											<p className="text-sm font-bold">{m.points_earning()}</p>
											<p className="mt-1 text-xs text-muted">
												{m.points_earning_hint()}
											</p>
										</div>
										<form.AppField
											name="pointsPerOrder"
											validators={{
												onChange: ({ value }) =>
													Number.isInteger(value) &&
													value >= 0 &&
													value <= 100000
														? undefined
														: m.points_per_order_range(),
											}}
											children={(field) => (
												<field.TextField
													type="number"
													label={m.points_per_order()}
													hint={m.points_per_order_hint()}
												/>
											)}
										/>
									</div>
									<div className="rounded-ui border border-ui-border bg-surface-muted p-4">
										<form.AppField
											name="redemptionEnabled"
											children={(field) => (
												<SettingsSwitch
													checked={field.state.value}
													onChange={field.handleChange}
													icon={<RefreshCcw size={18} />}
													title={m.allow_points_redemption()}
													description={m.allow_points_redemption_hint()}
												/>
											)}
										/>
										<form.Subscribe
											selector={(state) => state.values.redemptionEnabled}
										>
											{(redemptionEnabled) =>
												redemptionEnabled ? (
													<div className="mt-4 grid gap-4 border-t border-ui-border pt-4 md:grid-cols-2">
														<form.AppField
															name="redemptionThreshold"
															validators={{
																onChange: ({ value }) =>
																	Number.isInteger(value) &&
																	value >= 1 &&
																	value <= 1000000
																		? undefined
																		: m.redemption_threshold_range(),
															}}
															children={(field) => (
																<field.TextField
																	type="number"
																	label={m.points_needed_for_credit()}
																	hint={m.points_needed_for_credit_hint()}
																/>
															)}
														/>
														<form.AppField
															name="rewardCredit"
															validators={{
																onChange: ({ value }) =>
																	Number.isFinite(value) &&
																	value >= 0 &&
																	value <= 100000
																		? undefined
																		: m.reward_credit_range(),
															}}
															children={(field) => (
																<field.TextField
																	type="number"
																	label={m.credit_reward_usd()}
																	hint={m.credit_reward_usd_hint()}
																/>
															)}
														/>
														<div className="md:col-span-2 rounded-ui bg-info-tint p-4 text-sm font-semibold text-foreground">
															{m.loyalty_exchange_example({
																points: form.getFieldValue(
																	'redemptionThreshold',
																),
																credit: Number(
																	form.getFieldValue('rewardCredit'),
																).toFixed(2),
															})}
														</div>
													</div>
												) : null
											}
										</form.Subscribe>
									</div>
								</div>
							) : (
								<div className="rounded-ui border border-dashed border-ui-border bg-surface-muted p-6 text-center">
									<Gift className="mx-auto text-muted" size={28} />
									<p className="mt-3 text-sm font-bold text-muted">
										{m.loyalty_disabled_hint()}
									</p>
								</div>
							)
						}
					</form.Subscribe>
				</div>
				<div className="flex justify-end border-t border-ui-border bg-surface-muted p-4">
					<form.AppForm>
						<form.SubmitButton>{m.save_loyalty_settings()}</form.SubmitButton>
					</form.AppForm>
				</div>
			</form>
		</Card>
	);
}

function SettingsSwitch({
	checked,
	onChange,
	icon,
	title,
	description,
}: {
	checked: boolean;
	onChange: (value: boolean) => void;
	icon: React.ReactNode;
	title: string;
	description: string;
}) {
	return (
		<div className="flex items-center gap-4 rounded-ui border border-ui-border bg-surface p-4">
			<span className="grid size-11 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
				{icon}
			</span>
			<span className="min-w-0 flex-1">
				<span className="block text-sm font-bold">{title}</span>
				<span className="mt-1 block text-xs leading-5 text-muted">
					{description}
				</span>
			</span>
			<button
				type="button"
				role="switch"
				aria-checked={checked}
				onClick={() => onChange(!checked)}
				className={`relative h-7 w-12 shrink-0 rounded-full transition ${
					checked ? 'bg-brand' : 'bg-ui-border-strong'
				}`}
			>
				<span
					className={`absolute top-1 size-5 rounded-full bg-white shadow transition ${
						checked ? 'left-6' : 'left-1'
					}`}
				/>
			</button>
		</div>
	);
}
