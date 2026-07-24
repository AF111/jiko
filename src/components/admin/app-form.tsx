import { createFormHook, createFormHookContexts } from '@tanstack/react-form'
import { Loader2 } from 'lucide-react'
import { m } from '#/paraglide/messages'

const { fieldContext, formContext, useFieldContext, useFormContext } =
  createFormHookContexts()

function FieldShell({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="block text-sm font-semibold text-[#26322b]">
      {label}
      {children}
      {hint && <span className="mt-1.5 block text-xs font-normal text-neutral-400">{hint}</span>}
    </label>
  )
}

const controlClass =
  'mt-2 h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm outline-none transition focus:border-brand focus:ring-3 focus:ring-brand/10 disabled:bg-neutral-50'

function FieldError({ errors }: { errors: unknown[] }) {
  if (!errors.length) return null
  const first = errors[0] as { message?: unknown } | undefined
  return (
    <span role="alert" className="mt-1.5 block text-xs font-medium text-red-600">
      {String(first?.message ?? first)}
    </span>
  )
}

function TextField({
  label,
  type = 'text',
  placeholder,
  hint,
}: {
  label: string
  type?: string
  placeholder?: string
  hint?: string
}) {
  const field = useFieldContext<string | number | null>()
  const errors = field.state.meta.errors
  return (
    <FieldShell label={label} hint={hint}>
      <input
        id={field.name}
        name={field.name}
        type={type}
        min={type === 'number' ? 0 : undefined}
        step={type === 'number' ? 'any' : undefined}
        placeholder={placeholder}
        value={field.state.value ?? ''}
        onBlur={field.handleBlur}
        onChange={(event) =>
          field.handleChange(
            type === 'number'
              ? event.target.value === '' ? null : Math.max(0, Number(event.target.value))
              : event.target.value,
          )
        }
        aria-invalid={errors.length > 0}
        className={controlClass}
      />
      <FieldError errors={errors} />
    </FieldShell>
  )
}

function TextAreaField({
  label,
  placeholder,
  hint,
  maxLength,
}: {
  label: string
  placeholder?: string
  hint?: string
  maxLength?: number
}) {
  const field = useFieldContext<string>()
  const errors = field.state.meta.errors
  return (
    <FieldShell label={label} hint={hint}>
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
        className={`${controlClass} h-auto py-3`}
      />
      <FieldError errors={errors} />
    </FieldShell>
  )
}

function SelectField({
  label,
  options,
}: {
  label: string
  options: Array<{ label: string; value: string }>
}) {
  const field = useFieldContext<string>()
  const errors = field.state.meta.errors
  return (
    <FieldShell label={label}>
      <select
        id={field.name}
        name={field.name}
        value={field.state.value}
        onBlur={field.handleBlur}
        onChange={(event) => field.handleChange(event.target.value)}
        aria-invalid={errors.length > 0}
        className={controlClass}
      >
        <option value="">Select…</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldError errors={errors} />
    </FieldShell>
  )
}

function CheckboxField({ label, hint }: { label: string; hint?: string }) {
  const field = useFieldContext<boolean>()
  const errors = field.state.meta.errors
  return (
    <div>
      <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${errors.length ? 'border-red-300 bg-red-50/40' : 'border-neutral-200'}`}>
        <input
          type="checkbox"
          checked={field.state.value}
          onChange={(event) => field.handleChange(event.target.checked)}
          aria-invalid={errors.length > 0}
          className="mt-0.5 size-4 accent-orange-500"
        />
        <span>
          <span className="block text-sm font-semibold">{label}</span>
          {hint && <span className="mt-0.5 block text-xs text-neutral-400">{hint}</span>}
        </span>
      </label>
      <FieldError errors={errors} />
    </div>
  )
}

function SubmitButton({ children }: { children: React.ReactNode }) {
  const form = useFormContext()
  return (
    <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
      {([canSubmit, isSubmitting]) => (
        <button
          type="submit"
          disabled={!canSubmit || isSubmitting}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting && <Loader2 size={15} className="animate-spin" />}
          {isSubmitting ? m.saving() : children}
        </button>
      )}
    </form.Subscribe>
  )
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
})
