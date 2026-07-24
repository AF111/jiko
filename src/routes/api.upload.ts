import { env } from 'cloudflare:workers'
import { createFileRoute } from '@tanstack/react-router'
import { auth } from '#/auth/auth'

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
const extensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
}

async function upload({ request }: { request: Request }) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  const form = await request.formData()
  const file = form.get('file')
  const scope = String(form.get('scope') || 'misc').replace(/[^a-z-]/g, '')
  if (!file || typeof file === 'string' || typeof file.stream !== 'function') {
    return Response.json({ error: 'Choose an image' }, { status: 400 })
  }
  if (!allowedTypes.has(file.type)) return Response.json({ error: 'Use JPG, PNG, WebP, or AVIF' }, { status: 400 })
  if (file.size > 5 * 1024 * 1024) return Response.json({ error: 'Images must be 5 MB or smaller' }, { status: 400 })

  const runtime = env as unknown as {
    MENU_IMAGES: R2Bucket
    R2_PUBLIC_URL?: string
  }
  if (!runtime.MENU_IMAGES) {
    return Response.json({ error: 'Image storage is not configured' }, { status: 503 })
  }
  const key = `${session.user.id}/${scope}/${crypto.randomUUID()}.${extensions[file.type]}`
  try {
    await runtime.MENU_IMAGES.put(key, await file.arrayBuffer(), {
      httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' },
      customMetadata: { ownerId: session.user.id },
    })
  } catch (cause) {
    console.error('R2 image upload failed', cause)
    return Response.json({ error: 'Image storage rejected the upload. Please try again.' }, { status: 502 })
  }
  const configuredBase = runtime.R2_PUBLIC_URL?.replace(/\/$/, '')
  const base =
    configuredBase && !configuredBase.includes('images.example.com')
      ? configuredBase
      : `${new URL(request.url).origin}/api/images`
  return Response.json({ url: `${base}/${key}`, key })
}

export const Route = createFileRoute('/api/upload')({
  server: { handlers: { POST: upload } },
})
