import { createFileRoute, Outlet } from '@tanstack/react-router';
import { requireDashboardRole } from '#/lib/dashboard-route-access';

export const Route = createFileRoute('/dashboard/pos-sessions')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['admin', 'super_admin']),
	component: Outlet,
});
