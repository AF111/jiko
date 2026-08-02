import { createFileRoute } from '@tanstack/react-router';
import { PosWorkspace, requirePosRouteAccess } from './pos';

export const Route = createFileRoute('/pos/$sessionId')({
	beforeLoad: requirePosRouteAccess,
	component: PosSessionPage,
});

function PosSessionPage() {
	const { sessionId } = Route.useParams();
	return <PosWorkspace sessionId={sessionId} />;
}
