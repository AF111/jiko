import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isStockConstraintFailure } from './db-errors.ts';

describe('database error classification', () => {
	it('recognizes the guarded stock constraint without hiding other failures', () => {
		assert.equal(
			isStockConstraintFailure(
				new Error('NOT NULL constraint failed: item_branches.stock'),
			),
			true,
		);
		assert.equal(
			isStockConstraintFailure(
				new Error('NOT NULL constraint failed: items.stock'),
			),
			true,
		);
		assert.equal(
			isStockConstraintFailure(new Error('database is unavailable')),
			false,
		);
		assert.equal(isStockConstraintFailure('item_branches.stock'), false);
	});
});
