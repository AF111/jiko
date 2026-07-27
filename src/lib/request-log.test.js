import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	isAllowedRpcMethod,
	isRpcRequestPath,
	safeRequestLogPath,
} from './request-log.ts';

describe('request log paths', () => {
	it('redacts bearer display tokens from edge logs', () => {
		assert.equal(
			safeRequestLogPath('/display/jiko_display_very-secret-token'),
			'/display/[redacted]',
		);
		assert.equal(safeRequestLogPath('/dashboard/orders'), '/dashboard/orders');
	});

	it('allows RPC traffic over its configured safe methods', () => {
		assert.equal(isRpcRequestPath('/api/rpc/order/list'), true);
		assert.equal(isRpcRequestPath('/api/v1/orders'), false);
		assert.equal(isAllowedRpcMethod('/api/rpc/order/list', 'POST'), true);
		assert.equal(isAllowedRpcMethod('/api/rpc/order/list', 'GET'), true);
		assert.equal(isAllowedRpcMethod('/api/rpc/order/list', 'DELETE'), false);
		assert.equal(isAllowedRpcMethod('/api/v1/orders', 'GET'), true);
	});
});
