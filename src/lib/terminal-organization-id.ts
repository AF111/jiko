export const ORGANIZATION_ID_LENGTH = 6;

/**
 * A stable, short code a technician can type when registering a POS terminal.
 * The restaurant ID remains the source of identity and authorization.
 */
export function shortOrganizationId(restaurantId: string) {
	return restaurantId.slice(-ORGANIZATION_ID_LENGTH).toUpperCase();
}

export function normalizeOrganizationId(value: string) {
	return value.trim().toUpperCase();
}

export function isOrganizationId(value: string) {
	return new RegExp(`^[A-Z0-9]{${ORGANIZATION_ID_LENGTH}}$`).test(value);
}

/** The short code is a setup-time cross-check, never the tenant authority. */
export function organizationCodeMatchesRestaurant(
	restaurantId: string,
	organizationCode: string,
) {
	return (
		shortOrganizationId(restaurantId) ===
		normalizeOrganizationId(organizationCode)
	);
}
