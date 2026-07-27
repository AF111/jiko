import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
	createFileRoute,
	getRouteApi,
	Link,
	useNavigate,
} from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '#/components/admin/admin-ui';
import { DiscountForm } from '#/components/admin/discount-form';
import { notifySuccess } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/discounts/new')({
	component: NewDiscountPage,
});

function NewDiscountPage() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const create = useMutation(orpc.admin.createDiscount.mutationOptions());
	const { branches, activeBranch, canManageAllBranches } =
		getRouteApi('/dashboard').useLoaderData();
	return (
		<>
			<PageHeader
				eyebrow={m.discounts()}
				title={m.new_discount()}
				description={m.new_discount_description()}
				action={
					<Link
						to="/dashboard/discounts"
						className="ui-button ui-button--secondary"
					>
						<ArrowLeft size={16} /> {m.discounts()}
					</Link>
				}
			/>
			<DiscountForm
				branches={branches}
				defaultBranchId={activeBranch?.id}
				canManageAllBranches={canManageAllBranches}
				submitLabel={m.create_discount()}
				onSubmit={async (value) => {
					const discount = await create.mutateAsync(value);
					await queryClient.invalidateQueries({
						queryKey: orpc.admin.listDiscounts.key(),
					});
					notifySuccess(m.discount_created());
					await navigate({
						to: '/dashboard/discounts/$discountId',
						params: { discountId: discount.id },
					});
				}}
			/>
		</>
	);
}
