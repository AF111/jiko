import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	MAX_TERMINAL_ACTIVATION_FAILURES,
	nextTerminalActivationFailure,
	terminalActivationIsBlocked,
} from './terminal-activation-policy.ts';

describe('terminal activation attempt policy', () => {
	it('blocks repeated invalid one-time activation codes', () => {
		const started = new Date('2026-08-13T10:00:00.000Z');
		let attempt;
		for (let index = 0; index < MAX_TERMINAL_ACTIVATION_FAILURES; index += 1)
			attempt = nextTerminalActivationFailure(attempt, started);
		assert.equal(terminalActivationIsBlocked(attempt, started), true);
	});

	it('starts a fresh failure window after the old window expires', () => {
		const first = nextTerminalActivationFailure(
			undefined,
			new Date('2026-08-13T10:00:00.000Z'),
		);
		const next = nextTerminalActivationFailure(
			first,
			new Date('2026-08-13T10:16:00.000Z'),
		);
		assert.equal(next.failureCount, 1);
		assert.equal(next.blockedUntil, null);
	});
});
