function toHex(bytes: Uint8Array) {
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
		'',
	);
}

function fromHex(value: string) {
	if (!/^[a-f0-9]+$/i.test(value) || value.length % 2)
		throw new Error('Invalid encrypted terminal activation code');
	return Uint8Array.from(value.match(/.{2}/g) ?? [], (byte) =>
		Number.parseInt(byte, 16),
	);
}

async function encryptionKey(secret: string) {
	if (secret.length < 16)
		throw new Error('Terminal activation-code encryption is not configured');
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(`jiko-terminal-activation-code:${secret}`),
	);
	return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, [
		'encrypt',
		'decrypt',
	]);
}

export async function encryptTerminalActivationCode(
	activationCode: string,
	secret: string,
) {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const encrypted = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv },
		await encryptionKey(secret),
		new TextEncoder().encode(activationCode),
	);
	return `v1.${toHex(iv)}.${toHex(new Uint8Array(encrypted))}`;
}

export async function decryptTerminalActivationCode(
	ciphertext: string,
	secret: string,
) {
	const [version, ivHex, encryptedHex] = ciphertext.split('.');
	if (version !== 'v1' || !ivHex || !encryptedHex)
		throw new Error('Invalid encrypted terminal activation code');
	const decrypted = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: fromHex(ivHex) },
		await encryptionKey(secret),
		fromHex(encryptedHex),
	);
	return new TextDecoder().decode(decrypted);
}
