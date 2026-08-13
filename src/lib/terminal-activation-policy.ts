export const TERMINAL_ACTIVATION_WINDOW_MS = 15 * 60 * 1_000;
export const TERMINAL_ACTIVATION_BLOCK_MS = 15 * 60 * 1_000;
export const MAX_TERMINAL_ACTIVATION_FAILURES = 8;

export type TerminalActivationAttemptState = {
	failureCount: number;
	windowStartedAt: Date;
	blockedUntil: Date | null;
};

export function terminalActivationIsBlocked(
	attempt: TerminalActivationAttemptState | undefined,
	now = new Date(),
) {
	return Boolean(attempt?.blockedUntil && attempt.blockedUntil > now);
}

export function nextTerminalActivationFailure(
	attempt: TerminalActivationAttemptState | undefined,
	now = new Date(),
) {
	const inWindow = Boolean(
		attempt &&
			now.getTime() - attempt.windowStartedAt.getTime() <
				TERMINAL_ACTIVATION_WINDOW_MS,
	);
	const failureCount = inWindow ? (attempt?.failureCount ?? 0) + 1 : 1;
	return {
		failureCount,
		windowStartedAt: inWindow ? (attempt?.windowStartedAt ?? now) : now,
		lastFailedAt: now,
		blockedUntil:
			failureCount >= MAX_TERMINAL_ACTIVATION_FAILURES
				? new Date(now.getTime() + TERMINAL_ACTIVATION_BLOCK_MS)
				: null,
	};
}
