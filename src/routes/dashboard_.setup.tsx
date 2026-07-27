import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router';
import { Card, CardHeader, PageHeader } from '#/components/admin/admin-ui';
import {
	onChangeValidator,
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { getDashboard, getSessionUser } from '#/data/restaurants.functions';
import { notifySuccess } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard_/setup')({
	beforeLoad: async () => {
		const sessionUser = await getSessionUser();
		if (!sessionUser) {
			throw redirect({ to: '/login' });
		}
		if (sessionUser.posLocked) throw redirect({ to: '/pos' });
		const dashboard = await getDashboard();
		if (dashboard.restaurant) {
			throw redirect({ to: '/dashboard' });
		}
	},
	component: RestaurantSetupPage,
});

function RestaurantSetupPage() {
	const router = useRouter();
	const queryClient = useQueryClient();
	const mutation = useMutation(
		orpc.admin.setupRestaurant.mutationOptions({
			onSuccess: async () => {
				notifySuccess(m.restaurant_details_saved());
				await queryClient.invalidateQueries();
				await router.invalidate({ sync: true });
				await router.navigate({ to: '/dashboard' });
			},
		}),
	);
	const form = useAppForm({
		defaultValues: {
			name: '',
			description: '',
			currency: 'USD',
		},
		onSubmit: async ({ value }) => {
			try {
				await mutation.mutateAsync({
					...value,
					name: value.name.trim(),
					description: value.description.trim(),
				});
			} catch {
				// The mutation renders its exact server validation message inline.
			}
		},
	});

	return (
		<div className="mx-auto max-w-2xl py-6">
			<PageHeader
				eyebrow={m.setup_welcome()}
				title={m.setup_restaurant()}
				description={m.setup_restaurant_description()}
			/>

			{mutation.isError && (
				<div
					role="alert"
					className="mb-5 rounded-ui border border-primary/35 bg-danger-tint p-3 text-sm font-semibold text-primary"
				>
					{mutation.error.message}
				</div>
			)}

			<Card>
				<CardHeader
					title={m.restaurant_details()}
					description={m.restaurant_details_public_description()}
				/>
				<form
					onSubmit={(event) =>
						void submitFormAndFocusFirstError(event, form.handleSubmit)
					}
				>
					<div className="grid gap-4 p-5 md:grid-cols-2">
						<form.AppField
							name="name"
							validators={onChangeValidator((value: string) =>
								value.trim().length < 2
									? m.restaurant_name_required()
									: undefined,
							)}
							children={(field) => (
								<field.TextField
									label={m.restaurant_name()}
									placeholder={m.restaurant_name_placeholder()}
									hint={m.public_url_generated_hint()}
								/>
							)}
						/>

						<label className="text-sm font-semibold text-foreground">
							{m.currency()}
							<input
								value="USD"
								disabled
								aria-describedby="setup-currency-hint"
								className="ui-control mt-2"
							/>
							<span
								id="setup-currency-hint"
								className="ui-field-feedback text-muted"
							>
								{m.currency_fixed_hint()}
							</span>
						</label>

						<div className="md:col-span-2">
							<form.AppField
								name="description"
								children={(field) => (
									<field.TextAreaField
										label={m.description()}
										placeholder={m.restaurant_description_placeholder()}
										maxLength={500}
									/>
								)}
							/>
						</div>
					</div>

					<div className="flex justify-end border-t border-ui-border bg-surface-muted p-4">
						<form.AppForm>
							<form.SubmitButton>{m.create_restaurant()}</form.SubmitButton>
						</form.AppForm>
					</div>
				</form>
			</Card>
		</div>
	);
}
