import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgePercent, Pause, Pencil, Play, Plus, TicketPercent } from "lucide-react";
import { Card, CardHeader, EmptyState, PageHeader, PageLoading } from "#/components/admin/admin-ui";
import { orpc } from "#/orpc/client";
import { selectionFeedback } from "#/lib/feedback";

export const Route = createFileRoute("/dashboard/discounts/")({ component: DiscountsPage });

function DiscountsPage() {
	const queryClient = useQueryClient();
	const query = useQuery(orpc.admin.listDiscounts.queryOptions());
	const toggle = useMutation(orpc.admin.toggleDiscount.mutationOptions());
	const invalidate = () => queryClient.invalidateQueries({ queryKey: orpc.admin.listDiscounts.key() });
	if (query.isPending) return <PageLoading />;
	if (query.isError) return <EmptyState icon={<BadgePercent />} title="Unable to load discounts" description={query.error.message} />;
	return (
		<>
			<PageHeader eyebrow="Discounts" title="Promotions & offers" description="Create and manage customer discount codes." action={<Link to="/dashboard/discounts/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white"><Plus size={16} /> New discount</Link>} />
			<Card>
				<CardHeader title="All discounts" description={`${query.data.length} discount${query.data.length === 1 ? "" : "s"}`} />
				{query.data.length ? <div className="grid gap-3 p-5 md:grid-cols-2">{query.data.map((discount) => (
					<div key={discount.id} className="flex items-center gap-3 rounded-xl border p-4">
						<span className="grid size-11 place-items-center rounded-xl bg-brand/10 text-brand"><TicketPercent size={19} /></span>
						<div className="min-w-0 flex-1"><p className="truncate font-bold">{discount.name}</p><p className="mt-1 text-xs text-neutral-400"><span className="font-mono font-bold text-neutral-600">{discount.code}</span> · {discount.type === "percentage" ? `${discount.value}%` : `$${(discount.value / 100).toFixed(2)}`} off · {discount.usageCount} uses</p></div>
						<button type="button" onClick={async () => { await toggle.mutateAsync({ id: discount.id }); await invalidate(); selectionFeedback(); }} className={`grid size-9 place-items-center rounded-lg border ${discount.isActive ? "border-green-200 bg-green-50 text-green-700" : ""}`} aria-label={discount.isActive ? "Pause discount" : "Activate discount"}>{discount.isActive ? <Pause size={14} /> : <Play size={14} />}</button>
						<Link to="/dashboard/discounts/$discountId" params={{ discountId: discount.id }} className="grid size-9 place-items-center rounded-lg border" aria-label={`Edit ${discount.name}`}><Pencil size={14} /></Link>
					</div>
				))}</div> : <EmptyState icon={<BadgePercent />} title="No discounts yet" description="Create an offer when you are ready to run a promotion." />}
			</Card>
		</>
	);
}
