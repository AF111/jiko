import { useState } from 'react';
import { Card, CardHeader, FormError } from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { ImageUpload } from '#/components/admin/image-upload';
import { errorMessage } from '#/lib/errors';
import { m } from '#/paraglide/messages';

export type ExpenseInput = {
	branchId: string;
	category:
		| 'ingredients'
		| 'payroll'
		| 'rent'
		| 'utilities'
		| 'marketing'
		| 'maintenance'
		| 'transport'
		| 'equipment'
		| 'tax'
		| 'other';
	description: string;
	amount: number | null;
	expenseDate: string;
	payee: string;
	paymentMethod: 'cash' | 'evc_plus' | 'edahab' | 'bank_transfer' | 'other';
	reference: string;
	notes: string;
	receiptUrl: string;
};

const categoryOptions = () => [
	{ value: 'ingredients', label: m.expense_ingredients() },
	{ value: 'payroll', label: m.expense_payroll() },
	{ value: 'rent', label: m.expense_rent() },
	{ value: 'utilities', label: m.expense_utilities() },
	{ value: 'marketing', label: m.expense_marketing() },
	{ value: 'maintenance', label: m.expense_maintenance() },
	{ value: 'transport', label: m.expense_transport() },
	{ value: 'equipment', label: m.expense_equipment() },
	{ value: 'tax', label: m.expense_tax() },
	{ value: 'other', label: m.expense_other() },
];

const paymentOptions = () => [
	{ value: 'cash', label: m.cash() },
	{ value: 'evc_plus', label: 'EVC Plus' },
	{ value: 'edahab', label: 'eDahab' },
	{ value: 'bank_transfer', label: m.bank_transfer() },
	{ value: 'other', label: m.expense_other() },
];

export function ExpenseForm({
	branches,
	defaultValues,
	submitLabel,
	onSubmit,
}: {
	branches: Array<{ id: string; name: string }>;
	defaultValues?: ExpenseInput;
	submitLabel: string;
	onSubmit: (
		value: Omit<ExpenseInput, 'amount'> & { amount: number },
	) => Promise<void>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useAppForm({
		defaultValues:
			defaultValues ??
			({
				branchId: branches[0]?.id ?? '',
				category: 'ingredients',
				description: '',
				amount: null,
				expenseDate: new Date().toISOString().slice(0, 10),
				payee: '',
				paymentMethod: 'cash',
				reference: '',
				notes: '',
				receiptUrl: '',
			} satisfies ExpenseInput),
		onSubmit: async ({ value }) => {
			setSubmitError(null);
			try {
				if (
					value.amount === null ||
					!Number.isFinite(value.amount) ||
					value.amount <= 0
				)
					throw new Error(m.expense_amount_positive());
				await onSubmit({
					...value,
					amount: value.amount,
					description: value.description.trim(),
					payee: value.payee.trim(),
					reference: value.reference.trim(),
					notes: value.notes.trim(),
				});
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_expense()));
			}
		},
	});

	return (
		<Card>
			<CardHeader
				title={m.expense_details()}
				description={m.expense_tracker_description()}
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
						name="branchId"
						validators={{
							onChange: ({ value }) =>
								value ? undefined : m.select_location(),
						}}
						children={(field) => (
							<field.SelectField
								label={m.location()}
								options={branches.map((branch) => ({
									value: branch.id,
									label: branch.name,
								}))}
							/>
						)}
					/>
					<form.AppField
						name="expenseDate"
						validators={{
							onChange: ({ value }) =>
								/^\d{4}-\d{2}-\d{2}$/.test(value)
									? undefined
									: m.select_date_range(),
						}}
						children={(field) => (
							<field.TextField label={m.expense_date()} type="date" />
						)}
					/>
					<form.AppField
						name="category"
						children={(field) => (
							<field.SelectField
								label={m.expense_category()}
								options={categoryOptions()}
							/>
						)}
					/>
					<form.AppField
						name="amount"
						validators={{
							onChange: ({ value }) =>
								value !== null && Number.isFinite(value) && value > 0
									? undefined
									: m.expense_amount_positive(),
						}}
						children={(field) => (
							<field.TextField
								label={`${m.value()} (USD)`}
								type="number"
								inputMode="decimal"
							/>
						)}
					/>
					<div className="md:col-span-2">
						<form.AppField
							name="description"
							validators={{
								onChange: ({ value }) =>
									value.trim().length >= 2
										? undefined
										: m.expense_description_required(),
							}}
							children={(field) => (
								<field.TextField
									label={m.expense_description()}
									maxLength={200}
								/>
							)}
						/>
					</div>
					<form.AppField
						name="payee"
						children={(field) => (
							<field.TextField label={m.payee()} maxLength={120} />
						)}
					/>
					<form.AppField
						name="paymentMethod"
						children={(field) => (
							<field.SelectField
								label={m.payment_method()}
								options={paymentOptions()}
							/>
						)}
					/>
					<form.AppField
						name="reference"
						children={(field) => (
							<field.TextField label={m.expense_reference()} maxLength={100} />
						)}
					/>
					<form.AppField
						name="notes"
						children={(field) => (
							<field.TextAreaField label={m.notes()} maxLength={1000} />
						)}
					/>
					<div className="md:col-span-2">
						<form.AppField name="receiptUrl">
							{(field) => (
								<ImageUpload
									value={field.state.value}
									onChange={field.handleChange}
									scope="expenses"
									label={m.receipt_image()}
									shape="landscape"
								/>
							)}
						</form.AppField>
					</div>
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
