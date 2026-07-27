import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
	BadgeDollarSign,
	Banknote,
	Plus,
	RefreshCcw,
	Store,
	Trash2,
	WalletCards,
} from 'lucide-react';
import { useState } from 'react';
import {
	Button,
	Card,
	CardHeader,
	EmptyState,
	FormError,
	PageHeader,
	PageLoading,
	Switch,
} from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { ChoiceMenu } from '#/components/admin/choice-menu';
import { requireDashboardRole } from '#/lib/dashboard-route-access';
import { errorMessage } from '#/lib/errors';
import { notifyError, notifySuccess } from '#/lib/feedback';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/settings_/payments')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['admin', 'super_admin']),
	component: PaymentSettingsPage,
});

type PaymentSettings = Awaited<
	ReturnType<typeof orpcClient.admin.paymentSettings>
>;
type PaymentAccountValue = Omit<
	PaymentSettings['methods'][number]['accounts'][number],
	'id'
> & {
	id: string | null;
};
type PaymentMethodValue = Omit<
	PaymentSettings['methods'][number],
	'accounts'
> & {
	accounts: PaymentAccountValue[];
	inherit: boolean;
};
type PaymentSettingsFormValue = {
	branchId: string;
	methods: PaymentMethodValue[];
};

const methodIndexes = [0, 1, 2, 3, 4] as const;

function PaymentSettingsPage() {
	const client = useQueryClient();
	const { dashboard } = Route.useRouteContext();
	const query = useQuery(
		orpc.admin.paymentSettings.queryOptions({ input: {} }),
	);
	const update = useMutation(
		orpc.admin.updatePaymentSettings.mutationOptions(),
	);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<WalletCards />}
				title={m.unable_load_payment_settings()}
				description={query.error.message}
				action={
					<Button type="button" onClick={() => void query.refetch()}>
						{m.try_again()}
					</Button>
				}
			/>
		);
	const businessId = dashboard.restaurant?.id;
	const isBusinessRoot = query.data.branch.id === businessId;
	const values = {
		branchId: query.data.branch.id,
		methods: query.data.methods.map(
			(method): PaymentMethodValue => ({
				...method,
				inherit: !isBusinessRoot && method.inherited,
			}),
		),
	};
	return (
		<>
			<PageHeader
				eyebrow={m.settings()}
				title={m.payment_settings()}
				description={m.payment_settings_description()}
			/>
			<PaymentSettingsForm
				key={JSON.stringify(values)}
				value={values}
				branch={query.data.branch}
				canInherit={!isBusinessRoot}
				onSubmit={async (input) => {
					try {
						await update.mutateAsync({
							branchId: input.branchId,
							methods: input.methods.map((method) => ({
								provider: method.provider,
								enabled: method.enabled,
								accounts: method.accounts,
								inherit: method.inherit,
							})),
						});
						await client.invalidateQueries({
							queryKey: orpc.admin.paymentSettings.key(),
						});
						notifySuccess(m.payment_settings_saved());
					} catch (cause) {
						notifyError(cause, m.unable_save_payment_settings());
						throw cause;
					}
				}}
			/>
		</>
	);
}

function usePaymentSettingsForm(
	value: PaymentSettingsFormValue,
	onSubmit: (value: PaymentSettingsFormValue) => Promise<unknown>,
	setSubmitError: (value: string | null) => void,
) {
	return useAppForm({
		defaultValues: value,
		onSubmit: async ({ value: input }) => {
			setSubmitError(null);
			try {
				await onSubmit(input);
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_payment_settings()));
			}
		},
	});
}

