import { toast, type ExternalToast } from 'sonner';
import { playPosFeedback } from './pos-feedback';

function notificationMessage(cause: unknown, fallback: string) {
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

export function successFeedback() {
	playPosFeedback('success');
}

export function selectionFeedback() {
	playPosFeedback('tap');
}

export function destructiveFeedback() {
	playPosFeedback('error');
}

export function notifySuccess(message: string, options?: ExternalToast) {
	successFeedback();
	return toast.success(message, options);
}

export function notifyError(
	cause: unknown,
	fallback = 'Something went wrong. Please try again.',
	options?: ExternalToast,
) {
	return toast.error(notificationMessage(cause, fallback), options);
}

export function notifyPromise<Value>(
	promise: Promise<Value> | (() => Promise<Value>),
	messages: {
		loading: string;
		success: string | ((value: Value) => string);
		error?: string | ((cause: unknown) => string);
	},
) {
	return toast.promise(promise, {
		loading: messages.loading,
		success: messages.success,
		error: (cause) =>
			typeof messages.error === 'function'
				? messages.error(cause)
				: notificationMessage(
						cause,
						messages.error ?? 'Something went wrong. Please try again.',
					),
	});
}
