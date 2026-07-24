import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	apiPermissions,
	configuredItemPrice,
	fromMinorUnits,
	inventoryValues,
	permissionsForRole,
	storedDiscountValue,
	toMinorUnits,
	updateVariantSelection,
} from './business-rules.ts';
import {
	localizedText,
	localizedTextInput,
	localizedTextSchema,
} from './localized-text.ts';

describe('money rules', () => {
	it('rounds user-facing amounts to minor units', () => {
		assert.equal(toMinorUnits(10.129), 1013);
		assert.equal(fromMinorUnits(1013), 10.13);
	});

	it('rejects negative or invalid amounts', () => {
		assert.throws(() => toMinorUnits(-1));
		assert.throws(() => toMinorUnits(Number.NaN));
	});
});

describe('localized content rules', () => {
	it('uses Somali content for the Somali locale', () => {
		assert.equal(localizedText({ en: 'Coffee', so: 'Qaxwo' }, 'so'), 'Qaxwo');
	});

	it('falls back to English when Somali content is blank', () => {
		assert.equal(localizedText({ en: 'Coffee', so: '  ' }, 'so'), 'Coffee');
		assert.equal(localizedText({ en: 'Coffee', so: 'Qaxwo' }, 'en'), 'Coffee');
	});

	it('always requires the English object key', () => {
		assert.deepEqual(localizedTextSchema.parse({ en: 'Coffee' }), {
			en: 'Coffee',
		});
		assert.throws(() => localizedTextSchema.parse({ so: 'Qaxwo' }));
		assert.throws(() => localizedTextInput(80).parse({ en: '', so: 'Qaxwo' }));
	});

	it('keeps Somali optional for future-extensible localized objects', () => {
		assert.deepEqual(localizedTextInput(80).parse({ en: 'Coffee' }), {
			en: 'Coffee',
		});
		assert.deepEqual(
			localizedTextInput(80).parse({ en: 'Coffee', so: 'Qaxwo' }),
			{ en: 'Coffee', so: 'Qaxwo' },
		);
	});
});

describe('inventory rules', () => {
	it('removes stock state when tracking is disabled', () => {
		assert.deepEqual(inventoryValues(false, 24, true), {
			stock: 0,
			isOutOfStock: false,
		});
	});

	it('normalizes tracked stock to a non-negative integer', () => {
		assert.deepEqual(inventoryValues(true, 4.9, true), {
			stock: 4,
			isOutOfStock: true,
		});
		assert.deepEqual(inventoryValues(true, -2), {
			stock: 0,
			isOutOfStock: false,
		});
	});
});

describe('pricing rules', () => {
	it('uses the last explicit non-addon variant price', () => {
		assert.equal(
			configuredItemPrice(1000, [
				{ salePrice: 1200, isAddonPrice: false },
				{ salePrice: 1400, isAddonPrice: false },
			]),
			1400,
		);
	});

	it('adds addon prices to the resolved base price', () => {
		assert.equal(
			configuredItemPrice(1000, [
				{ salePrice: 1200, isAddonPrice: false },
				{ salePrice: 250, isAddonPrice: true },
			]),
			1450,
		);
	});

	it('uses the item base price when an addon has no price', () => {
		assert.equal(
			configuredItemPrice(1000, [{ salePrice: null, isAddonPrice: true }]),
			2000,
		);
	});
});

describe('variant selection rules', () => {
	it('keeps one option for radio, select, and pill groups', () => {
		const current = { size: ['small'] };
		assert.deepEqual(
			updateVariantSelection(current, 'size', 'large', 'radio'),
			{ size: ['large'] },
		);
		assert.deepEqual(
			updateVariantSelection(current, 'size', 'large', 'select'),
			{ size: ['large'] },
		);
		assert.deepEqual(
			updateVariantSelection(current, 'size', 'large', 'pills'),
			{ size: ['large'] },
		);
	});

	it('toggles options independently for checkbox groups', () => {
		const added = updateVariantSelection(
			{ extras: ['cheese'] },
			'extras',
			'sauce',
			'checkboxes',
		);
		assert.deepEqual(added, { extras: ['cheese', 'sauce'] });
		assert.deepEqual(
			updateVariantSelection(added, 'extras', 'cheese', 'checkboxes'),
			{ extras: ['sauce'] },
		);
	});
});

describe('access and discount rules', () => {
	it('maps roles to least-privilege permissions', () => {
		assert.deepEqual(permissionsForRole('cashier'), ['overview', 'customers']);
		assert.ok(permissionsForRole('super_admin').includes('staff'));
	});

	it('maps API access without emitting denied resources', () => {
		assert.deepEqual(
			apiPermissions({
				items: 'read_write',
				categories: 'read',
				discounts: 'none',
				customers: 'none',
				restaurant: 'read',
				branches: 'none',
			}),
			{
				items: ['read', 'write'],
				categories: ['read'],
				restaurant: ['read'],
			},
		);
	});

	it('normalizes discount values and rejects invalid percentages', () => {
		assert.equal(storedDiscountValue('fixed', 12.34), 1234);
		assert.equal(storedDiscountValue('percentage', 15.4), 15);
		assert.throws(() => storedDiscountValue('percentage', 101));
	});
});
