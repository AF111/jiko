export const MIN_POS_PIN_LENGTH = 4;
export const MAX_POS_PIN_LENGTH = 8;
const PIN_PATTERN = /^\d{4,8}$/;

export function isValidPosPin(pin: string) {
	return PIN_PATTERN.test(pin);
}

export function generatePosPin(length = MIN_POS_PIN_LENGTH) {
	if (
		!Number.isInteger(length) ||
		length < MIN_POS_PIN_LENGTH ||
		length > MAX_POS_PIN_LENGTH
	)
		throw new Error('POS PIN length must be between 4 and 8 digits');
	const random = new Uint32Array(1);
	crypto.getRandomValues(random);
	return String(random[0] % 10 ** length).padStart(length, '0');
}
