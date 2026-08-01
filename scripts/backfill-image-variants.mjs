import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import decodeAvif, { init as initAvifDecode } from '@jsquash/avif/decode.js';
import decodeJpeg, { init as initJpegDecode } from '@jsquash/jpeg/decode.js';
import decodePng, { init as initPngDecode } from '@jsquash/png/decode.js';
import resize, { initResize } from '@jsquash/resize/index.js';
import decodeWebp, { init as initWebpDecode } from '@jsquash/webp/decode.js';
import encodeWebp, { init as initWebpEncode } from '@jsquash/webp/encode.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const wrangler = join(root, 'node_modules', '.bin', 'wrangler');
const apply = process.argv.includes('--apply');
function argument(name) {
	const index = process.argv.indexOf(name);
	return index >= 0 ? process.argv[index + 1] : undefined;
}

const environment = argument('--env') || 'staging';
const bucket =
	argument('--bucket') ||
	(environment === 'staging' ? 'jiko-staging-public' : '');
const publicBase =
	argument('--public-base') ||
	(environment === 'staging' ? 'https://staging.jiko.so/api/images' : '');

if (!bucket)
	throw new Error('Pass the target R2 bucket with --bucket <bucket-name>');
if (!publicBase)
	throw new Error(
		'Pass the target image URL with --public-base <https://host/api/images>',
	);

const profiles = {
	items: { widths: [160, 320, 640], defaultWidth: 640 },
	categories: { widths: [160, 320, 640], defaultWidth: 640 },
	business: { widths: [128, 320, 640, 1280], defaultWidth: 640 },
	expenses: { widths: [320, 640, 1280], defaultWidth: 1280 },
};

const recordsQuery = `
	SELECT 'items' AS source, id, restaurant_id, image_url
	FROM items WHERE image_url IS NOT NULL AND image_url <> ''
	UNION ALL
	SELECT 'categories', id, restaurant_id, image_url
	FROM categories WHERE image_url IS NOT NULL AND image_url <> ''
	UNION ALL
	SELECT 'restaurant_logo', id, id, logo_url
	FROM restaurants WHERE logo_url IS NOT NULL AND logo_url <> ''
	UNION ALL
	SELECT 'restaurant_cover', id, id, cover_url
	FROM restaurants WHERE cover_url IS NOT NULL AND cover_url <> ''
	UNION ALL
	SELECT 'expenses', id, restaurant_id, receipt_url
	FROM expenses WHERE receipt_url IS NOT NULL AND receipt_url <> '';
`;

const sourceConfig = {
	items: { scope: 'items', table: 'items', column: 'image_url' },
	categories: {
		scope: 'categories',
		table: 'categories',
		column: 'image_url',
	},
	restaurant_logo: {
		scope: 'business',
		table: 'restaurants',
		column: 'logo_url',
	},
	restaurant_cover: {
		scope: 'business',
		table: 'restaurants',
		column: 'cover_url',
	},
	expenses: { scope: 'expenses', table: 'expenses', column: 'receipt_url' },
};

class NodeImageData {
	constructor(data, width, height) {
		this.data = data;
		this.width = width;
		this.height = height;
		this.colorSpace = 'srgb';
	}
}

if (!globalThis.ImageData) globalThis.ImageData = NodeImageData;

function runWrangler(args, options = {}) {
	return execFileSync(wrangler, args, {
		cwd: root,
		encoding: options.encoding ?? 'utf8',
		maxBuffer: 20 * 1024 * 1024,
		stdio: options.stdio ?? ['ignore', 'pipe', 'inherit'],
	});
}

async function compileWasm(relativePath) {
	const bytes = await readFile(join(root, 'node_modules', relativePath));
	return WebAssembly.compile(bytes);
}

let codecsReady;
function initializeCodecs() {
	codecsReady ??= Promise.all([
		compileWasm('@jsquash/avif/codec/dec/avif_dec.wasm').then((module) =>
			initAvifDecode(module),
		),
		compileWasm('@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm').then((module) =>
			initJpegDecode(module),
		),
		compileWasm('@jsquash/png/codec/pkg/squoosh_png_bg.wasm').then((module) =>
			initPngDecode(module),
		),
		compileWasm(
			'@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm',
		).then((module) => initResize(module)),
		compileWasm('@jsquash/webp/codec/dec/webp_dec.wasm').then((module) =>
			initWebpDecode(module),
		),
		compileWasm('@jsquash/webp/codec/enc/webp_enc_simd.wasm').then(
			(module) => initWebpEncode(module),
		),
	]);
	return codecsReady;
}

function detectMime(contents) {
	const bytes = new Uint8Array(contents.buffer, contents.byteOffset, contents.length);
	if (
		bytes[0] === 0x89 &&
		bytes[1] === 0x50 &&
		bytes[2] === 0x4e &&
		bytes[3] === 0x47
	)
		return { contentType: 'image/png', extension: 'png' };
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
		return { contentType: 'image/jpeg', extension: 'jpg' };
	if (
		String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
		String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
	)
		return { contentType: 'image/webp', extension: 'webp' };
	if (String.fromCharCode(...bytes.subarray(4, 12)).includes('ftypavif'))
		return { contentType: 'image/avif', extension: 'avif' };
	throw new Error('Unsupported image contents');
}

async function decode(contents, contentType) {
	await initializeCodecs();
	const buffer = contents.buffer.slice(
		contents.byteOffset,
		contents.byteOffset + contents.byteLength,
	);
	switch (contentType) {
		case 'image/avif':
			return decodeAvif(buffer);
		case 'image/jpeg':
			return decodeJpeg(buffer);
		case 'image/png':
			return decodePng(buffer);
		case 'image/webp':
			return decodeWebp(buffer);
		default:
			throw new Error(`Unsupported content type: ${contentType}`);
	}
}

