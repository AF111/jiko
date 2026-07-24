import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { m } from '#/paraglide/messages'

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <p className="text-xs font-bold uppercase tracking-[.18em] text-brand">{eyebrow}</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500">{description}</p>
      </div>
      {action}
    </div>
  )
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-neutral-200 bg-white shadow-sm ${className}`}>{children}</section>
}

export function CardHeader({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return <div className="flex items-start justify-between gap-4 border-b border-neutral-100 px-5 py-4"><div><h2 className="font-bold">{title}</h2>{description && <p className="mt-1 text-sm text-neutral-500">{description}</p>}</div>{action}</div>
}

export function Feedback({ kind, message }: { kind: 'success' | 'error'; message: string }) {
  return <div role="status" className={`mb-5 flex items-start gap-2 whitespace-pre-line rounded-xl border p-3 text-sm font-semibold ${kind === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{kind === 'success' ? <CheckCircle2 className="mt-0.5 shrink-0" size={17} /> : <AlertCircle className="mt-0.5 shrink-0" size={17} />}{message}</div>
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null
  return <div role="alert" className="mx-5 mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700"><AlertCircle className="mt-0.5 shrink-0" size={17} />{message}</div>
}

export function PageLoading() {
  return <div className="grid min-h-64 place-items-center"><div className="text-center text-sm font-medium text-neutral-400"><Loader2 className="mx-auto mb-3 animate-spin text-brand" size={26} />{m.loading_workspace()}</div></div>
}

export function EmptyState({ icon, title, description, action }: { icon: React.ReactNode; title: string; description: string; action?: React.ReactNode }) {
  return <div className="px-6 py-14 text-center"><div className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand/10 text-brand">{icon}</div><h3 className="mt-4 font-bold">{title}</h3><p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-neutral-500">{description}</p>{action && <div className="mt-5">{action}</div>}</div>
}
