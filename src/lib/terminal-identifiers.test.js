import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	createTerminalActivationCode,
	isTerminalActivationCode,
	TERMINAL_ACTIVATION_CODE_LENGTH,
} from './terminal-activation-code-format.ts';
import {
	organizationCodeMatchesRestaurant,
	shortOrganizationId,
} from './terminal-organization-id.ts';

describe('terminal identifiers', () => {
	it('uses a stable six-character organization code', () => {
		assert.equal(shortOrganizationId('01K2S4B6C8D0F1G2H3J4K5LMNP'), 'K5LMNP');
		assert.equal(shortOrganizationId('01K2S4B6C8D0F1G2H3J4K5LMNP').length, 6);
		assert.equal(
			organizationCodeMatchesRestaurant('01K2S4B6C8D0F1G2H3J4K5LMNP', 'k5lmnp'),
			true,
		);
		assert.equal(
			organizationCodeMatchesRestaurant('01K2S4B6C8D0F1G2H3J4K5LMNP', 'ABC123'),
			false,
		);
	});

	it('generates unambiguous eight-character activation codes', () => {
		for (let index = 0; index < 100; index += 1) {
			const code = createTerminalActivationCode();
			assert.equal(code.length, TERMINAL_ACTIVATION_CODE_LENGTH);
			assert.equal(isTerminalActivationCode(code), true);
			assert.match(code, /[2-9]/);
			assert.match(code, /[A-Z]/);
			assert.equal(/[01ILMNOP]/.test(code), false);
		}
	});
});
