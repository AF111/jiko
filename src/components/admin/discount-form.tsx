import { useState } from 'react';
import { Card, CardHeader, FormError } from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { storedDiscountValue } from '#/lib/business-rules';
import { errorMessage } from '#/lib/errors';
import { m } from '#/paraglide/messages';

export type DiscountInput = {
	name: string;
	code: string;
	type: 'percentage' | 'fixed';
	value: number;
	allBranches: boolean;
	branchIds: string[];
};

export function DiscountForm({
	defaultValues,
	branches,
	defaultBranchId,
	canManageAllBranches = true,
	submitLabel,
	onSubmit,
}: {
	defaultValues?: DiscountInput;
	branches: Array<{ id: string; name: string; isPrimary: boolean }>;
	defaultBranchId?: string;
	canManageAllBranches?: boolean;
	submitLabel: string;
	onSubmit: (value: DiscountInput) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const initialValues: DiscountInput = defaultValues ?? {
		name: '',
		code: '',
		type: 'percentage',
		value: 10,
		allBranches: false,
		branchIds: defaultBranchId ? [defaultBranchId] : [],
	};
	const form = useAppForm({
		defaultValues: initialValues,
		onSubmit: async ({ value }) => {
			setSubmitError(null);
			try {
				storedDiscountValue(value.type, value.value);
				if (!value.allBranches && value.branchIds.length === 0)
					throw new Error(m.select_at_least_one_location());
				await onSubmit({
					...value,
					name: value.name.trim(),
					code: value.code.trim().toUpperCase(),
				});
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_discount()));
			}
		},
	});
	return (
		<Card>
			<CardHeader
				title={m.discount_details()}
				description={m.discount_details_hint()}
			/>
			<FormError message={submitError} />
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<div className="grid gap-4 p-4 md:grid-cols-2">
					<form.AppField
						name="name"
						validators={{
							onChange: ({ value }) =>
								value.trim() ? undefined : m.discount_name_required(),
						}}
						children={(field) => <field.TextField label={m.internal_name()} />}
					/>
					<form.AppField
						name="code"
						validators={{
							onChange: ({ value }) =>
								value.trim().length >= 2 ? undefined : m.code_min_length(),
						}}
						children={(field) => <field.TextField label={m.customer_code()} />}
					/>
					<form.AppField
						name="type"
						children={(field) => (
							<field.SelectField
								label={m.discount_type()}
								options={[
									{ label: m.percentage(), value: 'percentage' },
									{ label: m.fixed_amount(), value: 'fixed' },
								]}
							/>
						)}
					/>
					<form.AppField
						name="value"
						validators={{
							onChange: ({ value }) => {
								if (!Number.isFinite(value) || value <= 0)
									return m.value_positive();
								if (form.state.values.type === 'percentage' && value > 100)
									return m.percentage_maximum();
								return undefined;
							},
						}}
						children={(field) => (
							<field.TextField label={m.value()} type="number" />
						)}
					/>
					{canManageAllBranches ? (
						<div className="md:col-span-2">
							<form.AppField
								name="allBranches"
								children={(field) => (
									<field.CheckboxField
										label={m.all_locations()}
										hint={m.all_locations_hint()}
									/>
								)}
							/>
						</div>
					) : null}
					<form.Subscribe selector={(state) => state.values.allBranches}>
						{(allBranches) =>
							allBranches ? null : (
								<div className="md:col-span-2">
									<form.AppField
										name="branchIds"
										validators={{
											onChange: ({ value }) =>
												value.length
													? undefined
													: m.select_at_least_one_location(),
										}}
										children={(field) => {
											const error = field.state.meta.errors[0];
											return (
												<fieldset>
													<legend className="text-sm font-semibold text-foreground">
														{m.available_locations()}
													</legend>
													<div className="mt-2 grid gap-2 sm:grid-cols-2">
														{branches.map((branch) => {
															const checked = field.state.value.includes(
																branch.id,
															);
															return (
																<label
																	key={branch.id}
																	className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-ui border p-3 transition ${
																		checked
																			? 'border-brand bg-info-tint'
																			: 'border-ui-border bg-surface hover:border-ui-border-strong'
																	}`}
																>
																	<input
																		type="checkbox"
																		checked={checked}
																		onChange={(event) => {
																			field.handleChange(
																				event.target.checked
																					? [...field.state.value, branch.id]
																					: field.state.value.filter(
																							(id) => id !== branch.id,
																						),
																			);
																		}}
																		aria-invalid={Boolean(error)}
																		aria-describedby={`${field.name}-feedback`}
																		className="size-4 accent-brand"
																	/>
																	<span className="text-sm font-semibold">
																		{branch.name}
																		{branch.isPrimary ? (
																			<span className="ml-2 text-xs font-medium text-muted">
																				{m.primary_branch()}
																			</span>
																		) : null}
																	</span>
																</label>
															);
														})}
													</div>
													<span
														className="ui-field-feedback"
														data-error={Boolean(error)}
														role={error ? 'alert' : undefined}
													>
														{error ? String(error) : '\u00A0'}
													</span>
												</fieldset>
											);
										}}
									/>
								</div>
							)
						}
					</form.Subscribe>
				</div>
				<div className="flex justify-end border-t border-ui-border p-4">
					<form.AppForm>
						<form.SubmitButton>{submitLabel}</form.SubmitButton>
					</form.AppForm>
				</div>
			</form>
		</Card>
	);
}
