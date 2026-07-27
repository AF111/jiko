import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	createFileRoute,
	getRouteApi,
	Link,
	useNavigate,
} from '@tanstack/react-router';
import { ArrowLeft, BadgePercent, ShieldX, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
	Card,
	CardHeader,
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { DiscountForm } from '#/components/admin/discount-form';
import { notifyError, notifySuccess } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/discounts/$discountId')({
	component: EditDiscountPage,
});

function EditDiscountPage() {
	const { discountId } = Route.useParams();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { branches, activeBranch, canManageAllBranches } =
		getRouteApi('/dashboard').useLoaderData();
	const query = useQuery(
		orpc.admin.getDiscount.queryOptions({ input: { id: discountId } }),
	);
	const update = useMutation(orpc.admin.updateDiscount.mutationOptions());
	const remove = useMutation(orpc.admin.deleteDiscount.mutationOptions());
	const [deleting, setDeleting] = useState(false);
	const [deleteError, setDeleteError] = useState('');
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<BadgePercent />}
				title="Unable to load discount"
				description={query.error.message}
			/>
		);
	const discount = query.data;
	return (
		<>
			<PageHeader
				eyebrow={m.discounts()}
				title={discount.name}
				description={m.edit_discount_description()}
				action={
					<Link
						to="/dashboard/discounts"
						className="ui-button ui-button--secondary"
					>
						<ArrowLeft size={16} /> {m.discounts()}
					</Link>
				}
			/>
			{discount.canManage ? (
				<>
					<DiscountForm
						key={discount.id}
						branches={branches}
						defaultBranchId={activeBranch?.id}
						canManageAllBranches={canManageAllBranches}
						defaultValues={{
							name: discount.name,
							code: discount.code,
							type: discount.type,
							value:
								discount.type === 'fixed'
									? discount.value / 100
									: discount.value,
							allBranches: discount.allBranches,
							branchIds: discount.branchIds,
						}}
						submitLabel={m.save_discount()}
						onSubmit={async (value) => {
							await update.mutateAsync({ id: discount.id, ...value });
							await queryClient.invalidateQueries({
								queryKey: orpc.admin.listDiscounts.key(),
							});
							await queryClient.invalidateQueries({
								queryKey: orpc.admin.getDiscount.key(),
							});
							notifySuccess(m.discount_saved());
						}}
					/>
					<Card className="mt-6 border-primary/30">
						<CardHeader
							title={m.delete_discount()}
							description={m.delete_discount_description()}
							action={
								<button
									type="button"
									onClick={() => setDeleting(true)}
									className="ui-button ui-button--danger"
								>
									<Trash2 size={15} /> {m.delete_discount()}
								</button>
							}
						/>
					</Card>
				</>
			) : (
				<Card>
					<EmptyState
						icon={<ShieldX />}
						title={m.discount_read_only()}
						description={m.discount_read_only_description()}
					/>
				</Card>
			)}
			{deleting && (
				<DeleteConfirmDialog
					open
					entityName={discount.name}
					title={m.delete_discount()}
					description={m.delete_discount_description()}
					pending={remove.isPending}
					error={deleteError}
					onCancel={() => {
						setDeleting(false);
						setDeleteError('');
					}}
					onConfirm={async () => {
						setDeleteError('');
						try {
							await remove.mutateAsync({ id: discount.id });
							await queryClient.invalidateQueries({
								queryKey: orpc.admin.listDiscounts.key(),
							});
							await queryClient.invalidateQueries({
								queryKey: orpc.admin.getDiscount.key(),
							});
							notifySuccess(m.discount_deleted());
							await navigate({ to: '/dashboard/discounts' });
						} catch (cause) {
							const message =
								cause instanceof Error
									? cause.message
									: m.unable_delete_discount();
							setDeleteError(message);
							notifyError(cause, m.unable_delete_discount());
						}
					}}
				/>
			)}
		</>
	);
}
