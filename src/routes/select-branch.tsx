import { useMutation } from '@tanstack/react-query';
import {
	createFileRoute,
	redirect,
	useNavigate,
	useRouter,
} from '@tanstack/react-router';
import {
	Building2,
	Check,
	ChevronRight,
	LoaderCircle,
	LogOut,
	MapPin,
} from 'lucide-react';
import { useState } from 'react';
import { authClient } from '#/auth/auth-client';
import { getDashboard, getSessionUser } from '#/data/restaurants.functions';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/select-branch')({
	beforeLoad: async () => {
		const sessionUser = await getSessionUser();
		if (!sessionUser) throw redirect({ to: '/login' });
		if (sessionUser.posLocked) throw redirect({ to: '/pos' });
	},
	loader: async () => {
		const dashboard = await getDashboard();
		if (!dashboard.restaurant) throw redirect({ to: '/dashboard' });
		if (dashboard.branches.length === 1) throw redirect({ to: '/dashboard' });
		return dashboard;
	},
	component: SelectBranchPage,
});

function SelectBranchPage() {
	const dashboard = Route.useLoaderData();
	const navigate = useNavigate();
	const router = useRouter();
	const update = useMutation(orpc.admin.setActiveBranch.mutationOptions());
	const [branchId, setBranchId] = useState(
		dashboard.activeBranch?.id ?? dashboard.branches[0]?.id ?? '',
	);
	const [error, setError] = useState('');
	const [checkingAccess, setCheckingAccess] = useState(false);

	if (!dashboard.branches.length)
		return (
			<main className="grid min-h-screen place-items-center bg-canvas px-4 py-10 text-foreground">
				<section className="w-full max-w-md rounded-ui border border-ui-border bg-surface p-6 text-center shadow-xl sm:p-8">
					<span className="mx-auto grid size-11 place-items-center rounded-ui bg-surface-muted text-muted">
						<MapPin size={21} />
					</span>
					<p className="mt-4 text-xs font-bold uppercase tracking-wider text-brand">
						{dashboard.restaurant.name}
					</p>
					<h1 className="mt-1 text-xl font-bold">{m.no_location_access()}</h1>
					<p className="mt-3 text-sm leading-6 text-muted">
						{m.no_location_access_description()}
					</p>
					<div className="mt-6 grid gap-2">
						<button
							type="button"
							disabled={checkingAccess}
							onClick={async () => {
								setCheckingAccess(true);
								try {
									await router.invalidate({ sync: true });
								} finally {
									setCheckingAccess(false);
								}
							}}
							className="ui-button ui-button--primary w-full"
						>
							{checkingAccess && (
								<LoaderCircle className="animate-spin" size={17} />
							)}
							{m.try_again()}
						</button>
						<button
							type="button"
							onClick={async () => {
								await authClient.signOut();
								window.location.href = '/login';
							}}
							className="ui-button ui-button--secondary w-full"
						>
							<LogOut size={17} />
							{m.sign_out()}
						</button>
					</div>
				</section>
			</main>
		);

	const continueToDashboard = async () => {
		if (!branchId || update.isPending) return;
		setError('');
		try {
			await update.mutateAsync({ branchId });
			await router.invalidate({ sync: true });
			await navigate({ to: '/dashboard', replace: true });
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.unable_update_order(),
			);
		}
	};

	return (
		<main className="grid min-h-screen place-items-center bg-canvas px-4 py-10 text-foreground">
			<section className="w-full max-w-lg rounded-ui border border-ui-border bg-surface p-6 shadow-xl sm:p-8">
				<div className="flex items-center gap-3">
					<span className="grid size-11 place-items-center rounded-ui bg-brand text-white">
						<Building2 size={21} />
					</span>
					<div>
						<p className="text-xs font-bold uppercase tracking-wider text-brand">
							{dashboard.restaurant.name}
						</p>
						<h1 className="text-xl font-bold">{m.choose_work_location()}</h1>
					</div>
				</div>
				<p className="mt-3 text-sm leading-6 text-muted">
					{m.choose_work_location_hint()}
				</p>

				<div className="mt-6 space-y-2">
					{dashboard.branches.map((branch) => {
						const selected = branch.id === branchId;
						return (
							<button
								key={branch.id}
								type="button"
								onClick={() => setBranchId(branch.id)}
								className={`flex min-h-14 w-full items-center gap-3 rounded-ui border p-3 text-left transition ${
									selected
										? 'border-brand bg-info-tint'
										: 'border-ui-border bg-surface hover:border-ui-border-strong hover:bg-surface-muted'
								}`}
							>
								<span
									className={`grid size-9 shrink-0 place-items-center rounded-ui ${
										selected
											? 'bg-brand text-white'
											: 'bg-surface-muted text-muted'
									}`}
								>
									<MapPin size={17} />
								</span>
								<span className="min-w-0 flex-1">
									<span className="block truncate text-sm font-bold">
										{branch.name}
									</span>
									<span className="mt-0.5 block text-xs text-muted">
										{branch.isPrimary ? m.primary_branch() : m.location()}
									</span>
								</span>
								{selected && <Check size={18} className="text-brand" />}
							</button>
						);
					})}
				</div>

				<div className="min-h-7 pt-2">
					{error && (
						<p role="alert" className="text-sm font-semibold text-accent">
							{error}
						</p>
					)}
				</div>
				<button
					type="button"
					disabled={!branchId || update.isPending}
					onClick={() => void continueToDashboard()}
					className="ui-button ui-button--primary mt-2 w-full"
				>
					{update.isPending ? (
						<LoaderCircle className="animate-spin" size={17} />
					) : (
						<>
							{m.continue()}
							<ChevronRight size={17} />
						</>
					)}
				</button>
			</section>
		</main>
	);
}
