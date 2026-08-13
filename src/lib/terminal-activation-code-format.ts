import { customAlphabet } from 'nanoid';

export const TERMINAL_ACTIVATION_CODE_LENGTH = 8;

// Excludes 0/O, 1/I/L, and M/N/P so a code can be reliably read over the
// phone or from a terminal display.
export const TERMINAL_ACTIVATION_ALPHABET = '23456789ABCDEFGHJKQRSTUVWXYZ';

const generate = customAlphabet(
	TERMINAL_ACTIVATION_ALPHABET,
	TERMINAL_ACTIVATION_CODE_LENGTH,
);
const pattern = new RegExp(
	`^[${TERMINAL_ACTIVATION_ALPHABET}]{${TERMINAL_ACTIVATION_CODE_LENGTH}}$`,
);

export function createTerminalActivationCode() {
	let code = generate();
	while (!isTerminalActivationCode(code)) code = generate();
	return code;
}

export function normalizeTerminalActivationCode(value: string) {
	return value.trim().toUpperCase();
}

export function isTerminalActivationCode(value: string) {
	return pattern.test(value) && /[2-9]/.test(value) && /[A-Z]/.test(value);
}
