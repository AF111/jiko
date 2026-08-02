import { env } from 'cloudflare:workers';
import { apiKey } from '@better-auth/api-key';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth';
import {
	APIError,
	createAuthMiddleware,
	getSessionFromCtx,
} from 'better-auth/api';
import { captcha, emailOTP } from 'better-auth/plugins';
import { tanstackStartCookies } from 'better-auth/tanstack-start';
import { and, eq, isNull } from 'drizzle-orm';
import { ulid } from 'ulidx';
import { db } from '#/db';
import { users } from '#/db/auth-schema';
import { restaurantMembers, restaurants } from '#/db/schema';
import { turnstileSecretKey } from '#/lib/turnstile.server';
import { m } from '#/paraglide/messages';

async function isCashierOnlyUser(email: string) {
	const user = await db.query.users.findFirst({
		where: eq(users.email, email.trim().toLowerCase()),
	});
	if (!user) return false;
	const ownedRestaurant = await db.query.restaurants.findFirst({
		where: and(
			eq(restaurants.ownerId, user.id),
			isNull(restaurants.parentRestaurantId),
		),
	});
	if (ownedRestaurant) return false;
	const memberships = await db.query.restaurantMembers.findMany({
		where: eq(restaurantMembers.userId, user.id),
	});
	return (
		memberships.length > 0 &&
		memberships.every((membership) => membership.role === 'cashier')
	);
}

export const auth = betterAuth({
	experimental: { joins: true },
	database: drizzleAdapter(db, {
		provider: 'sqlite',
		usePlural: true,
	}),
	emailAndPassword: {
		enabled: false,
	},
	user: {
		additionalFields: {
			posPin: {
				type: 'string',
				required: false,
				input: false,
				returned: false,
			},
			posPinChangedAt: {
				type: 'date',
				required: false,
				input: false,
				returned: false,
			},
			lastAccessBranchId: {
				type: 'string',
				required: false,
				input: false,
				returned: false,
			},
		},
	},
	session: {
		additionalFields: {
			posLocked: {
				type: 'boolean',
				required: false,
				defaultValue: false,
				input: false,
			},
			posActorUserId: {
				type: 'string',
				required: false,
				input: false,
			},
			posLockedAt: {
				type: 'date',
				required: false,
				input: false,
			},
			posUnlockFailures: {
				type: 'number',
				required: false,
				defaultValue: 0,
				input: false,
			},
			posUnlockBlockedUntil: {
				type: 'date',
				required: false,
				input: false,
			},
		},
	},
	databaseHooks: {
		session: {
			create: {
				before: async (session) => {
					const user = await db.query.users.findFirst({
						where: eq(users.id, session.userId),
					});
					if (user && (await isCashierOnlyUser(user.email))) return false;
					return { data: session };
				},
			},
		},
	},
	hooks: {
		before: createAuthMiddleware(async (context) => {
			if (
				[
					'/get-session',
					'/sign-out',
					'/email-otp/send-verification-otp',
					'/sign-in/email-otp',
				].includes(context.path)
			)
				return;
			const session = await getSessionFromCtx(context);
			if (session?.session.posLocked) {
				throw new APIError('FORBIDDEN', {
					message:
						'This session is locked to the POS. Sign in again to continue.',
				});
			}
		}),
	},
	plugins: [
		captcha({
			provider: 'cloudflare-turnstile',
			secretKey: turnstileSecretKey(),
			endpoints: ['/email-otp/send-verification-otp'],
			expectedAction: 'login_otp',
		}),
		apiKey({
			configId: 'restaurant-api',
			references: 'user',
			defaultPrefix: 'jiko_',
			requireName: true,
			enableMetadata: true,
			enableSessionForAPIKeys: false,
			keyExpiration: {
				defaultExpiresIn: 60 * 60 * 24 * 90,
				minExpiresIn: 1,
				maxExpiresIn: 365,
			},
			rateLimit: {
				enabled: true,
				timeWindow: 60_000,
				maxRequests: 120,
			},
		}),
		emailOTP({
			otpLength: 6,
			expiresIn: 10 * 60,
			async sendVerificationOTP({ email, otp }) {
				if (__APP_ENV__ === 'production') {
					throw new Error(m.pre_launch_login_attempt());
				}
				if (await isCashierOnlyUser(email)) return;
				try {
					await env.EMAIL.send({
						from: {
							name: 'Jiko',
							email: env.EMAIL_FROM,
						},
						to: email,
						subject: `${otp} is your Jiko login code`,
						text: `Your Jiko login code is ${otp}. It expires in 10 minutes. If you did not request this code, you can ignore this email.`,
						html: `<div style="font-family:system-ui,sans-serif;padding:32px;color:#17211b"><p>Your Jiko login code is</p><p style="font-size:32px;font-weight:700;letter-spacing:6px">${otp}</p><p>This code expires in 10 minutes.</p><p style="color:#5f6b63;font-size:13px">If you did not request this code, you can ignore this email.</p></div>`,
					});
				} catch (cause) {
					const error = cause as { code?: unknown };
					console.error('[Jiko] Staff login email delivery failed', {
						code: typeof error.code === 'string' ? error.code : 'unknown',
					});
					throw new Error('Unable to send login email');
				}
			},
		}),
		tanstackStartCookies(),
	],
	advanced: {
		database: {
			generateId: () => {
				return ulid();
			},
		},
	},
});
