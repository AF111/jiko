import { env } from 'cloudflare:workers';
import { createFileRoute } from '@tanstack/react-router';
import { writeAuditLogBestEffort } from '#/lib/audit-log.server';
import {
	detectSupportedImageMime,
	supportedImageMimeTypes,
} from '#/lib/image-file';
import { imagePublicBase } from '#/lib/image-url';
import { requireWorkspace } from '#/orpc/workspace';

const allowedTypes = new Set<string>(supportedImageMimeTypes);
const extensions: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/avif': 'avif',
};
const MAX_TENANT_IMAGE_BYTES = 512 * 1024 * 1024;
const MAX_TENANT_IMAGE_OBJECTS = 2_000;
const imageScopes = ['items', 'categories', 'business', 'expenses'] as const;
type ImageScope = (typeof imageScopes)[number];

function canManageScope(
	workspace: Awaited<ReturnType<typeof requireWorkspace>>,
	scope: ImageScope,
) {
	if (scope === 'business') return workspace.permissions.includes('settings');
	if (scope === 'expenses') return workspace.permissions.includes('expenses');
	return workspace.permissions.includes('catalog');
}

async function hasTenantImageCapacity(
	bucket: R2Bucket,
	prefix: string,
	incomingBytes: number,
) {
	let cursor: string | undefined;
	let storedBytes = 0;
	let storedObjects = 0;
	do {
		const page = await bucket.list({
			prefix,
			cursor,
			limit: 1_000,
		});
		for (const object of page.objects) {
			storedBytes += object.size;
			storedObjects += 1;
			if (
				storedBytes + incomingBytes > MAX_TENANT_IMAGE_BYTES ||
				storedObjects + 1 > MAX_TENANT_IMAGE_OBJECTS
			)
				return false;
		}
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
	return true;
}

async function upload({ request }: { request: Request }) {
	let workspace: Awaited<ReturnType<typeof requireWorkspace>>;
	try {
		workspace = await requireWorkspace(request.headers);
	} catch {
		return Response.json({ error: 'Unauthorized' }, { status: 401 });
	}
	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		return Response.json(
			{ error: 'The selected image could not be read' },
			{ status: 400 },
		);
	}
	const file = form.get('file');
	const requestedScope = String(form.get('scope') || '');
	const scope = imageScopes.find((candidate) => candidate === requestedScope);
	if (!scope || !canManageScope(workspace, scope))
		return Response.json({ error: 'Invalid image scope' }, { status: 403 });
	if (!file || typeof file === 'string' || typeof file.stream !== 'function') {
		return Response.json({ error: 'Choose an image' }, { status: 400 });
	}
	if (!allowedTypes.has(file.type))
		return Response.json(
			{ error: 'Use JPG, PNG, WebP, or AVIF' },
			{ status: 400 },
		);
	if (file.size > 5 * 1024 * 1024)
		return Response.json(
			{ error: 'Images must be 5 MB or smaller' },
			{ status: 400 },
		);
	const contents = await file.arrayBuffer();
	const detectedType = detectSupportedImageMime(contents);
	if (!detectedType || detectedType !== file.type)
		return Response.json(
			{
				error:
					'The file contents do not match a supported JPG, PNG, WebP, or AVIF image',
			},
			{ status: 400 },
		);

	const runtime = env as unknown as {
		JIKO_PUBLIC_BUCKET: R2Bucket;
		R2_PUBLIC_URL?: string;
	};
	if (!runtime.JIKO_PUBLIC_BUCKET) {
		return Response.json(
			{ error: 'Image storage is not configured' },
			{ status: 503 },
		);
	}
	try {
		if (
			!(await hasTenantImageCapacity(
				runtime.JIKO_PUBLIC_BUCKET,
				`${workspace.business.id}/`,
				file.size,
			))
		)
			return Response.json(
				{
					error:
						'Image storage is full for this restaurant. Remove unused images or contact support.',
				},
				{ status: 413 },
			);
	} catch {
		return Response.json(
			{ error: 'Image storage capacity could not be checked' },
			{ status: 503 },
		);
	}
	const key = `${workspace.business.id}/${scope}/${crypto.randomUUID()}.${extensions[detectedType]}`;
	try {
		await runtime.JIKO_PUBLIC_BUCKET.put(key, contents, {
			httpMetadata: {
				contentType: detectedType,
				cacheControl: 'public, max-age=31536000, immutable',
			},
			customMetadata: {
				ownerId: workspace.user.id,
				restaurantId: workspace.business.id,
			},
		});
	} catch (cause) {
		console.error('R2 image upload failed', cause);
		return Response.json(
			{ error: 'Image storage rejected the upload. Please try again.' },
			{ status: 502 },
		);
	}
	await writeAuditLogBestEffort({
		restaurantId: workspace.business.id,
		branchId: workspace.activeBranch.id,
		actorUserId: workspace.user.id,
		actorType: 'staff',
		action: 'image.uploaded',
		entityType: 'image',
		entityId: key,
		metadata: {
			scope,
			contentType: detectedType,
			size: file.size,
		},
		headers: request.headers,
	});
	const base = imagePublicBase(request.url, runtime.R2_PUBLIC_URL);
	return Response.json({ url: `${base}/${key}`, key });
}

async function removeUpload({ request }: { request: Request }) {
	let workspace: Awaited<ReturnType<typeof requireWorkspace>>;
	try {
		workspace = await requireWorkspace(request.headers);
	} catch {
		return Response.json({ error: 'Unauthorized' }, { status: 401 });
	}
	const imageUrl = new URL(request.url).searchParams.get('url');
	if (!imageUrl)
		return Response.json({ error: 'Image URL is required' }, { status: 400 });
	const runtime = env as unknown as {
		JIKO_PUBLIC_BUCKET?: R2Bucket;
		R2_PUBLIC_URL?: string;
	};
	if (!runtime.JIKO_PUBLIC_BUCKET)
		return Response.json(
			{ error: 'Image storage is not configured' },
			{ status: 503 },
		);
	let key: string;
	try {
		const target = new URL(imageUrl, request.url);
		const managedBase = new URL(
			imagePublicBase(request.url, runtime.R2_PUBLIC_URL),
		);
		const basePath = `${managedBase.pathname.replace(/\/+$/, '')}/`;
		if (
			target.origin !== managedBase.origin ||
			!target.pathname.startsWith(basePath)
		)
			throw new Error('Unmanaged image URL');
		key = decodeURIComponent(target.pathname.slice(basePath.length));
	} catch {
		return Response.json({ error: 'Invalid image URL' }, { status: 400 });
	}
	const [restaurantId, rawScope] = key.split('/');
	const scope = imageScopes.find((candidate) => candidate === rawScope);
	if (
		restaurantId !== workspace.business.id ||
		!scope ||
		!canManageScope(workspace, scope) ||
		key.includes('..')
	)
		return Response.json({ error: 'Image not found' }, { status: 404 });
	await runtime.JIKO_PUBLIC_BUCKET.delete(key);
	await writeAuditLogBestEffort({
		restaurantId: workspace.business.id,
		branchId: workspace.activeBranch.id,
		actorUserId: workspace.user.id,
		actorType: 'staff',
		action: 'image.deleted',
		entityType: 'image',
		entityId: key,
		metadata: { scope },
		headers: request.headers,
	});
	return Response.json({ deleted: true });
}

export const Route = createFileRoute('/api/upload')({
	server: { handlers: { POST: upload, DELETE: removeUpload } },
});
