import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserCircle } from "lucide-react";
import { useState } from "react";
import { useAppForm } from "#/components/admin/app-form";
import { Card, CardHeader, EmptyState, Feedback, PageHeader, PageLoading } from "#/components/admin/admin-ui";
import { client as orpcClient, orpc } from "#/orpc/client";
import { successFeedback } from "#/lib/feedback";

export const Route = createFileRoute("/dashboard/profile")({ component: ProfilePage });

function ProfilePage() {
	const queryClient = useQueryClient();
	const query = useQuery(orpc.admin.profile.queryOptions());
	const update = useMutation(orpc.admin.updateProfile.mutationOptions());
	const [feedback, setFeedback] = useState<{ kind: "success" | "error"; message: string } | null>(null);
	if (query.isPending) return <PageLoading />;
	if (query.isError) return <EmptyState icon={<UserCircle />} title="Unable to load profile" description={query.error.message} />;
	return <>
		<PageHeader eyebrow="Account" title="My profile" description="Manage your personal details and review your restaurant access." />
		{feedback && <Feedback {...feedback} />}
		<ProfileForm key={query.data.user.id} value={query.data} onSubmit={async (value) => {
			try {
				await update.mutateAsync(value);
				await queryClient.invalidateQueries({ queryKey: orpc.admin.profile.key() });
				successFeedback();
				setFeedback({ kind: "success", message: "Profile saved" });
			} catch (cause) {
				setFeedback({ kind: "error", message: cause instanceof Error ? cause.message : "Unable to save profile" });
			}
		}} />
	</>;
}

function ProfileForm({ value, onSubmit }: { value: Awaited<ReturnType<typeof orpcClient.admin.profile>>; onSubmit: (value: { name: string; image: string }) => Promise<unknown> }) {
	const form = useAppForm({ defaultValues: { name: value.user.name, image: value.user.image ?? "" }, onSubmit: async ({ value: input }) => onSubmit(input) });
	return <Card><CardHeader title="Personal details" description={`${value.role.replace("_", " ")} access at ${value.restaurant.name}`} /><form onSubmit={(event) => { event.preventDefault(); form.handleSubmit(); }}>
		<div className="grid gap-4 p-5 md:grid-cols-2"><form.AppField name="name" children={(field) => <field.TextField label="Name" />} /><label className="text-sm font-semibold">Email<input value={value.user.email} disabled className="mt-2 h-11 w-full rounded-lg border bg-neutral-100 px-3 text-sm text-neutral-500" /></label><div className="md:col-span-2"><form.AppField name="image" children={(field) => <field.TextField label="Profile image URL" hint="Optional." />} /></div></div>
		<div className="flex justify-end border-t p-4"><form.AppForm><form.SubmitButton>Save profile</form.SubmitButton></form.AppForm></div>
	</form></Card>;
}
