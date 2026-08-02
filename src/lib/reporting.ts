import {
	expenseClassification,
	type ExpenseCategory,
	type ExpenseClassification,
} from './business-rules.ts';

export type NumericValue = number | string | bigint | null | undefined;

export type ExpenseAmountRow = {
	category: ExpenseCategory;
	amount: NumericValue;
	count?: NumericValue;
};

export type ExpenseTotals = Record<ExpenseClassification, number> & {
	total: number;
};

export type RawFinancialSummary = {
	orderCount: NumericValue;
	grossSales: NumericValue;
	discounts: NumericValue;
	refunds: NumericValue;
	netCollected: NumericValue;
	netTax: NumericValue;
	customersServed: NumericValue;
	refundedOrders: NumericValue;
};

export type FinancialSummary = {
	orderCount: number;
	grossSales: number;
	discounts: number;
	salesAfterDiscounts: number;
	refunds: number;
	netCollected: number;
	expectedNetCollected: number;
	salesReconciliationDifference: number;
	netTax: number;
	netRevenue: number;
	grossCostOfGoodsSold: number;
	returnedCostOfGoodsSold: number;
	costOfGoodsSold: number;
	grossProfit: number;
	operatingExpenses: number;
	operatingProfit: number;
	cashOutflow: number;
	inventoryPurchases: number;
	taxPayments: number;
	capitalSpend: number;
	averageOrderValue: number;
	grossMarginPercentage: number | null;
	operatingMarginPercentage: number | null;
	customersServed: number;
	refundedOrders: number;
	refundRatePercentage: number;
	cancelledOrders: number;
};

export type RawDailySales = {
	date: string;
	orders: NumericValue;
	grossSales: NumericValue;
	discounts: NumericValue;
	refunds: NumericValue;
	netCollected: NumericValue;
	netTax: NumericValue;
};

export type RawDailyCost = {
	date: string;
	costOfGoodsSold: NumericValue;
};

export type RawDailyExpense = {
	date: string;
	category: ExpenseCategory;
	amount: NumericValue;
};

export function reportNumber(value: NumericValue) {
	const number = Number(value ?? 0);
	return Number.isFinite(number) ? number : 0;
}

export function reportPercentage(
	numerator: number,
	denominator: number,
): number | null {
	if (denominator <= 0) return null;
	return Math.round((numerator / denominator) * 10_000) / 100;
}

export function reportItemKey(itemId: string | null, name: unknown) {
	return `${itemId ?? 'deleted'}\u0000${JSON.stringify(name)}`;
}

export function costOfGoodsSoldSummary(
	grossValue: NumericValue,
	returnedValue: NumericValue,
) {
	const gross = Math.max(0, reportNumber(grossValue));
	const returned = Math.max(0, reportNumber(returnedValue));
	return {
		gross,
		returned,
		net: Math.max(0, gross - returned),
	};
}

export function orderFinancialSummary(input: {
	total: number;
	taxAmount: number;
	refundedAmount: number;
	lines: ReadonlyArray<{
		quantity: number;
		unitCost: number;
		refundedQuantity: number;
	}>;
}) {
	const netCollected = Math.max(0, input.total - input.refundedAmount);
	const netTax =
		input.total > 0
			? Math.round((input.taxAmount * netCollected) / input.total)
			: 0;
	const grossCostOfGoodsSold = input.lines.reduce(
		(total, line) => total + line.unitCost * line.quantity,
		0,
	);
	const returnedCostOfGoodsSold = input.lines.reduce(
		(total, line) =>
			total + line.unitCost * Math.min(line.quantity, line.refundedQuantity),
		0,
	);
	const cost = costOfGoodsSoldSummary(
		grossCostOfGoodsSold,
		returnedCostOfGoodsSold,
	);
	const netRevenue = netCollected - netTax;
	const grossProfit = netRevenue - cost.net;
	return {
		netRevenue,
		grossCostOfGoodsSold: cost.gross,
		returnedCostOfGoodsSold: cost.returned,
		costOfGoodsSold: cost.net,
		grossProfit,
		grossMarginPercentage: reportPercentage(grossProfit, netRevenue),
	};
}

export function expenseTotals(
	rows: readonly ExpenseAmountRow[],
): ExpenseTotals {
	const totals: ExpenseTotals = {
		operating: 0,
		inventory_purchase: 0,
		tax_payment: 0,
		capital: 0,
		total: 0,
	};
	for (const row of rows) {
		const amount = reportNumber(row.amount);
		totals[expenseClassification(row.category)] += amount;
		totals.total += amount;
	}
	return totals;
}

