import {
	createFileRoute,
	getRouteApi,
	useRouter,
} from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	BadgePercent,
	Boxes,
	Layers3,
	PackageCheck,
	Users,
	UtensilsCrossed,
} from 'lucide-react';
import {
	Card,
	CardHeader,
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { useAppForm } from '#/components/admin/app-form';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/')({
	component: OverviewPage,
});

function OverviewPage() {
	const parent = getRouteApi('/dashboard').useLoaderData();
	const query = useQuery({
		...orpc.admin.overview.queryOptions(),
		enabled: Boolean(parent.restaurant),
	});
	if (!parent.restaurant) return <RestaurantSetup />;
	if (query.isPending) return <PageLoading />;
	if (query.isError) {
		return (
			<EmptyState
				icon={<UtensilsCrossed />}
				title={m.overview()}
				description={query.error.message}
				action={
					<button
						type="button"
						onClick={() => query.refetch()}
						className="rounded-lg bg-brand px-4 py-2 text-sm font-bold text-white"
					>
						{m.try_again()}
					</button>
				}
			/>
		);
	}

	const data = query.data;
	const lowStock = data.variants.filter((variant) => variant.stock <= 5).length;
	const activeDiscounts = data.discounts.filter(
		(discount) => discount.isActive,
	).length;
	const stats = [
		{
			label: 'Items',
			value: data.items.length,
			detail: `${data.variants.length} variants`,
			icon: Boxes,
		},
		{
			label: 'Categories',
			value: data.categories.length,
			detail: 'Menu sections',
			icon: Layers3,
		},
		{
			label: 'Low stock',
			value: lowStock,
			detail: '5 units or fewer',
			icon: PackageCheck,
		},
		{
			label: 'Customers',
			value: data.customers.length,
			detail: `${activeDiscounts} active discounts`,
			icon: Users,
		},
	];

	return (
		<>
			<PageHeader
				eyebrow={m.overview()}
				title={m.good_to_see({ name: data.restaurant.name })}
				description={m.overview_description()}
			/>
			<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
				{stats.map(({ label, value, detail, icon: Icon }) => (
					<Card key={label} className="p-5">
						<div className="flex items-start justify-between">
							<div>
								<p className="text-sm font-semibold text-neutral-500">
									{label}
								</p>
								<p className="mt-2 text-3xl font-bold">{value}</p>
							</div>
							<span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand">
								<Icon size={19} />
							</span>
						</div>
						<p className="mt-4 text-xs font-medium text-neutral-400">
							{detail}
						</p>
					</Card>
				))}
			</div>

			<div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
				<Card>
					<CardHeader
						title={m.recent_items()}
						description="Your latest menu inventory"
					/>
					{data.items.length ? (
						<div className="divide-y divide-neutral-100">
							{data.items
								.slice(-5)
								.reverse()
								.map((item) => (
									<div
										key={item.id}
										className="flex items-center gap-4 px-5 py-4"
									>
										{item.imageUrl ? (
											<img
												src={item.imageUrl}
												alt=""
												className="size-11 rounded-xl object-cover"
											/>
										) : (
											<span className="grid size-11 place-items-center rounded-xl bg-neutral-100 text-neutral-400">
												<UtensilsCrossed size={17} />
											</span>
										)}
										<div className="min-w-0 flex-1">
											<p className="truncate text-sm font-bold">
												{item.name.en}
											</p>
											<p className="mt-0.5 text-xs text-neutral-400">
												{
													data.variants.filter(
														(variant) => variant.itemId === item.id,
													).length
												}{' '}
												variants
											</p>
										</div>
										<span
											className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.isAvailable ? 'bg-green-50 text-green-700' : 'bg-neutral-100 text-neutral-500'}`}
										>
											{item.isAvailable ? 'Available' : 'Hidden'}
										</span>
									</div>
								))}
						</div>
					) : (
						<EmptyState
							icon={<Boxes />}
							title={m.no_items_yet()}
							description="Add your first item from Inventory."
						/>
					)}
				</Card>

				<Card>
					<CardHeader
						title="Categories"
						description="How your menu is organized"
					/>
					{data.categories.length ? (
						<div className="flex flex-wrap gap-2 p-5">
							{data.categories.map((category) => (
								<span
									key={category.id}
									className="rounded-full border border-brand/15 bg-brand/5 px-3 py-2 text-sm font-semibold text-brand-dark"
								>
									{category.name.en}
									<span className="ml-2 text-xs text-brand/60">
										{
											data.categoryAssignments.filter(
												(row) => row.categoryId === category.id,
											).length
										}
									</span>
								</span>
							))}
						</div>
					) : (
						<EmptyState
							icon={<Layers3 />}
							title="No categories yet"
							description="Categories make the public menu easier to browse."
						/>
					)}
					<div className="mx-5 mb-5 flex items-center gap-3 rounded-xl bg-[#17211b] p-4 text-white">
						<BadgePercent size={20} className="text-orange-300" />
						<div>
							<p className="text-sm font-bold">
								{activeDiscounts} active discount
								{activeDiscounts === 1 ? '' : 's'}
							</p>
							<p className="text-xs text-white/55">Across your restaurant</p>
						</div>
					</div>
				</Card>
			</div>
		</>
	);
}

function RestaurantSetup() {
	const router = useRouter();
	const queryClient = useQueryClient();
	const mutation = useMutation(
		orpc.admin.setupRestaurant.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries();
				await router.invalidate({ sync: true });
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
			await mutation.mutateAsync(value);
		},
	});
	return (
		<div className="mx-auto max-w-2xl py-6">
			<PageHeader
				eyebrow="Welcome to Jiko"
				title={m.setup_restaurant()}
				description="Start with the basics. You can add items and build your menu immediately after this."
			/>
			{mutation.isError && (
				<div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
					{mutation.error.message}
				</div>
			)}
			<Card>
				<CardHeader
					title="Restaurant details"
					description="This information appears on your public page."
				/>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						form.handleSubmit();
					}}
				>
					<div className="grid gap-4 p-5 md:grid-cols-2">
						<form.AppField
							name="name"
							children={(field) => (
								<field.TextField
									label={m.restaurant_name()}
									placeholder="Marigold Kitchen"
								/>
							)}
						/>
						<p className="self-end rounded-lg bg-neutral-50 p-3 text-sm text-neutral-500">
							Your public URL is generated automatically from the restaurant
							name.
						</p>
						<label className="text-sm font-semibold">
							{m.currency()}
							<input
								value="USD"
								disabled
								className="mt-2 h-11 w-full rounded-lg border border-neutral-200 bg-neutral-100 px-3 text-sm text-neutral-500"
							/>
						</label>
						<div className="md:col-span-2">
							<form.AppField
								name="description"
								children={(field) => (
									<field.TextAreaField
										label={m.description()}
										placeholder="Tell guests what makes your restaurant special."
									/>
								)}
							/>
						</div>
					</div>
					<div className="flex justify-end border-t border-neutral-100 bg-neutral-50/50 p-4">
						<form.AppForm>
							<form.SubmitButton>{m.create_restaurant()}</form.SubmitButton>
						</form.AppForm>
					</div>
				</form>
			</Card>
		</div>
	);
}
