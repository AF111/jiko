import { env } from 'cloudflare:workers';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { countryFlagEmoji, normalizeCountryCode } from '#/lib/country';
import { verifyTurnstile } from '#/lib/turnstile.server';

const CONTACT_ADDRESS = 'contact@jiko.so';
const CONTACT_FROM = 'no-reply@email.jiko.so';

const contactInput = z.object({
	name: z
		.string()
		.trim()
		.min(2)
		.max(100)
		.regex(/^[^\r\n]+$/),
	email: z.email().trim().max(254),
	subject: z
		.string()
		.trim()
		.min(3)
		.max(120)
		.regex(/^[^\r\n]+$/),
	message: z.string().trim().min(10).max(5_000),
	turnstileToken: z.string().trim().min(1).max(2_048),
	website: z.string().trim().max(200).default(''),
});

type CloudflareRequest = Request & {
	cf?: {
		country?: unknown;
	};
};

function escapeHtml(value: string) {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#039;');
}

export const submitContactForm = createServerFn({ method: 'POST' })
	.validator(contactInput)
	.handler(async ({ data }) => {
		const request = getRequest() as CloudflareRequest;
		const requestUrl = new URL(request.url);
		await verifyTurnstile({
			token: data.turnstileToken,
			expectedAction: 'contact',
			expectedHostname: requestUrl.hostname,
		});

		// Silently accept honeypot submissions without creating email traffic.
		if (data.website) return { success: true };

		const countryCode = normalizeCountryCode(
			request.cf?.country ?? request.headers.get('cf-ipcountry'),
		);
		const country = `${countryFlagEmoji(countryCode)} ${countryCode}`;
		const timestamp = new Date().toISOString();
		const emailSubject = `[Jiko contact] ${data.subject}`;
		const text = [
			'New Jiko contact form submission',
			'',
			`Name: ${data.name}`,
			`Email: ${data.email}`,
			`Subject: ${data.subject}`,
			`Country: ${country}`,
			`Timestamp: ${timestamp}`,
			'',
			data.message,
		].join('\n');
		const html = `
			<div style="font-family:system-ui,sans-serif;line-height:1.6;color:#121214">
				<h1 style="font-size:20px">New Jiko contact form submission</h1>
				<table style="border-collapse:collapse">
					<tr><td style="padding:4px 16px 4px 0;font-weight:700">Name</td><td>${escapeHtml(data.name)}</td></tr>
					<tr><td style="padding:4px 16px 4px 0;font-weight:700">Email</td><td>${escapeHtml(data.email)}</td></tr>
					<tr><td style="padding:4px 16px 4px 0;font-weight:700">Subject</td><td>${escapeHtml(data.subject)}</td></tr>
					<tr><td style="padding:4px 16px 4px 0;font-weight:700">Country</td><td>${escapeHtml(country)}</td></tr>
					<tr><td style="padding:4px 16px 4px 0;font-weight:700">Timestamp</td><td>${escapeHtml(timestamp)}</td></tr>
				</table>
				<div style="margin-top:24px;padding:16px;background:#f7f7f8;border-radius:6px;white-space:pre-wrap">${escapeHtml(data.message)}</div>
			</div>
		`;

		try {
			await env.EMAIL.send({
				from: { name: 'Jiko', email: CONTACT_FROM },
				to: CONTACT_ADDRESS,
				replyTo: { name: data.name, email: data.email },
				subject: emailSubject,
				text,
				html,
			});
		} catch (cause) {
			const error = cause as { code?: unknown };
			console.error('[Jiko] Contact email delivery failed', {
				code: typeof error.code === 'string' ? error.code : 'unknown',
			});
			throw new Error('Unable to send your message. Please try again.');
		}

		return { success: true };
	});
