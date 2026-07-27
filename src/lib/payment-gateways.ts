export const paymentChannels = ['pos', 'online'] as const;
export type PaymentChannel = (typeof paymentChannels)[number];

export const builtInPaymentProviderIds = [
	'cash',
	'pay_at_counter',
	'evc_plus',
	'edahab',
	'customer_credit',
] as const;
export type BuiltInPaymentProviderId =
	(typeof builtInPaymentProviderIds)[number];
export type MobileWalletProviderId = Extract<
	BuiltInPaymentProviderId,
	'evc_plus' | 'edahab'
>;
export type InternalPaymentProviderId = Extract<
	BuiltInPaymentProviderId,
	'cash' | 'pay_at_counter' | 'customer_credit'
>;
export type WalletAccountType = 'personal' | 'merchant';

/**
 * Account details are deliberately provider-agnostic. Adapters own validation
 * and interpretation, so adding a provider never requires another database
 * column.
 */
export type PaymentAccountConfiguration = {
	id?: string;
	label?: string;
	type: string;
	identifier: string;
	options?: Readonly<Record<string, string | number | boolean>>;
};

export type PaymentAccountSnapshot = {
	provider: string;
	providerLabel: string;
	accountLabel: string;
	accountType: string;
	accountIdentifier: string;
};

export type PaymentGatewayConfiguration = {
	provider: string;
	enabled: boolean;
	account?: PaymentAccountConfiguration;
	options?: Readonly<Record<string, string | number | boolean>>;
};

export type BuiltInPaymentGatewayConfiguration =
	| {
			provider: InternalPaymentProviderId;
			enabled: boolean;
	  }
	| {
			provider: MobileWalletProviderId;
			enabled: boolean;
			account?: PaymentAccountConfiguration & { type: WalletAccountType };
	  };

export type PaymentConfigurationIssue = {
	code:
		| 'account_required'
		| 'amount_invalid'
		| 'configuration_disabled'
		| 'duplicate_provider'
		| 'identifier_invalid'
		| 'provider_mismatch'
		| 'unexpected_account'
		| 'unknown_provider';
	field: 'provider' | 'enabled' | 'account' | 'account.identifier' | 'amount';
	message: string;
};

type PaymentInstructionBase = {
	provider: string;
	label: string;
	amountMinor: number;
	currency: string;
	settlement: 'immediate' | 'deferred';
};

export type PaymentInstruction =
	| (PaymentInstructionBase & {
			type: 'cash';
			action: 'collect_cash';
	  })
	| (PaymentInstructionBase & {
			type: 'counter';
			action: 'pay_at_counter';
	  })
	| (PaymentInstructionBase & {
			type: 'credit';
			action: 'apply_customer_credit';
	  })
	| (PaymentInstructionBase & {
			type: 'ussd';
			action: 'dial';
			accountType: WalletAccountType;
			accountId: string | null;
			accountLabel: string;
			accountIdentifier: string;
			dialCode: string;
			dialUri: string;
	  });

export type PaymentInstructionInput = {
	amountMinor: number;
	currency?: string;
};

export type PaymentGatewayAdapter = {
	id: string;
	label: string;
	kind: PaymentInstruction['type'];
	settlement: PaymentInstruction['settlement'];
	channels: readonly PaymentChannel[];
	validateConfiguration: (
		configuration: PaymentGatewayConfiguration,
	) => readonly PaymentConfigurationIssue[];
	createInstruction: (
		configuration: PaymentGatewayConfiguration,
		input: PaymentInstructionInput,
	) => PaymentInstruction;
};

export type ResolvedPaymentMethod = {
	provider: string;
	label: string;
	kind: PaymentInstruction['type'];
	settlement: PaymentInstruction['settlement'];
	enabled: boolean;
	available: boolean;
	issues: readonly PaymentConfigurationIssue[];
};

export class PaymentGatewayConfigurationError extends Error {
	readonly issues: readonly PaymentConfigurationIssue[];

	constructor(issues: readonly PaymentConfigurationIssue[]) {
		super(issues[0]?.message ?? 'Payment method configuration is invalid');
		this.name = 'PaymentGatewayConfigurationError';
		this.issues = issues;
	}
}

export class PaymentGatewayRegistry {
	readonly #adapters: ReadonlyMap<string, PaymentGatewayAdapter>;

	constructor(adapters: readonly PaymentGatewayAdapter[]) {
		const byId = new Map<string, PaymentGatewayAdapter>();
		for (const adapter of adapters) {
			if (byId.has(adapter.id))
				throw new PaymentGatewayConfigurationError([
					{
						code: 'duplicate_provider',
						field: 'provider',
						message: `Payment provider "${adapter.id}" is registered more than once`,
					},
				]);
			byId.set(adapter.id, adapter);
		}
		this.#adapters = byId;
	}

