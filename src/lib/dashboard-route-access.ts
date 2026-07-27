import { redirect } from '@tanstack/react-router';
import type { StaffRole } from '#/lib/business-rules';

export function requireDashboardRole(
	role: StaffRole | null,
	allowedRoles: readonly StaffRole[],
) {
	if (!role || !allowedRoles.includes(role))
		throw redirect({ to: '/dashboard' });
}
