import { createFormHook, createFormHookContexts } from '@tanstack/react-form';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ChoiceMenu } from '#/components/admin/choice-menu';
import { m } from '#/paraglide/messages';

const { fieldContext, formContext, useFieldContext, useFormContext } =
	createFormHookContexts();

export const ASYNC_VALIDATION_DEBOUNCE_MS = 250;

export function debouncedAsyncValidator<Value>(
	validate: (value: Value) => Promise<string | undefined>,
) {
	return {
		onChangeAsyncDebounceMs: ASYNC_VALIDATION_DEBOUNCE_MS,
		onChangeAsync: ({ value }: { value: Value }) => validate(value),
	};
}

export function onChangeValidator<Value>(
	validate: (value: Value) => string | undefined,
) {
	return {
		onChange: ({ value }: { value: Value }) => validate(value),
	};
}

export function focusFirstInvalidControl(form: HTMLFormElement | null) {
	if (!form) return false;
	const control = form.querySelector<HTMLElement>(
		'[aria-invalid="true"]:not([disabled])',
	);
	if (!control) return false;
	control.focus({ preventScroll: true });
	control.scrollIntoView({ behavior: 'smooth', block: 'center' });
	return true;
}

function afterNextPaint() {
	if (typeof window === 'undefined') return Promise.resolve();
	return new Promise<void>((resolve) => {
		window.requestAnimationFrame(() => resolve());
	});
}

export async function submitFormAndFocusFirstError(
	event: FormEvent<HTMLFormElement>,
	submit: () => unknown,
) {
	event.preventDefault();
	const form = event.currentTarget;
	try {
		await submit();
	} finally {
		await afterNextPaint();
		if (form.isConnected) focusFirstInvalidControl(form);
	}
}

export function fieldErrorMessage(errors: unknown[]) {
	if (!errors.length) return '';
	const first = errors[0] as { message?: unknown } | undefined;
	return String(first?.message ?? first);
}

function FieldShell({
	fieldName,
	label,
	hint,
	errors,
	children,
}: {
	fieldName: string;
	label: string;
	hint?: string;
	errors: unknown[];
	children: React.ReactNode;
}) {
	const error = fieldErrorMessage(errors);
	return (
		<div>
			<label
				htmlFor={fieldName}
				className="block text-sm font-semibold text-foreground"
			>
				{label}
			</label>
			{children}
			<span
				id={`${fieldName}-feedback`}
				role={error ? 'alert' : undefined}
				aria-live={error ? 'polite' : undefined}
				data-error={Boolean(error)}
				className="ui-field-feedback"
				title={error || hint}
			>
				{error || hint || '\u00A0'}
			</span>
		</div>
	);
}

function TextField({
	label,
	type = 'text',
	placeholder,
	hint,
	maxLength,
	inputMode,
	autoComplete,
	revealable = false,
}: {
	label: string;
	type?: string;
	placeholder?: string;
	hint?: string;
	maxLength?: number;
	inputMode?: 'text' | 'email' | 'numeric' | 'decimal' | 'tel' | 'url';
	autoComplete?: string;
	revealable?: boolean;
}) {
	const field = useFieldContext<string | number | null>();
	const errors = field.state.meta.errors;
	const [revealed, setRevealed] = useState(false);
	return (
		<FieldShell
			fieldName={field.name}
			label={label}
			hint={hint}
			errors={errors}
		>
			<span className="relative block">
				<input
					id={field.name}
					name={field.name}
					type={revealable && revealed ? 'text' : type}
					min={type === 'number' ? 0 : undefined}
					step={type === 'number' ? 'any' : undefined}
					maxLength={maxLength}
					inputMode={inputMode}
					autoComplete={autoComplete}
					placeholder={placeholder}
					value={field.state.value ?? ''}
					onBlur={field.handleBlur}
					onChange={(event) =>
						field.handleChange(
							type === 'number'
								? event.target.value === ''
									? null
									: Number(event.target.value)
								: event.target.value,
						)
					}
					aria-invalid={errors.length > 0}
					aria-describedby={`${field.name}-feedback`}
					className={`ui-control mt-2 ${revealable ? 'pr-10' : ''}`}
				/>
				{revealable && (
					<button
						type="button"
						onClick={() => setRevealed((current) => !current)}
						className="absolute bottom-0 right-0 grid size-10 place-items-center rounded-ui text-muted hover:bg-surface-muted hover:text-foreground"
						aria-label={revealed ? m.hide_pin() : m.show_pin()}
					>
						{revealed ? <EyeOff size={17} /> : <Eye size={17} />}
					</button>
				)}
			</span>
		</FieldShell>
	);
}

