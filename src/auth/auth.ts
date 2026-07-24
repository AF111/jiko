import { betterAuth } from 'better-auth'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { emailOTP } from 'better-auth/plugins'
import { apiKey } from '@better-auth/api-key'
import { ulid } from 'ulidx'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { db } from '#/db'

export const auth = betterAuth({
  experimental: { joins: true },
  database: drizzleAdapter(db, {
    provider: "sqlite",
    usePlural: true
  }),
  emailAndPassword: {
    enabled: false,
  },
  plugins: [
    apiKey({
      configId: "restaurant-api",
      references: "user",
      defaultPrefix: "jiko_",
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
        const apiKey = process.env.RESEND_API_KEY
        const from = process.env.AUTH_EMAIL_FROM
        if (!apiKey || !from) {
          if (import.meta.env.DEV) {
            console.info(`[Jiko] Login code for ${email}: ${otp}`)
            return
          }
          throw new Error('Email delivery is not configured')
        }

        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from,
            to: email,
            subject: `${otp} is your Jiko login code`,
            html: `<div style="font-family:system-ui;padding:32px;color:#17211b"><p>Your Jiko login code is</p><p style="font-size:32px;font-weight:700;letter-spacing:6px">${otp}</p><p>This code expires in 10 minutes.</p></div>`,
          }),
        })
        if (!response.ok) throw new Error('Unable to send login email')
      },
    }),
    tanstackStartCookies(),
  ],
  advanced: {
    database: {
      generateId: () => {
        return ulid()
      },
    },
  },
})
