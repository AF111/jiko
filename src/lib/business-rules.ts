export const staffRoles = [
	'cashier',
	'sales_manager',
	'admin',
	'super_admin',
] as const;
export type StaffRole = (typeof staffRoles)[number];
export type Permission =
	| 'overview'
	| 'customers'
	| 'discounts'
	| 'catalog'
	| 'settings'
	| 'staff';

const permissionsByRole: Record<StaffRole, readonly Permission[]> = {
	cashier: ['overview', 'customers'],
	sales_manager: ['overview', 'customers', 'discounts', 'catalog'],
	admin: ['overview', 'customers', 'discounts', 'catalog', 'settings'],
	super_admin: [
		'overview',
		'customers',
		'discounts',
		'catalog',
		'settings',
		'staff',
	],
};

export function permissionsForRole(role: StaffRole): Permission[] {
	return [...permissionsByRole[role]];
}

export function toMinorUnits(amount: number): number {
	if (!Number.isFinite(amount) || amount < 0)
		throw new Error('Amount must be a non-negative number');
	return Math.round((amount + Number.EPSILON) * 100);
}

export function fromMinorUnits(amount: number): number {
	return amount / 100;
}

export function inventoryValues(
	trackInventory: boolean,
	stock: number,
	isOutOfStock = false,
) {
	return {
		stock: trackInventory ? Math.max(0, Math.trunc(stock)) : 0,
		isOutOfStock: trackInventory && isOutOfStock,
	};
}

export function storedDiscountValue(
	type: 'percentage' | 'fixed',
	value: number,
): number {
	if (!Number.isFinite(value) || value <= 0)
		throw new Error('Discount value must be positive');
	if (type === 'percentage' && value > 100)
		throw new Error('Percentage discounts cannot exceed 100');
	return type === 'percentage' ? Math.round(value) : toMinorUnits(value);
}

export type VariantPrice = { salePrice: number | null; isAddonPrice: boolean };

export function configuredItemPrice(
	basePrice: number,
	selectedVariants: VariantPrice[],
): number {
	const override = [...selectedVariants]
		.reverse()
		.find((variant) => !variant.isAddonPrice && variant.salePrice !== null);
	const addons = selectedVariants
		.filter((variant) => variant.isAddonPrice)
		.reduce((total, variant) => total + (variant.salePrice ?? basePrice), 0);
	return (override?.salePrice ?? basePrice) + addons;
}

export type VariantDisplayType = 'pills' | 'select' | 'radio' | 'checkboxes';

export function updateVariantSelection(
	current: Record<string, string[]>,
	groupId: string,
	variantId: string,
	displayType: VariantDisplayType,
): Record<string, string[]> {
	const selected = current[groupId] ?? [];
	if (displayType !== 'checkboxes')
		return { ...current, [groupId]: [variantId] };
	return {
		...current,
		[groupId]: selected.includes(variantId)
			? selected.filter((id) => id !== variantId)
			: [...selected, variantId],
	};
}

export const apiResources = [
	'items',
	'categories',
	'discounts',
	'customers',
	'restaurant',
	'branches',
] as const;
export type ApiResource = (typeof apiResources)[number];
export type ApiAccess = 'none' | 'read' | 'read_write';

export function apiPermissions(
	access: Record<ApiResource, ApiAccess>,
): Record<string, string[]> {
	return Object.fromEntries(
		apiResources
			.filter((resource) => access[resource] !== 'none')
			.map((resource) => [
				resource,
				access[resource] === 'read_write' ? ['read', 'write'] : ['read'],
			]),
	);
}
