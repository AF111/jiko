import { useState } from "react";
import { useAppForm } from "#/components/admin/app-form";
import { Card, CardHeader, FormError } from "#/components/admin/admin-ui";
import { errorMessage } from "#/lib/errors";
import { storedDiscountValue } from "#/lib/business-rules";
import { m } from "#/paraglide/messages";

export type DiscountInput = {
	name: string;
	code: string;
	type: "percentage" | "fixed";
	value: number;
};

export function DiscountForm({
	defaultValues,
	submitLabel,
	onSubmit,
}: {
	defaultValues?: DiscountInput;
	submitLabel: string;
	onSubmit: (value: DiscountInput) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const initialValues: DiscountInput = defaultValues ?? {
		name: "",
		code: "",
		type: "percentage",
		value: 10,
	};
	const form = useAppForm({
		defaultValues: initialValues,
		onSubmit: async ({ value }) => {
			setSubmitError(null);
			try {
				storedDiscountValue(value.type, value.value);
				await onSubmit({ ...value, name: value.name.trim(), code: value.code.trim().toUpperCase() });
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_discount()));
			}
		},
	});
	return (
		<Card>
			<CardHeader title={m.discount_details()} description={m.discount_details_hint()} />
			<FormError message={submitError} />
			<form onSubmit={(event) => { event.preventDefault(); form.handleSubmit(); }}>
				<div className="grid gap-4 p-5 md:grid-cols-2">
					<form.AppField name="name" validators={{ onBlur: ({ value }) => value.trim() ? undefined : m.discount_name_required() }} children={(field) => <field.TextField label={m.internal_name()} />} />
					<form.AppField name="code" validators={{ onBlur: ({ value }) => value.trim().length >= 2 ? undefined : m.code_min_length() }} children={(field) => <field.TextField label={m.customer_code()} />} />
					<form.AppField name="type" children={(field) => <field.SelectField label={m.discount_type()} options={[{ label: m.percentage(), value: "percentage" }, { label: m.fixed_amount(), value: "fixed" }]} />} />
					<form.AppField name="value" validators={{ onBlur: ({ value }) => value > 0 ? undefined : m.value_positive() }} children={(field) => <field.TextField label={m.value()} type="number" />} />
				</div>
				<div className="flex justify-end border-t p-4">
					<form.AppForm><form.SubmitButton>{submitLabel}</form.SubmitButton></form.AppForm>
				</div>
			</form>
		</Card>
	);
}
