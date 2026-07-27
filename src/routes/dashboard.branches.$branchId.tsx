import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { ArrowLeft, Building2, MapPin, Star } from 'lucide-react';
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
	const branch = query.data.branches.find(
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
	return (
		<>
			<PageHeader
				eyebrow={m.branches()}
				title={branch.name}
				description={m.branch_workspace_description()}
				action={
					<div className="flex flex-wrap gap-2">
						{!branch.isPrimary && (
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
				fixedBranchId={branch.id}
			/>
			<DiningSetupSection
				branches={query.data.branches}
				fixedBranchId={branch.id}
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
