import { createFileRoute, redirect } from '@tanstack/react-router';
import { getSessionUser } from '#/data/restaurants.functions';
import { PosWorkspace } from './pos';

export const Route = createFileRoute('/pos/$sessionId')({
	beforeLoad: async () => {
		if (!(await getSessionUser())) throw redirect({ to: '/login' });
	},
	component: PosSessionPage,
});

function PosSessionPage() {
	const { sessionId } = Route.useParams();
	return <PosWorkspace sessionId={sessionId} />;
}
