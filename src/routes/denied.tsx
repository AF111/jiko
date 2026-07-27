import { AccessDeniedPage } from '#/components/system/app-error-pages';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/denied')({
	component: RouteComponent,
});

function RouteComponent() {
	return <AccessDeniedPage />;
}
