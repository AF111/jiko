import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	CASHIER_LOGIN_BLOCK_MS,
	cashierLoginIsBlocked,
	nextCashierLoginFailure,
} from './pos-cashier-login-policy.ts';

describe('cashier PIN attempt policy', () => {
	it('locks a terminal after five failed PIN attempts', () => {
		const started = new Date('2026-08-13T10:00:00.000Z');
		let attempt;
		for (let failure = 0; failure < 5; failure += 1)
			attempt = nextCashierLoginFailure(
				attempt,
				new Date(started.getTime() + failure * 1_000),
			);
		assert.equal(attempt.failureCount, 5);
		assert.equal(cashierLoginIsBlocked(attempt, started), true);
		assert.equal(
			attempt.blockedUntil.getTime(),
			started.getTime() + 4_000 + CASHIER_LOGIN_BLOCK_MS,
		);
	});

	it('expires a stale failure window instead of carrying it forward', () => {
		const started = new Date('2026-08-13T10:00:00.000Z');
		const previous = {
			failureCount: 4,
			windowStartedAt: started,
			blockedUntil: null,
		};
		const next = nextCashierLoginFailure(
			previous,
			new Date(started.getTime() + 16 * 60 * 1_000),
		);
		assert.equal(next.failureCount, 1);
		assert.equal(next.blockedUntil, null);
	});
});
