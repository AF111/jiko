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

async function encryptionKey(secret: string) {
	if (secret.length < 16)
		throw new Error('Display token encryption is not configured');
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(`jiko-display-token:${secret}`),
	);
	return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, [
		'encrypt',
		'decrypt',
	]);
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
