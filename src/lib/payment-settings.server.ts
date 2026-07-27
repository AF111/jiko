import { asc, inArray } from 'drizzle-orm';
import { db } from '#/db';
import {
	restaurantPaymentAccounts,
	restaurantPaymentMethods,
} from '#/db/schema';
import {
	defaultPaymentGatewayConfigurations,
	type PaymentAccountConfiguration,
	type PaymentGatewayConfiguration,
	paymentGatewayRegistry,
} from '#/lib/payment-gateways';

export type EffectivePaymentAccount = {
	id: string;
	label: string;
	enabled: boolean;
	sortOrder: number;
	configuration: PaymentAccountConfiguration;
};

export type EffectivePaymentMethod = {
	configurationId: string | null;
	restaurantId: string | null;
	inherited: boolean;
	sortOrder: number;
	configuration: PaymentGatewayConfiguration;
	accounts: EffectivePaymentAccount[];
};

function fromStoredRow(
	row: typeof restaurantPaymentMethods.$inferSelect,
	accounts: (typeof restaurantPaymentAccounts.$inferSelect)[],
): EffectivePaymentMethod {
	const { account: _legacyAccount, ...configuration } = row.configuration;
	return {
		configurationId: row.id,
		restaurantId: row.restaurantId,
		inherited: false,
		sortOrder: row.sortOrder,
		configuration: {
			...configuration,
			provider: row.provider,
			enabled: row.enabled,
		},
		accounts: accounts
			.filter(
				(account) =>
					account.paymentMethodId === row.id &&
					account.restaurantId === row.restaurantId,
			)
			.map((account) => ({
				id: account.id,
				label: account.label,
				enabled: account.enabled,
				sortOrder: account.sortOrder,
				configuration: {
					id: account.id,
					label: account.label,
					...account.configuration,
				},
			})),
	};
}

/**
 * Resolves built-in defaults, then restaurant defaults, then a branch override.
 * Provider IDs stay data-driven so a future adapter does not require a new column.
 */
export async function effectivePaymentMethods(
	rootRestaurantId: string,
	branchId: string,
) {
	const restaurantIds =
		rootRestaurantId === branchId
			? [rootRestaurantId]
			: [rootRestaurantId, branchId];
	const rows = await db
		.select()
		.from(restaurantPaymentMethods)
		.where(inArray(restaurantPaymentMethods.restaurantId, restaurantIds))
		.orderBy(asc(restaurantPaymentMethods.sortOrder));
	const accounts = rows.length
		? await db
				.select()
				.from(restaurantPaymentAccounts)
				.where(
					inArray(
						restaurantPaymentAccounts.paymentMethodId,
						rows.map((row) => row.id),
					),
				)
				.orderBy(asc(restaurantPaymentAccounts.sortOrder))
		: [];
	const methods = new Map<string, EffectivePaymentMethod>(
		defaultPaymentGatewayConfigurations.map((configuration, index) => [
			configuration.provider,
			{
				configurationId: null,
				restaurantId: null,
				inherited: true,
				sortOrder: index,
				configuration,
				accounts: [],
			},
		]),
	);
	for (const row of rows.filter(
		(candidate) => candidate.restaurantId === rootRestaurantId,
	))
		methods.set(row.provider, fromStoredRow(row, accounts));
	for (const row of rows.filter(
		(candidate) =>
			candidate.restaurantId === branchId &&
			candidate.restaurantId !== rootRestaurantId,
	)) {
		methods.set(row.provider, fromStoredRow(row, accounts));
	}
	return [...methods.values()]
		.map((method) => ({
			...method,
			inherited:
				method.restaurantId === null ||
				(rootRestaurantId !== branchId &&
					method.restaurantId === rootRestaurantId),
		}))
		.sort(
			(left, right) =>
				left.sortOrder - right.sortOrder ||
				left.configuration.provider.localeCompare(right.configuration.provider),
		);
}

export function paymentConfigurationsForMethod(
	method: EffectivePaymentMethod,
): Array<{
	configurationId: string | null;
	accountId: string | null;
	accountLabel: string | null;
	configuration: PaymentGatewayConfiguration;
}> {
	const adapter = paymentGatewayRegistry.get(method.configuration.provider);
	if (adapter?.kind !== 'ussd')
		return [
			{
				configurationId: method.configurationId,
				accountId: null,
				accountLabel: null,
				configuration: method.configuration,
			},
		];
	const enabledAccounts = method.accounts.filter((account) => account.enabled);
	if (!enabledAccounts.length)
		return [
			{
				configurationId: method.configurationId,
				accountId: null,
				accountLabel: null,
				configuration: method.configuration,
			},
		];
	return enabledAccounts.map((account) => ({
		configurationId: method.configurationId,
		accountId: account.id,
		accountLabel: account.label,
		configuration: {
			...method.configuration,
			account: account.configuration,
		},
	}));
}

export function paymentConfigurationForAccount(
	method: EffectivePaymentMethod,
	accountId?: string | null,
) {
	const configurations = paymentConfigurationsForMethod(method);
	const matched = accountId
		? configurations.find((candidate) => candidate.accountId === accountId)
		: (configurations.find((candidate) => candidate.accountId !== null) ??
			configurations[0]);
	return matched ?? null;
}
