import { ImagePlus, Loader2, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { m } from '#/paraglide/messages'

export function ImageUpload({
  value,
  onChange,
  scope,
  label = m.image(),
}: {
  value: string
  onChange: (url: string) => void
  scope: 'items' | 'categories' | 'business'
  label?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  async function handleFile(file: File) {
    setUploading(true)
    setError('')
    const body = new FormData()
    body.set('file', file)
    body.set('scope', scope)
    try {
      const response = await fetch('/api/upload', { method: 'POST', body })
      const contentType = response.headers.get('content-type') ?? ''
      const result = contentType.includes('application/json')
        ? await response.json() as { url?: string; error?: string }
        : { error: await response.text() }
      if (!response.ok || !result.url) throw new Error(result.error || 'Upload failed')
      onChange(result.url)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Upload failed')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{label}</p>
      <div className="flex items-center gap-3">
        {value ? <img src={value} alt="" className="size-16 rounded-xl border border-neutral-200 object-cover" /> : <div className="grid size-16 place-items-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 text-neutral-400"><ImagePlus size={20} /></div>}
        <div className="flex gap-2">
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) handleFile(file) }} />
          <button type="button" disabled={uploading} onClick={() => inputRef.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-bold hover:border-brand disabled:opacity-50">{uploading ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}{uploading ? m.saving() : value ? m.edit() : m.add()}</button>
          {value && <button type="button" onClick={() => onChange('')} className="grid size-9 place-items-center rounded-lg border border-neutral-200 text-neutral-500" aria-label={m.remove_image()}><X size={14} /></button>}
        </div>
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-red-600">{error}</p>}
    </div>
  )
}
