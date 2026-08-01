import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import {
	ArrowLeft,
	Building2,
	CirclePause,
	History,
	MapPin,
	Play,
	Star,
	Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
	Card,
	CardHeader,
	EmptyState,
	Feedback,
	FormError,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { errorMessage } from '#/lib/errors';
import { notifySuccess } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { DiningSetupSection, OpeningHoursSection } from './dashboard.settings';

export const Route = createFileRoute('/dashboard/branches/$branchId')({
	component: EditBranchPage,
});

function EditBranchPage() {
	const { branchId } = Route.useParams();
	const client = useQueryClient();
	const router = useRouter();
	const query = useQuery(orpc.admin.restaurantSettings.queryOptions());
	const primary = useMutation(orpc.admin.setPrimaryBranch.mutationOptions());
	const disable = useMutation(orpc.admin.disableBranch.mutationOptions());
	const enable = useMutation(orpc.admin.enableBranch.mutationOptions());
	const remove = useMutation(orpc.admin.deleteBranch.mutationOptions());
	const [confirmDisable, setConfirmDisable] = useState(false);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Building2 />}
				title={m.unable_load_branch()}
				description={query.error.message}
			/>
		);
	const branch = query.data.managedBranches.find(
		(candidate) => candidate.id === branchId,
	);
	if (!branch)
		return (
			<EmptyState
				icon={<MapPin />}
				title={m.unable_load_branch()}
				description={m.no_filtered_results()}
			/>
		);
	const refresh = async () => {
		await client.invalidateQueries({
			queryKey: orpc.admin.restaurantSettings.key(),
		});
		await client.invalidateQueries({
			queryKey: orpc.admin.listBranches.key(),
		});
		await router.invalidate();
	};
	const isManagedBranch = branch.parentRestaurantId !== null;
	return (
		<>
			<PageHeader
				eyebrow={m.branches()}
				title={branch.name}
				description={m.branch_workspace_description()}
				action={
					<div className="flex flex-wrap gap-2">
						{query.data.canManageAllBranches &&
							!branch.disabledAt &&
							!branch.isPrimary && (
								<button
									type="button"
									disabled={primary.isPending}
									onClick={async () => {
										setFeedback(null);
										try {
											await primary.mutateAsync({ id: branch.id });
											await refresh();
											setFeedback({
												kind: 'success',
												message: m.branch_saved(),
											});
										} catch (cause) {
											setFeedback({
												kind: 'error',
												message: errorMessage(cause, m.unable_save_branch()),
											});
										}
									}}
									className="inline-flex h-10 items-center gap-2 rounded-lg border bg-white px-4 text-sm font-bold text-neutral-600"
								>
									<Star size={15} /> {m.make_primary()}
								</button>
							)}
						<Link
							to="/dashboard/branches"
							className="inline-flex h-10 items-center gap-2 rounded-lg border bg-white px-4 text-sm font-bold text-neutral-600"
						>
							<ArrowLeft size={15} /> {m.branches()}
						</Link>
					</div>
				}
			/>
			{feedback && <Feedback {...feedback} />}
			{branch.disabledAt ? (
				<Card>
					<CardHeader
						title={m.branch_disabled()}
						description={m.branch_disabled_description()}
						action={
							query.data.canManageAllBranches ? (
								<button
									type="button"
									disabled={enable.isPending}
									className="ui-button ui-button--primary"
									onClick={async () => {
										setActionError(null);
										setFeedback(null);
										try {
											await enable.mutateAsync({ id: branch.id });
											await refresh();
											setFeedback({
												kind: 'success',
												message: m.branch_enabled(),
											});
										} catch (cause) {
											setFeedback({
												kind: 'error',
												message: errorMessage(
													cause,
													m.unable_update_branch_status(),
												),
											});
										}
									}}
								>
									<Play size={16} /> {m.enable_branch()}
								</button>
							) : undefined
						}
					/>
					<div className="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-sm text-muted">
						<p>{m.branch_financial_history_hint()}</p>
						<Link
							to="/dashboard/reports"
							search={{ scope: branch.id }}
							className="ui-button ui-button--secondary"
						>
							<History size={16} /> {m.financial_history()}
						</Link>
					</div>
				</Card>
			) : (
				<>
					<BranchDetailsForm
						key={`${branch.id}-${branch.updatedAt.getTime()}`}
						branch={branch}
						onSaved={async () => {
							await refresh();
							setFeedback({ kind: 'success', message: m.branch_saved() });
						}}
					/>
					<OpeningHoursSection
						branches={query.data.branches}
						useSharedOpeningHours={query.data.restaurant.useSharedOpeningHours}
						timeFormat={query.data.restaurant.timeFormat}
						fixedBranchId={branch.id}
					/>
					<DiningSetupSection
						branches={query.data.branches}
						fixedBranchId={branch.id}
					/>
				</>
			)}
			{isManagedBranch && query.data.canManageAllBranches && (
				<Card className="mt-6 border-primary/30">
					<CardHeader
						title={branch.disabledAt ? m.delete_branch() : m.disable_branch()}
						description={
							branch.disabledAt
								? m.delete_branch_description()
								: m.disable_branch_description()
						}
						action={
							<div className="flex flex-wrap gap-2">
								{!branch.disabledAt && (
									<button
										type="button"
										className="ui-button ui-button--secondary"
										onClick={() => {
											setActionError(null);
											setConfirmDisable(true);
										}}
									>
										<CirclePause size={16} /> {m.disable_branch()}
									</button>
								)}
								<button
									type="button"
									disabled={branch.isPrimary}
									title={
										branch.isPrimary
											? m.primary_branch_delete_hint()
											: undefined
									}
									className="ui-button ui-button--danger"
									onClick={() => {
										setActionError(null);
										setConfirmDelete(true);
									}}
								>
									<Trash2 size={16} /> {m.delete_branch()}
								</button>
							</div>
						}
					/>
					{branch.isPrimary && (
						<p className="border-t p-4 text-sm font-semibold text-muted">
							{m.primary_branch_delete_hint()}
						</p>
					)}
				</Card>
			)}
			<DeleteConfirmDialog
				open={confirmDisable}
				entityName={branch.name}
				title={m.disable_branch()}
				description={m.disable_branch_description()}
				pending={disable.isPending}
				error={actionError ?? undefined}
				confirmLabel={m.disable_branch()}
				pendingLabel={m.please_wait()}
				icon={<CirclePause size={18} />}
				onCancel={() => setConfirmDisable(false)}
				onConfirm={async () => {
					setActionError(null);
					try {
						await disable.mutateAsync({ id: branch.id });
						setConfirmDisable(false);
						await refresh();
						setFeedback({
							kind: 'success',
							message: m.branch_disabled_success(),
						});
					} catch (cause) {
						setActionError(
							errorMessage(cause, m.unable_update_branch_status()),
						);
					}
				}}
			/>
			<DeleteConfirmDialog
				open={confirmDelete}
				entityName={branch.name}
				title={m.delete_branch()}
				description={m.delete_branch_description()}
				pending={remove.isPending}
				error={actionError ?? undefined}
				confirmLabel={m.delete_permanently()}
				pendingLabel={m.deleting()}
				onCancel={() => setConfirmDelete(false)}
				onConfirm={async () => {
					setActionError(null);
					try {
						await remove.mutateAsync({ id: branch.id });
						await client.invalidateQueries({
							queryKey: orpc.admin.listBranches.key(),
						});
						await router.invalidate();
						notifySuccess(m.branch_deleted());
						await router.navigate({ to: '/dashboard/branches' });
					} catch (cause) {
						setActionError(errorMessage(cause, m.unable_delete_branch()));
					}
				}}
			/>
		</>
	);
}

