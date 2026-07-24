import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BadgePercent, Trash2 } from "lucide-react";
import { useState } from "react";
import { DiscountForm } from "#/components/admin/discount-form";
import { DeleteConfirmDialog } from "#/components/admin/delete-confirm-dialog";
import { EmptyState, PageHeader, PageLoading } from "#/components/admin/admin-ui";
import { orpc } from "#/orpc/client";
import { destructiveFeedback, successFeedback } from "#/lib/feedback";

export const Route = createFileRoute("/dashboard/discounts/$discountId")({ component: EditDiscountPage });

function EditDiscountPage() {
	const { discountId } = Route.useParams();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const query = useQuery(orpc.admin.listDiscounts.queryOptions());
	const update = useMutation(orpc.admin.updateDiscount.mutationOptions());
	const remove = useMutation(orpc.admin.deleteDiscount.mutationOptions());
	const [deleting, setDeleting] = useState(false);
	if (query.isPending) return <PageLoading />;
	if (query.isError) return <EmptyState icon={<BadgePercent />} title="Unable to load discount" description={query.error.message} />;
	const discount = query.data.find((row) => row.id === discountId);
	if (!discount) return <EmptyState icon={<BadgePercent />} title="Discount not found" description="It may have been deleted." />;
	return (
		<>
			<PageHeader eyebrow="Discounts" title={discount.name} description="Edit this discount on its own page." action={<Link to="/dashboard/discounts" className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"><ArrowLeft size={16} /> Discounts</Link>} />
			<DiscountForm key={discount.id} defaultValues={{ name: discount.name, code: discount.code, type: discount.type, value: discount.type === "fixed" ? discount.value / 100 : discount.value }} submitLabel="Save discount" onSubmit={async (value) => {
				await update.mutateAsync({ id: discount.id, ...value });
				await queryClient.invalidateQueries({ queryKey: orpc.admin.listDiscounts.key() });
				successFeedback();
			}} />
			<div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5"><h2 className="font-bold text-red-800">Delete discount</h2><p className="mt-1 text-sm text-red-700">Permanently remove this discount code.</p><button type="button" onClick={() => setDeleting(true)} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-bold text-red-700"><Trash2 size={15} /> Delete discount</button></div>
			{deleting && <DeleteConfirmDialog open entityName={discount.name} title="Delete discount" description="This permanently removes the discount code." pending={remove.isPending} onCancel={() => setDeleting(false)} onConfirm={async () => {
				await remove.mutateAsync({ id: discount.id });
				await queryClient.invalidateQueries({ queryKey: orpc.admin.listDiscounts.key() });
				destructiveFeedback();
				await navigate({ to: "/dashboard/discounts" });
			}} />}
		</>
	);
}