export function financialSummary({
	row,
	costOfGoodsSold,
	returnedCostOfGoodsSold = 0,
	expenses,
	cancelledOrders = 0,
}: {
	row?: RawFinancialSummary;
	costOfGoodsSold: NumericValue;
	returnedCostOfGoodsSold?: NumericValue;
	expenses: ExpenseTotals;
	cancelledOrders?: NumericValue;
}): FinancialSummary {
	const orderCount = reportNumber(row?.orderCount);
	const grossSales = reportNumber(row?.grossSales);
	const discounts = reportNumber(row?.discounts);
	const salesAfterDiscounts = grossSales - discounts;
	const refunds = reportNumber(row?.refunds);
	const netCollected = reportNumber(row?.netCollected);
	const expectedNetCollected = salesAfterDiscounts - refunds;
	const netTax = reportNumber(row?.netTax);
	const netRevenue = netCollected - netTax;
	const cogs = costOfGoodsSoldSummary(costOfGoodsSold, returnedCostOfGoodsSold);
	const grossProfit = netRevenue - cogs.net;
	const operatingProfit = grossProfit - expenses.operating;
	const refundedOrders = reportNumber(row?.refundedOrders);

	return {
		orderCount,
		grossSales,
		discounts,
		salesAfterDiscounts,
		refunds,
		netCollected,
		expectedNetCollected,
		salesReconciliationDifference: netCollected - expectedNetCollected,
		netTax,
		netRevenue,
		grossCostOfGoodsSold: cogs.gross,
		returnedCostOfGoodsSold: cogs.returned,
		costOfGoodsSold: cogs.net,
		grossProfit,
		operatingExpenses: expenses.operating,
		operatingProfit,
		cashOutflow: expenses.total,
		inventoryPurchases: expenses.inventory_purchase,
		taxPayments: expenses.tax_payment,
		capitalSpend: expenses.capital,
		averageOrderValue: orderCount ? Math.round(netCollected / orderCount) : 0,
		grossMarginPercentage: reportPercentage(grossProfit, netRevenue),
		operatingMarginPercentage: reportPercentage(operatingProfit, netRevenue),
		customersServed: reportNumber(row?.customersServed),
		refundedOrders,
		refundRatePercentage: reportPercentage(refundedOrders, orderCount) ?? 0,
		cancelledOrders: reportNumber(cancelledOrders),
	};
}

export function buildDailyReport({
	dates,
	sales,
	costs,
	returnedCosts,
	expenses,
}: {
	dates: readonly string[];
	sales: readonly RawDailySales[];
	costs: readonly RawDailyCost[];
	returnedCosts: readonly RawDailyCost[];
	expenses: readonly RawDailyExpense[];
}) {
	const salesByDate = new Map(sales.map((row) => [row.date, row]));
	const costsByDate = new Map(
		costs.map((row) => [row.date, reportNumber(row.costOfGoodsSold)]),
	);
	const returnedCostsByDate = new Map(
		returnedCosts.map((row) => [row.date, reportNumber(row.costOfGoodsSold)]),
	);
	const expensesByDate = new Map<string, ExpenseTotals>();
	for (const row of expenses) {
		const current = expensesByDate.get(row.date) ?? expenseTotals([]);
		const amount = reportNumber(row.amount);
		current[expenseClassification(row.category)] += amount;
		current.total += amount;
		expensesByDate.set(row.date, current);
	}

	return dates.map((date) => {
		const sale = salesByDate.get(date);
		const netCollected = reportNumber(sale?.netCollected);
		const netTax = reportNumber(sale?.netTax);
		const netRevenue = netCollected - netTax;
		const costOfGoodsSold = costOfGoodsSoldSummary(
			costsByDate.get(date),
			returnedCostsByDate.get(date),
		);
		const dayExpenses = expensesByDate.get(date) ?? expenseTotals([]);
		const grossProfit = netRevenue - costOfGoodsSold.net;

		return {
			date,
			orders: reportNumber(sale?.orders),
			grossSales: reportNumber(sale?.grossSales),
			discounts: reportNumber(sale?.discounts),
			refunds: reportNumber(sale?.refunds),
			netCollected,
			netTax,
			netRevenue,
			grossCostOfGoodsSold: costOfGoodsSold.gross,
			returnedCostOfGoodsSold: costOfGoodsSold.returned,
			costOfGoodsSold: costOfGoodsSold.net,
			grossProfit,
			operatingExpenses: dayExpenses.operating,
			operatingProfit: grossProfit - dayExpenses.operating,
			cashOutflow: dayExpenses.total,
		};
	});
}

export function mergeCountRows<T extends string>(
	rows: readonly { value: T | null; count: NumericValue }[],
) {
	return rows.map((row) => ({
		value: row.value,
		count: reportNumber(row.count),
	}));
}
