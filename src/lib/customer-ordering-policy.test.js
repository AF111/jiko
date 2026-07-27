import assert from 'node:assert/strict';
import test from 'node:test';
import {
	CUSTOMER_SESSION_ABSOLUTE_MS,
	CUSTOMER_SESSION_IDLE_MS,
	customerSessionDecision,
	newCustomerSessionWindow,
	nextOpeningAt,
	normalizeCustomerIdentityPhone,
	validatePrebookingTime,
} from './customer-ordering-policy.ts';
import { defaultOpeningHours } from './opening-hours.ts';

test('normalizes Somali local and international phone forms to one identity', () => {
	assert.equal(normalizeCustomerIdentityPhone('061 555-1234'), '+252615551234');
	assert.equal(
		normalizeCustomerIdentityPhone('00252 61 555 1234'),
		'+252615551234',
	);
	assert.equal(
		normalizeCustomerIdentityPhone('+252 (61) 555 1234'),
		'+252615551234',
	);
});

test('rejects malformed customer identity phone values', () => {
	assert.throws(() => normalizeCustomerIdentityPhone('call-me'));
	assert.throws(() => normalizeCustomerIdentityPhone('123'));
	assert.throws(() => normalizeCustomerIdentityPhone('+252+615551234'));
});

test('customer session slides for seven days but never beyond ninety days', () => {
	const createdAt = new Date('2026-01-01T00:00:00.000Z');
	const session = newCustomerSessionWindow(createdAt);
	assert.equal(
		session.idleExpiresAt.getTime() - createdAt.getTime(),
		CUSTOMER_SESSION_IDLE_MS,
	);
	assert.equal(
		session.absoluteExpiresAt.getTime() - createdAt.getTime(),
		CUSTOMER_SESSION_ABSOLUTE_MS,
	);

	const usedNearAbsoluteExpiry = new Date('2026-03-31T12:00:00.000Z');
	const decision = customerSessionDecision(
		{
			...session,
			lastSeenAt: new Date('2026-03-31T00:00:00.000Z'),
			idleExpiresAt: session.absoluteExpiresAt,
		},
		usedNearAbsoluteExpiry,
	);
	assert.equal(decision.valid, true);
	if (!decision.valid) return;
	assert.equal(decision.shouldRefresh, true);
	assert.equal(
		decision.nextIdleExpiresAt.getTime(),
		session.absoluteExpiresAt.getTime(),
	);
});

test('customer session rejects idle expiry, absolute expiry, and revocation', () => {
	const createdAt = new Date('2026-01-01T00:00:00.000Z');
	const session = newCustomerSessionWindow(createdAt);
	assert.deepEqual(
		customerSessionDecision(
			session,
			new Date(session.idleExpiresAt.getTime() + 1),
		),
		{
			valid: false,
			reason: 'idle_expired',
			shouldRefresh: false,
			cookieMaxAgeSeconds: 0,
		},
	);
	assert.equal(
		customerSessionDecision(
			{
				...session,
				idleExpiresAt: session.absoluteExpiresAt,
			},
			session.absoluteExpiresAt,
		).reason,
		'absolute_expired',
	);
	assert.equal(
		customerSessionDecision({ ...session, revokedAt: createdAt }, createdAt)
			.reason,
		'revoked',
	);
});

test('finds the next branch opening in the branch time zone', () => {
	const next = nextOpeningAt(
		defaultOpeningHours,
		'Africa/Mogadishu',
		new Date('2026-07-27T20:30:00.000Z'),
	);
	assert.equal(next?.toISOString(), '2026-07-28T05:00:00.000Z');
});

test('prebooking must be future, within horizon, and during opening hours', () => {
	const now = new Date('2026-07-27T20:30:00.000Z');
	assert.equal(
		validatePrebookingTime({
			hours: defaultOpeningHours,
			timeZone: 'Africa/Mogadishu',
			now,
			requestedFor: new Date('2026-07-28T05:15:00.000Z'),
		}).toISOString(),
		'2026-07-28T05:15:00.000Z',
	);
	assert.throws(() =>
		validatePrebookingTime({
			hours: defaultOpeningHours,
			timeZone: 'Africa/Mogadishu',
			now,
			requestedFor: new Date('2026-07-28T03:00:00.000Z'),
		}),
	);
});
