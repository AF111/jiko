import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPosPin, isHashedPosPin, verifyPosPin } from './pos-pin.server.ts';

describe('cashier POS PIN verification', () => {
	it('stores a salted verifier and accepts only the matching PIN', async () => {
		const verifier = await hashPosPin('583924');
		assert.equal(isHashedPosPin(verifier), true);
		assert.equal(verifier.includes('583924'), false);
		assert.equal(await verifyPosPin('583924', verifier), true);
		assert.equal(await verifyPosPin('583925', verifier), false);
	});

	it('fails closed for missing, malformed, and weak legacy values', async () => {
		assert.equal(await verifyPosPin('583924', null), false);
		assert.equal(await verifyPosPin('583924', '583924'), false);
		assert.equal(
			await verifyPosPin('583924', 'pbkdf2-sha256$1$c2FsdA$aGFzaA'),
			false,
		);
	});
});
