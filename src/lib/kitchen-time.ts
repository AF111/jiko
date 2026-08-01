export type KitchenOrderAge = {
	label: string;
	totalMinutes: number;
};

export function kitchenOrderAge(
	startedAt: Date,
	now: Temporal.Instant = Temporal.Now.instant(),
): KitchenOrderAge {
	const started = Temporal.Instant.fromEpochMilliseconds(startedAt.getTime());
	if (Temporal.Instant.compare(now, started) <= 0)
		return { label: '0m', totalMinutes: 0 };

	const elapsed = started.until(now, {
		largestUnit: 'hour',
		smallestUnit: 'minute',
		roundingMode: 'floor',
	});
	const totalMinutes = elapsed.hours * 60 + elapsed.minutes;
	if (totalMinutes >= 24 * 60)
		return {
			label: `${Math.floor(totalMinutes / (24 * 60))}d`,
			totalMinutes,
		};
	if (totalMinutes >= 60)
		return { label: `${Math.floor(totalMinutes / 60)}h`, totalMinutes };
	return { label: `${totalMinutes}m`, totalMinutes };
}
