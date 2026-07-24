import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { CustomerForm } from "#/components/admin/customer-form";
import { DeleteConfirmDialog } from "#/components/admin/delete-confirm-dialog";
import { EmptyState, PageHeader, PageLoading } from "#/components/admin/admin-ui";
import { orpc } from "#/orpc/client";
import { destructiveFeedback, successFeedback } from "#/lib/feedback";

export const Route = createFileRoute("/dashboard/customers/$customerId")({ component: EditCustomerPage });

function EditCustomerPage() {
	const { customerId } = Route.useParams();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const query = useQuery(orpc.admin.listCustomers.queryOptions());
	const update = useMutation(orpc.admin.updateCustomer.mutationOptions());
	const remove = useMutation(orpc.admin.deleteCustomer.mutationOptions());
	const [deleting, setDeleting] = useState(false);
	if (query.isPending) return <PageLoading />;
	if (query.isError) return <EmptyState icon={<Users />} title="Unable to load customer" description={query.error.message} />;
	const customer = query.data.find((row) => row.id === customerId);
	if (!customer) return <EmptyState icon={<Users />} title="Customer not found" description="They may have been deleted." />;
	return (
		<>
			<PageHeader eyebrow="Customers" title={customer.name} description="Edit customer details and notes." action={<Link to="/dashboard/customers" className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"><ArrowLeft size={16} /> Customers</Link>} />
			<CustomerForm key={customer.id} defaultValues={{ name: customer.name, email: customer.email, phone: customer.phone, notes: customer.notes }} submitLabel="Save customer" onSubmit={async (value) => {
				await update.mutateAsync({ id: customer.id, ...value });
				await queryClient.invalidateQueries({ queryKey: orpc.admin.listCustomers.key() });
				successFeedback();
			}} />
			<div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5"><h2 className="font-bold text-red-800">Delete customer</h2><p className="mt-1 text-sm text-red-700">Permanently remove this customer record.</p><button type="button" onClick={() => setDeleting(true)} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-bold text-red-700"><Trash2 size={15} /> Delete customer</button></div>
			{deleting && <DeleteConfirmDialog open entityName={customer.name} title="Delete customer" description="This permanently removes the customer record." pending={remove.isPending} onCancel={() => setDeleting(false)} onConfirm={async () => {
				await remove.mutateAsync({ id: customer.id });
				await queryClient.invalidateQueries({ queryKey: orpc.admin.listCustomers.key() });
				destructiveFeedback();
				await navigate({ to: "/dashboard/customers" });
			}} />}
		</>
	);
}
