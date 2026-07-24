import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { DiscountForm } from "#/components/admin/discount-form";
import { PageHeader } from "#/components/admin/admin-ui";
import { orpc } from "#/orpc/client";
import { successFeedback } from "#/lib/feedback";

export const Route = createFileRoute("/dashboard/discounts/new")({ component: NewDiscountPage });

function NewDiscountPage() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const create = useMutation(orpc.admin.createDiscount.mutationOptions());
	return (
		<>
			<PageHeader eyebrow="Discounts" title="New discount" description="Set up a promotion or customer discount code." action={<Link to="/dashboard/discounts" className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"><ArrowLeft size={16} /> Discounts</Link>} />
			<DiscountForm submitLabel="Create discount" onSubmit={async (value) => {
				const discount = await create.mutateAsync(value);
				await queryClient.invalidateQueries({ queryKey: orpc.admin.listDiscounts.key() });
				successFeedback();
				await navigate({ to: "/dashboard/discounts/$discountId", params: { discountId: discount.id } });
			}} />
		</>
	);
}
