import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	isValidTerminalOrderIdentity,
	terminalOrderReference,
	terminalOrderSequence,
} from './terminal-order-reference.ts';

describe('terminal order references', () => {
	it('keeps the sequence local to a terminal and business date', () => {
		const reference = terminalOrderReference('2026-08-13', 'T2', 17);
		assert.equal(reference, '260813-T2-017');
		assert.equal(terminalOrderSequence(reference, '2026-08-13', 'T2'), 17);
		assert.equal(terminalOrderSequence(reference, '2026-08-13', 'T3'), null);
	});

	it('rejects a tampered order identity', () => {
		assert.equal(
			isValidTerminalOrderIdentity({
				orderRef: '260813-T2-017',
				orderDate: '2026-08-13',
				terminalCode: 'T2',
				sequence: 18,
			}),
			false,
		);
	});
});
