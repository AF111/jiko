import { text } from 'drizzle-orm/sqlite-core';
import { ulid } from 'ulidx';

export const primaryKey = (columnName = 'id') =>
	text(columnName)
		.primaryKey()
		.$defaultFn(() => ulid());
