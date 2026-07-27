import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, UserCog } from 'lucide-react';
import { useState } from 'react';
import {
	Card,
	CardHeader,
	EmptyState,
	FormError,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { StaffLocationAccess } from '#/components/admin/staff-location-access';
import { requireDashboardRole } from '#/lib/dashboard-route-access';
import { errorMessage } from '#/lib/errors';
import { notifyError, notifySuccess } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/staff/$staffId')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['super_admin']),
	component: EditStaffPage,
});
const roles = [
	{ value: 'cashier', label: m.cashier() },
	{ value: 'sales_manager', label: m.sales_manager() },
	{ value: 'admin', label: m.admin() },
];

function EditStaffPage() {
	const { staffId } = Route.useParams();
	const client = useQueryClient();
	const query = useQuery(
		orpc.admin.getStaff.queryOptions({ input: { id: staffId } }),
	);
	const update = useMutation(orpc.admin.updateStaff.mutationOptions());
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<UserCog />}
				title={m.unable_load_staff_user()}
				description={query.error.message}
			/>
		);
	const member = query.data;
	return (
		<>
			<PageHeader
				eyebrow={m.staff_access()}
				title={member.name}
				description={
					member.role === 'cashier' ? m.cashier() : (member.email ?? '')
				}
				action={
					<Link
						to="/dashboard/staff"
						className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"
					>
						<ArrowLeft size={15} /> {m.staff()}
					</Link>
				}
			/>
			<AccessForm
				key={member.id}
				name={member.name}
				pin={member.posPin ?? ''}
				role={member.role}
				allBranches={member.allBranches}
				branchIds={member.branchIds}
				branches={member.availableBranches}
				roleLocked={member.role === 'cashier' || member.role === 'super_admin'}
				accessLocked={member.role === 'super_admin'}
				onSubmit={async (value) => {
					await update.mutateAsync({ id: member.id, ...value });
					await client.invalidateQueries({
						queryKey: orpc.admin.listStaff.key(),
					});
					await client.invalidateQueries({
						queryKey: orpc.admin.getStaff.key(),
					});
					notifySuccess(m.staff_access_saved());
				}}
			/>
		</>
	);
}
function AccessForm({
	name,
	pin,
	role,
	allBranches: initialAllBranches,
	branchIds: initialBranchIds,
	branches,
	roleLocked,
	accessLocked,
	onSubmit,
}: {
	name: string;
	pin: string;
	role: 'cashier' | 'sales_manager' | 'admin' | 'super_admin';
	allBranches: boolean;
	branchIds: string[];
	branches: Array<{ id: string; name: string; isPrimary: boolean }>;
	roleLocked: boolean;
	accessLocked: boolean;
	onSubmit: (value: {
		name: string;
		pin: string;
		role: 'cashier' | 'sales_manager' | 'admin' | 'super_admin';
		allBranches: boolean;
		branchIds: string[];
	}) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const [allBranches, setAllBranches] = useState(initialAllBranches);
	const [branchIds, setBranchIds] = useState(initialBranchIds);
	const [locationError, setLocationError] = useState('');
	const form = useAppForm({
		defaultValues: { name, pin, role },
		onSubmit: async ({ value }) => {
			setSubmitError(null);
			setLocationError('');
			if (value.name.trim().length < 2)
				return setSubmitError(m.staff_name_error());
			if (!/^\d{4,8}$/.test(value.pin))
				return setSubmitError(m.cashier_pin_error());
			if (!allBranches && branchIds.length === 0)
				return setLocationError(m.select_at_least_one_location());
			try {
				await onSubmit({
					name: value.name.trim(),
					pin: value.pin,
					role: value.role,
					allBranches,
					branchIds,
				});
			} catch (cause) {
				notifyError(cause, m.unable_update_access());
				setSubmitError(errorMessage(cause, m.unable_update_access()));
			}
		},
	});
	return (
		<Card>
			<CardHeader
				title={m.access_role()}
				description={
					role === 'cashier'
						? m.cashier_role_locked_hint()
						: accessLocked
							? m.super_admin_role_locked()
							: m.changes_apply_immediately()
				}
			/>
			<FormError message={submitError} />
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<div className="space-y-5 p-5">
					<form.AppField
						name="name"
						validators={{
							onChange: ({ value }) =>
								value.trim().length >= 2 ? undefined : m.staff_name_error(),
						}}
						children={(field) => <field.TextField label={m.name()} />}
					/>
					{roleLocked ? (
						<p className="rounded-ui bg-surface-muted p-4 text-sm font-bold">
							{role === 'cashier' ? m.cashier() : m.super_admin()}
						</p>
					) : (
						<form.AppField
							name="role"
							children={(field) => (
								<field.SelectField label={m.role()} options={roles} />
							)}
						/>
					)}
					<form.AppField
						name="pin"
						validators={{
							onChange: ({ value }) =>
								/^\d{4,8}$/.test(value) ? undefined : m.cashier_pin_error(),
						}}
						children={(field) => (
							<field.TextField
								label={m.cashier_pin()}
								type="password"
								inputMode="numeric"
								maxLength={8}
								autoComplete="new-password"
								revealable
								hint={m.cashier_pin_edit_hint()}
							/>
						)}
					/>
					<StaffLocationAccess
						branches={branches}
						allBranches={accessLocked ? true : allBranches}
						branchIds={branchIds}
						disabled={accessLocked}
						error={locationError}
						onAllBranchesChange={(value) => {
							setAllBranches(value);
							setLocationError('');
						}}
						onBranchIdsChange={(value) => {
							setBranchIds(value);
							setLocationError('');
						}}
					/>
				</div>
				{!accessLocked && (
					<div className="flex justify-end border-t p-4">
						<form.AppForm>
							<form.SubmitButton>{m.save_role()}</form.SubmitButton>
						</form.AppForm>
					</div>
				)}
			</form>
		</Card>
	);
}
