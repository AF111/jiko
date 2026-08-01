import { and, eq, ne, sql } from 'drizzle-orm';
import { db } from '#/db';
import { categories, items } from '#/db/schema';

export async function categoryEnglishNameExists(
	name: string,
	restaurantId: string,
	excludedCategoryId?: string,
) {
	const normalizedEnglishName = sql<string>`
		lower(trim(json_extract(${categories.name}, '$.en')))
	`;
	const conditions = [
		eq(normalizedEnglishName, name.trim().toLowerCase()),
		eq(categories.restaurantId, restaurantId),
	];
	if (excludedCategoryId)
		conditions.push(ne(categories.id, excludedCategoryId));
	return Boolean(
		await db
			.select({ id: categories.id })
			.from(categories)
			.where(and(...conditions))
			.get(),
	);
}

export async function itemEnglishNameExists(
	name: string,
	restaurantId: string,
	excludedItemId?: string,
) {
	const normalizedEnglishName = sql<string>`
		lower(trim(json_extract(${items.name}, '$.en')))
	`;
	const conditions = [
		eq(normalizedEnglishName, name.trim().toLowerCase()),
		eq(items.restaurantId, restaurantId),
	];
	if (excludedItemId) conditions.push(ne(items.id, excludedItemId));
	return Boolean(
		await db
			.select({ id: items.id })
			.from(items)
			.where(and(...conditions))
			.get(),
	);
}
