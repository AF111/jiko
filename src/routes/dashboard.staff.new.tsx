import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { useAppForm } from "#/components/admin/app-form";
import { Card, CardHeader, Feedback, PageHeader } from "#/components/admin/admin-ui";
import { orpc } from "#/orpc/client";
import { successFeedback } from "#/lib/feedback";

export const Route = createFileRoute("/dashboard/staff/new")({ component: NewStaffPage });
const roles = [{ value: "cashier", label: "Cashier" }, { value: "sales_manager", label: "Sales manager" }, { value: "admin", label: "Admin" }];

function NewStaffPage() {
	const navigate = useNavigate();
	const client = useQueryClient();
	const create = useMutation(orpc.admin.createStaff.mutationOptions());
	const [feedback, setFeedback] = useState<{ kind: "error"; message: string } | null>(null);
	const form = useAppForm({ defaultValues: { name: "", email: "", role: "cashier" as "cashier" | "sales_manager" | "admin" }, onSubmit: async ({ value }) => {
		setFeedback(null);
		const name = value.name.trim();
		const email = value.email.trim().toLowerCase();
		if (name.length < 2) return setFeedback({ kind: "error", message: "Name must contain at least 2 characters." });
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFeedback({ kind: "error", message: "Enter a valid email address." });
		try {
			await create.mutateAsync({ ...value, name, email });
			await client.invalidateQueries({ queryKey: orpc.admin.listStaff.key() });
			successFeedback();
			await navigate({ to: "/dashboard/staff" });
		} catch (cause) {
			setFeedback({ kind: "error", message: cause instanceof Error ? cause.message : "Unable to create staff user." });
		}
	}});
	return <><PageHeader eyebrow="Staff & access" title="Add staff user" description="They will sign in with a code sent to their email." action={<Link to="/dashboard/staff" className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"><ArrowLeft size={15} /> Staff</Link>} />{feedback && <Feedback {...feedback} />}<Card><CardHeader title="User details" description="Choose the smallest role that covers their work." /><form onSubmit={(event) => { event.preventDefault(); form.handleSubmit(); }}><div className="grid gap-4 p-5 md:grid-cols-2"><form.AppField name="name" children={(field) => <field.TextField label="Name" />} /><form.AppField name="email" children={(field) => <field.TextField label="Email" type="email" />} /><form.AppField name="role" children={(field) => <field.SelectField label="Role" options={roles} />} /></div><div className="flex justify-end border-t p-4"><form.AppForm><form.SubmitButton>Add user</form.SubmitButton></form.AppForm></div></form></Card></>;
}
