import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import decodeWebp, { init as initWebpDecode } from '@jsquash/webp/decode.js';
import { encode } from 'blurhash';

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
if (!bucket)
	throw new Error('Pass the target R2 bucket with --bucket <bucket-name>');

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
		`SELECT 'items' AS image_scope, id, restaurant_id, image_url
		 FROM items
		 WHERE image_url IS NOT NULL
		   AND image_url <> ''
		   AND (image_blur_hash IS NULL OR image_blur_hash = '')
		 UNION ALL
		 SELECT 'categories' AS image_scope, id, restaurant_id, image_url
		 FROM categories
		 WHERE image_url IS NOT NULL
		   AND image_url <> ''
		   AND (image_blur_hash IS NULL OR image_blur_hash = '')`,
	]),
);
const records = inventory.flatMap((result) => result.results ?? []);
const managedRecords = records.flatMap((record) => {
	const key = imageKey(record.image_url);
	if (!key || !/\/\d+\.webp$/.test(key)) return [];
	if (!key.startsWith(`${record.restaurant_id}/${record.image_scope}/`)) return [];
	return [{ ...record, key: key.replace(/\/\d+\.webp$/, '/160.webp') }];
});

console.log(
	`${apply ? 'Applying' : 'Would apply'} BlurHash backfill to ${managedRecords.length} of ${records.length} catalog images in ${environment}.`,
);
if (!apply) process.exit(0);

const webpModule = await WebAssembly.compile(
	await readFile(
		join(root, 'node_modules', '@jsquash/webp/codec/dec/webp_dec.wasm'),
	),
);
await initWebpDecode(webpModule);

const workDirectory = await mkdtemp(join(tmpdir(), 'jiko-blurhash-backfill-'));
const updates = [];
let skipped = 0;
try {
	for (const [index, record] of managedRecords.entries()) {
		try {
			const imageFile = join(workDirectory, `${index}.webp`);
			runWrangler(
				[
					'r2',
					'object',
					'get',
					`${bucket}/${record.key}`,
					'--env',
					environment,
					'--remote',
					'--file',
					imageFile,
				],
				{ stdio: 'inherit' },
			);
			const contents = await readFile(imageFile);
			const decoded = await decodeWebp(
				contents.buffer.slice(
					contents.byteOffset,
					contents.byteOffset + contents.byteLength,
				),
			);
			if (!decoded) throw new Error(`Unable to decode catalog image ${record.id}`);
			const hash = encode(
				new Uint8ClampedArray(decoded.data),
				decoded.width,
				decoded.height,
				4,
				3,
			);
			updates.push(
				`UPDATE ${record.image_scope} SET image_blur_hash = ${sql(hash)} WHERE id = ${sql(record.id)} AND (image_blur_hash IS NULL OR image_blur_hash = '');`,
			);
			console.log(`[${index + 1}/${managedRecords.length}] ${record.id}`);
		} catch (cause) {
			skipped += 1;
			console.warn(
				`[${index + 1}/${managedRecords.length}] Skipped ${record.id}: ${cause instanceof Error ? cause.message : String(cause)}`,
			);
		}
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
		`Backfilled ${updates.length} catalog BlurHashes in ${environment}; skipped ${skipped}.`,
	);
} finally {
	await rm(workDirectory, { recursive: true, force: true });
}
