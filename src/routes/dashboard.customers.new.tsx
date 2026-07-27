import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '#/components/admin/admin-ui';
import { CustomerForm } from '#/components/admin/customer-form';
import { notifyError, notifySuccess } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/customers/new')({
	component: NewCustomerPage,
});

function NewCustomerPage() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const create = useMutation(orpc.admin.createCustomer.mutationOptions());
	return (
		<>
			<PageHeader
				eyebrow={m.customers()}
				title={m.new_customer()}
				description={m.new_customer_description()}
				action={
					<Link
						to="/dashboard/customers"
						className="ui-button ui-button--secondary"
					>
						<ArrowLeft size={16} /> {m.customers()}
					</Link>
				}
			/>
			<CustomerForm
				submitLabel={m.add_customer()}
				onSubmit={async (value) => {
					try {
						const customer = await create.mutateAsync(value);
						await queryClient.invalidateQueries({
							queryKey: orpc.admin.listCustomers.key(),
						});
						notifySuccess(m.customer_created());
						await navigate({
							to: '/dashboard/customers/$customerId',
							params: { customerId: customer.id },
						});
					} catch (cause) {
						notifyError(cause, m.unable_save_customer());
						throw cause;
					}
				}}
			/>
		</>
	);
}
