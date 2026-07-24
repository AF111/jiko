import { createFileRoute, Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers3, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAppForm } from '#/components/admin/app-form';
import {
	Card,
	CardHeader,
	EmptyState,
	Feedback,
	FormError,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { ImageUpload } from '#/components/admin/image-upload';
import { LocalizedTextField } from '#/components/admin/localized-text-field';
import { orpc } from '#/orpc/client';
import { errorMessage } from '#/lib/errors';
import type { LocalizedText } from '#/lib/localized-text';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/categories/')({
	component: CategoriesPage,
});

function CategoriesPage() {
	const client = useQueryClient();
	const query = useQuery(orpc.admin.inventory.queryOptions());
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const refresh = () =>
		Promise.all([
			client.invalidateQueries({ queryKey: orpc.admin.inventory.key() }),
			client.invalidateQueries({ queryKey: orpc.admin.overview.key() }),
		]);
	const remove = useMutation(
		orpc.admin.deleteCategory.mutationOptions({
			onSuccess: async () => {
				await refresh();
				setFeedback({
					kind: 'success',
					message: 'Category deleted. Its items are now uncategorized.',
				});
			},
			onError: (error) =>
				setFeedback({ kind: 'error', message: error.message }),
		}),
	);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Layers3 />}
				title={m.unable_load_categories()}
				description={query.error.message}
			/>
		);
	return (
		<>
			<PageHeader
				eyebrow={m.inventory()}
				title={m.categories()}
				description={m.categories_description()}
				action={
					<Link
						to="/dashboard/categories/$categorySlug"
						params={{ categorySlug: 'new' }}
						className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white"
					>
						<Plus size={16} /> {m.new_category()}
					</Link>
				}
			/>
			{feedback && <Feedback {...feedback} />}
			<Card>
				<CardHeader
					title={m.all_categories()}
					description={`${query.data.categories.length} categories`}
				/>
				{query.data.categories.length ? (
					<div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
						{query.data.categories.map((category) => (
							<div
								key={category.id}
								className="overflow-hidden rounded-xl border border-neutral-200"
							>
								{category.imageUrl ? (
									<img
										src={category.imageUrl}
										alt=""
										className="h-28 w-full object-cover"
									/>
								) : (
									<div className="grid h-28 place-items-center bg-neutral-100 text-neutral-400">
										<Layers3 size={24} />
									</div>
								)}
								<div className="flex items-center gap-3 p-4">
									<div className="min-w-0 flex-1">
										<p className="truncate font-bold">{category.name.en}</p>
										{category.name.so && (
											<p className="mt-0.5 truncate text-xs text-neutral-400">
												{category.name.so}
											</p>
										)}
										<p className="mt-0.5 font-mono text-[10px] font-bold text-neutral-400">
											{category.code}
										</p>
										<p className="mt-1 text-xs text-neutral-400">
											{
												query.data.categoryAssignments.filter(
													(row) => row.categoryId === category.id,
												).length
											}{' '}
											items
										</p>
									</div>
									<Link
										to="/dashboard/categories/$categorySlug"
										params={{ categorySlug: category.slug }}
										className="grid size-8 place-items-center rounded-lg border"
									>
										<Pencil size={14} />
									</Link>
									<button
										type="button"
										onClick={() => {
											if (
												confirm(
													`Delete ${category.name.en}? Items will become uncategorized.`,
												)
											)
												remove.mutate({ id: category.id });
										}}
										className="grid size-8 place-items-center rounded-lg border border-red-100 text-red-600"
									>
										<Trash2 size={14} />
									</button>
								</div>
							</div>
						))}
					</div>
				) : (
					<EmptyState
						icon={<Layers3 />}
						title={m.no_categories()}
						description={m.no_categories_description()}
					/>
				)}
			</Card>
		</>
	);
}

export function CategoryForm({
	value,
	onCancel,
	onSubmit,
}: {
	value: { id?: string; name: LocalizedText; imageUrl: string };
	onCancel: () => void;
	onSubmit: (value: {
		name: LocalizedText;
		imageUrl: string;
	}) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useAppForm({
		defaultValues: { name: value.name, imageUrl: value.imageUrl },
		onSubmit: async ({ value: input }) => {
			setSubmitError(null);
			if (!input.name.en.trim())
				return setSubmitError(m.category_name_required());
			try {
				await onSubmit({
					...input,
					name: {
						en: input.name.en.trim(),
						...(input.name.so?.trim() ? { so: input.name.so.trim() } : {}),
					},
				});
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_category()));
			}
		},
	});
	return (
		<Card className="mb-6 border-brand/20">
			<CardHeader title={value.id ? 'Edit category' : 'New category'} />
			<FormError message={submitError} />
			<form
				onSubmit={(event) => {
					event.preventDefault();
					form.handleSubmit();
				}}
			>
				<div className="grid gap-5 p-5 md:grid-cols-2">
					<div className="md:col-span-2">
						<form.AppField
							name="name"
							children={(field) => (
								<LocalizedTextField
									label={m.category_name()}
									value={field.state.value}
									onChange={field.handleChange}
									maxLength={60}
								/>
							)}
						/>
					</div>
					<div className="md:col-span-2">
						<form.AppField
							name="imageUrl"
							children={(field) => (
								<ImageUpload
									value={field.state.value}
									onChange={field.handleChange}
									scope="categories"
									label={m.category_image()}
								/>
							)}
						/>
					</div>
				</div>
				<div className="flex justify-end gap-2 border-t p-4">
					<button
						type="button"
						onClick={onCancel}
						className="rounded-lg border px-4 text-sm font-bold"
					>
						{m.cancel()}
					</button>
					<form.AppForm>
						<form.SubmitButton>{m.save_category()}</form.SubmitButton>
					</form.AppForm>
				</div>
			</form>
		</Card>
	);
}
