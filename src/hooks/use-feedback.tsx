import { useState } from 'react';
import { useTimeout } from '@mantine/hooks';

export const useFeedback = (
	initialFeedback?: string | null,
	timeout = 8000,
): [string | null, (message: string | null) => void] => {
	const [feedback, setFeedback] = useState<string | null>(
		initialFeedback ?? null,
	);
	const { start, clear } = useTimeout(() => setFeedback(null), timeout);

	const showFeedback = (message: string | null) => {
		clear();
		setFeedback(message);
		start();
	};

	return [feedback, showFeedback];
};
