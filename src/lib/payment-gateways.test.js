import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	PaymentGatewayConfigurationError,
	PaymentGatewayRegistry,
	createPaymentInstruction,
	defaultPaymentGatewayConfigurations,
	formatMinorAmount,
	paymentGatewayRegistry,
	resolvePaymentMethods,
} from './payment-gateways.ts';

describe('payment gateway adapters', () => {
	it('builds the exact EVC Plus personal account dial code', () => {
		const instruction = createPaymentInstruction(
			{
				provider: 'evc_plus',
				enabled: true,
				account: {
					id: 'account-1',
					label: 'Main personal',
					type: 'personal',
					identifier: '061 234 5678',
				},
			},
			{ amountMinor: 1250 },
		);

		assert.equal(instruction.type, 'ussd');
		assert.equal(instruction.accountId, 'account-1');
		assert.equal(instruction.accountLabel, 'Main personal');
		assert.equal(instruction.dialCode, '*712*0612345678*12.5#');
		assert.equal(instruction.dialUri, 'tel:*712*0612345678*12.5%23');
	});

	it('builds the exact EVC Plus merchant dial code', () => {
		const instruction = createPaymentInstruction(
			{
				provider: 'evc_plus',
				enabled: true,
				account: { type: 'merchant', identifier: '123 456' },
			},
			{ amountMinor: 1200 },
		);

		assert.equal(instruction.type, 'ussd');
		assert.equal(instruction.dialCode, '*789*123456*12#');
	});

	it('builds the exact eDahab personal account dial code', () => {
		const instruction = createPaymentInstruction(
			{
				provider: 'edahab',
				enabled: true,
				account: { type: 'personal', identifier: '+252 63 1234567' },
			},
			{ amountMinor: 1099 },
		);

		assert.equal(instruction.type, 'ussd');
		assert.equal(instruction.dialCode, '*110*+252631234567*10.99#');
	});

	it('builds the exact eDahab merchant dial code', () => {
		const instruction = createPaymentInstruction(
			{
				provider: 'edahab',
				enabled: true,
				account: { type: 'merchant', identifier: '4567' },
			},
			{ amountMinor: 100 },
		);

		assert.equal(instruction.type, 'ussd');
		assert.equal(instruction.dialCode, '*113*4567*1#');
	});

	it('keeps amount formatting deterministic without floating point math', () => {
		assert.equal(formatMinorAmount(100), '1');
		assert.equal(formatMinorAmount(101), '1.01');
		assert.equal(formatMinorAmount(110), '1.1');
		assert.equal(formatMinorAmount(999999999), '9999999.99');
	});

	it('represents cash and pay-at-counter as separate collection flows', () => {
		const cash = createPaymentInstruction(
			{ provider: 'cash', enabled: true },
			{ amountMinor: 500 },
		);
		const counter = createPaymentInstruction(
			{ provider: 'pay_at_counter', enabled: true },
			{ amountMinor: 500 },
		);

		assert.deepEqual(cash, {
			provider: 'cash',
			label: 'Cash',
			type: 'cash',
			action: 'collect_cash',
			settlement: 'immediate',
			amountMinor: 500,
			currency: 'USD',
		});
		assert.equal(counter.type, 'counter');
		assert.equal(counter.action, 'pay_at_counter');
		assert.equal(counter.settlement, 'deferred');
	});

	it('represents customer credit as an internal immediate adapter', () => {
		const credit = createPaymentInstruction(
			{ provider: 'customer_credit', enabled: true },
			{ amountMinor: 500 },
		);
		const methods = resolvePaymentMethods(
			defaultPaymentGatewayConfigurations,
			'online',
		);

		assert.equal(credit.type, 'credit');
		assert.equal(credit.action, 'apply_customer_credit');
		assert.equal(credit.settlement, 'immediate');
		assert.equal(
			methods.find(({ provider }) => provider === 'customer_credit')?.available,
			true,
		);
	});

	it('does not expose disabled or invalid methods as available', () => {
		const methods = resolvePaymentMethods(
			defaultPaymentGatewayConfigurations,
			'online',
		);

		assert.deepEqual(
			methods
				.filter((method) => method.available)
				.map(({ provider }) => provider),
			['pay_at_counter', 'customer_credit'],
		);
		assert.equal(
			methods.find(({ provider }) => provider === 'cash')?.available,
			false,
		);
	});

	it('permits a disabled wallet to be saved without account details', () => {
		assert.deepEqual(
			paymentGatewayRegistry.validate({
				provider: 'evc_plus',
				enabled: false,
			}),
			[],
		);
	});

	it('rejects instructions for disabled providers', () => {
		assert.throws(
			() =>
				createPaymentInstruction(
					{
						provider: 'evc_plus',
						enabled: false,
					},
					{ amountMinor: 100 },
				),
			(error) =>
				error instanceof PaymentGatewayConfigurationError &&
				error.issues.some(({ code }) => code === 'configuration_disabled'),
		);
	});

	it('rejects USSD injection in account identifiers', () => {
		assert.throws(
			() =>
				createPaymentInstruction(
					{
						provider: 'edahab',
						enabled: true,
						account: {
							type: 'personal',
							identifier: '0612345678*999#',
						},
					},
					{ amountMinor: 100 },
				),
			(error) =>
				error instanceof PaymentGatewayConfigurationError &&
				error.issues.some(({ code }) => code === 'identifier_invalid'),
		);
	});

	it('rejects zero, negative, fractional, and unsafe minor-unit values', () => {
		for (const amountMinor of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
			assert.throws(
				() =>
					createPaymentInstruction(
						{ provider: 'cash', enabled: true },
						{ amountMinor },
					),
				PaymentGatewayConfigurationError,
			);
		}
	});

	it('supports future providers through an isolated registry adapter', () => {
		const futureAdapter = {
			id: 'future_wallet',
			label: 'Future Wallet',
			kind: 'counter',
			settlement: 'deferred',
			channels: ['online'],
			validateConfiguration(configuration) {
				return configuration.provider === this.id
					? []
					: [
							{
								code: 'provider_mismatch',
								field: 'provider',
								message: 'Wrong provider',
							},
						];
			},
			createInstruction(_configuration, input) {
				return {
					provider: this.id,
					label: this.label,
					type: 'counter',
					action: 'pay_at_counter',
					settlement: 'deferred',
					amountMinor: input.amountMinor,
					currency: input.currency ?? 'USD',
				};
			},
		};
		const registry = new PaymentGatewayRegistry([futureAdapter]);
		const instruction = registry.createInstruction(
			{ provider: 'future_wallet', enabled: true },
			{ amountMinor: 200 },
		);

		assert.equal(instruction.provider, 'future_wallet');
		assert.equal(instruction.type, 'counter');
	});
});