function TextAreaField({
	label,
	placeholder,
	hint,
	maxLength,
}: {
	label: string;
	placeholder?: string;
	hint?: string;
	maxLength?: number;
}) {
	const field = useFieldContext<string>();
	const errors = field.state.meta.errors;
	return (
		<FieldShell
			fieldName={field.name}
			label={label}
			hint={hint}
			errors={errors}
		>
			<textarea
				id={field.name}
				name={field.name}
				rows={3}
				placeholder={placeholder}
				maxLength={maxLength}
				value={field.state.value}
				onBlur={field.handleBlur}
				onChange={(event) => field.handleChange(event.target.value)}
				aria-invalid={errors.length > 0}
				aria-describedby={`${field.name}-feedback`}
				className="ui-control mt-2 min-h-24 resize-y py-3"
			/>
		</FieldShell>
	);
}

function SelectField({
	label,
	options,
}: {
	label: string;
	options: Array<{ label: string; value: string }>;
}) {
	const field = useFieldContext<string>();
	const errors = field.state.meta.errors;
	return (
		<FieldShell fieldName={field.name} label={label} errors={errors}>
			<div className="mt-2">
				<ChoiceMenu
					id={field.name}
					value={field.state.value}
					label={label}
					options={[{ label: m.select(), value: '' }, ...options]}
					onChange={(value) => {
						field.handleChange(value);
						field.handleBlur();
					}}
					align="left"
					fullWidth
					describedBy={`${field.name}-feedback`}
					invalid={errors.length > 0}
				/>
			</div>
		</FieldShell>
	);
}

function CheckboxField({ label, hint }: { label: string; hint?: string }) {
	const field = useFieldContext<boolean>();
	const errors = field.state.meta.errors;
	const error = fieldErrorMessage(errors);
	return (
		<div>
			<label
				className={`flex min-h-16 cursor-pointer gap-3 rounded-ui border p-3 transition ${
					errors.length
						? 'border-accent bg-danger-tint'
						: 'border-ui-border bg-surface hover:border-ui-border-strong'
				}`}
			>
				<input
					type="checkbox"
					checked={field.state.value}
					onChange={(event) => field.handleChange(event.target.checked)}
					aria-invalid={errors.length > 0}
					aria-describedby={`${field.name}-feedback`}
					className="mt-0.5 size-4 accent-brand"
				/>
				<span>
					<span className="block text-sm font-semibold text-foreground">
						{label}
					</span>
					{hint && (
						<span className="mt-1 block text-xs leading-4 text-muted">
							{hint}
						</span>
					)}
				</span>
			</label>
			<span
				id={`${field.name}-feedback`}
				role={error ? 'alert' : undefined}
				aria-live={error ? 'polite' : undefined}
				data-error={Boolean(error)}
				className="ui-field-feedback"
				title={error}
			>
				{error || '\u00A0'}
			</span>
		</div>
	);
}

function SubmitButton({ children }: { children: React.ReactNode }) {
	const form = useFormContext();
	return (
		<form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
			{([canSubmit, isSubmitting]) => (
				<button
					type="submit"
					disabled={!canSubmit || isSubmitting}
					className="ui-button ui-button--primary"
				>
					{isSubmitting && <Loader2 size={15} className="animate-spin" />}
					{isSubmitting ? m.saving() : children}
				</button>
			)}
		</form.Subscribe>
	);
}

export const { useAppForm } = createFormHook({
	fieldComponents: {
		TextField,
		TextAreaField,
		SelectField,
		CheckboxField,
	},
	formComponents: { SubmitButton },
	fieldContext,
	formContext,
});
