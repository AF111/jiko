import { config } from 'dotenv'
import { defineConfig } from 'drizzle-kit'

config({ path: ['.env.local', '.env'] })

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
const databaseId = process.env.CLOUDFLARE_DATABASE_ID
const token = process.env.CLOUDFLARE_D1_TOKEN
const remoteD1 = accountId && databaseId && token

const database = remoteD1
  ? {
      driver: 'd1-http' as const,
      dbCredentials: { accountId, databaseId, token },
    }
  : {
      dbCredentials: {
        url: process.env.DATABASE_URL || './dev.db',
      },
    }

export default defineConfig({
  out: './drizzle',
  schema: [
    './src/db/schema.ts',
    './src/db/auth-schema.ts'
  ],
  dialect: 'sqlite',
  ...database,
})
