export const CASHIER_LOGIN_WINDOW_MS = 15 * 60 * 1_000;
export const CASHIER_LOGIN_BLOCK_MS = 15 * 60 * 1_000;
export const MAX_CASHIER_LOGIN_FAILURES = 5;

export type CashierLoginAttemptState = {
	failureCount: number;
	windowStartedAt: Date;
	blockedUntil: Date | null;
};

export function cashierLoginIsBlocked(
	attempt: CashierLoginAttemptState | undefined,
	now = new Date(),
) {
	return Boolean(attempt?.blockedUntil && attempt.blockedUntil > now);
}

/** Computes the persisted state after an unsuccessful PIN verification. */
export function nextCashierLoginFailure(
	attempt: CashierLoginAttemptState | undefined,
	now = new Date(),
) {
	const inWindow = Boolean(
		attempt &&
			now.getTime() - attempt.windowStartedAt.getTime() <
				CASHIER_LOGIN_WINDOW_MS,
	);
	const failureCount = inWindow ? attempt!.failureCount + 1 : 1;
	return {
		failureCount,
		windowStartedAt: inWindow ? attempt!.windowStartedAt : now,
		lastFailedAt: now,
		blockedUntil:
			failureCount >= MAX_CASHIER_LOGIN_FAILURES
				? new Date(now.getTime() + CASHIER_LOGIN_BLOCK_MS)
				: null,
	};
}
