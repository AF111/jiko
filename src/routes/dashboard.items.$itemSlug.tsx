import {
	createFileRoute,
	Link,
	notFound,
	useNavigate,
} from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Boxes, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
	EmptyState,
	Feedback,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { orpc } from '#/orpc/client';
import { ItemForm } from './dashboard.items.index';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { destructiveFeedback, successFeedback } from '#/lib/feedback';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/items/$itemSlug')({
	component: ItemEditorPage,
});

function ItemEditorPage() {
	const { itemSlug } = Route.useParams();
	const navigate = useNavigate({ from: Route.fullPath });
	const queryClient = useQueryClient();
	const query = useQuery(orpc.admin.inventory.queryOptions());
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const refresh = () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: orpc.admin.inventory.key() }),
			queryClient.invalidateQueries({ queryKey: orpc.admin.overview.key() }),
		]);
	const create = useMutation(orpc.admin.createItem.mutationOptions());
	const update = useMutation(orpc.admin.updateItem.mutationOptions());
	const remove = useMutation(orpc.admin.deleteItem.mutationOptions());
	const createVariant = useMutation(orpc.admin.createVariant.mutationOptions());
	const updateVariant = useMutation(orpc.admin.updateVariant.mutationOptions());
	const deleteVariant = useMutation(orpc.admin.deleteVariant.mutationOptions());
	const createVariantGroup = useMutation(
		orpc.admin.createVariantGroup.mutationOptions(),
	);
	const updateVariantGroup = useMutation(
		orpc.admin.updateVariantGroup.mutationOptions(),
	);
	const deleteVariantGroup = useMutation(
		orpc.admin.deleteVariantGroup.mutationOptions(),
	);

	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Boxes />}
				title="Unable to load item"
				description={query.error.message}
			/>
		);
	const item =
		itemSlug === 'new'
			? null
			: query.data.items.find((row) => row.slug === itemSlug);
	if (itemSlug !== 'new' && !item) throw notFound();

	return (
		<>
			<PageHeader
				eyebrow="Catalog / Items"
				title={item ? item.name.en : 'New item'}
				description={
					item
						? 'Edit item details, branch availability, and variants.'
						: 'Create the item first. Its URL slug is generated automatically from the name.'
				}
				action={
					<Link
						to="/dashboard/items"
						className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"
					>
						<ArrowLeft size={16} /> All items
					</Link>
				}
			/>
			{feedback && <Feedback {...feedback} />}
			<ItemForm
				item={item ?? null}
				data={query.data}
				onCancel={() => navigate({ to: '/dashboard/items' })}
				onSubmit={async (value) => {
					setFeedback(null);
					try {
						if (item) {
							await update.mutateAsync({ ...value, id: item.id });
							await refresh();
							successFeedback();
							setFeedback({ kind: 'success', message: 'Item saved' });
						} else {
							const created = await create.mutateAsync(value);
							await refresh();
							const data = await queryClient.fetchQuery(
								orpc.admin.inventory.queryOptions(),
							);
							const createdItem = data.items.find(
								(row) => row.id === created.id,
							);
							if (!createdItem)
								throw new Error('Item was created but could not be reloaded');
							successFeedback();
							await navigate({
								to: '/dashboard/items/$itemSlug',
								params: { itemSlug: createdItem.slug },
								replace: true,
							});
						}
					} catch (cause) {
						setFeedback({
							kind: 'error',
							message:
								cause instanceof Error ? cause.message : 'Unable to save item',
						});
					}
				}}
				onCreateVariant={async (value) => {
					try {
						await createVariant.mutateAsync(value);
						await refresh();
						successFeedback();
						setFeedback({ kind: 'success', message: 'Variant added' });
					} catch (cause) {
						setFeedback({
							kind: 'error',
							message:
								cause instanceof Error
									? cause.message
									: 'Unable to add variant',
						});
						throw cause;
					}
				}}
				onCreateVariantGroup={async (value) => {
					await createVariantGroup.mutateAsync(value);
					await refresh();
					setFeedback({ kind: 'success', message: 'Variant group added' });
				}}
				onUpdateVariantGroup={async (value) => {
					await updateVariantGroup.mutateAsync(value);
					await refresh();
					setFeedback({ kind: 'success', message: 'Variant group saved' });
				}}
				onDeleteVariantGroup={async (value) => {
					await deleteVariantGroup.mutateAsync(value);
					await refresh();
					setFeedback({ kind: 'success', message: 'Variant group deleted' });
				}}
				onUpdateVariant={async (value) => {
					try {
						await updateVariant.mutateAsync(value);
						await refresh();
						successFeedback();
						setFeedback({ kind: 'success', message: 'Variant saved' });
					} catch (cause) {
						setFeedback({
							kind: 'error',
							message:
								cause instanceof Error
									? cause.message
									: 'Unable to save variant',
						});
						throw cause;
					}
				}}
				onDeleteVariant={async (value) => {
					await deleteVariant.mutateAsync(value);
					await refresh();
					successFeedback();
					setFeedback({ kind: 'success', message: 'Variant deleted' });
				}}
			/>
			{item && (
				<div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5">
					<h2 className="font-bold text-red-800">Delete item</h2>
					<p className="mt-1 text-sm text-red-700">
						This permanently removes the item, its variants, and branch
						assignments.
					</p>
					<button
						type="button"
						disabled={remove.isPending}
						onClick={() => setConfirmDelete(true)}
						className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-bold text-white disabled:opacity-50"
					>
						<Trash2 size={15} />{' '}
						{remove.isPending ? 'Deleting…' : 'Delete item'}
					</button>
				</div>
			)}
			{item && (
				<DeleteConfirmDialog
					open={confirmDelete}
					entityName={item.name.en}
					title={m.delete_item()}
					description={m.delete_item_description()}
					pending={remove.isPending}
					onCancel={() => setConfirmDelete(false)}
					onConfirm={async () => {
						try {
							await remove.mutateAsync({ id: item.id });
							destructiveFeedback();
							await refresh();
							successFeedback();
							await navigate({ to: '/dashboard/items', replace: true });
						} catch (cause) {
							setConfirmDelete(false);
							setFeedback({
								kind: 'error',
								message:
									cause instanceof Error
										? cause.message
										: 'Unable to delete item',
							});
						}
					}}
				/>
			)}
		</>
	);
}