function BranchDetailsForm({
	branch,
	onSaved,
}: {
	branch: {
		id: string;
		name: string;
		address: string;
		phone: string;
		trackInventory: boolean;
	};
	onSaved: () => Promise<void>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const update = useMutation(orpc.admin.updateBranch.mutationOptions());
	const form = useAppForm({
		defaultValues: {
			name: branch.name,
			address: branch.address,
			phone: branch.phone,
			trackInventory: branch.trackInventory,
		},
		onSubmit: async ({ value }) => {
			setSubmitError(null);
			try {
				await update.mutateAsync({
					id: branch.id,
					name: value.name.trim(),
					address: value.address.trim(),
					phone: value.phone.trim(),
					trackInventory: value.trackInventory,
				});
				await onSaved();
				notifySuccess(m.branch_saved());
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_branch()));
			}
		},
	});
	return (
		<Card>
			<CardHeader
				title={m.edit_branch()}
				description={m.branch_identity_hint()}
			/>
			<FormError message={submitError} />
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<div className="grid gap-4 p-5 md:grid-cols-2">
					<form.AppField
						name="name"
						validators={{
							onChange: ({ value }) =>
								value.trim().length >= 2 ? undefined : m.branch_name_error(),
						}}
						children={(field) => <field.TextField label={m.branch_name()} />}
					/>
					<form.AppField
						name="phone"
						children={(field) => <field.TextField label={m.phone()} />}
					/>
					<div className="md:col-span-2">
						<form.AppField
							name="address"
							children={(field) => <field.TextField label={m.address()} />}
						/>
					</div>
					<div className="md:col-span-2">
						<form.AppField
							name="trackInventory"
							children={(field) => (
								<field.CheckboxField label={m.track_stock_branch()} />
							)}
						/>
					</div>
				</div>
				<div className="flex justify-end border-t p-4">
					<form.AppForm>
						<form.SubmitButton>{m.save_branch()}</form.SubmitButton>
					</form.AppForm>
				</div>
			</form>
		</Card>
	);
}
