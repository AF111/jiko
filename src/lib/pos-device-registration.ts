import { isValidPosPin } from './pos-pin.ts';

export const terminalRegistrationStatuses = [
	'checking',
	'unregistered',
	'activating',
	'registered',
	'error',
] as const;

export type TerminalRegistrationStatus =
	(typeof terminalRegistrationStatuses)[number];

export const terminalActivationErrorCodes = [
	'INVALID_OR_EXPIRED_ACTIVATION_CODE',
	'ACTIVATION_CODE_ALREADY_USED',
	'TERMINAL_DISABLED',
	'TERMINAL_ALREADY_ASSIGNED',
	'NETWORK_OR_SERVER_FAILURE',
] as const;

export type TerminalActivationErrorCode =
	(typeof terminalActivationErrorCodes)[number];

export function terminalActivationErrorCode(
	cause: unknown,
): TerminalActivationErrorCode {
	if (cause && typeof cause === 'object') {
		const candidate = cause as {
			data?: { code?: unknown; data?: { code?: unknown } };
		};
		const code = candidate.data?.data?.code ?? candidate.data?.code;
		if (
			typeof code === 'string' &&
			terminalActivationErrorCodes.includes(code as TerminalActivationErrorCode)
		)
			return code as TerminalActivationErrorCode;
	}
	return 'NETWORK_OR_SERVER_FAILURE';
}

export function terminalRegistrationView(status: TerminalRegistrationStatus) {
	if (status === 'checking') return 'loading' as const;
	if (status === 'error') return 'error' as const;
	if (status === 'registered') return 'cashier' as const;
	return 'activation' as const;
}

export function canSubmitActivation(code: string, pending: boolean) {
	return !pending && code.trim().length > 0;
}

export function registeredTerminalIdentity(terminal: {
	code: string;
	name: string;
}) {
	return { code: terminal.code, name: terminal.name };
}

export function canSubmitCashierLogin({
	userId,
	pin,
	openingFloat,
	countingEnabled,
	pending,
}: {
	userId: string;
	pin: string;
	openingFloat: number;
	countingEnabled: boolean;
	pending: boolean;
}) {
	return (
		!pending &&
		Boolean(userId) &&
		isValidPosPin(pin) &&
		(!countingEnabled || (Number.isFinite(openingFloat) && openingFloat >= 0))
	);
}
