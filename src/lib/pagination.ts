export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;

export type CursorPage<T> = {
	items: T[];
	nextCursor: string | null;
	total: number;
};

export function toCursorPage<T>(
	rows: T[],
	limit: number,
	total: number,
	cursorFor: (row: T) => string,
): CursorPage<T> {
	const hasMore = rows.length > limit;
	const items = hasMore ? rows.slice(0, limit) : rows;
	return {
		items,
		nextCursor:
			hasMore && items.length ? cursorFor(items[items.length - 1]) : null,
		total,
	};
}
