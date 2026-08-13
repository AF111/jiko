import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { UserCircle } from 'lucide-react';
import { useState } from 'react';
import {
	Card,
	CardHeader,
	EmptyState,
	Feedback,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import {
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { notifySuccess } from '#/lib/feedback';
import { type client as orpcClient, orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/profile')({
	component: ProfilePage,
});

function ProfilePage() {
	const queryClient = useQueryClient();
	const query = useQuery(orpc.admin.profile.queryOptions());
	const update = useMutation(orpc.admin.updateProfile.mutationOptions());
	const generatePin = useMutation(
		orpc.admin.regenerateMyPosPin.mutationOptions(),
	);
	const savePin = useMutation(orpc.admin.updateMyPosPin.mutationOptions());
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<UserCircle />}
				title={m.unable_load_profile()}
				description={query.error.message}
			/>
		);
	return (
		<>
			<PageHeader
				eyebrow={m.account()}
				title={m.my_profile()}
				description={m.profile_description()}
			/>
			{feedback && <Feedback {...feedback} />}
			<div className="space-y-5">
				<ProfileForm
					key={query.data.user.id}
					value={query.data}
					onSubmit={async (value) => {
						try {
							await update.mutateAsync(value);
							await queryClient.invalidateQueries({
								queryKey: orpc.admin.profile.key(),
							});
							notifySuccess(m.profile_saved());
							setFeedback(null);
						} catch (cause) {
							setFeedback({
								kind: 'error',
								message:
									cause instanceof Error
										? cause.message
										: m.unable_save_profile(),
							});
							throw cause;
						}
					}}
				/>
				<Card>
					<CardHeader
						title={m.pos_security_pin()}
						description={m.pos_pin_profile_description()}
					/>
					<PinSettingsForm
						key={query.data.posPinChangedAt?.toISOString() ?? 'new-pin'}
						pin=""
						changedAt={query.data.posPinChangedAt}
						pending={savePin.isPending || generatePin.isPending}
						error={
							savePin.isError
								? savePin.error.message
								: generatePin.isError
									? generatePin.error.message
									: ''
						}
						onSave={async (pin) => {
							await savePin.mutateAsync({ pin });
							await queryClient.invalidateQueries({
								queryKey: orpc.admin.profile.key(),
							});
							notifySuccess(m.pos_pin_saved());
							setFeedback(null);
						}}
						onGenerate={async () => {
							await generatePin.mutateAsync({});
							await queryClient.invalidateQueries({
								queryKey: orpc.admin.profile.key(),
							});
							notifySuccess(m.pin_generated());
						}}
					/>
				</Card>
			</div>
		</>
	);
}

function PinSettingsForm({
	pin,
	changedAt,
	pending,
	error,
	onSave,
	onGenerate,
}: {
	pin: string;
	changedAt: Date | null;
	pending: boolean;
	error: string;
	onSave: (pin: string) => Promise<void>;
	onGenerate: () => Promise<void>;
}) {
	const form = useAppForm({
		defaultValues: { pin },
		onSubmit: async ({ value }) => {
			if (!/^\d{4,8}$/.test(value.pin)) throw new Error(m.cashier_pin_error());
			await onSave(value.pin);
		},
	});
	return (
		<form
			noValidate
			onSubmit={(event) =>
				void submitFormAndFocusFirstError(event, form.handleSubmit)
			}
		>
			<div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
				<form.AppField
					name="pin"
					validators={{
						onChange: ({ value }) =>
							/^\d{4,8}$/.test(value) ? undefined : m.cashier_pin_error(),
					}}
					children={(field) => (
						<field.TextField
							label={m.pos_security_pin()}
							type="password"
							inputMode="numeric"
							maxLength={8}
							autoComplete="new-password"
							revealable
							hint={
								changedAt
									? m.updated_on({
											date: new Date(changedAt).toLocaleDateString(),
										})
									: m.cashier_pin_hint()
							}
						/>
					)}
				/>
				<div className="flex gap-2">
					<button
						type="button"
						disabled={pending}
						onClick={() => void onGenerate()}
						className="h-11 rounded-xl border px-4 text-sm font-bold disabled:opacity-50"
					>
						{m.generate_pin()}
					</button>
					<form.AppForm>
						<form.SubmitButton>{m.save_pos_pin()}</form.SubmitButton>
					</form.AppForm>
				</div>
			</div>
			{error && (
				<p
					role="alert"
					className="border-t border-red-100 bg-red-50 p-4 text-sm font-semibold text-red-700"
				>
					{error}
				</p>
			)}
		</form>
	);
}

function ProfileForm({
	value,
	onSubmit,
}: {
	value: Awaited<ReturnType<typeof orpcClient.admin.profile>>;
	onSubmit: (value: { name: string; image: string }) => Promise<unknown>;
}) {
	const form = useAppForm({
		defaultValues: {
			name: value.user.name,
			image: value.user.image ?? '',
		},
		onSubmit: async ({ value: input }) => onSubmit(input),
	});
	return (
		<Card>
			<CardHeader
				title={m.personal_details()}
				description={m.profile_access_description({
					role: value.role.replace('_', ' '),
					restaurant: value.restaurant.name,
				})}
			/>
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<div className="grid gap-4 p-5 md:grid-cols-2">
					<form.AppField
						name="name"
						validators={{
							onChange: ({ value }) =>
								value.trim().length >= 2 ? undefined : m.staff_name_error(),
						}}
						children={(field) => <field.TextField label={m.name()} />}
					/>
					<label className="text-sm font-semibold">
						{m.email()}
						<input
							value={value.user.email}
							disabled
							className="ui-control mt-2"
						/>
					</label>
					<div className="md:col-span-2">
						<form.AppField
							name="image"
							validators={{
								onChange: ({ value }) =>
									!value.trim() ||
									value.startsWith('/') ||
									URL.canParse(value.trim())
										? undefined
										: m.profile_image_url_invalid(),
							}}
							children={(field) => (
								<field.TextField
									label={m.profile_image_url()}
									hint={m.optional()}
								/>
							)}
						/>
					</div>
				</div>
				<div className="flex justify-end border-t p-4">
					<form.AppForm>
						<form.SubmitButton>{m.save_profile()}</form.SubmitButton>
					</form.AppForm>
				</div>
			</form>
		</Card>
	);
}
