export type TurnstileValidationResponse = {
	success?: boolean;
	hostname?: string;
	action?: string;
	'error-codes'?: string[];
};

export function validTurnstileResponse({
	result,
	expectedAction,
	expectedHostname,
}: {
	result: TurnstileValidationResponse;
	expectedAction: string;
	expectedHostname: string;
}) {
	return (
		result.success === true &&
		result.action === expectedAction &&
		result.hostname === expectedHostname
	);
}
