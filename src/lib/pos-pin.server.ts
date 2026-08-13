const ITERATIONS = 210_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const encoder = new TextEncoder();
const DUMMY_SALT = Uint8Array.from([
	0x8d, 0x54, 0x6a, 0x90, 0x73, 0x1c, 0xbe, 0x44, 0x26, 0xf8, 0x0a, 0x7e, 0x19,
	0xc2, 0x6d, 0xb3,
]);

function toBase64(bytes: Uint8Array) {
	return btoa(String.fromCharCode(...bytes))
		.replace(/=/g, '')
		.replace(/\+/g, '-')
		.replace(/\//g, '_');
}

function fromBase64(value: string) {
	const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
	return Uint8Array.from(atob(normalized), (character) =>
		character.charCodeAt(0),
	);
}

async function derive(pin: string, salt: Uint8Array, iterations = ITERATIONS) {
	// Copy into an ArrayBuffer-backed view for Web Crypto. The generic
	// Uint8Array input may otherwise also describe SharedArrayBuffer storage.
	const cryptoSalt = Uint8Array.from(salt);
	const material = await crypto.subtle.importKey(
		'raw',
		encoder.encode(pin),
		'PBKDF2',
		false,
		['deriveBits'],
	);
	return new Uint8Array(
		await crypto.subtle.deriveBits(
			{ name: 'PBKDF2', hash: 'SHA-256', salt: cryptoSalt, iterations },
			material,
			HASH_BYTES * 8,
		),
	);
}

/**
 * Cashier PINs are deliberately stored as a slow, salted verifier.  This is
 * separate from Better Auth passwords: a terminal PIN has a short lifetime
 * and must never be recoverable by the management application.
 */
export async function hashPosPin(pin: string) {
	const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
	const hash = await derive(pin, salt);
	return `pbkdf2-sha256$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPosPin(pin: string, verifier: string | null) {
	if (!verifier) {
		await derive(pin, DUMMY_SALT);
		return false;
	}
	const match = /^pbkdf2-sha256\$(\d+)\$([^$]+)\$([^$]+)$/.exec(verifier);
	if (!match) {
		await derive(pin, DUMMY_SALT);
		return false;
	}
	const [, iterationsText, saltValue, expectedValue] = match;
	const iterations = Number(iterationsText);
	if (!Number.isSafeInteger(iterations) || iterations < 100_000) return false;
	try {
		const actual = await derive(pin, fromBase64(saltValue), iterations);
		const expected = fromBase64(expectedValue);
		if (actual.length !== expected.length) return false;
		let difference = 0;
		for (let index = 0; index < expected.length; index += 1)
			difference |= (actual[index] ?? 0) ^ (expected[index] ?? 0);
		return difference === 0;
	} catch {
		return false;
	}
}

export function isHashedPosPin(value: string | null) {
	return Boolean(value?.startsWith('pbkdf2-sha256$'));
}
