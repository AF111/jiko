import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/d1';
import * as authSchema from './auth-schema.ts';
import * as schema from './schema.ts';

export const db = drizzle(env.DB, { schema: { ...schema, ...authSchema } });
