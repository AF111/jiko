export function terminalOrderReference(
	orderDate: string,
	terminalCode: string,
	sequence: number,
) {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(orderDate);
	const code = terminalCode.trim().toUpperCase();
	if (!match || !code || !Number.isInteger(sequence) || sequence < 1)
		throw new Error('Unable to create terminal order reference');
	const [, year, month, day] = match;
	return `${year.slice(-2)}${month}${day}-${code}-${String(sequence).padStart(3, '0')}`;
}

export function terminalOrderSequence(
	orderRef: string | null | undefined,
	orderDate: string,
	terminalCode: string,
) {
	if (!orderRef) return null;
	const prefix = terminalOrderReference(orderDate, terminalCode, 1).replace(
		/001$/,
		'',
	);
	if (!orderRef.startsWith(prefix)) return null;
	const value = orderRef.slice(prefix.length);
	if (!/^\d{3,6}$/.test(value)) return null;
	const sequence = Number(value);
	return Number.isSafeInteger(sequence) && sequence > 0 ? sequence : null;
}

export function isValidTerminalOrderIdentity(input: {
	orderRef: string;
	orderDate: string;
	terminalCode: string;
	sequence: number;
}) {
	return (
		terminalOrderSequence(
			input.orderRef,
			input.orderDate,
			input.terminalCode,
		) === input.sequence &&
		input.orderRef ===
			terminalOrderReference(
				input.orderDate,
				input.terminalCode,
				input.sequence,
			)
	);
}
