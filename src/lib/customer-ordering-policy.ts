import {
	openingHourDays,
	openingStateAt,
	type OpeningHours,
} from './opening-hours.ts';

export const CUSTOMER_SESSION_IDLE_MS = 7 * 24 * 60 * 60 * 1_000;
export const CUSTOMER_SESSION_ABSOLUTE_MS = 90 * 24 * 60 * 60 * 1_000;
export const CUSTOMER_SESSION_TOUCH_INTERVAL_MS = 12 * 60 * 60 * 1_000;

const E164_PATTERN = /^\+[1-9]\d{6,14}$/;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const zonedDateTimeFormatters = new Map<string, Intl.DateTimeFormat>();

function zonedDateTimeParts(date: Date, timeZone: string) {
	let formatter = zonedDateTimeFormatters.get(timeZone);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat('en-US', {
			timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23',
		});
		zonedDateTimeFormatters.set(timeZone, formatter);
	}
	const parts = Object.fromEntries(
		formatter
			.formatToParts(date)
			.filter((part) => part.type !== 'literal')
			.map((part) => [part.type, Number(part.value)]),
	);
	return {
		year: parts.year ?? 0,
		month: parts.month ?? 0,
		day: parts.day ?? 0,
		hour: parts.hour ?? 0,
		minute: parts.minute ?? 0,
	};
}

function zonedDateTimeToUtc(
	year: number,
	month: number,
	day: number,
	hour: number,
	minute: number,
	timeZone: string,
) {
	const target = Date.UTC(year, month - 1, day, hour, minute);
	let candidate = target;
	for (let attempt = 0; attempt < 4; attempt += 1) {
		const observed = zonedDateTimeParts(new Date(candidate), timeZone);
		const observedAsUtc = Date.UTC(
			observed.year,
			observed.month - 1,
			observed.day,
			observed.hour,
			observed.minute,
		);
		const difference = target - observedAsUtc;
		if (!difference) break;
		candidate += difference;
	}
	return new Date(candidate);
}

export function normalizeCustomerIdentityPhone(
	value: string,
	defaultCountryCallingCode = '252',
) {
	const callingCode = defaultCountryCallingCode.replace(/\D/g, '');
	if (!callingCode || callingCode.startsWith('0'))
		throw new Error('Use a valid default country calling code');

	const trimmed = value.trim();
	if (!trimmed || /[a-z]/i.test(trimmed))
		throw new Error('Enter a valid phone number');

	const compact = trimmed.replace(/[\s().-]/g, '');
	let digits: string;
	if (compact.startsWith('+')) {
		if (compact.indexOf('+', 1) !== -1)
			throw new Error('Enter a valid phone number');
		digits = compact.slice(1);
	} else if (compact.startsWith('00')) {
		digits = compact.slice(2);
	} else {
		const local = compact.replace(/^0+/, '');
		digits = local.startsWith(callingCode) ? local : `${callingCode}${local}`;
	}

	if (!/^\d+$/.test(digits)) throw new Error('Enter a valid phone number');
	const normalized = `+${digits}`;
	if (!E164_PATTERN.test(normalized))
		throw new Error('Enter a valid phone number');
	return normalized;
}

export type CustomerSessionWindow = {
	createdAt: Date;
	lastSeenAt: Date;
	idleExpiresAt: Date;
	absoluteExpiresAt: Date;
	revokedAt?: Date | null;
};

export type CustomerSessionDecision =
	| {
			valid: false;
			reason: 'revoked' | 'idle_expired' | 'absolute_expired';
			shouldRefresh: false;
			cookieMaxAgeSeconds: 0;
	  }
	| {
			valid: true;
			reason: null;
			shouldRefresh: boolean;
			nextLastSeenAt: Date;
			nextIdleExpiresAt: Date;
			cookieMaxAgeSeconds: number;
	  };

