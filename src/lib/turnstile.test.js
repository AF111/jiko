import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validTurnstileResponse } from './turnstile.ts';

describe('Turnstile validation', () => {
	const expected = {
		expectedAction: 'contact',
		expectedHostname: 'staging.jiko.so',
	};

	it('requires success, the intended action, and the current hostname', () => {
		assert.equal(
			validTurnstileResponse({
				...expected,
				result: {
					success: true,
					action: 'contact',
					hostname: 'staging.jiko.so',
				},
			}),
			true,
		);
		assert.equal(
			validTurnstileResponse({
				...expected,
				result: {
					success: true,
					action: 'login_otp',
					hostname: 'staging.jiko.so',
				},
			}),
			false,
		);
		assert.equal(
			validTurnstileResponse({
				...expected,
				result: {
					success: true,
					action: 'contact',
					hostname: 'attacker.example',
				},
			}),
			false,
		);
	});
});
