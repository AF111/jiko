import { createFileRoute } from '@tanstack/react-router';
import { PosWorkspace } from './pos';

export const Route = createFileRoute('/pos/$sessionId')({
	component: PosSessionPage,
});

function PosSessionPage() {
	const { sessionId } = Route.useParams();
	return <PosWorkspace sessionId={sessionId} />;
}
