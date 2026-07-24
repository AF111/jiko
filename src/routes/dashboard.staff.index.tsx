import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2, UserCog } from "lucide-react";
import { useState } from "react";
import { Card, CardHeader, EmptyState, PageHeader, PageLoading } from "#/components/admin/admin-ui";
import { DeleteConfirmDialog } from "#/components/admin/delete-confirm-dialog";
import { orpc } from "#/orpc/client";
import { destructiveFeedback } from "#/lib/feedback";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/dashboard/staff/")({ component: StaffPage });
function StaffPage() {
	const client = useQueryClient();
	const query = useQuery(orpc.admin.listStaff.queryOptions());
	const remove = useMutation(orpc.admin.deleteStaff.mutationOptions());
	const [deleting, setDeleting] = useState<NonNullable<typeof query.data>[number] | null>(null);
	const refresh = () => client.invalidateQueries({ queryKey: orpc.admin.listStaff.key() });
	if (query.isPending) return <PageLoading />;
	if (query.isError) return <EmptyState icon={<UserCog />} title={m.staff_access()} description={query.error.message} />;
	return <>
		<PageHeader eyebrow={m.staff_access()} title={m.staff_permissions()} description={m.staff_permissions_description()} action={<Link to="/dashboard/staff/new" className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white"><Plus size={16} /> {m.add_user()}</Link>} />
		<Card><CardHeader title={m.users()} description={`${query.data.length} user${query.data.length === 1 ? "" : "s"}`} />
			<div className="divide-y">{query.data.map((member) => <div key={member.id} className="flex flex-wrap items-center gap-3 p-4">
				<span className="grid size-10 place-items-center rounded-full bg-neutral-900 text-sm font-bold text-white">{member.name.charAt(0).toUpperCase()}</span>
				<div className="min-w-40 flex-1"><p className="font-bold">{member.name}</p><p className="text-xs text-neutral-400">{member.email}</p></div>
				<span className="rounded-full bg-neutral-100 px-3 py-1.5 text-xs font-bold capitalize">{member.role.replace("_", " ")}</span>
				<Link to="/dashboard/staff/$staffId" params={{ staffId: member.id }} className="grid size-9 place-items-center rounded-lg border"><Pencil size={14} /></Link>
				{member.role !== "super_admin" && <button type="button" onClick={() => setDeleting(member)} className="grid size-9 place-items-center rounded-lg border border-red-200 text-red-600"><Trash2 size={14} /></button>}
			</div>)}</div>
		</Card>
		<div className="mt-5 grid gap-3 sm:grid-cols-2"><PermissionCard title="Cashier" text="Overview and customer access." /><PermissionCard title="Sales manager" text="Customers, discounts, items, and categories." /><PermissionCard title="Admin" text="Sales tools, catalog, branches, and restaurant settings." /><PermissionCard title="Super admin" text="Full access, including staff and permissions." /></div>
		{deleting && <DeleteConfirmDialog open entityName={deleting.name} title="Remove staff user" description="This removes their access to the restaurant." pending={remove.isPending} onCancel={() => setDeleting(null)} onConfirm={async () => { await remove.mutateAsync({ id: deleting.id }); await refresh(); destructiveFeedback(); setDeleting(null); }} />}
	</>;
}

function PermissionCard({ title, text }: { title: string; text: string }) { return <div className="rounded-xl border bg-white p-4"><p className="font-bold">{title}</p><p className="mt-1 text-sm text-neutral-500">{text}</p></div>; }
