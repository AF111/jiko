import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { kitchenOrderAge } from './kitchen-time.ts';

describe('kitchen order age', () => {
	it('uses compact minute, hour, and day labels', () => {
		const now = Temporal.Instant.from('2026-08-01T12:00:00Z');
		assert.deepEqual(kitchenOrderAge(new Date('2026-08-01T11:59:00Z'), now), {
			label: '1m',
			totalMinutes: 1,
		});
		assert.deepEqual(kitchenOrderAge(new Date('2026-08-01T10:00:00Z'), now), {
			label: '2h',
			totalMinutes: 120,
		});
		assert.deepEqual(kitchenOrderAge(new Date('2026-07-30T09:00:00Z'), now), {
			label: '2d',
			totalMinutes: 3060,
		});
	});
});
