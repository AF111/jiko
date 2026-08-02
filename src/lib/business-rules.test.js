import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	apiPermissions,
	configuredItemPrice,
	configuredItemPricing,
	customerIdentityKeys,
	customerOrderCancellationAvailability,
	datedOrderReference,
	datedTerminalOrderReference,
	expenseClassification,
	fromMinorUnits,
	includedTaxAmount,
	inventoryValues,
	isCustomerOrderComplete,
	isOrderFulfilled,
	isOrderLocked,
	itemRefundAllocation,
	loyaltyAward,
	nextCashierKitchenState,
	nextOrderWorkflowState,
	normalizeCustomerPhone,
	orderDateUtc,
	orderDisplayName,
	orderQueueReference,
	orderReference,
	partialRefundState,
	permissionsForRole,
	preferredPosPaymentKey,
	roleHasPermission,
	posOrderTotals,
	registerCashSummary,
	registerReconciliation,
	refundCreditCustomerId,
	resolvedBranchScopeIds,
	resolvedIsoDateRange,
	resolvedPaymentAllocations,
	resolvedStaffBranchIds,
	staffCanAccessBranch,
	storedDiscountValue,
	toMinorUnits,
	updateVariantSelection,
} from './business-rules.ts';
import {
	buildDailyReport,
	costOfGoodsSoldSummary,
	expenseTotals,
	financialSummary,
	orderFinancialSummary,
	reportItemKey,
	reportPercentage,
} from './reporting.ts';
import {
	createDisplayToken,
	decryptDisplayToken,
	displayTokenPrefix,
	encryptDisplayToken,
	hashDisplayToken,
} from './display-token.ts';
import { imagePublicBase } from './image-url.ts';
import { helpChannelHref, normalizeHelpChannelValue } from './help-channels.ts';
import {
	localizedText,
	localizedTextInput,
	localizedTextSchema,
} from './localized-text.ts';
import {
	defaultOpeningHours,
	openingHoursLabel,
	openingHoursSchema,
	openingStateAt,
	timeZoneSchema,
} from './opening-hours.ts';
import { toCursorPage } from './pagination.ts';
import { generatePosPin, isValidPosPin } from './pos-pin.ts';
import { waitlistEmailSchema, waitlistInitials } from './waitlist.ts';

describe('image URLs', () => {
	it('serves local R2 uploads through the local application', () => {
		assert.equal(
			imagePublicBase(
				'http://localhost:3000/api/upload',
				'https://cdn.jiko.so',
			),
			'http://localhost:3000/api/images',
		);
		assert.equal(
			imagePublicBase(
				'http://127.0.0.1:3000/api/upload',
				'https://cdn.jiko.so/',
			),
			'http://127.0.0.1:3000/api/images',
		);
	});

	it('uses the configured CDN outside local development', () => {
		assert.equal(
			imagePublicBase('https://app.jiko.so/api/upload', 'https://cdn.jiko.so/'),
			'https://cdn.jiko.so',
		);
	});
});

describe('restaurant help channels', () => {
	it('normalizes callable numbers and creates WhatsApp conversation links', () => {
		assert.equal(
			normalizeHelpChannelValue('+252 61 234 5678'),
			'+252612345678',
		);
		assert.equal(
			helpChannelHref({
				type: 'whatsapp',
				value: '+252 61 234 5678',
				message: 'Help with my order',
			}),
			'https://wa.me/252612345678?text=Help%20with%20my%20order',
		);
		assert.equal(
			helpChannelHref({ type: 'phone', value: '+252 61 234 5678' }),
			'tel:+252612345678',
		);
	});
});

describe('POS PIN', () => {
	it('generates exactly four numeric digits', () => {
		for (let index = 0; index < 100; index += 1)
			assert.match(generatePosPin(), /^\d{4}$/);
		assert.equal(isValidPosPin('0123'), true);
		assert.equal(isValidPosPin('123'), false);
	});

	it('supports configurable PINs from four to eight digits', () => {
		assert.match(generatePosPin(8), /^\d{8}$/);
		assert.equal(isValidPosPin('12345678'), true);
		assert.equal(isValidPosPin('123456789'), false);
		assert.throws(() => generatePosPin(3));
	});
});

describe('customer order cancellation rules', () => {
	it('allows an unpaid order before the kitchen starts cooking', () => {
		assert.deepEqual(
			customerOrderCancellationAvailability({
				orderStatus: 'open',
				paymentStatus: 'awaiting_payment',
				kitchenStatus: 'to_cook',
			}),
			{ allowed: true, reason: null },
		);
	});

	it('blocks cancellation once cooking starts or payment is settled', () => {
		assert.equal(
			customerOrderCancellationAvailability({
				orderStatus: 'open',
				paymentStatus: 'awaiting_payment',
				kitchenStatus: 'cooking',
			}).allowed,
			false,
		);
		assert.equal(
			customerOrderCancellationAvailability({
				orderStatus: 'open',
				paymentStatus: 'paid',
				kitchenStatus: null,
			}).allowed,
			false,
		);
	});
});