function PaymentSettingsForm({
	value,
	branch,
	canInherit,
	onSubmit,
}: {
	value: PaymentSettingsFormValue;
	branch: PaymentSettings['branch'];
	canInherit: boolean;
	onSubmit: (value: PaymentSettingsFormValue) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = usePaymentSettingsForm(value, onSubmit, setSubmitError);
	return (
		<Card>
			<CardHeader
				title={m.payment_methods()}
				description={`${m.configured_for({ branch: branch.name })} · ${m.payment_methods_description()}`}
			/>
			<FormError message={submitError} />
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<div className="space-y-4 p-5">
					{methodIndexes.map((index) => {
						const method = value.methods[index];
						return method ? (
							<PaymentMethodFields
								key={method.provider}
								form={form}
								index={index}
								method={method}
								canInherit={canInherit}
							/>
						) : null;
					})}
				</div>
				<div className="flex justify-end border-t border-ui-border bg-surface-muted p-4">
					<form.AppForm>
						<form.SubmitButton>{m.save_payment_settings()}</form.SubmitButton>
					</form.AppForm>
				</div>
			</form>
		</Card>
	);
}

function PaymentMethodFields({
	form,
	index,
	method,
	canInherit,
}: {
	form: ReturnType<typeof usePaymentSettingsForm>;
	index: (typeof methodIndexes)[number];
	method: PaymentMethodValue;
	canInherit: boolean;
}) {
	const wallet = method.provider === 'evc_plus' || method.provider === 'edahab';
	const label = paymentMethodLabel(method.provider, method.label);
	const description = paymentMethodDescription(method.provider);
	const Icon =
		method.provider === 'cash'
			? Banknote
			: method.provider === 'pay_at_counter'
				? Store
				: method.provider === 'customer_credit'
					? BadgeDollarSign
					: WalletCards;
	return (
		<form.Subscribe
			selector={(state) => ({
				enabled: state.values.methods[index]?.enabled ?? false,
				inherit: state.values.methods[index]?.inherit ?? false,
				accounts: state.values.methods[index]?.accounts ?? [],
			})}
		>
			{({ enabled, inherit, accounts }) => (
				<section className="rounded-ui border border-ui-border bg-surface">
					<div className="flex items-center gap-4 p-4">
						<span className="grid size-11 shrink-0 place-items-center rounded-ui bg-info-tint text-brand">
							<Icon size={19} />
						</span>
						<div className="min-w-0 flex-1">
							<h3 className="text-sm font-bold text-foreground">{label}</h3>
							<p className="mt-1 text-xs leading-5 text-muted">{description}</p>
						</div>
						<form.AppField
							name={`methods[${index}].enabled`}
							children={(field) => (
								<Switch
									checked={field.state.value}
									disabled={inherit}
									onCheckedChange={field.handleChange}
									label={m.enable_payment_method({ method: label })}
								/>
							)}
						/>
					</div>

					{canInherit && (
						<div className="flex items-center gap-3 border-t border-ui-border bg-surface-muted px-4 py-3">
							<RefreshCcw size={15} className="shrink-0 text-muted" />
							<div className="flex min-w-0 flex-1 items-center gap-3 text-xs font-semibold text-foreground">
								<form.AppField
									name={`methods[${index}].inherit`}
									children={(field) => (
										<input
											type="checkbox"
											aria-label={m.use_restaurant_default()}
											checked={field.state.value}
											onChange={(event) =>
												field.handleChange(event.target.checked)
											}
											className="size-4 accent-brand"
										/>
									)}
								/>
								<span>
									{m.use_restaurant_default()}
									{method.inherited && (
										<span className="ml-2 font-normal text-muted">
											{m.inherited_payment_hint()}
										</span>
									)}
								</span>
							</div>
						</div>
					)}

					{wallet && enabled && !inherit ? (
						<div className="border-t border-ui-border bg-surface-muted p-4">
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div>
									<h4 className="text-sm font-bold text-foreground">
										{m.receiving_accounts()}
									</h4>
									<p className="mt-1 text-xs leading-5 text-muted">
										{m.wallet_account_hint()}
									</p>
								</div>
								<Button
									type="button"
									variant="secondary"
									onClick={() =>
										form.setFieldValue(`methods[${index}].accounts`, [
											...accounts,
											{
												id: null,
												label: '',
												type: 'personal',
												identifier: '',
												enabled: true,
											},
										])
									}
								>
									<Plus size={15} />
									{m.add_account()}
								</Button>
							</div>
							{accounts.length ? (
								<div className="mt-4 space-y-3">
									{accounts.map((account, accountIndex) => (
										<PaymentAccountFields
											key={account.id ?? `new-${accountIndex}`}
											form={form}
											methodIndex={index}
											accountIndex={accountIndex}
											account={account}
											onRemove={() =>
												form.setFieldValue(
													`methods[${index}].accounts`,
													accounts.filter(
														(_, candidateIndex) =>
															candidateIndex !== accountIndex,
													),
												)
											}
										/>
									))}
								</div>
							) : (
								<p className="mt-4 rounded-ui border border-dashed border-ui-border p-4 text-center text-sm text-muted">
									{m.no_payment_accounts()}
								</p>
							)}
						</div>
					) : null}
				</section>
			)}
		</form.Subscribe>
	);
}

function PaymentAccountFields({
	form,
	methodIndex,
	accountIndex,
	account,
	onRemove,
}: {
	form: ReturnType<typeof usePaymentSettingsForm>;
	methodIndex: (typeof methodIndexes)[number];
	accountIndex: number;
	account: PaymentMethodValue['accounts'][number];
	onRemove: () => void;
}) {
	const prefix = `methods[${methodIndex}].accounts[${accountIndex}]` as const;
	return (
		<div className="grid items-start gap-3 rounded-ui border border-ui-border bg-surface p-4 lg:grid-cols-[minmax(0,1fr)_12rem_minmax(0,1fr)_auto_auto]">
			<form.AppField
				name={`${prefix}.label`}
				validators={{
					onChange: ({ value }) =>
						value.trim() ? undefined : m.account_name(),
				}}
				children={(field) => (
					<field.TextField
						label={m.account_name()}
						placeholder={m.account_name_placeholder()}
						maxLength={60}
					/>
				)}
			/>
			<form.AppField
				name={`${prefix}.type`}
				children={(field) => (
					<div>
						<p className="text-sm font-semibold text-foreground">
							{m.account_type()}
						</p>
						<div className="mt-2">
							<ChoiceMenu
								label={m.account_type()}
								value={field.state.value}
								options={[
									{
										value: 'personal',
										label: m.personal_account(),
									},
									{
										value: 'merchant',
										label: m.merchant_account(),
									},
								]}
								onChange={field.handleChange}
								fullWidth
								align="left"
							/>
						</div>
						<p className="ui-field-feedback">{'\u00A0'}</p>
					</div>
				)}
			/>
			<form.AppField
				name={`${prefix}.identifier`}
				validators={{
					onChange: ({ value: identifier }) =>
						account.type === 'merchant'
							? /^\d{2,20}$/.test(identifier.trim())
								? undefined
								: m.merchant_code()
							: /^\+?[\d\s()-]{7,24}$/.test(identifier.trim())
								? undefined
								: m.receiving_phone_number(),
				}}
				children={(field) => (
					<field.TextField
						label={
							account.type === 'merchant'
								? m.merchant_code()
								: m.receiving_phone_number()
						}
						inputMode={account.type === 'merchant' ? 'numeric' : 'tel'}
					/>
				)}
			/>
			<div className="pt-8">
				<form.AppField
					name={`${prefix}.enabled`}
					children={(field) => (
						<Switch
							checked={field.state.value}
							onCheckedChange={field.handleChange}
							label={m.enable_payment_account({
								account: account.label || m.account_name(),
							})}
						/>
					)}
				/>
			</div>
			<div className="pt-7">
				<Button
					type="button"
					variant="ghost"
					aria-label={m.remove_account()}
					onClick={onRemove}
				>
					<Trash2 size={16} />
				</Button>
			</div>
		</div>
	);
}

function paymentMethodLabel(provider: string, fallback: string) {
	if (provider === 'cash') return m.cash();
	if (provider === 'pay_at_counter') return m.pay_at_cashier();
	if (provider === 'customer_credit') return m.customer_credit();
	return fallback;
}

function paymentMethodDescription(provider: string) {
	if (provider === 'cash') return m.payment_method_cash_description();
	if (provider === 'pay_at_counter')
		return m.payment_method_counter_description();
	if (provider === 'customer_credit')
		return m.payment_method_credit_description();
	return m.payment_method_wallet_description();
}
