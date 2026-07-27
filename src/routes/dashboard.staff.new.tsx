import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, UserCog } from 'lucide-react';
import { useState } from 'react';
import {
	Card,
	CardHeader,
	EmptyState,
	Feedback,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { StaffLocationAccess } from '#/components/admin/staff-location-access';
import { requireDashboardRole } from '#/lib/dashboard-route-access';
import { notifyError, notifySuccess } from '#/lib/feedback';
import { generatePosPin } from '#/lib/pos-pin';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/staff/new')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['super_admin']),
	component: NewStaffPage,
});

const roles = [
	{ value: 'cashier', label: m.cashier() },
	{ value: 'sales_manager', label: m.sales_manager() },
	{ value: 'admin', label: m.admin() },
];

function NewStaffPage() {
	const navigate = useNavigate();
	const client = useQueryClient();
	const settings = useQuery(orpc.admin.restaurantSettings.queryOptions());
	const create = useMutation(orpc.admin.createStaff.mutationOptions());
	const [allBranches, setAllBranches] = useState(true);
	const [branchIds, setBranchIds] = useState<string[]>([]);
	const [locationError, setLocationError] = useState('');
	const [feedback, setFeedback] = useState<{
		kind: 'error';
		message: string;
	} | null>(null);
	const form = useAppForm({
		defaultValues: {
			name: '',
			email: '',
			pin: generatePosPin(),
			role: 'cashier' as 'cashier' | 'sales_manager' | 'admin',
		},
		onSubmit: async ({ value }) => {
			setFeedback(null);
			setLocationError('');
			const name = value.name.trim();
			const email = value.email.trim().toLowerCase();
			const pin = value.pin.trim();
			if (name.length < 2)
				return setFeedback({
					kind: 'error',
					message: 'Name must contain at least 2 characters.',
				});
			if (value.role !== 'cashier' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
				return setFeedback({
					kind: 'error',
					message: m.valid_email_required(),
				});
			if (!/^\d{4,8}$/.test(pin))
				return setFeedback({
					kind: 'error',
					message: m.cashier_pin_error(),
				});
			if (!allBranches && branchIds.length === 0)
				return setLocationError(m.select_at_least_one_location());
			try {
				const result = await create.mutateAsync({
					...value,
					name,
					email: value.role === 'cashier' ? '' : email,
					pin,
					allBranches,
					branchIds,
				});
				await client.invalidateQueries({
					queryKey: orpc.admin.listStaff.key(),
				});
				notifySuccess(m.staff_created());
				await navigate({
					to: '/dashboard/staff/$staffId',
					params: { staffId: result.id },
				});
			} catch (cause) {
				notifyError(cause, m.unable_update_access());
				setFeedback({
					kind: 'error',
					message:
						cause instanceof Error ? cause.message : m.unable_update_access(),
				});
			}
		},
	});
	if (settings.isPending) return <PageLoading />;
	if (settings.isError)
		return (
			<EmptyState
				icon={<UserCog />}
				title={m.unable_load_branches()}
				description={settings.error.message}
			/>
		);
	const branches = settings.data.branches.map((branch) => ({
		id: branch.id,
		name: branch.name,
		isPrimary: branch.isPrimary,
	}));
	return (
		<>
			<PageHeader
				eyebrow={m.staff_access()}
				title={m.add_user()}
				description={m.staff_permissions_description()}
				action={
					<Link
						to="/dashboard/staff"
						className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"
					>
						<ArrowLeft size={15} /> {m.staff_access()}
					</Link>
				}
			/>
			{feedback && <Feedback {...feedback} />}
			<Card>
				<CardHeader
					title={m.users()}
					description={m.staff_permissions_description()}
				/>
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
									value.trim().length >= 2 ? undefined : m.staff_name_error(),
							}}
							children={(field) => <field.TextField label={m.name()} />}
						/>
						<form.AppField
							name="role"
							children={(field) => (
								<field.SelectField label={m.role()} options={roles} />
							)}
						/>
						<form.Subscribe selector={(state) => state.values.role}>
							{(role) =>
								role !== 'cashier' ? (
									<form.AppField
										name="email"
										validators={{
											onChange: ({ value }) =>
												/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
													? undefined
													: m.valid_email_required(),
										}}
										children={(field) => (
											<field.TextField
												label={m.email()}
												type="email"
												autoComplete="email"
											/>
										)}
									/>
								) : null
							}
						</form.Subscribe>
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
									hint={m.cashier_pin_hint()}
								/>
							)}
						/>
						<div className="md:col-span-2">
							<StaffLocationAccess
								branches={branches}
								allBranches={allBranches}
								branchIds={branchIds}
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
					</div>
					<div className="flex justify-end border-t p-4">
						<form.AppForm>
							<form.SubmitButton>{m.add_user()}</form.SubmitButton>
						</form.AppForm>
					</div>
				</form>
			</Card>
		</>
	);
}
