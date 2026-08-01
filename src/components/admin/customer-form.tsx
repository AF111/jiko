import { useState } from 'react';
import { Card, CardHeader, FormError } from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { errorMessage } from '#/lib/errors';
import { m } from '#/paraglide/messages';

export type CustomerInput = {
	name: string;
	email: string;
	phone: string;
	notes: string;
};

export function CustomerForm({
	defaultValues,
	submitLabel,
	onSubmit,
}: {
	defaultValues?: CustomerInput;
	submitLabel: string;
	onSubmit: (value: CustomerInput) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useAppForm({
		defaultValues: defaultValues ?? {
			name: '',
			email: '',
			phone: '',
			notes: '',
		},
		onSubmit: async ({ value }) => {
			setSubmitError(null);
			if (!value.phone.trim() && !value.email.trim()) {
				setSubmitError(m.customer_contact_required());
				return;
			}
			try {
				await onSubmit({
					...value,
					name: value.name.trim(),
					email: value.email.trim().toLowerCase(),
					phone: value.phone.trim(),
				});
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_customer()));
			}
		},
	});
	return (
		<Card>
			<CardHeader
				title={m.customer_details()}
				description={m.customer_details_hint()}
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
								value.trim() ? undefined : m.customer_name_required(),
						}}
						children={(field) => <field.TextField label={m.full_name()} />}
					/>
					<form.AppField
						name="email"
						validators={{
							onChange: ({ value }) =>
								!value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
									? undefined
									: m.valid_email_required(),
						}}
						children={(field) => (
							<field.TextField label={m.email()} type="email" />
						)}
					/>
					<form.AppField
						name="phone"
						children={(field) => <field.TextField label={m.phone()} />}
					/>
					<div className="md:col-span-2">
						<form.AppField
							name="notes"
							children={(field) => (
								<field.TextAreaField
									label={m.notes()}
									placeholder={m.notes_placeholder()}
								/>
							)}
						/>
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
