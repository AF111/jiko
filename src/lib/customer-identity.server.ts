import { ORPCError } from '@orpc/server';
import { and, eq, ne, or, sql } from 'drizzle-orm';
import { db } from '#/db';
import { customers } from '#/db/schema';
import { customerIdentityKeys } from '#/lib/business-rules';

export function customerIdentityValues(input: {
	phone: string;
	email: string;
}) {
	try {
		return customerIdentityKeys(input);
	} catch (cause) {
		throw new ORPCError('BAD_REQUEST', {
			message:
				cause instanceof Error
					? cause.message
					: 'Enter a phone number or email address',
		});
	}
}

export async function assertUniqueCustomerIdentity({
	restaurantId,
	phoneKey,
	email,
	excludeCustomerId,
}: {
	restaurantId: string;
	phoneKey: string | null;
	email: string;
	excludeCustomerId?: string;
}) {
	const duplicate = await db.query.customers.findFirst({
		where: and(
			eq(customers.restaurantId, restaurantId),
			excludeCustomerId ? ne(customers.id, excludeCustomerId) : undefined,
			phoneKey
				? eq(customers.phoneKey, phoneKey)
				: or(
						eq(customers.emailKey, email),
						sql`lower(trim(${customers.email})) = ${email}`,
					),
		),
		columns: { id: true },
	});
	if (!duplicate) return;
	throw new ORPCError('CONFLICT', {
		message: phoneKey
			? 'A customer with this phone number already exists'
			: 'A customer with this email address already exists',
	});
}

export function throwCustomerIdentityConstraint(cause: unknown): never {
	if (cause instanceof ORPCError) throw cause;
	const message = cause instanceof Error ? cause.message : '';
	if (/customers_restaurant_phone_key_unique/i.test(message))
		throw new ORPCError('CONFLICT', {
			message: 'A customer with this phone number already exists',
		});
	if (/customers_restaurant_email_key_unique/i.test(message))
		throw new ORPCError('CONFLICT', {
			message: 'A customer with this email address already exists',
		});
	throw cause;
}