describe('display tokens', () => {
	it('creates high-entropy tokens and stores only stable hashes', async () => {
		const first = createDisplayToken();
		const second = createDisplayToken();
		assert.match(first, /^jiko_display_[a-f0-9]{64}$/);
		assert.notEqual(first, second);
		assert.equal((await hashDisplayToken(first)).length, 64);
		assert.equal(await hashDisplayToken(first), await hashDisplayToken(first));
		assert.notEqual(
			await hashDisplayToken(first),
			await hashDisplayToken(second),
		);
		assert.equal(displayTokenPrefix(first), first.slice(0, 21));
	});

	it('encrypts bearer tokens for authorized admin retrieval', async () => {
		const token = createDisplayToken();
		const secret = 'a-secure-test-secret-at-least-16-characters';
		const ciphertext = await encryptDisplayToken(token, secret);
		assert.match(ciphertext, /^v1\.[a-f0-9]{24}\.[a-f0-9]+$/);
		assert.equal(await decryptDisplayToken(ciphertext, secret), token);
		await assert.rejects(() =>
			decryptDisplayToken(ciphertext, 'a-different-secure-test-secret'),
		);
	});
});

describe('money rules', () => {
	it('rounds user-facing amounts to minor units', () => {
		assert.equal(toMinorUnits(10.129), 1013);
		assert.equal(fromMinorUnits(1013), 10.13);
	});

	it('rejects negative or invalid amounts', () => {
		assert.throws(() => toMinorUnits(-1));
		assert.throws(() => toMinorUnits(Number.NaN));
	});

	it('extracts tax included in collected revenue', () => {
		assert.equal(includedTaxAmount(10500, 500), 500);
		assert.equal(includedTaxAmount(10000, 0), 0);
		assert.throws(() => includedTaxAmount(10000, 10_001), /Tax rate/);
	});

	it('validates and resolves split payments in minor units', () => {
		assert.deepEqual(
			resolvedPaymentAllocations(2500, [
				{ method: 'cash', amount: 10 },
				{ method: 'evc_plus', amount: 15 },
			]),
			[
				{ method: 'cash', paymentAccountId: null, amount: 1000 },
				{ method: 'evc_plus', paymentAccountId: null, amount: 1500 },
			],
		);
		assert.throws(() =>
			resolvedPaymentAllocations(2500, [
				{ method: 'cash', amount: 10 },
				{ method: 'evc_plus', amount: 10 },
			]),
		);
		assert.throws(() =>
			resolvedPaymentAllocations(2500, [
				{ method: 'cash', amount: 25 },
				{ method: 'cash', amount: 0 },
			]),
		);
	});
});

describe('customer phone identity', () => {
	it('normalizes common phone formatting into a stable key', () => {
		assert.equal(normalizeCustomerPhone('+252 61 234 5678'), '+252612345678');
		assert.equal(normalizeCustomerPhone('00252-61-234-5678'), '+252612345678');
		assert.equal(normalizeCustomerPhone('061 234 5678'), '0612345678');
		assert.throws(() => normalizeCustomerPhone('123'));
	});

	it('prefers phone and falls back to normalized email', () => {
		assert.deepEqual(
			customerIdentityKeys({
				phone: '+252 61 234 5678',
				email: ' Person@Example.COM ',
			}),
			{
				phone: '+252 61 234 5678',
				email: 'person@example.com',
				phoneKey: '+252612345678',
				emailKey: null,
			},
		);
		assert.deepEqual(
			customerIdentityKeys({ phone: '', email: ' Person@Example.COM ' }),
			{
				phone: '',
				email: 'person@example.com',
				phoneKey: null,
				emailKey: 'person@example.com',
			},
		);
		assert.throws(() => customerIdentityKeys({ phone: ' ', email: ' ' }));
	});
});

describe('POS payment preference', () => {
	const methods = [
		{ key: 'cash', method: 'cash', paymentAccountId: null },
		{ key: 'evc:a', method: 'evc_plus', paymentAccountId: 'a' },
		{ key: 'evc:b', method: 'evc_plus', paymentAccountId: 'b' },
	];

	it('restores the exact online account and maps pay-at-counter to cash', () => {
		assert.equal(preferredPosPaymentKey(methods, 'evc_plus', 'b'), 'evc:b');
		assert.equal(preferredPosPaymentKey(methods, 'pay_at_counter'), 'cash');
		assert.equal(preferredPosPaymentKey(methods, 'unknown'), null);
	});
});

describe('staff location access', () => {
	it('uses no explicit assignments when all locations are enabled', () => {
		assert.deepEqual(
			resolvedStaffBranchIds(true, ['branch-a'], ['branch-a', 'branch-b']),
			[],
		);
	});

	it('deduplicates restricted assignments and rejects invalid access', () => {
		assert.deepEqual(
			resolvedStaffBranchIds(
				false,
				['branch-a', 'branch-a'],
				['branch-a', 'branch-b'],
			),
			['branch-a'],
		);
		assert.throws(
			() => resolvedStaffBranchIds(false, [], ['branch-a']),
			/at least one location/,
		);
		assert.throws(
			() => resolvedStaffBranchIds(false, ['branch-c'], ['branch-a']),
			/unavailable/,
		);
	});

	it('allows only assigned branches unless all locations are enabled', () => {
		assert.equal(staffCanAccessBranch(true, [], 'branch-b'), true);
		assert.equal(staffCanAccessBranch(false, ['branch-a'], 'branch-a'), true);
		assert.equal(staffCanAccessBranch(false, ['branch-a'], 'branch-b'), false);
	});
});

