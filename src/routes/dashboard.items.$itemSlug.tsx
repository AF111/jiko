import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	createFileRoute,
	Link,
	notFound,
	useNavigate,
} from '@tanstack/react-router';
import { ArrowLeft, Boxes, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
	EmptyState,
	Feedback,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import {
	destructiveFeedback,
	notifyError,
	notifySuccess,
} from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { ItemForm } from './dashboard.items.index';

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
			queryClient.invalidateQueries({ queryKey: orpc.admin.listItems.key() }),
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
				title={m.unable_load_item()}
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
				eyebrow={m.catalog_items()}
				title={item ? item.name.en : m.new_item()}
				description={
					item ? m.edit_item_description() : m.new_item_description()
				}
				action={
					<Link
						to="/dashboard/items"
						className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"
					>
						<ArrowLeft size={16} /> {m.all_items()}
					</Link>
				}
			/>
			{feedback && <Feedback {...feedback} />}
			<ItemForm
				key={item?.id ?? 'new-item'}
				item={item ?? null}
				data={query.data}
				onCancel={() => navigate({ to: '/dashboard/items' })}
				onSubmit={async (value) => {
					setFeedback(null);
					try {
						if (item) {
							await update.mutateAsync({ ...value, id: item.id });
							await refresh();
							notifySuccess(m.item_saved());
							setFeedback(null);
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
							notifySuccess(m.item_created());
							await navigate({
								to: '/dashboard/items/$itemSlug',
								params: { itemSlug: createdItem.slug },
								replace: true,
							});
						}
					} catch (cause) {
						notifyError(cause, m.unable_save_item());
						setFeedback({
							kind: 'error',
							message:
								cause instanceof Error ? cause.message : m.unable_save_item(),
						});
					}
				}}
				onCreateVariant={async (value) => {
					try {
						await createVariant.mutateAsync(value);
						await refresh();
						notifySuccess(m.variant_added());
						setFeedback(null);
					} catch (cause) {
						notifyError(cause, m.unable_add_variant());
						setFeedback({
							kind: 'error',
							message:
								cause instanceof Error ? cause.message : m.unable_add_variant(),
						});
						throw cause;
					}
				}}
				onCreateVariantGroup={async (value) => {
					await createVariantGroup.mutateAsync(value);
					await refresh();
					notifySuccess(m.variant_group_added());
					setFeedback(null);
				}}
				onUpdateVariantGroup={async (value) => {
					await updateVariantGroup.mutateAsync(value);
					await refresh();
					notifySuccess(m.variant_group_saved());
					setFeedback(null);
				}}
				onDeleteVariantGroup={async (value) => {
					await deleteVariantGroup.mutateAsync(value);
					await refresh();
					notifySuccess(m.variant_group_deleted());
					setFeedback(null);
				}}
				onUpdateVariant={async (value) => {
					try {
						await updateVariant.mutateAsync(value);
						await refresh();
						notifySuccess(m.variant_saved());
						setFeedback(null);
					} catch (cause) {
						notifyError(cause, m.unable_save_variant());
						setFeedback({
							kind: 'error',
							message:
								cause instanceof Error
									? cause.message
									: m.unable_save_variant(),
						});
						throw cause;
					}
				}}
				onDeleteVariant={async (value) => {
					await deleteVariant.mutateAsync(value);
					await refresh();
					notifySuccess(m.variant_deleted());
					setFeedback(null);
				}}
			/>
			{item && (
				<div className="mt-6 rounded-ui border border-accent/30 bg-danger-tint p-5">
					<h2 className="font-bold text-accent">{m.delete_item()}</h2>
					<p className="mt-1 text-sm text-foreground">
						{m.delete_item_description()}
					</p>
					<button
						type="button"
						disabled={remove.isPending}
						onClick={() => setConfirmDelete(true)}
						className="ui-button ui-button--danger mt-4"
					>
						<Trash2 size={15} />{' '}
						{remove.isPending ? m.deleting() : m.delete_item()}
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
							notifySuccess(m.item_deleted());
							await navigate({ to: '/dashboard/items', replace: true });
						} catch (cause) {
							notifyError(cause, m.unable_delete_item());
							setConfirmDelete(false);
							setFeedback({
								kind: 'error',
								message:
									cause instanceof Error
										? cause.message
										: m.unable_delete_item(),
							});
						}
					}}
				/>
			)}
		</>
	);
}
