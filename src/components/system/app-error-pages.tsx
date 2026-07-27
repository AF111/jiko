import type { ErrorComponentProps } from '@tanstack/react-router';
import { Link, useRouter } from '@tanstack/react-router';
import {
	ArrowLeft,
	Home,
	LockKeyhole,
	RefreshCw,
	SearchX,
	TriangleAlert,
	UtensilsCrossed,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { m } from '#/paraglide/messages';
import * as Sentry from '@sentry/tanstackstart-react';

function ErrorPageShell({
	code,
	icon,
	title,
	description,
	children,
}: {
	code: string;
	icon: React.ReactNode;
	title: string;
	description: string;
	children: React.ReactNode;
}) {
	return (
		<main className="grid min-h-screen place-items-center bg-canvas px-4 py-10 text-foreground">
			<section className="ui-card w-full max-w-lg overflow-hidden">
				<div className="border-b border-ui-border bg-surface-muted p-6 sm:p-8">
					<div className="flex items-center justify-between gap-4">
						<span className="grid size-11 place-items-center rounded-ui bg-brand text-white">
							<UtensilsCrossed size={20} />
						</span>
						<span className="font-mono text-sm font-bold text-muted">
							{code}
						</span>
					</div>
					<div className="mt-8 grid size-12 place-items-center rounded-ui bg-danger-tint text-accent">
						{icon}
					</div>
					<h1 className="mt-4 text-2xl font-bold tracking-tight">{title}</h1>
					<p className="mt-2 max-w-md text-sm leading-6 text-muted">
						{description}
					</p>
				</div>
				<div className="flex flex-wrap gap-2 p-6 sm:p-8">{children}</div>
			</section>
		</main>
	);
}

export function AppNotFoundPage() {
	return (
		<ErrorPageShell
			code="404"
			icon={<SearchX size={22} />}
			title={m.page_not_found()}
			description={m.page_not_found_description()}
		>
			<Link to="/" className="ui-button ui-button--primary">
				<Home size={16} />
				{m.home()}
			</Link>
			<Link to="/dashboard" className="ui-button ui-button--secondary">
				<ArrowLeft size={16} />
				{m.backoffice()}
			</Link>
		</ErrorPageShell>
	);
}

export function AppErrorPage({ error, reset }: ErrorComponentProps) {
	const router = useRouter();
	const [retrying, setRetrying] = useState(false);

	const retry = async () => {
		if (retrying) return;
		setRetrying(true);
		try {
			await router.invalidate();
		} catch {
			reset();
		} finally {
			setRetrying(false);
		}
	};

	useEffect(() => {
		Sentry.captureException(error);
	}, [error]);

	return (
		<ErrorPageShell
			code="500"
			icon={<TriangleAlert size={22} />}
			title={m.something_went_wrong()}
			description={m.error_page_description()}
		>
			<button
				type="button"
				disabled={retrying}
				onClick={() => void retry()}
				className="ui-button ui-button--primary"
			>
				<RefreshCw className={retrying ? 'animate-spin' : ''} size={16} />
				{retrying ? m.trying_again() : m.try_again()}
			</button>
			<Link to="/" className="ui-button ui-button--secondary">
				<Home size={16} />
				{m.home()}
			</Link>
			{import.meta.env.DEV && (
				<details className="mt-3 w-full rounded-ui border border-ui-border bg-surface-muted p-3 text-xs text-muted">
					<summary className="cursor-pointer font-semibold text-foreground">
						{m.developer_details()}
					</summary>
					<pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono">
						{error.message}
					</pre>
				</details>
			)}
		</ErrorPageShell>
	);
}

export function AppToaster() {
	const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('system');

	useEffect(() => {
		const root = document.documentElement;
		const syncTheme = () => {
			const nextTheme = root.dataset.theme;
			setTheme(
				nextTheme === 'dark' || nextTheme === 'light' ? nextTheme : 'system',
			);
		};
		syncTheme();
		const observer = new MutationObserver(syncTheme);
		observer.observe(root, {
			attributes: true,
			attributeFilter: ['data-theme'],
		});
		return () => observer.disconnect();
	}, []);

	return (
		<Toaster
			theme={theme}
			position="top-right"
			richColors
			closeButton
			visibleToasts={4}
			toastOptions={{ duration: 4_000 }}
		/>
	);
}

export function AccessDeniedPage() {
	return (
		<ErrorPageShell
			code="403"
			icon={<LockKeyhole size={22} />}
			title="Access denied"
			description="You do not have permission to access this website."
		>
			<a href="https://www.jiko.so" className="ui-button ui-button--secondary">
				<Home size={16} />
				{m.home()}
			</a>
		</ErrorPageShell>
	);
}