	list() {
		return [...this.#adapters.values()];
	}

	get(provider: string) {
		return this.#adapters.get(provider);
	}

	require(provider: string) {
		const adapter = this.get(provider);
		if (!adapter)
			throw new PaymentGatewayConfigurationError([
				{
					code: 'unknown_provider',
					field: 'provider',
					message: `Payment provider "${provider}" is not supported`,
				},
			]);
		return adapter;
	}

	validate(configuration: PaymentGatewayConfiguration) {
		const adapter = this.get(configuration.provider);
		if (!adapter)
			return [
				{
					code: 'unknown_provider',
					field: 'provider',
					message: `Payment provider "${configuration.provider}" is not supported`,
				},
			] satisfies PaymentConfigurationIssue[];
		return [...adapter.validateConfiguration(configuration)];
	}

	createInstruction(
		configuration: PaymentGatewayConfiguration,
		input: PaymentInstructionInput,
	) {
		const adapter = this.require(configuration.provider);
		const issues = [
			...adapter.validateConfiguration(configuration),
			...validateInstructionInput(input),
		];
		if (!configuration.enabled)
			issues.unshift({
				code: 'configuration_disabled',
				field: 'enabled',
				message: `${adapter.label} is disabled`,
			});
		if (issues.length) throw new PaymentGatewayConfigurationError(issues);
		return adapter.createInstruction(configuration, {
			...input,
			currency: normalizeCurrency(input.currency),
		});
	}

	resolve(
		configurations: readonly PaymentGatewayConfiguration[],
		channel: PaymentChannel,
	) {
		const seen = new Set<string>();
		return configurations.map((configuration): ResolvedPaymentMethod => {
			const adapter = this.get(configuration.provider);
			const issues = this.validate(configuration);
			if (seen.has(configuration.provider))
				issues.push({
					code: 'duplicate_provider',
					field: 'provider',
					message: `${configuration.provider} is configured more than once`,
				});
			seen.add(configuration.provider);
			const supportsChannel = adapter?.channels.includes(channel) ?? false;
			return {
				provider: configuration.provider,
				label: adapter?.label ?? configuration.provider,
				kind: adapter?.kind ?? 'counter',
				settlement: adapter?.settlement ?? 'deferred',
				enabled: configuration.enabled,
				available:
					configuration.enabled && supportsChannel && issues.length === 0,
				issues,
			};
		});
	}
}

function normalizeCurrency(currency: string | undefined) {
	const value = currency?.trim().toUpperCase() || 'USD';
	if (!/^[A-Z]{3}$/.test(value))
		throw new PaymentGatewayConfigurationError([
			{
				code: 'amount_invalid',
				field: 'amount',
				message: 'Currency must be a three-letter ISO code',
			},
		]);
	return value;
}

function validateInstructionInput(
	input: PaymentInstructionInput,
): PaymentConfigurationIssue[] {
	return Number.isSafeInteger(input.amountMinor) && input.amountMinor > 0
		? []
		: [
				{
					code: 'amount_invalid',
					field: 'amount',
					message: 'Payment amount must be a positive whole number of cents',
				},
			];
}

function validateProvider(
	configuration: PaymentGatewayConfiguration,
	provider: string,
): PaymentConfigurationIssue[] {
	return configuration.provider === provider
		? []
		: [
				{
					code: 'provider_mismatch',
					field: 'provider',
					message: `Expected payment provider "${provider}"`,
				},
			];
}

function offlineAdapter({
	id,
	label,
	type,
	channels,
}: {
	id: InternalPaymentProviderId;
	label: string;
	type: 'cash' | 'counter' | 'credit';
	channels: readonly PaymentChannel[];
}): PaymentGatewayAdapter {
	const settlement: PaymentInstruction['settlement'] =
		id === 'pay_at_counter' ? 'deferred' : 'immediate';
	return {
		id,
		label,
		kind: type,
		settlement,
		channels,
		validateConfiguration(configuration) {
			const issues = validateProvider(configuration, id);
			if (configuration.account)
				issues.push({
					code: 'unexpected_account',
					field: 'account',
					message: `${label} does not use an account identifier`,
				});
			return issues;
		},
		createInstruction(_configuration, input) {
			const common = {
				provider: id,
				label,
				amountMinor: input.amountMinor,
				currency: normalizeCurrency(input.currency),
				settlement,
			};
			if (type === 'cash') return { ...common, type, action: 'collect_cash' };
			if (type === 'credit')
				return { ...common, type, action: 'apply_customer_credit' };
			return { ...common, type, action: 'pay_at_counter' };
		},
	};
}

function normalizePhoneNumber(value: string) {
	const normalized = value.trim().replace(/[\s()-]/g, '');
	return /^\+?\d{7,15}$/.test(normalized) ? normalized : null;
}

function normalizeMerchantCode(value: string) {
	const normalized = value.trim().replace(/[\s-]/g, '');
	return /^\d{2,20}$/.test(normalized) ? normalized : null;
}

function walletAccount(configuration: PaymentGatewayConfiguration): {
	id: string | null;
	label: string;
	type: WalletAccountType;
	identifier: string;
} | null {
	if (!configuration.account) return null;
	if (configuration.account.type === 'personal') {
		const identifier = normalizePhoneNumber(configuration.account.identifier);
		return identifier
			? {
					id: configuration.account.id ?? null,
					label: configuration.account.label?.trim() || identifier,
					type: 'personal',
					identifier,
				}
			: null;
	}
	if (configuration.account.type === 'merchant') {
		const identifier = normalizeMerchantCode(configuration.account.identifier);
		return identifier
			? {
					id: configuration.account.id ?? null,
					label: configuration.account.label?.trim() || identifier,
					type: 'merchant',
					identifier,
				}
			: null;
	}
	return null;
}

function walletAdapter({
	id,
	label,
	prefixes,
}: {
	id: MobileWalletProviderId;
	label: string;
	prefixes: Readonly<Record<WalletAccountType, string>>;
}): PaymentGatewayAdapter {
	return {
		id,
		label,
		kind: 'ussd',
		settlement: 'immediate',
		channels: paymentChannels,
		validateConfiguration(configuration) {
			const issues = validateProvider(configuration, id);
			if (!configuration.enabled) return issues;
			if (!configuration.account) {
				issues.push({
					code: 'account_required',
					field: 'account',
					message: `Choose a personal or merchant ${label} account`,
				});
			} else if (!walletAccount(configuration)) {
				issues.push({
					code: 'identifier_invalid',
					field: 'account.identifier',
					message:
						configuration.account.type === 'personal'
							? 'Enter a valid phone number'
							: configuration.account.type === 'merchant'
								? 'Merchant code must contain only digits'
								: 'Choose a personal or merchant account type',
				});
			}
			return issues;
		},
		createInstruction(configuration, input) {
			const account = walletAccount(configuration);
			if (!account)
				throw new PaymentGatewayConfigurationError([
					{
						code: 'account_required',
						field: 'account',
						message: `Configure the ${label} receiving account`,
					},
				]);
			const dialCode = `*${prefixes[account.type]}*${account.identifier}*${formatMinorAmount(input.amountMinor)}#`;
			return {
				provider: id,
				label,
				type: 'ussd',
				action: 'dial',
				settlement: 'immediate',
				amountMinor: input.amountMinor,
				currency: normalizeCurrency(input.currency),
				accountType: account.type,
				accountId: account.id,
				accountLabel: account.label,
				accountIdentifier: account.identifier,
				dialCode,
				dialUri: `tel:${dialCode.slice(0, -1)}%23`,
			};
		},
	};
}

export function formatMinorAmount(amountMinor: number) {
	const issues = validateInstructionInput({ amountMinor });
	if (issues.length) throw new PaymentGatewayConfigurationError(issues);
	const whole = Math.floor(amountMinor / 100);
	const fraction = amountMinor % 100;
	if (fraction === 0) return String(whole);
	const fractionText = String(fraction).padStart(2, '0');
	return `${whole}.${fractionText.endsWith('0') ? fractionText[0] : fractionText}`;
}

export const builtInPaymentGatewayAdapters = [
	offlineAdapter({
		id: 'cash',
		label: 'Cash',
		type: 'cash',
		channels: ['pos'],
	}),
	offlineAdapter({
		id: 'pay_at_counter',
		label: 'Pay at cashier',
		type: 'counter',
		channels: ['online'],
	}),
	offlineAdapter({
		id: 'customer_credit',
		label: 'Account credit',
		type: 'credit',
		channels: paymentChannels,
	}),
	walletAdapter({
		id: 'evc_plus',
		label: 'EVC Plus',
		prefixes: { personal: '712', merchant: '789' },
	}),
	walletAdapter({
		id: 'edahab',
		label: 'eDahab',
		prefixes: { personal: '110', merchant: '113' },
	}),
] as const satisfies readonly PaymentGatewayAdapter[];

export const paymentGatewayRegistry = new PaymentGatewayRegistry(
	builtInPaymentGatewayAdapters,
);

export const defaultPaymentGatewayConfigurations = [
	{ provider: 'cash', enabled: true },
	{ provider: 'pay_at_counter', enabled: true },
	{ provider: 'customer_credit', enabled: true },
	{ provider: 'evc_plus', enabled: false },
	{ provider: 'edahab', enabled: false },
] as const satisfies readonly BuiltInPaymentGatewayConfiguration[];

export function createPaymentInstruction(
	configuration: PaymentGatewayConfiguration,
	input: PaymentInstructionInput,
) {
	return paymentGatewayRegistry.createInstruction(configuration, input);
}

export function resolvePaymentMethods(
	configurations: readonly PaymentGatewayConfiguration[],
	channel: PaymentChannel,
) {
	return paymentGatewayRegistry.resolve(configurations, channel);
}

export function paymentAccountSnapshot(
	configuration: PaymentGatewayConfiguration,
): PaymentAccountSnapshot | null {
	const adapter = paymentGatewayRegistry.get(configuration.provider);
	const account = walletAccount(configuration);
	if (!adapter || !account) return null;
	return {
		provider: configuration.provider,
		providerLabel: adapter.label,
		accountLabel: account.label,
		accountType: account.type,
		accountIdentifier: account.identifier,
	};
}