async function createVariants(contents, scope) {
	const type = detectMime(contents);
	const decoded = await decode(contents, type.contentType);
	const profile = profiles[scope];
	const variants = [];
	for (const width of profile.widths) {
		const height = Math.max(
			1,
			Math.round((decoded.height * width) / decoded.width),
		);
		const pixels =
			width === decoded.width && height === decoded.height
				? decoded
				: await resize(decoded, {
						width,
						height,
						method: 'lanczos3',
						fitMethod: 'stretch',
					});
		const encoded = await encodeWebp(pixels, {
			quality: width <= 320 ? 80 : 84,
			method: 4,
			alpha_quality: 92,
			use_sharp_yuv: 1,
		});
		variants.push({ width, height, contents: Buffer.from(encoded) });
	}
	return { type, decoded, profile, variants };
}

function imageKey(imageUrl) {
	const marker = '/api/images/';
	const url = new URL(imageUrl);
	const markerIndex = url.pathname.indexOf(marker);
	if (markerIndex < 0) return null;
	return decodeURIComponent(url.pathname.slice(markerIndex + marker.length));
}

function sql(value) {
	return `'${String(value).replaceAll("'", "''")}'`;
}

function updateStatement(record, newUrl) {
	const config = sourceConfig[record.source];
	return `UPDATE ${config.table} SET ${config.column} = ${sql(newUrl)} WHERE id = ${sql(record.id)} AND ${config.column} = ${sql(record.image_url)};`;
}

function upload(key, file, contentType) {
	runWrangler(
		[
			'r2',
			'object',
			'put',
			`${bucket}/${key}`,
			'--env',
			environment,
			'--remote',
			'--file',
			file,
			'--content-type',
			contentType,
			'--cache-control',
			'public, max-age=31536000, immutable',
			'--force',
		],
		{ stdio: 'inherit' },
	);
}

const inventory = JSON.parse(
	runWrangler([
		'd1',
		'execute',
		'DB',
		'--env',
		environment,
		'--remote',
		'--json',
		'--command',
		recordsQuery,
	]),
);
const records = inventory.flatMap((result) => result.results ?? []);
const pending = records.filter((record) => {
	const key = imageKey(record.image_url);
	return key && !/\/\d+\.webp$/.test(key);
});

console.log(
	`${apply ? 'Applying' : 'Would apply'} image backfill to ${pending.length} of ${records.length} referenced images in ${environment}.`,
);
if (!apply) process.exit(0);

const workDirectory = await mkdtemp(join(tmpdir(), 'jiko-image-backfill-'));
const updates = [];
let originalBytes = 0;
let servedBytes = 0;
let variantBytes = 0;

try {
	for (const [index, record] of pending.entries()) {
		const config = sourceConfig[record.source];
		if (!config) throw new Error(`Unknown image source: ${record.source}`);
		const key = imageKey(record.image_url);
		if (!key) throw new Error(`Unmanaged image URL: ${record.image_url}`);
		if (!key.startsWith(`${record.restaurant_id}/${config.scope}/`))
			throw new Error(`Image key does not match its tenant and scope: ${key}`);

		const extension = extname(key);
		const familyKey = key.slice(0, -extension.length);
		const downloadFile = join(workDirectory, `${index}-${basename(key)}`);
		runWrangler(
			[
				'r2',
				'object',
				'get',
				`${bucket}/${key}`,
				'--env',
				environment,
				'--remote',
				'--file',
				downloadFile,
			],
			{ stdio: 'inherit' },
		);

		const contents = await readFile(downloadFile);
		const optimized = await createVariants(contents, config.scope);
		const originalKey = `${familyKey}/original.${optimized.type.extension}`;
		upload(originalKey, downloadFile, optimized.type.contentType);

		for (const variant of optimized.variants) {
			const variantFile = join(workDirectory, `${index}-${variant.width}.webp`);
			await writeFile(variantFile, variant.contents);
			upload(`${familyKey}/${variant.width}.webp`, variantFile, 'image/webp');
			variantBytes += variant.contents.byteLength;
		}

		const defaultVariant = optimized.variants.find(
			(variant) => variant.width === optimized.profile.defaultWidth,
		);
		if (!defaultVariant) throw new Error('Default image variant is missing');
		const newUrl = `${publicBase.replace(/\/+$/, '')}/${familyKey}/${defaultVariant.width}.webp`;
		updates.push(updateStatement(record, newUrl));
		originalBytes += contents.byteLength;
		servedBytes += defaultVariant.contents.byteLength;
		console.log(
			`[${index + 1}/${pending.length}] ${record.source}:${record.id} ${decodedSize(optimized.decoded)} ${formatBytes(contents.byteLength)} -> ${formatBytes(defaultVariant.contents.byteLength)}`,
		);
	}

	if (updates.length) {
		runWrangler(
			[
				'd1',
				'execute',
				'DB',
				'--env',
				environment,
				'--remote',
				'--command',
				updates.join('\n'),
			],
			{ stdio: 'inherit' },
		);
	}

	console.log(
		`Backfilled ${updates.length} images. Default served bytes: ${formatBytes(originalBytes)} -> ${formatBytes(servedBytes)} (${Math.round((1 - servedBytes / originalBytes) * 100)}% smaller). Stored responsive variants: ${formatBytes(variantBytes)}. Legacy source objects were retained.`,
	);
} finally {
	await rm(workDirectory, { recursive: true, force: true });
}

function decodedSize(decoded) {
	return `${decoded.width}x${decoded.height}`;
}

function formatBytes(bytes) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
