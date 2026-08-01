import {
	useInfiniteQuery,
	useMutation,
	useQueryClient,
} from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
	Boxes,
	Check,
	Layers3,
	Pencil,
	Plus,
	Search,
	Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import {
	Card,
	CardHeader,
	EmptyState,
	FormError,
	InfiniteListFooter,
	ListToolbar,
	PageHeader,
	PageLoading,
	buttonClassName,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import {
	fieldErrorMessage,
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { ImageUpload } from '#/components/admin/image-upload';
import { LocalizedTextField } from '#/components/admin/localized-text-field';
import { BlurHashPlaceholder } from '#/components/blurhash-placeholder';
import { ResponsiveImage } from '#/components/responsive-image';
import { errorMessage } from '#/lib/errors';
import { notifyError, notifySuccess } from '#/lib/feedback';
import type { LocalizedText } from '#/lib/localized-text';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/categories/')({
	validateSearch: z.object({
		q: z.string().optional().catch(''),
		image: z.enum(['all', 'with', 'without']).optional().catch('all'),
	}),
	component: CategoriesPage,
});

function CategoriesPage() {
	const client = useQueryClient();
	const [sort, setSort] = useState<'updated_desc' | 'name_asc'>('updated_desc');
	const [sortReady, setSortReady] = useState(false);
	useEffect(() => {
		const stored = window.localStorage.getItem('jiko:catalog:categories:sort');
		if (stored === 'updated_desc' || stored === 'name_asc') setSort(stored);
		setSortReady(true);
	}, []);
	useEffect(() => {
		if (sortReady)
			window.localStorage.setItem('jiko:catalog:categories:sort', sort);
	}, [sort, sortReady]);
	const routeSearch = Route.useSearch();
	const search = {
		q: routeSearch.q ?? '',
		image: routeSearch.image ?? 'all',
	};
	const navigate = Route.useNavigate();
	const debouncedSearch = useDebouncedValue(search.q);
	const query = useInfiniteQuery(
		orpc.admin.listCategories.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 20,
				search: debouncedSearch,
				image: search.image,
				sort,
			}),
			initialPageParam: null,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			placeholderData: (previous) => previous,
		}),
	);
	const refresh = () =>
		Promise.all([
			client.invalidateQueries({ queryKey: orpc.admin.inventory.key() }),
			client.invalidateQueries({ queryKey: orpc.admin.listCategories.key() }),
			client.invalidateQueries({ queryKey: orpc.admin.overview.key() }),
		]);
	const remove = useMutation(
		orpc.admin.deleteCategory.mutationOptions({
			onSuccess: async () => {
				await refresh();
				notifySuccess(m.category_deleted());
			},
			onError: (error) => notifyError(error, m.unable_delete_category()),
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
						className={buttonClassName({ variant: 'primary' })}
					>
						<Plus size={16} /> {m.new_category()}
					</Link>
				}
			/>
			<Card>
				<CardHeader
					title={m.all_categories()}
					description={`${query.data.pages[0]?.total ?? 0} categories`}
				/>
				<ListToolbar
					pending={query.isFetching && !query.isFetchingNextPage}
					search={search.q}
					onSearchChange={(q) =>
						void navigate({
							search: (previous) => ({ ...previous, q }),
							replace: true,
						})
					}
					placeholder={m.search_categories()}
					filters={[
						{
							label: m.sort_by(),
							value: sort,
							onChange: (value) =>
								setSort(value as 'updated_desc' | 'name_asc'),
							options: [
								{ value: 'updated_desc', label: m.latest_edited() },
								{ value: 'name_asc', label: m.name_a_z() },
							],
						},
						{
							label: m.all_images(),
							value: search.image,
							onChange: (image) =>
								void navigate({
									search: (previous) => ({
										...previous,
										image: image as typeof search.image,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_images() },
								{ value: 'with', label: m.with_image() },
								{ value: 'without', label: m.without_image() },
							],
						},
					]}
					onReset={() => {
						setSort('updated_desc');
						void navigate({ search: { q: '', image: 'all' }, replace: true });
					}}
				/>
				{query.data.pages.flatMap((page) => page.items).length ? (
					<div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
						{query.data.pages
							.flatMap((page) => page.items)
							.map((category) => (
								<div
									key={category.id}
									className="overflow-hidden rounded-ui border border-ui-border bg-surface"
								>
									{category.imageUrl ? (
										<div className="relative h-28 overflow-hidden bg-neutral-50">
											<BlurHashPlaceholder
												hash={category.imageBlurHash}
												className="absolute inset-0 size-full scale-110 object-cover blur-md"
											/>
											<ResponsiveImage
												src={category.imageUrl}
												imageSlot="category-card"
												alt=""
												loading="lazy"
												className="relative size-full object-contain p-1"
											/>
										</div>
									) : (
										<div className="grid h-28 place-items-center bg-neutral-100 text-neutral-400">
											<Layers3 size={24} />
										</div>
									)}
									<div className="flex items-center gap-3 p-4">
										<div className="min-w-0 flex-1">
											<p className="truncate font-bold">{category.name.en}</p>
											{category.name.so && (
												<p className="mt-1 truncate text-xs text-muted">
													{category.name.so}
												</p>
											)}
											{category.description.en && (
												<p className="mt-2 line-clamp-2 text-xs text-muted">
													{category.description.en}
												</p>
											)}
											<p className="mt-1 font-mono text-xs font-bold text-muted">
												{category.code}
											</p>
											<p className="mt-1 text-xs text-muted">
												{category.itemCount} items
											</p>
										</div>
										<Link
											to="/dashboard/categories/$categorySlug"
											params={{ categorySlug: category.slug }}
											className="ui-icon-button size-8"
										>
											<Pencil size={14} />
										</Link>
										<button
											type="button"
											disabled={remove.isPending}
											onClick={() => {
												if (
													confirm(
														`Delete ${category.name.en}? Items will become uncategorized.`,
													)
												)
													remove.mutate({ id: category.id });
											}}
											className="ui-icon-button size-8 border-accent/40 text-accent disabled:opacity-50"
										>
											<Trash2 size={14} />
										</button>
									</div>
								</div>
							))}
					</div>
				) : (
					<EmptyState
						icon={search.q || search.image !== 'all' ? <Search /> : <Layers3 />}
						title={
							search.q || search.image !== 'all'
								? m.no_filtered_results()
								: m.no_categories()
						}
						description={
							search.q || search.image !== 'all'
								? m.adjust_filters_hint()
								: m.no_categories_description()
						}
					/>
				)}
				<InfiniteListFooter
					hasNextPage={query.hasNextPage}
					isFetchingNextPage={query.isFetchingNextPage}
					fetchNextPage={query.fetchNextPage}
					shown={query.data.pages.flatMap((page) => page.items).length}
					total={query.data.pages[0]?.total ?? 0}
				/>
			</Card>
		</>
	);
}

export function CategoryForm({
	value,
	items,
	onCancel,
	onSubmit,
}: {
	value: {
		id?: string;
		name: LocalizedText;
		description: LocalizedText;
		imageUrl: string;
		imageBlurHash: string;
		itemIds: string[];
	};
	items: Array<{ id: string; name: LocalizedText }>;
	onCancel: () => void;
	onSubmit: (value: {
		name: LocalizedText;
		description: LocalizedText;
		imageUrl: string;
		imageBlurHash: string;
		itemIds: string[];
	}) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useAppForm({
		defaultValues: {
			name: value.name,
			description: value.description,
			imageUrl: value.imageUrl,
			imageBlurHash: value.imageBlurHash,
			itemIds: value.itemIds,
		},
		onSubmit: async ({ value: input }) => {
			setSubmitError(null);
			try {
				await onSubmit({
					...input,
					name: {
						en: input.name.en.trim(),
						...(input.name.so?.trim() ? { so: input.name.so.trim() } : {}),
					},
				});
			} catch (cause) {
				notifyError(cause, m.unable_save_category());
				setSubmitError(errorMessage(cause, m.unable_save_category()));
			}
		},
	});
	return (
		<Card className="mb-6 border-brand/20">
			<CardHeader title={value.id ? 'Edit category' : 'New category'} />
			<FormError message={submitError} />
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<div className="grid gap-5 p-5 md:grid-cols-2">
					<div className="md:col-span-2">
						<form.AppField
							name="name"
							validators={{
								onChange: ({ value }) =>
									value.en.trim() ? undefined : m.category_name_required(),
							}}
							children={(field) => (
								<LocalizedTextField
									id={field.name}
									label={m.category_name()}
									value={field.state.value}
									onChange={field.handleChange}
									onBlur={field.handleBlur}
									error={fieldErrorMessage(field.state.meta.errors)}
									maxLength={60}
								/>
							)}
						/>
					</div>
					<div className="md:col-span-2">
						<form.AppField
							name="description"
							children={(field) => (
								<LocalizedTextField
									id={field.name}
									label={m.description()}
									value={field.state.value}
									onChange={field.handleChange}
									onBlur={field.handleBlur}
									error={fieldErrorMessage(field.state.meta.errors)}
									multiline
									maxLength={400}
									englishRequired={false}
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
									onChange={(url, blurHash) => {
										field.handleChange(url);
										form.setFieldValue('imageBlurHash', blurHash ?? '');
									}}
									scope="categories"
									label={m.category_image()}
								/>
							)}
						/>
					</div>
					<div className="md:col-span-2">
						<p className="mb-2 text-sm font-semibold">Assigned items</p>
						<form.AppField
							name="itemIds"
							children={(field) => (
								<ItemAssignmentPicker
									items={items}
									value={field.state.value}
									onChange={field.handleChange}
								/>
							)}
						/>
					</div>
				</div>
				<div className="flex justify-end gap-2 border-t border-ui-border p-4">
					<button
						type="button"
						onClick={onCancel}
						className="ui-button ui-button--secondary"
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

function ItemAssignmentPicker({
	items,
	value,
	onChange,
}: {
	items: Array<{ id: string; name: LocalizedText }>;
	value: string[];
	onChange: (value: string[]) => void;
}) {
	const [search, setSearch] = useState('');
	const normalizedSearch = search.trim().toLowerCase();
	const visibleItems = items.filter(
		(item) =>
			!normalizedSearch ||
			item.name.en.toLowerCase().includes(normalizedSearch) ||
			item.name.so?.toLowerCase().includes(normalizedSearch),
	);
	return (
		<div className="overflow-hidden rounded-ui border border-ui-border">
			<label className="flex items-center gap-2 border-b border-ui-border px-3">
				<Search size={15} className="text-muted" />
				<input
					type="search"
					value={search}
					onChange={(event) => setSearch(event.target.value)}
					placeholder="Search items…"
					className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
				/>
				<span className="text-xs font-semibold text-muted">
					{value.length} selected
				</span>
			</label>
			<div className="max-h-72 overflow-y-auto p-2">
				{visibleItems.map((item) => {
					const selected = value.includes(item.id);
					return (
						<button
							key={item.id}
							type="button"
							onClick={() =>
								onChange(
									selected
										? value.filter((id) => id !== item.id)
										: [...value, item.id],
								)
							}
							className="flex w-full items-center gap-3 rounded-ui px-3 py-2 text-left hover:bg-surface-muted"
						>
							<span
								className={`grid size-5 place-items-center rounded border ${
									selected
										? 'border-brand bg-brand text-white'
										: 'border-ui-border'
								}`}
							>
								{selected && <Check size={13} />}
							</span>
							<Boxes size={15} className="text-muted" />
							<span className="min-w-0 flex-1 truncate text-sm font-semibold">
								{item.name.en}
							</span>
						</button>
					);
				})}
				{visibleItems.length === 0 && (
					<p className="px-3 py-8 text-center text-sm text-muted">
						No items found
					</p>
				)}
			</div>
		</div>
	);
}
