import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, UserCog } from "lucide-react";
import { useState } from "react";
import { useAppForm } from "#/components/admin/app-form";
import { Card, CardHeader, EmptyState, FormError, PageHeader, PageLoading } from "#/components/admin/admin-ui";
import { orpc } from "#/orpc/client";
import { successFeedback } from "#/lib/feedback";
import { errorMessage } from "#/lib/errors";

export const Route = createFileRoute("/dashboard/staff/$staffId")({ component: EditStaffPage });
const roles = [{ value: "cashier", label: "Cashier" }, { value: "sales_manager", label: "Sales manager" }, { value: "admin", label: "Admin" }];

function EditStaffPage() {
	const { staffId } = Route.useParams();
	const client = useQueryClient();
	const query = useQuery(orpc.admin.listStaff.queryOptions());
	const update = useMutation(orpc.admin.updateStaff.mutationOptions());
	if (query.isPending) return <PageLoading />;
	if (query.isError) return <EmptyState icon={<UserCog />} title="Unable to load staff user" description={query.error.message} />;
	const member = query.data.find((row) => row.id === staffId);
	if (!member) return <EmptyState icon={<UserCog />} title="Staff user not found" description="They may have been removed." />;
	return <><PageHeader eyebrow="Staff & access" title={member.name} description={member.email} action={<Link to="/dashboard/staff" className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"><ArrowLeft size={15} /> Staff</Link>} /><RoleForm key={member.id} role={member.role} locked={member.role === "super_admin"} onSubmit={async (role) => { await update.mutateAsync({ id: member.id, role }); await client.invalidateQueries({ queryKey: orpc.admin.listStaff.key() }); successFeedback(); }} /></>;
}
function RoleForm({ role, locked, onSubmit }: { role: "cashier" | "sales_manager" | "admin" | "super_admin"; locked: boolean; onSubmit: (role: "cashier" | "sales_manager" | "admin" | "super_admin") => Promise<unknown> }) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useAppForm({ defaultValues: { role }, onSubmit: async ({ value }) => {
		setSubmitError(null);
		try {
			await onSubmit(value.role);
		} catch (cause) {
			setSubmitError(errorMessage(cause, "Unable to update staff access."));
		}
	} });
	return <Card><CardHeader title="Access role" description={locked ? "The original super admin role cannot be reassigned." : "Changes apply immediately."} /><FormError message={submitError} /><form onSubmit={(event) => { event.preventDefault(); form.handleSubmit(); }}><div className="p-5">{locked ? <p className="rounded-xl bg-neutral-50 p-4 text-sm font-bold">Super admin</p> : <form.AppField name="role" children={(field) => <field.SelectField label="Role" options={roles} />} />}</div>{!locked && <div className="flex justify-end border-t p-4"><form.AppForm><form.SubmitButton>Save role</form.SubmitButton></form.AppForm></div>}</form></Card>;
}
