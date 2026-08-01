import {
	detectSupportedImageMime,
	supportedImageMimeTypes,
} from './image-file.ts';
import { imagePublicBase } from './image-url.ts';

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_TENANT_IMAGE_BYTES = 512 * 1024 * 1024;
const MAX_TENANT_IMAGE_OBJECTS = 2_000;

export const imageStorageScopes = [
	'items',
	'categories',
	'business',
	'expenses',
] as const;
export type ImageStorageScope = (typeof imageStorageScopes)[number];

const allowedTypes = new Set<string>(supportedImageMimeTypes);
const extensions = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/avif': 'avif',
} as const;

export type ImageUploadErrorCode =
	| 'BAD_REQUEST'
	| 'PAYLOAD_TOO_LARGE'
	| 'UNSUPPORTED_MEDIA_TYPE'
	| 'BAD_GATEWAY'
	| 'SERVICE_UNAVAILABLE';

export class ImageUploadError extends Error {
	readonly code: ImageUploadErrorCode;
	readonly status: number;

	constructor(code: ImageUploadErrorCode, status: number, message: string) {
		super(message);
		this.name = 'ImageUploadError';
		this.code = code;
		this.status = status;
	}
}

async function hasTenantImageCapacity(
	bucket: R2Bucket,
	prefix: string,
	incomingBytes: number,
	incomingObjects: number,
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
				storedObjects + incomingObjects > MAX_TENANT_IMAGE_OBJECTS
			)
				return false;
		}
		cursor = page.truncated ? page.cursor : undefined;
	} while (cursor);
	return true;
}

export async function storeTenantImage({
	bucket,
	configuredPublicBase,
	file,
	optimizeImage,
	ownerId,
	requestUrl,
	restaurantId,
	scope,
}: {
	bucket?: R2Bucket;
	configuredPublicBase?: string;
	file: File;
	optimizeImage: (input: {
		contents: ArrayBuffer;
		contentType: string;
		scope: ImageStorageScope;
	}) => Promise<{
		width: number;
		height: number;
		blurHash?: string;
		defaultWidth: number;
		variants: Array<{
			width: number;
			height: number;
			contents: ArrayBuffer;
		}>;
	}>;
	ownerId: string;
	requestUrl: string;
	restaurantId: string;
	scope: ImageStorageScope;
}) {
	if (!allowedTypes.has(file.type))
		throw new ImageUploadError(
			'UNSUPPORTED_MEDIA_TYPE',
			415,
			'Use JPG, PNG, WebP, or AVIF',
		);
	if (file.size > MAX_IMAGE_UPLOAD_BYTES)
		throw new ImageUploadError(
			'PAYLOAD_TOO_LARGE',
			413,
			'Images must be 5 MB or smaller',
		);

	const contents = await file.arrayBuffer();
	const detectedType = detectSupportedImageMime(contents);
	if (!detectedType || detectedType !== file.type)
		throw new ImageUploadError(
			'BAD_REQUEST',
			400,
			'The file contents do not match a supported JPG, PNG, WebP, or AVIF image',
		);
	if (!bucket)
		throw new ImageUploadError(
			'SERVICE_UNAVAILABLE',
			503,
			'Image storage is not configured',
		);

	let optimized: Awaited<ReturnType<typeof optimizeImage>>;
	try {
		optimized = await optimizeImage({
			contents,
			contentType: detectedType,
			scope,
		});
	} catch (cause) {
		console.error('Image optimization failed', cause);
		throw new ImageUploadError(
			'BAD_REQUEST',
			400,
			'The image could not be decoded or optimized',
		);
	}
	const optimizedBytes = optimized.variants.reduce(
		(total, variant) => total + variant.contents.byteLength,
		0,
	);
	const incomingBytes = file.size + optimizedBytes;
	const incomingObjects = optimized.variants.length + 1;
	try {
		if (
			!(await hasTenantImageCapacity(
				bucket,
				`${restaurantId}/`,
				incomingBytes,
				incomingObjects,
			))
		)
			throw new ImageUploadError(
				'PAYLOAD_TOO_LARGE',
				413,
				'Image storage is full for this restaurant. Remove unused images or contact support.',
			);
	} catch (cause) {
		if (cause instanceof ImageUploadError) throw cause;
		throw new ImageUploadError(
			'SERVICE_UNAVAILABLE',
			503,
			'Image storage capacity could not be checked',
		);
	}

	const familyKey = `${restaurantId}/${scope}/${crypto.randomUUID()}`;
	const originalKey = `${familyKey}/original.${extensions[detectedType]}`;
	const variantKeys = optimized.variants.map(
		(variant) => `${familyKey}/${variant.width}.webp`,
	);
	const storedKeys: string[] = [];
	try {
		await bucket.put(originalKey, contents, {
			httpMetadata: {
				contentType: detectedType,
				cacheControl: 'public, max-age=31536000, immutable',
			},
			customMetadata: {
				ownerId,
				restaurantId,
				imageFamily: familyKey,
				kind: 'original',
			},
		});
		storedKeys.push(originalKey);
		for (const [index, variant] of optimized.variants.entries()) {
			const variantKey = variantKeys[index];
			if (!variantKey) continue;
			await bucket.put(variantKey, variant.contents, {
				httpMetadata: {
					contentType: 'image/webp',
					cacheControl: 'public, max-age=31536000, immutable',
				},
				customMetadata: {
					ownerId,
					restaurantId,
					imageFamily: familyKey,
					kind: 'optimized',
					width: String(variant.width),
					height: String(variant.height),
					originalKey,
					...(optimized.blurHash ? { blurHash: optimized.blurHash } : {}),
				},
			});
			storedKeys.push(variantKey);
		}
	} catch (cause) {
		console.error('R2 image upload failed', cause);
		if (storedKeys.length)
			await bucket.delete(storedKeys).catch(() => undefined);
		throw new ImageUploadError(
			'BAD_GATEWAY',
			502,
			'Image storage rejected the upload. Please try again.',
		);
	}

	const base = imagePublicBase(requestUrl, configuredPublicBase);
	const defaultVariant =
		optimized.variants.find(
			(variant) => variant.width === optimized.defaultWidth,
		) ?? optimized.variants.at(-1);
	if (!defaultVariant)
		throw new ImageUploadError(
			'BAD_GATEWAY',
			502,
			'No optimized image was generated',
		);
	const key = `${familyKey}/${defaultVariant.width}.webp`;
	return {
		url: `${base}/${key}`,
		key,
		originalUrl: `${base}/${originalKey}`,
		originalKey,
		contentType: detectedType,
		size: file.size,
		width: optimized.width,
		height: optimized.height,
		blurHash: optimized.blurHash ?? '',
		variants: optimized.variants.map((variant) => ({
			url: `${base}/${familyKey}/${variant.width}.webp`,
			key: `${familyKey}/${variant.width}.webp`,
			width: variant.width,
			height: variant.height,
			size: variant.contents.byteLength,
			contentType: 'image/webp' as const,
		})),
	};
}
