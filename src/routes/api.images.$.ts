import { env } from 'cloudflare:workers'
import { createFileRoute } from '@tanstack/react-router'

async function image({ params }: { params: { _splat?: string } }) {
  const key = params._splat
  if (!key || key.includes('..')) return new Response('Not found', { status: 404 })
  const runtime = env as unknown as { MENU_IMAGES: R2Bucket }
  const object = await runtime.MENU_IMAGES.get(key)
  if (!object) return new Response('Not found', { status: 404 })
  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('etag', object.httpEtag)
  headers.set('cache-control', 'public, max-age=31536000, immutable')
  return new Response(object.body, { headers })
}

export const Route = createFileRoute('/api/images/$')({
  server: { handlers: { GET: image } },
})
