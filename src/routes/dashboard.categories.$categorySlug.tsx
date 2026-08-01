import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	createFileRoute,
	Link,
	notFound,
	useNavigate,
} from '@tanstack/react-router';
import { ArrowLeft, Layers3 } from 'lucide-react';
import {
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { orpc } from '#/orpc/client';
import { notifySuccess } from '#/lib/feedback';
import { m } from '#/paraglide/messages';
import { CategoryForm } from './dashboard.categories.index';

export const Route = createFileRoute('/dashboard/categories/$categorySlug')({
	component: CategoryEditorPage,
});

function CategoryEditorPage() {
	const { categorySlug } = Route.useParams();
	const navigate = useNavigate({ from: Route.fullPath });
	const client = useQueryClient();
	const query = useQuery(orpc.admin.inventory.queryOptions());
	const create = useMutation(orpc.admin.createCategory.mutationOptions());
	const update = useMutation(orpc.admin.updateCategory.mutationOptions());
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Layers3 />}
				title="Unable to load category"
				description={query.error.message}
			/>
		);
	const category =
		categorySlug === 'new'
			? null
			: query.data.categories.find((row) => row.slug === categorySlug);
	if (categorySlug !== 'new' && !category) throw notFound();
	return (
		<>
			<PageHeader
				eyebrow="Catalog / Categories"
				title={category?.name.en ?? 'New category'}
				description="The URL slug is generated automatically from the category name."
				action={
					<Link
						to="/dashboard/categories"
						className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"
					>
						<ArrowLeft size={16} /> All categories
					</Link>
				}
			/>
			<CategoryForm
				value={{
					id: category?.id,
					name: category?.name ?? { en: '' },
					description: category?.description ?? { en: '' },
					imageUrl: category?.imageUrl ?? '',
					imageBlurHash: category?.imageBlurHash ?? '',
					itemIds: category
						? query.data.categoryAssignments
								.filter((row) => row.categoryId === category.id)
								.map((row) => row.itemId)
						: [],
				}}
				items={query.data.items}
				onCancel={() => navigate({ to: '/dashboard/categories' })}
				onSubmit={async (value) => {
					if (category) await update.mutateAsync({ ...value, id: category.id });
					else await create.mutateAsync(value);
					await client.invalidateQueries({
						queryKey: orpc.admin.inventory.key(),
					});
					await client.invalidateQueries({
						queryKey: orpc.admin.listCategories.key(),
					});
					await client.invalidateQueries({
						queryKey: orpc.admin.overview.key(),
					});
					notifySuccess(m.category_saved());
					await navigate({ to: '/dashboard/categories' });
				}}
			/>
		</>
	);
}
