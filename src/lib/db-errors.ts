export function isStockConstraintFailure(cause: unknown) {
	if (!(cause instanceof Error)) return false;
	return /(?:not null|constraint).*(?:item_branches|items)\.stock|(?:item_branches|items)\.stock.*(?:not null|constraint)/i.test(
		cause.message,
	);
}
