import { z } from 'zod';

export const openingHourDays = [
	'mon',
	'tue',
	'wed',
	'thu',
	'fri',
	'sat',
	'sun',
] as const;

export type OpeningHourDay = (typeof openingHourDays)[number];
export type OpeningHourPeriod = {
	closed: boolean;
	open: string;
	close: string;
};
export type OpeningHours = Record<OpeningHourDay, OpeningHourPeriod>;
export const timeFormats = ['12h', '24h'] as const;
export type TimeFormat = (typeof timeFormats)[number];
export const timeFormatSchema = z.enum(timeFormats);

export const timeZoneSchema = z
	.string()
	.trim()
	.min(1)
	.max(100)
	.refine((value) => {
		try {
			new Intl.DateTimeFormat('en-US', { timeZone: value }).format();
			return true;
		} catch {
			return false;
		}
	}, 'Choose a valid IANA time zone');

const timeSchema = z
	.string()
	.regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a valid 24-hour time');

export const openingHoursSchema = z.object(
	Object.fromEntries(
		openingHourDays.map((day) => [
			day,
			z.object({
				closed: z.boolean(),
				open: timeSchema,
				close: timeSchema,
			}),
		]),
	) as Record<
		OpeningHourDay,
		z.ZodObject<{
			closed: z.ZodBoolean;
			open: typeof timeSchema;
			close: typeof timeSchema;
		}>
	>,
);

export const defaultOpeningHours: OpeningHours = {
	mon: { closed: false, open: '08:00', close: '22:00' },
	tue: { closed: false, open: '08:00', close: '22:00' },
	wed: { closed: false, open: '08:00', close: '22:00' },
	thu: { closed: false, open: '08:00', close: '22:00' },
	fri: { closed: false, open: '08:00', close: '23:00' },
	sat: { closed: false, open: '08:00', close: '23:00' },
	sun: { closed: false, open: '08:00', close: '22:00' },
};

const weekdayMap: Record<string, OpeningHourDay> = {
	Mon: 'mon',
	Tue: 'tue',
	Wed: 'wed',
	Thu: 'thu',
	Fri: 'fri',
	Sat: 'sat',
	Sun: 'sun',
};

export function openingStateAt(
	hours: OpeningHours,
	timeZone: string,
	date = new Date(),
) {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		weekday: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).formatToParts(date);
	const day =
		weekdayMap[parts.find((part) => part.type === 'weekday')?.value ?? ''];
	const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
	const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
	const current = `${hour}:${minute}`;
	const period = day ? hours[day] : null;
	if (!day || !period)
		return { isOpen: false, day: day ?? 'mon', period: period ?? null };
	if (!period.closed) {
		const overnight = period.close <= period.open;
		const openToday = overnight
			? current >= period.open
			: current >= period.open && current < period.close;
		if (openToday) return { isOpen: true, day, period };
	}
	const dayIndex = openingHourDays.indexOf(day);
	const previousDay =
		openingHourDays[
			(dayIndex - 1 + openingHourDays.length) % openingHourDays.length
		];
	const previous = hours[previousDay];
	const openFromPrevious =
		!previous.closed &&
		previous.close <= previous.open &&
		current < previous.close;
	return {
		isOpen: openFromPrevious,
		day: openFromPrevious ? previousDay : day,
		period: openFromPrevious ? previous : period,
	};
}

export function formatOpeningTime(
	value: string,
	timeFormat: TimeFormat,
	locale = 'en',
) {
	const [hour = 0, minute = 0] = value.split(':').map(Number);
	return new Intl.DateTimeFormat(locale, {
		timeZone: 'UTC',
		hour: 'numeric',
		minute: '2-digit',
		hourCycle: timeFormat === '12h' ? 'h12' : 'h23',
	}).format(new Date(Date.UTC(2024, 0, 1, hour, minute)));
}

export function openingHoursLabel(
	period: OpeningHourPeriod,
	timeFormat: TimeFormat = '24h',
	locale = 'en',
) {
	return period.closed
		? 'Closed'
		: `${formatOpeningTime(period.open, timeFormat, locale)}–${formatOpeningTime(period.close, timeFormat, locale)}`;
}
