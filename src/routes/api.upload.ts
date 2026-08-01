import { env } from 'cloudflare:workers';
import { createFileRoute } from '@tanstack/react-router';
import { writeAuditLogBestEffort } from '#/lib/audit-log.server';
import {
	ImageUploadError,
	imageStorageScopes,
	storeTenantImage,
	type ImageStorageScope,
} from '#/lib/image-storage.server';
import { createResponsiveWebpVariants } from '#/lib/image-optimization.server';
import { imagePublicBase } from '#/lib/image-url';
import { requireWorkspace } from '#/orpc/workspace';

function canManageScope(
	workspace: Awaited<ReturnType<typeof requireWorkspace>>,
	scope: ImageStorageScope,
) {
	if (scope === 'business') return workspace.permissions.includes('settings');
	if (scope === 'expenses') return workspace.permissions.includes('expenses');
	return workspace.permissions.includes('catalog');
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
	const scope = imageStorageScopes.find(
		(candidate) => candidate === requestedScope,
	);
	if (!scope || !canManageScope(workspace, scope))
		return Response.json({ error: 'Invalid image scope' }, { status: 403 });
	if (!file || typeof file === 'string' || typeof file.stream !== 'function') {
		return Response.json({ error: 'Choose an image' }, { status: 400 });
	}

	const runtime = env as unknown as {
		JIKO_PUBLIC_BUCKET?: R2Bucket;
		R2_PUBLIC_URL?: string;
	};
	let result: Awaited<ReturnType<typeof storeTenantImage>>;
	try {
		result = await storeTenantImage({
			bucket: runtime.JIKO_PUBLIC_BUCKET,
			configuredPublicBase: runtime.R2_PUBLIC_URL,
			file,
			optimizeImage: createResponsiveWebpVariants,
			ownerId: workspace.user.id,
			requestUrl: request.url,
			restaurantId: workspace.business.id,
			scope,
		});
	} catch (cause) {
		if (cause instanceof ImageUploadError)
			return Response.json({ error: cause.message }, { status: cause.status });
		console.error('Image upload failed', cause);
		return Response.json({ error: 'Unable to upload image' }, { status: 500 });
	}
	await writeAuditLogBestEffort({
		restaurantId: workspace.business.id,
		branchId: workspace.activeBranch.id,
		actorUserId: workspace.user.id,
		actorType: 'staff',
		action: 'image.uploaded',
		entityType: 'image',
		entityId: result.key,
		metadata: {
			scope,
			contentType: result.contentType,
			size: result.size,
		},
		headers: request.headers,
	});
	return Response.json({
		url: result.url,
		key: result.key,
		blurHash: result.blurHash,
	});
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
	const scope = imageStorageScopes.find((candidate) => candidate === rawScope);
	if (
		restaurantId !== workspace.business.id ||
		!scope ||
		!canManageScope(workspace, scope) ||
		key.includes('..')
	)
		return Response.json({ error: 'Image not found' }, { status: 404 });
	const keyParts = key.split('/');
	const familyPrefix =
		keyParts.length === 4 && keyParts[3]?.endsWith('.webp')
			? `${keyParts.slice(0, 3).join('/')}/`
			: null;
	if (familyPrefix) {
		const family = await runtime.JIKO_PUBLIC_BUCKET.list({
			prefix: familyPrefix,
			limit: 100,
		});
		if (family.objects.length)
			await runtime.JIKO_PUBLIC_BUCKET.delete(
				family.objects.map((object) => object.key),
			);
	} else {
		await runtime.JIKO_PUBLIC_BUCKET.delete(key);
	}
	await writeAuditLogBestEffort({
		restaurantId: workspace.business.id,
		branchId: workspace.activeBranch.id,
		actorUserId: workspace.user.id,
		actorType: 'staff',
		action: 'image.deleted',
		entityType: 'image',
		entityId: key,
		metadata: { scope, family: familyPrefix },
		headers: request.headers,
	});
	return Response.json({ deleted: true });
}

export const Route = createFileRoute('/api/upload')({
	server: { handlers: { POST: upload, DELETE: removeUpload } },
});
