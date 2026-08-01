const TOKEN_PREFIX = 'jiko_display_';

function toHex(bytes: Uint8Array) {
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
		'',
	);
}

export function createDisplayToken() {
	const entropy = new Uint8Array(32);
	crypto.getRandomValues(entropy);
	return `${TOKEN_PREFIX}${toHex(entropy)}`;
}

export async function hashDisplayToken(token: string) {
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(token),
	);
	return toHex(new Uint8Array(digest));
}

export function displayTokenPrefix(token: string) {
	return token.slice(0, TOKEN_PREFIX.length + 8);
}

async function encryptionKey(secret: string, purpose = 'token') {
	if (secret.length < 16)
		throw new Error('Display token encryption is not configured');
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(`jiko-display-${purpose}:${secret}`),
	);
	return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, [
		'encrypt',
		'decrypt',
	]);
}

export function createDisplayPassword(length = 10) {
	if (!Number.isInteger(length) || length < 8 || length > 32)
		throw new Error('Generated display passwords must be 8 to 32 digits long');
	const bytes = new Uint8Array(length);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (byte) => String(byte % 10)).join('');
}

const PASSWORD_ITERATIONS = 210_000;

export async function hashDisplayPassword(password: string, secret?: string) {
	if (secret) {
		const salt = crypto.getRandomValues(new Uint8Array(16));
		const key = await crypto.subtle.importKey(
			'raw',
			new TextEncoder().encode(secret),
			{ name: 'HMAC', hash: 'SHA-256' },
			false,
			['sign'],
		);
		const digest = await crypto.subtle.sign(
			'HMAC',
			key,
			new TextEncoder().encode(`${toHex(salt)}:${password}`),
		);
		return `v2.${toHex(salt)}.${toHex(new Uint8Array(digest))}`;
	}
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const material = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(password),
		'PBKDF2',
		false,
		['deriveBits'],
	);
	const derived = await crypto.subtle.deriveBits(
		{
			name: 'PBKDF2',
			hash: 'SHA-256',
			salt,
			iterations: PASSWORD_ITERATIONS,
		},
		material,
		256,
	);
	return `v1.${PASSWORD_ITERATIONS}.${toHex(salt)}.${toHex(new Uint8Array(derived))}`;
}

export async function verifyDisplayPassword(
	password: string,
	encoded: string,
	secret?: string,
) {
	if (encoded.startsWith('v2.')) {
		const [version, salt, expected] = encoded.split('.');
		if (version !== 'v2' || !openedHex(salt) || !openedHex(expected) || !secret)
			return false;
		const key = await crypto.subtle.importKey(
			'raw',
			new TextEncoder().encode(secret),
			{ name: 'HMAC', hash: 'SHA-256' },
			false,
			['sign'],
		);
		const digest = await crypto.subtle.sign(
			'HMAC',
			key,
			new TextEncoder().encode(`${salt}:${password}`),
		);
		return constantTimeHexEqual(toHex(new Uint8Array(digest)), expected);
	}
	const [version, iterationsValue, saltValue, expected] = encoded.split('.');
	const iterations = Number(iterationsValue);
	if (
		version !== 'v1' ||
		!Number.isInteger(iterations) ||
		iterations < 100_000 ||
		!openedHex(saltValue) ||
		!openedHex(expected)
	)
		return false;
	const material = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(password),
		'PBKDF2',
		false,
		['deriveBits'],
	);
	const actual = toHex(
		new Uint8Array(
			await crypto.subtle.deriveBits(
				{
					name: 'PBKDF2',
					hash: 'SHA-256',
					salt: fromHex(saltValue),
					iterations,
				},
				material,
				256,
			),
		),
	);
	return constantTimeHexEqual(actual, expected);
}

function constantTimeHexEqual(actual: string, expected: string) {
	let difference = actual.length ^ expected.length;
	for (
		let index = 0;
		index < Math.max(actual.length, expected.length);
		index += 1
	)
		difference |=
			(actual.charCodeAt(index) || 0) ^ (expected.charCodeAt(index) || 0);
	return difference === 0;
}

function openedHex(value: string | undefined): value is string {
	return Boolean(value && /^[a-f0-9]+$/i.test(value) && value.length % 2 === 0);
}

function fromHex(value: string) {
	if (!/^[a-f0-9]+$/i.test(value) || value.length % 2)
		throw new Error('Invalid encrypted display token');
	return Uint8Array.from(value.match(/.{2}/g) ?? [], (byte) =>
		Number.parseInt(byte, 16),
	);
}

export async function encryptDisplayToken(token: string, secret: string) {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const encrypted = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		await encryptionKey(secret),
		new TextEncoder().encode(token),
	);
	return `v1.${toHex(iv)}.${toHex(new Uint8Array(encrypted))}`;
}

export async function decryptDisplayToken(ciphertext: string, secret: string) {
	const [version, ivHex, encryptedHex] = ciphertext.split('.');
	if (version !== 'v1' || !ivHex || !encryptedHex)
		throw new Error('Invalid encrypted display token');
	const decrypted = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: fromHex(ivHex) },
		await encryptionKey(secret),
		fromHex(encryptedHex),
	);
	return new TextDecoder().decode(decrypted);
}

export async function encryptDisplayPassword(password: string, secret: string) {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const encrypted = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		await encryptionKey(secret, 'password'),
		new TextEncoder().encode(password),
	);
	return `v1.${toHex(iv)}.${toHex(new Uint8Array(encrypted))}`;
}

export async function decryptDisplayPassword(
	ciphertext: string,
	secret: string,
) {
	const [version, ivHex, encryptedHex] = ciphertext.split('.');
	if (version !== 'v1' || !ivHex || !encryptedHex)
		throw new Error('Invalid encrypted display password');
	const decrypted = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: fromHex(ivHex) },
		await encryptionKey(secret, 'password'),
		fromHex(encryptedHex),
	);
	return new TextDecoder().decode(decrypted);
}