describe('report location access', () => {
	it('keeps active and explicit reporting scopes inside accessible locations', () => {
		assert.deepEqual(
			resolvedBranchScopeIds('active', 'branch-a', ['branch-a', 'branch-b']),
			['branch-a'],
		);
		assert.deepEqual(
			resolvedBranchScopeIds('branch-b', 'branch-a', ['branch-a', 'branch-b']),
			['branch-b'],
		);
	});

	it('returns every accessible location for all without widening access', () => {
		const accessible = ['branch-a', 'branch-b'];
		const result = resolvedBranchScopeIds('all', 'branch-a', accessible);
		assert.deepEqual(result, accessible);
		assert.notEqual(result, accessible);
		assert.throws(
			() => resolvedBranchScopeIds('branch-outside', 'branch-a', accessible),
			/unavailable/,
		);
		assert.throws(
			() => resolvedBranchScopeIds('active', 'branch-outside', accessible),
			/Active location is unavailable/,
		);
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

describe('waitlist rules', () => {
	it('normalizes email addresses before storage', () => {
		assert.equal(
			waitlistEmailSchema.parse('  Owner@Restaurant.COM '),
			'owner@restaurant.com',
		);
	});

	it('rejects invalid email addresses', () => {
		assert.throws(() => waitlistEmailSchema.parse('not-an-email'));
	});

	it('creates privacy-safe initials from the email local part', () => {
		assert.equal(waitlistInitials('amina.hassan@example.com'), 'AH');
		assert.equal(waitlistInitials('restaurant@example.com'), 'RE');
	});
});

describe('cursor pagination rules', () => {
	it('returns a next cursor only when another page exists', () => {
		assert.deepEqual(
			toCursorPage(
				[{ id: '03' }, { id: '02' }, { id: '01' }],
				2,
				3,
				(row) => row.id,
			),
			{
				items: [{ id: '03' }, { id: '02' }],
				nextCursor: '02',
				total: 3,
			},
		);
	});

	it('does not return a cursor for the final page', () => {
		assert.deepEqual(
			toCursorPage([{ id: '01' }], 2, 3, (row) => row.id),
			{
				items: [{ id: '01' }],
				nextCursor: null,
				total: 3,
			},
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

	it('does not add another base price when an addon inherits pricing', () => {
		assert.equal(
			configuredItemPrice(1000, [{ salePrice: null, isAddonPrice: true }]),
			1000,
		);
	});

	it('resolves cost and sale independently across replacements and addons', () => {
		assert.deepEqual(
			configuredItemPricing(500, 1000, [
				{
					costPrice: 650,
					salePrice: 1200,
					isAddonPrice: false,
				},
				{
					costPrice: 75,
					salePrice: 250,
					isAddonPrice: true,
				},
				{
					costPrice: null,
					salePrice: null,
					isAddonPrice: true,
				},
			]),
			{ costPrice: 725, salePrice: 1450 },
		);
	});

	it('keeps item pricing when selected options have no explicit pricing', () => {
		assert.deepEqual(
			configuredItemPricing(500, 1000, [
				{
					costPrice: null,
					salePrice: null,
					isAddonPrice: false,
				},
			]),
			{ costPrice: 500, salePrice: 1000 },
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
		assert.deepEqual(permissionsForRole('cashier'), ['pos']);
		assert.ok(permissionsForRole('sales_manager').includes('overview'));
		assert.ok(permissionsForRole('super_admin').includes('staff'));
		assert.equal(roleHasPermission('sales_manager', 'reports'), true);
		assert.equal(roleHasPermission('cashier', 'reports'), false);
		assert.equal(roleHasPermission(null, 'reports'), false);
	});

	it('resolves inclusive reporting periods and equal previous periods', () => {
		assert.deepEqual(resolvedIsoDateRange('2026-07-19', '2026-07-25'), {
			from: '2026-07-19',
			to: '2026-07-25',
			dates: [
				'2026-07-19',
				'2026-07-20',
				'2026-07-21',
				'2026-07-22',
				'2026-07-23',
				'2026-07-24',
				'2026-07-25',
			],
			dayCount: 7,
			previousFrom: '2026-07-12',
			previousTo: '2026-07-18',
		});
		assert.throws(
			() => resolvedIsoDateRange('2026-07-25', '2026-07-19'),
			/Start date/,
		);
		assert.throws(
			() => resolvedIsoDateRange('2026-02-30', '2026-03-01'),
			/valid dates/,
		);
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

describe('POS order rules', () => {
	it('only presents a customer order as complete after service, kitchen completion, and payment', () => {
		assert.equal(
			isCustomerOrderComplete({
				orderStatus: 'served',
				paymentStatus: 'paid',
				kitchenStatus: 'done',
			}),
			true,
		);
		assert.equal(
			isCustomerOrderComplete({
				orderStatus: 'completed',
				paymentStatus: 'paid',
				kitchenStatus: 'done',
			}),
			false,
		);
		assert.equal(
			isCustomerOrderComplete({
				orderStatus: 'served',
				paymentStatus: 'unpaid',
				kitchenStatus: 'done',
			}),
			false,
		);
		assert.equal(
			isCustomerOrderComplete({
				orderStatus: 'served',
				paymentStatus: 'paid',
				kitchenStatus: 'cooking',
			}),
			false,
		);
	});

	it('fulfills settled orders after kitchen completion', () => {
		assert.equal(isOrderFulfilled('paid', 'done'), true);
		assert.equal(isOrderFulfilled('partially_refunded', 'done'), true);
		assert.equal(isOrderFulfilled('refunded', 'done'), true);
		assert.equal(isOrderFulfilled('paid', 'cooking'), false);
		assert.equal(isOrderFulfilled('unpaid', 'done'), false);
	});

	it('locks operational changes after service, cancellation, or full refund', () => {
		assert.equal(isOrderLocked('served', 'paid'), true);
		assert.equal(isOrderLocked('cancelled', 'unpaid'), true);
		assert.equal(isOrderLocked('open', 'refunded'), true);
		assert.equal(isOrderLocked('completed', 'paid'), false);
		assert.equal(isOrderLocked('completed', 'partially_refunded'), false);
	});

	it('moves admin order actions through the constrained service workflow', () => {
		assert.deepEqual(
			nextOrderWorkflowState({
				action: 'send_to_kitchen',
				orderStatus: 'held',
				paymentStatus: 'unpaid',
				kitchenStatus: null,
			}),
			{ status: 'open', kitchenStatus: 'to_cook' },
		);
		assert.deepEqual(
			nextOrderWorkflowState({
				action: 'return_to_queue',
				orderStatus: 'open',
				paymentStatus: 'paid',
				kitchenStatus: 'cooking',
			}),
			{ status: 'open', kitchenStatus: 'to_cook' },
		);
		assert.deepEqual(
			nextOrderWorkflowState({
				action: 'finish_cooking',
				orderStatus: 'open',
				paymentStatus: 'paid',
				kitchenStatus: 'cooking',
			}),
			{ status: 'completed', kitchenStatus: 'done' },
		);
		assert.deepEqual(
			nextOrderWorkflowState({
				action: 'recall_to_cooking',
				orderStatus: 'completed',
				paymentStatus: 'paid',
				kitchenStatus: 'done',
			}),
			{ status: 'open', kitchenStatus: 'cooking' },
		);
		assert.deepEqual(
			nextOrderWorkflowState({
				action: 'mark_served',
				orderStatus: 'completed',
				paymentStatus: 'paid',
				kitchenStatus: 'done',
			}),
			{ status: 'served', kitchenStatus: 'done' },
		);
		assert.throws(
			() =>
				nextOrderWorkflowState({
					action: 'mark_served',
					orderStatus: 'completed',
					paymentStatus: 'refunded',
					kitchenStatus: 'done',
				}),
			/Fully refunded orders cannot be changed/,
		);
		assert.throws(() =>
			nextOrderWorkflowState({
				action: 'mark_served',
				orderStatus: 'open',
				paymentStatus: 'unpaid',
				kitchenStatus: 'done',
			}),
		);
		assert.throws(
			() =>
				nextOrderWorkflowState({
					action: 'recall_to_cooking',
					orderStatus: 'served',
					paymentStatus: 'paid',
					kitchenStatus: 'done',
				}),
			/Served orders are final/,
		);
	});

	it('runs the complete bidirectional kitchen flow until service locks it', () => {
		let state = { status: 'open', kitchenStatus: 'to_cook' };
		const move = (action) => {
			state = nextOrderWorkflowState({
				action,
				orderStatus: state.status,
				paymentStatus: 'paid',
				kitchenStatus: state.kitchenStatus,
			});
			return state;
		};

		assert.deepEqual(move('start_cooking'), {
			status: 'open',
			kitchenStatus: 'cooking',
		});
		assert.deepEqual(move('return_to_queue'), {
			status: 'open',
			kitchenStatus: 'to_cook',
		});
		assert.deepEqual(move('start_cooking'), {
			status: 'open',
			kitchenStatus: 'cooking',
		});
		assert.deepEqual(move('finish_cooking'), {
			status: 'completed',
			kitchenStatus: 'done',
		});
		assert.deepEqual(move('recall_to_cooking'), {
			status: 'open',
			kitchenStatus: 'cooking',
		});
		assert.deepEqual(move('finish_cooking'), {
			status: 'completed',
			kitchenStatus: 'done',
		});
		assert.deepEqual(move('mark_served'), {
			status: 'served',
			kitchenStatus: 'done',
		});
		assert.throws(() => move('recall_to_cooking'), /Served orders are final/);
	});

	it('moves kitchen orders forward and backward between adjacent stages', () => {
		assert.deepEqual(
			nextCashierKitchenState({
				orderStatus: 'open',
				paymentStatus: 'paid',
				kitchenStatus: 'to_cook',
				nextKitchenStatus: 'cooking',
			}),
			{ status: 'open', kitchenStatus: 'cooking' },
		);
		assert.deepEqual(
			nextCashierKitchenState({
				orderStatus: 'open',
				paymentStatus: 'paid',
				kitchenStatus: 'cooking',
				nextKitchenStatus: 'to_cook',
			}),
			{ status: 'open', kitchenStatus: 'to_cook' },
		);
		assert.deepEqual(
			nextCashierKitchenState({
				orderStatus: 'open',
				paymentStatus: 'paid',
				kitchenStatus: 'cooking',
				nextKitchenStatus: 'done',
			}),
			{ status: 'completed', kitchenStatus: 'done' },
		);
		assert.deepEqual(
			nextCashierKitchenState({
				orderStatus: 'completed',
				paymentStatus: 'paid',
				kitchenStatus: 'done',
				nextKitchenStatus: 'cooking',
			}),
			{ status: 'open', kitchenStatus: 'cooking' },
		);
		assert.throws(
			() =>
				nextCashierKitchenState({
					orderStatus: 'served',
					paymentStatus: 'paid',
					kitchenStatus: 'done',
					nextKitchenStatus: 'cooking',
				}),
			/Served orders are final/,
		);
		assert.throws(
			() =>
				nextCashierKitchenState({
					orderStatus: 'completed',
					paymentStatus: 'refunded',
					kitchenStatus: 'done',
					nextKitchenStatus: 'cooking',
				}),
			/Fully refunded orders cannot be changed/,
		);
		assert.throws(() =>
			nextCashierKitchenState({
				orderStatus: 'open',
				paymentStatus: 'paid',
				kitchenStatus: 'done',
				nextKitchenStatus: 'to_cook',
			}),
		);
	});

	it('calculates subtotal, fixed and percentage discounts without negatives', () => {
		assert.deepEqual(
			posOrderTotals(
				[
					{ unitPrice: 1200, quantity: 2 },
					{ unitPrice: 600, quantity: 1 },
				],
				{ type: 'fixed', value: 500 },
			),
			{ subtotal: 3000, discountAmount: 500, total: 2500 },
		);
		assert.deepEqual(
			posOrderTotals([{ unitPrice: 1000, quantity: 1 }], {
				type: 'percentage',
				value: 25,
			}),
			{ subtotal: 1000, discountAmount: 250, total: 750 },
		);
	});

	it('tracks register cash and variance using cash payments only', () => {
		assert.deepEqual(registerCashSummary(10000, 4000, 13750), {
			expectedCash: 14000,
			variance: -250,
		});
	});

	it('reconciles incoming, outgoing, and counted balances by method', () => {
		assert.deepEqual(
			registerReconciliation(
				10000,
				[
					{ method: 'cash', kind: 'payment', amount: 5000 },
					{ method: 'cash', kind: 'refund', amount: 1000 },
					{ method: 'evc_plus', kind: 'payment', amount: 8000 },
					{ method: 'edahab', kind: 'payment', amount: 4000 },
				],
				{ cash: 13900, evc_plus: 8000, edahab: 3900 },
			),
			{
				openingFloat: 10000,
				methods: [
					{
						method: 'cash',
						reconciliationKey: 'cash',
						label: 'Cash',
						paymentConfigurationId: null,
						paymentAccountId: null,
						paymentAccountSnapshot: null,
						incoming: 5000,
						outgoing: 1000,
						expected: 14000,
						actual: 13900,
						variance: -100,
					},
					{
						method: 'evc_plus',
						reconciliationKey: 'evc_plus',
						label: 'evc_plus',
						paymentConfigurationId: null,
						paymentAccountId: null,
						paymentAccountSnapshot: null,
						incoming: 8000,
						outgoing: 0,
						expected: 8000,
						actual: 8000,
						variance: 0,
					},
					{
						method: 'edahab',
						reconciliationKey: 'edahab',
						label: 'edahab',
						paymentConfigurationId: null,
						paymentAccountId: null,
						paymentAccountSnapshot: null,
						incoming: 4000,
						outgoing: 0,
						expected: 4000,
						actual: 3900,
						variance: -100,
					},
				],
				expectedTotal: 26000,
				actualTotal: 25800,
				totalVariance: -200,
			},
		);
	});

	it('keeps aliases separate from daily order numbers', () => {
		assert.equal(orderDisplayName(23), '#023');
		assert.equal(orderDisplayName(23, 'Window seat'), 'Window seat');
	});

	it('uses a unique short staff reference separately from the daily number', () => {
		assert.equal(orderReference('O-A1B2C3D4', 'ignored'), 'O-A1B2C3D4');
		assert.equal(
			orderReference(null, '01ABCDEFGHJKMNPQRSTVWXYZ12'),
			'O-TVWXYZ12',
		);
	});

	it('focuses terminal references on the terminal and daily sequence', () => {
		assert.equal(orderQueueReference('260802-T02-005', 'ignored'), 'T02-005');
		assert.equal(
			orderQueueReference('260802-FRONT-DESK-125', 'ignored'),
			'FRONT-DESK-125',
		);
		assert.equal(orderQueueReference('260802-0042', 'ignored'), '0042');
	});

	it('creates compact year-month-day queue references', () => {
		assert.equal(datedOrderReference('2026-07-25', 42), '260725-0042');
		assert.equal(
			datedTerminalOrderReference('2026-07-25', 't01', 42),
			'260725-T01-042',
		);
	});

	it('tracks partial refunds without turning them into cancellations', () => {
		assert.deepEqual(partialRefundState(3000, 0, 1000), {
			refundedAmount: 1000,
			remaining: 2000,
			paymentStatus: 'partially_refunded',
		});
		assert.equal(
			partialRefundState(3000, 1000, 2000).paymentStatus,
			'refunded',
		);
		assert.throws(() => partialRefundState(3000, 1000, 2001));
	});

	it('allocates item refunds against discounted order values', () => {
		const first = itemRefundAllocation(1800, [
			{
				id: 'line-a',
				quantity: 2,
				lineTotal: 2000,
				refundedQuantity: 0,
				refundedAmount: 0,
				requestedQuantity: 1,
			},
			{
				id: 'line-b',
				quantity: 1,
				lineTotal: 1000,
				refundedQuantity: 0,
				refundedAmount: 0,
				requestedQuantity: 0,
			},
		]);
		assert.equal(first.amount, 600);
		assert.deepEqual(first.items[0], {
			lineId: 'line-a',
			quantity: 1,
			amount: 600,
			refundableQuantity: 2,
			refundableAmount: 1200,
		});
		const remainder = itemRefundAllocation(1800, [
			{
				id: 'line-a',
				quantity: 2,
				lineTotal: 2000,
				refundedQuantity: 1,
				refundedAmount: 600,
				requestedQuantity: 1,
			},
			{
				id: 'line-b',
				quantity: 1,
				lineTotal: 1000,
				refundedQuantity: 0,
				refundedAmount: 0,
				requestedQuantity: 1,
			},
		]);
		assert.equal(remainder.amount, 1200);
		assert.throws(() =>
			itemRefundAllocation(1800, [
				{
					id: 'line-a',
					quantity: 1,
					lineTotal: 1800,
					refundedQuantity: 1,
					refundedAmount: 1800,
					requestedQuantity: 1,
				},
			]),
		);
	});

	it('keeps selected zero-value lines as record-only item returns', () => {
		const allocation = itemRefundAllocation(1500, [
			{
				id: 'line-main',
				quantity: 1,
				lineTotal: 1500,
				refundedQuantity: 0,
				refundedAmount: 0,
				requestedQuantity: 0,
			},
			{
				id: 'line-option',
				quantity: 1,
				lineTotal: 0,
				refundedQuantity: 0,
				refundedAmount: 0,
				requestedQuantity: 1,
			},
		]);
		assert.equal(allocation.amount, 0);
		assert.deepEqual(allocation.items, [
			{
				lineId: 'line-option',
				quantity: 1,
				amount: 0,
				refundableQuantity: 1,
				refundableAmount: 0,
			},
		]);
		assert.equal(
			allocation.lines.find((line) => line.lineId === 'line-option')
				?.refundableAmount,
			0,
		);
	});

	it('tolerates legacy line refund counters above the ordered quantity', () => {
		const allocation = itemRefundAllocation(1000, [
			{
				id: 'legacy-line',
				quantity: 1,
				lineTotal: 1000,
				refundedQuantity: 2,
				refundedAmount: 1000,
				requestedQuantity: 0,
			},
		]);
		assert.equal(allocation.amount, 0);
		assert.equal(allocation.lines[0]?.refundableQuantity, 0);
		assert.equal(allocation.lines[0]?.refundableAmount, 0);
	});

	it('accounts for legacy amount refunds in remaining item values', () => {
		const allocation = itemRefundAllocation(
			2000,
			[
				{
					id: 'line-a',
					quantity: 1,
					lineTotal: 1000,
					refundedQuantity: 0,
					refundedAmount: 0,
					requestedQuantity: 1,
				},
				{
					id: 'line-b',
					quantity: 1,
					lineTotal: 1000,
					refundedQuantity: 0,
					refundedAmount: 0,
					requestedQuantity: 0,
				},
			],
			500,
		);
		assert.equal(allocation.amount, 750);
		assert.equal(
			allocation.lines.reduce(
				(total, line) => total + line.refundableAmount,
				0,
			),
			1500,
		);
	});

	it('resolves a safe customer recipient for refund credit', () => {
		assert.equal(refundCreditCustomerId(null, 'customer-new'), 'customer-new');
		assert.equal(
			refundCreditCustomerId('customer-order', undefined),
			'customer-order',
		);
		assert.throws(() => refundCreditCustomerId(null));
		assert.throws(() =>
			refundCreditCustomerId('customer-order', 'customer-other'),
		);
	});

	it('converts loyalty thresholds into reusable customer credit bonuses', () => {
		assert.deepEqual(
			loyaltyAward({
				currentPoints: 90,
				pointsPerOrder: 15,
				redemptionEnabled: true,
				redemptionThreshold: 100,
				rewardCredit: 500,
			}),
			{
				earnedPoints: 15,
				redemptionsEarned: 1,
				pointsBalance: 5,
				rewardCreditAwarded: 500,
			},
		);
	});

	it('can accumulate points without automatically redeeming them', () => {
		assert.deepEqual(
			loyaltyAward({
				currentPoints: 90,
				pointsPerOrder: 15,
				redemptionEnabled: false,
				redemptionThreshold: 100,
				rewardCredit: 500,
			}),
			{
				earnedPoints: 15,
				redemptionsEarned: 0,
				pointsBalance: 105,
				rewardCreditAwarded: 0,
			},
		);
	});

	it('uses UTC for daily sequence dates', () => {
		assert.equal(
			orderDateUtc(new Date('2026-07-25T21:30:00.000Z')),
			'2026-07-25',
		);
	});
});

describe('financial reporting rules', () => {
	it('classifies cash outflows without double-counting inventory purchases', () => {
		assert.equal(expenseClassification('payroll'), 'operating');
		assert.equal(expenseClassification('ingredients'), 'inventory_purchase');
		assert.equal(expenseClassification('tax'), 'tax_payment');
		assert.equal(expenseClassification('equipment'), 'capital');

		assert.deepEqual(
			expenseTotals([
				{ category: 'payroll', amount: 100 },
				{ category: 'ingredients', amount: 300 },
				{ category: 'tax', amount: 50 },
				{ category: 'equipment', amount: 200 },
			]),
			{
				operating: 100,
				inventory_purchase: 300,
				tax_payment: 50,
				capital: 200,
				total: 650,
			},
		);
	});

	it('reverses COGS when refunded items are returned to inventory', () => {
		const summary = financialSummary({
			row: {
				orderCount: 1,
				grossSales: 1200,
				discounts: 0,
				refunds: 1200,
				netCollected: 0,
				netTax: 0,
				customersServed: 1,
				refundedOrders: 1,
			},
			costOfGoodsSold: 400,
			returnedCostOfGoodsSold: 400,
			expenses: expenseTotals([{ category: 'payroll', amount: 100 }]),
			cancelledOrders: 2,
		});

		assert.equal(summary.netRevenue, 0);
		assert.equal(summary.grossCostOfGoodsSold, 400);
		assert.equal(summary.returnedCostOfGoodsSold, 400);
		assert.equal(summary.costOfGoodsSold, 0);
		assert.equal(summary.grossProfit, 0);
		assert.equal(summary.operatingProfit, -100);
		assert.equal(summary.grossMarginPercentage, null);
		assert.equal(summary.operatingMarginPercentage, null);
		assert.equal(summary.refundRatePercentage, 100);
		assert.equal(summary.cancelledOrders, 2);
	});

	it('retains COGS for amount-only refunds with no returned items', () => {
		const summary = financialSummary({
			row: {
				orderCount: 1,
				grossSales: 1200,
				discounts: 0,
				refunds: 1200,
				netCollected: 0,
				netTax: 0,
				customersServed: 1,
				refundedOrders: 1,
			},
			costOfGoodsSold: 400,
			returnedCostOfGoodsSold: 0,
			expenses: expenseTotals([]),
		});

		assert.equal(summary.costOfGoodsSold, 400);
		assert.equal(summary.grossProfit, -400);
		assert.equal(summary.operatingProfit, -400);
	});

	it('calculates partial-refund revenue, tax, profit, and margins in minor units', () => {
		const summary = financialSummary({
			row: {
				orderCount: 1,
				grossSales: 1000,
				discounts: 100,
				refunds: 400,
				netCollected: 500,
				netTax: 30,
				customersServed: 1,
				refundedOrders: 1,
			},
			costOfGoodsSold: 400,
			returnedCostOfGoodsSold: 100,
			expenses: expenseTotals([{ category: 'utilities', amount: 100 }]),
		});

		assert.equal(summary.netRevenue, 470);
		assert.equal(summary.salesAfterDiscounts, 900);
		assert.equal(summary.expectedNetCollected, 500);
		assert.equal(summary.salesReconciliationDifference, 0);
		assert.equal(summary.costOfGoodsSold, 300);
		assert.equal(summary.grossProfit, 170);
		assert.equal(summary.operatingProfit, 70);
		assert.equal(summary.averageOrderValue, 500);
		assert.equal(summary.grossMarginPercentage, 36.17);
		assert.equal(summary.operatingMarginPercentage, 14.89);
	});

	it('surfaces inconsistent stored sales instead of hiding the mismatch', () => {
		const summary = financialSummary({
			row: {
				orderCount: 1,
				grossSales: 1000,
				discounts: 100,
				refunds: 400,
				netCollected: 600,
				netTax: 30,
				customersServed: 0,
				refundedOrders: 1,
			},
			costOfGoodsSold: 0,
			expenses: expenseTotals([]),
		});

		assert.equal(summary.expectedNetCollected, 500);
		assert.equal(summary.salesReconciliationDifference, 100);
	});

	it('fills missing dates and nets item-return COGS per day', () => {
		const daily = buildDailyReport({
			dates: ['2026-07-26', '2026-07-27'],
			sales: [
				{
					date: '2026-07-27',
					orders: 1,
					grossSales: 1200,
					discounts: 0,
					refunds: 1200,
					netCollected: 0,
					netTax: 0,
				},
			],
			costs: [{ date: '2026-07-27', costOfGoodsSold: 400 }],
			returnedCosts: [{ date: '2026-07-27', costOfGoodsSold: 400 }],
			expenses: [
				{ date: '2026-07-26', category: 'ingredients', amount: 300 },
				{ date: '2026-07-27', category: 'payroll', amount: 100 },
			],
		});

		assert.deepEqual(daily[0], {
			date: '2026-07-26',
			orders: 0,
			grossSales: 0,
			discounts: 0,
			refunds: 0,
			netCollected: 0,
			netTax: 0,
			netRevenue: 0,
			grossCostOfGoodsSold: 0,
			returnedCostOfGoodsSold: 0,
			costOfGoodsSold: 0,
			grossProfit: 0,
			operatingExpenses: 0,
			operatingProfit: 0,
			cashOutflow: 300,
		});
		assert.equal(daily[1].grossCostOfGoodsSold, 400);
		assert.equal(daily[1].returnedCostOfGoodsSold, 400);
		assert.equal(daily[1].costOfGoodsSold, 0);
		assert.equal(daily[1].grossProfit, 0);
		assert.equal(daily[1].operatingProfit, -100);
	});

	it('does not allow COGS to become negative from corrupt legacy returns', () => {
		assert.deepEqual(costOfGoodsSoldSummary(400, 500), {
			gross: 400,
			returned: 500,
			net: 0,
		});
	});

	it('does not merge historical item-name groups that share an item id', () => {
		assert.notEqual(
			reportItemKey('item-a', { en: 'Old name' }),
			reportItemKey('item-a', { en: 'New name' }),
		);
		assert.notEqual(
			reportItemKey(null, { en: 'Deleted item A' }),
			reportItemKey(null, { en: 'Deleted item B' }),
		);
	});

	it('does not present margins when revenue is zero or negative', () => {
		assert.equal(reportPercentage(100, 0), null);
		assert.equal(reportPercentage(-100, -50), null);
		assert.equal(reportPercentage(50, 200), 25);
	});

	it('calculates order cost, profit, and margin after tax and item returns', () => {
		assert.deepEqual(
			orderFinancialSummary({
				total: 1000,
				taxAmount: 100,
				refundedAmount: 500,
				lines: [
					{
						quantity: 2,
						unitCost: 200,
						refundedQuantity: 1,
					},
				],
			}),
			{
				netRevenue: 450,
				grossCostOfGoodsSold: 400,
				returnedCostOfGoodsSold: 200,
				costOfGoodsSold: 200,
				grossProfit: 250,
				grossMarginPercentage: 55.56,
			},
		);
	});
});

describe('opening hours rules', () => {
	it('validates a complete weekly schedule', () => {
		assert.deepEqual(
			openingHoursSchema.parse(defaultOpeningHours),
			defaultOpeningHours,
		);
		assert.throws(() =>
			openingHoursSchema.parse({
				...defaultOpeningHours,
				mon: { closed: false, open: '8am', close: '22:00' },
			}),
		);
	});

	it('resolves normal and overnight opening periods in branch time', () => {
		assert.equal(
			openingStateAt(
				defaultOpeningHours,
				'Africa/Mogadishu',
				new Date('2026-07-27T09:00:00.000Z'),
			).isOpen,
			true,
		);
		const overnight = {
			...defaultOpeningHours,
			mon: { closed: false, open: '18:00', close: '02:00' },
		};
		assert.equal(
			openingStateAt(
				overnight,
				'Africa/Mogadishu',
				new Date('2026-07-27T21:30:00.000Z'),
			).isOpen,
			true,
		);
	});

	it('formats closed and open periods for display', () => {
		assert.equal(
			openingHoursLabel({ closed: false, open: '08:00', close: '22:00' }),
			'08:00–22:00',
		);
		assert.equal(
			openingHoursLabel(
				{ closed: false, open: '08:00', close: '22:00' },
				'12h',
				'en',
			),
			'8:00 AM–10:00 PM',
		);
		assert.equal(
			openingHoursLabel({ closed: true, open: '08:00', close: '22:00' }),
			'Closed',
		);
	});

	it('accepts only valid IANA time zones', () => {
		assert.equal(timeZoneSchema.parse('Europe/Stockholm'), 'Europe/Stockholm');
		assert.throws(() => timeZoneSchema.parse('Sweden/Definitely-Not-A-Zone'));
	});
});
