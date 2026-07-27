import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { roleHasPermission } from '#/lib/business-rules';

export const Route = createFileRoute('/dashboard/expenses')({
	beforeLoad: ({ context }) => {
		if (!roleHasPermission(context.dashboard.role, 'expenses'))
			throw redirect({ to: '/dashboard' });
	},
	component: Outlet,
});
