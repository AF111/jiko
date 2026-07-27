import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { errorMessage } from './errors.ts';

describe('API error messages', () => {
	it('prefers the server response message over a generic transport error', () => {
		const cause = Object.assign(new Error('Internal server error'), {
			data: {
				message:
					'This order must be confirmed before it can be sent to the kitchen',
			},
		});

		assert.equal(
			errorMessage(cause, 'Unable to update order'),
			'This order must be confirmed before it can be sent to the kitchen',
		);
	});
});
