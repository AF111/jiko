import { env } from 'cloudflare:workers';
import { release } from '#/lib/release';
import {
	type TurnstileValidationResponse,
	validTurnstileResponse,
} from '#/lib/turnstile';

const TURNSTILE_SITEVERIFY_URL =
	'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const DEVELOPMENT_SITE_KEY = '1x00000000000000000000AA';
const DEVELOPMENT_SECRET_KEY = '1x0000000000000000000000000000000AA';

function configuredValue(value: unknown) {
	return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function turnstileSiteKey() {
	const configured = configuredValue(env.TURNSTILE_SITE_KEY);
	if (configured) return configured;
	if (release.buildEnvironment === 'development') return DEVELOPMENT_SITE_KEY;
	throw new Error('Turnstile site key is not configured');
}

export function turnstileSecretKey() {
	const configured = configuredValue(env.TURNSTILE_SECRET_KEY);
	if (configured) return configured;
	if (release.buildEnvironment === 'development') return DEVELOPMENT_SECRET_KEY;
	throw new Error('Turnstile secret key is not configured');
}

export async function verifyTurnstile({
	token,
	expectedAction,
	expectedHostname,
}: {
	token: string;
	expectedAction: string;
	expectedHostname: string;
}) {
	const body = new FormData();
	body.set('secret', turnstileSecretKey());
	body.set('response', token);
	body.set('idempotency_key', crypto.randomUUID());

	let result: TurnstileValidationResponse;
	try {
		const response = await fetch(TURNSTILE_SITEVERIFY_URL, {
			method: 'POST',
			body,
			signal: AbortSignal.timeout(8_000),
		});
		if (!response.ok) throw new Error(`Siteverify returned ${response.status}`);
		result = (await response.json()) as TurnstileValidationResponse;
	} catch (cause) {
		console.error('[Jiko] Turnstile validation request failed', {
			error: cause instanceof Error ? cause.name : 'unknown',
		});
		throw new Error('Human verification is temporarily unavailable');
	}

	const valid = validTurnstileResponse({
		result,
		expectedAction,
		expectedHostname,
	});
	if (!valid) {
		console.warn('[Jiko] Turnstile verification rejected', {
			actionMatches: result.action === expectedAction,
			hostnameMatches: result.hostname === expectedHostname,
			errorCodes: result['error-codes'] ?? [],
		});
		throw new Error('Human verification failed. Please try again.');
	}
}
