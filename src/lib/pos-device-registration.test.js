import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	canSubmitActivation,
	canSubmitCashierLogin,
	registeredTerminalIdentity,
	terminalActivationErrorCode,
	terminalRegistrationView,
} from './pos-device-registration.ts';

describe('POS terminal registration flow', () => {
	it('shows loading while registration is checked and never flashes cashier login', () => {
		assert.equal(terminalRegistrationView('checking'), 'loading');
		assert.notEqual(terminalRegistrationView('checking'), 'cashier');
	});

	it('shows activation for an unregistered or revoked device', () => {
		assert.equal(terminalRegistrationView('unregistered'), 'activation');
		const revokedRegistrationStatus = 'unregistered';
		assert.equal(
			terminalRegistrationView(revokedRegistrationStatus),
			'activation',
		);
	});

	it('shows the retry state when registration checking fails', () => {
		assert.equal(terminalRegistrationView('error'), 'error');
	});

	it('shows cashier login only after registration succeeds', () => {
		assert.equal(terminalRegistrationView('registered'), 'cashier');
		assert.deepEqual(
			['activating', 'registered'].map(terminalRegistrationView),
			['activation', 'cashier'],
		);
	});

	it('keeps the activation action disabled for empty input and while submitting', () => {
		assert.equal(canSubmitActivation('   ', false), false);
		assert.equal(canSubmitActivation('58392471', true), false);
		assert.equal(canSubmitActivation(' 58392471 ', false), true);
	});

	it('maps backend activation codes without exposing raw server messages', () => {
		assert.equal(
			terminalActivationErrorCode({
				data: { data: { code: 'INVALID_OR_EXPIRED_ACTIVATION_CODE' } },
			}),
			'INVALID_OR_EXPIRED_ACTIVATION_CODE',
		);
		assert.equal(
			terminalActivationErrorCode(new Error('database connection string')),
			'NETWORK_OR_SERVER_FAILURE',
		);
	});

	it('preserves the server-provided terminal code and name', () => {
		assert.deepEqual(
			registeredTerminalIdentity({ code: 'T01', name: 'Front Counter' }),
			{ code: 'T01', name: 'Front Counter' },
		);
	});
});

describe('existing cashier login validation', () => {
	it('still requires a selected cashier, a valid PIN, and a valid opening float', () => {
		const base = {
			userId: 'cashier-1',
			pin: '5839',
			openingFloat: 0,
			countingEnabled: false,
			pending: false,
		};
		assert.equal(canSubmitCashierLogin(base), true);
		assert.equal(canSubmitCashierLogin({ ...base, userId: '' }), false);
		assert.equal(canSubmitCashierLogin({ ...base, pin: '58' }), false);
		assert.equal(canSubmitCashierLogin({ ...base, pending: true }), false);
		assert.equal(
			canSubmitCashierLogin({
				...base,
				countingEnabled: true,
				openingFloat: Number.NaN,
			}),
			false,
		);
	});
});
