import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
	decryptTerminalActivationCode,
	encryptTerminalActivationCode,
} from './terminal-activation-code.ts';
import {
	nextTerminalCode,
	parseTerminalDeviceInfo,
} from './terminal-device-info.ts';

describe('POS terminal code allocation', () => {
	it('starts at T1 and advances without zero padding or reusing numbers', () => {
		assert.equal(nextTerminalCode([]), 'T1');
		assert.equal(nextTerminalCode(['T01', 'T2', 'legacy']), 'T3');
		assert.equal(nextTerminalCode(['T09', 'T100']), 'T101');
	});
});

describe('POS device details', () => {
	it('records platform, browser, device type, version, and client metadata', () => {
		const info = parseTerminalDeviceInfo(
			'Mozilla/5.0 (Linux; Android 14; SM-X710 Build/UP1A) AppleWebKit/537.36 Chrome/126.0.6478.50 Safari/537.36',
			{ timezone: 'Europe/Stockholm', screenWidth: 1600, screenHeight: 2560 },
		);
		assert.equal(info.deviceType, 'tablet');
		assert.equal(info.platform, 'Android');
		assert.equal(info.platformVersion, '14');
		assert.equal(info.browser, 'Chrome');
		assert.equal(info.browserVersion, '126.0.6478.50');
		assert.equal(info.model, 'SM-X710');
		assert.equal(info.clientMetadata.timezone, 'Europe/Stockholm');
	});
});

describe('POS activation-code storage', () => {
	it('encrypts the revealable code instead of storing plaintext', async () => {
		const secret = 'a-terminal-test-secret-with-enough-entropy';
		const ciphertext = await encryptTerminalActivationCode('58392471', secret);
		assert.equal(ciphertext.includes('58392471'), false);
		assert.equal(
			await decryptTerminalActivationCode(ciphertext, secret),
			'58392471',
		);
	});
});
