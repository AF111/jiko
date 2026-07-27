import assert from 'node:assert/strict';
import test from 'node:test';
import {
	countryFlagEmoji,
	normalizeCountryCode,
	UNKNOWN_COUNTRY_CODE,
} from './country.ts';

test('normalizes valid ISO alpha-2 country codes', () => {
	assert.equal(normalizeCountryCode(' so '), 'SO');
	assert.equal(normalizeCountryCode('se'), 'SE');
	assert.equal(countryFlagEmoji('SO'), '🇸🇴');
});

test('rejects Cloudflare pseudo-regions and malformed country values', () => {
	for (const value of [undefined, null, '', 'XX', 'T1', 'EU', 'ZZ', 'SOM']) {
		assert.equal(normalizeCountryCode(value), UNKNOWN_COUNTRY_CODE);
		assert.equal(countryFlagEmoji(value), '🌐');
	}
});
