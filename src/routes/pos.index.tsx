import { createFileRoute } from '@tanstack/react-router';
import { PosWorkspace } from './pos';

export const Route = createFileRoute('/pos/')({
	component: PosHomePage,
});

function PosHomePage() {
	return <PosWorkspace />;
}
