import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { CustomerForm } from "#/components/admin/customer-form";
import { PageHeader } from "#/components/admin/admin-ui";
import { orpc } from "#/orpc/client";
import { successFeedback } from "#/lib/feedback";

export const Route = createFileRoute("/dashboard/customers/new")({ component: NewCustomerPage });

function NewCustomerPage() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const create = useMutation(orpc.admin.createCustomer.mutationOptions());
	return (
		<>
			<PageHeader eyebrow="Customers" title="New customer" description="Add contact details and useful notes." action={<Link to="/dashboard/customers" className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"><ArrowLeft size={16} /> Customers</Link>} />
			<CustomerForm submitLabel="Add customer" onSubmit={async (value) => {
				const customer = await create.mutateAsync(value);
				await queryClient.invalidateQueries({ queryKey: orpc.admin.listCustomers.key() });
				successFeedback();
				await navigate({ to: "/dashboard/customers/$customerId", params: { customerId: customer.id } });
			}} />
		</>
	);
}
