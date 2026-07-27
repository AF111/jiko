export function errorMessage(
	cause: unknown,
	fallback = 'Something went wrong. Please try again.',
): string {
	if (cause && typeof cause === 'object') {
		const candidate = cause as {
			message?: unknown;
			data?: { message?: unknown };
		};
		if (
			typeof candidate.data?.message === 'string' &&
			candidate.data.message.trim()
		)
			return candidate.data.message;
		if (typeof candidate.message === 'string' && candidate.message.trim())
			return candidate.message;
	}
	if (cause instanceof Error && cause.message.trim()) return cause.message;
	if (typeof cause === 'string' && cause.trim()) return cause;
	return fallback;
}
