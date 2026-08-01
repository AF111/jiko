import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	createDisplayPassword,
	decryptDisplayPassword,
	encryptDisplayPassword,
	hashDisplayPassword,
	verifyDisplayPassword,
} from './display-token.ts';

describe('display passwords', () => {
	it('generates numeric credentials with at least eight digits', () => {
		const password = createDisplayPassword(12);
		assert.match(password, /^\d{12}$/);
		assert.throws(() => createDisplayPassword(7));
	});

	it('hashes for verification and encrypts a recoverable admin copy', async () => {
		const password = 'Kitchen!Screen-8';
		const secret = 'a-secret-long-enough-for-display-auth';
		const hash = await hashDisplayPassword(password, secret);
		assert.equal(await verifyDisplayPassword(password, hash, secret), true);
		assert.equal(
			await verifyDisplayPassword('Different!Screen-8', hash, secret),
			false,
		);
		const encrypted = await encryptDisplayPassword(password, secret);
		assert.equal(await decryptDisplayPassword(encrypted, secret), password);
	});

	it('continues to verify existing PBKDF2 credentials', async () => {
		const hash = await hashDisplayPassword('12345678');
		assert.equal(await verifyDisplayPassword('12345678', hash), true);
	});
});