export function customerSessionDecision(
	session: CustomerSessionWindow,
	now = new Date(),
): CustomerSessionDecision {
	if (session.revokedAt)
		return {
			valid: false,
			reason: 'revoked',
			shouldRefresh: false,
			cookieMaxAgeSeconds: 0,
		};
	if (session.absoluteExpiresAt.getTime() <= now.getTime())
		return {
			valid: false,
			reason: 'absolute_expired',
			shouldRefresh: false,
			cookieMaxAgeSeconds: 0,
		};
	if (session.idleExpiresAt.getTime() <= now.getTime())
		return {
			valid: false,
			reason: 'idle_expired',
			shouldRefresh: false,
			cookieMaxAgeSeconds: 0,
		};

	const nextIdleExpiresAt = new Date(
		Math.min(
			now.getTime() + CUSTOMER_SESSION_IDLE_MS,
			session.absoluteExpiresAt.getTime(),
		),
	);
	return {
		valid: true,
		reason: null,
		shouldRefresh:
			now.getTime() - session.lastSeenAt.getTime() >=
			CUSTOMER_SESSION_TOUCH_INTERVAL_MS,
		nextLastSeenAt: now,
		nextIdleExpiresAt,
		cookieMaxAgeSeconds: Math.max(
			0,
			Math.floor((nextIdleExpiresAt.getTime() - now.getTime()) / 1_000),
		),
	};
}

export function newCustomerSessionWindow(now = new Date()) {
	const absoluteExpiresAt = new Date(
		now.getTime() + CUSTOMER_SESSION_ABSOLUTE_MS,
	);
	return {
		createdAt: now,
		lastSeenAt: now,
		idleExpiresAt: new Date(
			Math.min(
				now.getTime() + CUSTOMER_SESSION_IDLE_MS,
				absoluteExpiresAt.getTime(),
			),
		),
		absoluteExpiresAt,
	} satisfies CustomerSessionWindow;
}

export function nextOpeningAt(
	hours: OpeningHours,
	timeZone: string,
	now = new Date(),
	searchDays = 8,
) {
	if (openingStateAt(hours, timeZone, now).isOpen) return null;
	const localNow = zonedDateTimeParts(now, timeZone);
	const localDate = Date.UTC(localNow.year, localNow.month - 1, localNow.day);
	for (
		let offset = 0;
		offset <= Math.max(1, Math.trunc(searchDays));
		offset += 1
	) {
		const date = new Date(localDate + offset * DAY_MS);
		const day = openingHourDays[(date.getUTCDay() + 6) % 7];
		const period = day ? hours[day] : null;
		if (!period || period.closed) continue;
		const [hour, minute] = period.open.split(':').map(Number);
		if (!Number.isInteger(hour) || !Number.isInteger(minute)) continue;
		const candidate = zonedDateTimeToUtc(
			date.getUTCFullYear(),
			date.getUTCMonth() + 1,
			date.getUTCDate(),
			hour ?? 0,
			minute ?? 0,
			timeZone,
		);
		if (
			candidate.getTime() > now.getTime() &&
			openingStateAt(hours, timeZone, candidate).isOpen
		)
			return candidate;
	}
	return null;
}

export function validatePrebookingTime({
	hours,
	timeZone,
	now = new Date(),
	requestedFor,
	maximumAdvanceDays = 14,
}: {
	hours: OpeningHours;
	timeZone: string;
	now?: Date;
	requestedFor: Date;
	maximumAdvanceDays?: number;
}) {
	if (!Number.isFinite(requestedFor.getTime()))
		throw new Error('Choose a valid prebooking time');
	if (requestedFor.getTime() <= now.getTime())
		throw new Error('Prebooking time must be in the future');
	if (
		requestedFor.getTime() >
		now.getTime() + Math.max(1, Math.trunc(maximumAdvanceDays)) * DAY_MS
	)
		throw new Error(
			`Prebooking cannot be more than ${maximumAdvanceDays} days ahead`,
		);
	if (!openingStateAt(hours, timeZone, requestedFor).isOpen)
		throw new Error('Choose a time during opening hours');
	return requestedFor;
}
