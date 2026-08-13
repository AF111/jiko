import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
	Boxes,
	Check,
	ChevronDown,
	PackageOpen,
	Pencil,
	Plus,
	Search,
	X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import {
	Button,
	Card,
	CardHeader,
	EmptyState,
	FormError,
	InfiniteListFooter,
	ListToolbar,
	PageHeader,
	PageLoading,
	StatusBadge,
	Switch,
	buttonClassName,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import {
	fieldErrorMessage,
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { ImageUpload } from '#/components/admin/image-upload';
import { LocalizedTextField } from '#/components/admin/localized-text-field';
import { BlurHashPlaceholder } from '#/components/blurhash-placeholder';
import { ResponsiveImage } from '#/components/responsive-image';
import type { VariantDisplayType } from '#/lib/business-rules';
import { destructiveFeedback, successFeedback } from '#/lib/feedback';
import type { LocalizedText } from '#/lib/localized-text';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/items/')({
	validateSearch: z.object({
		q: z.string().optional().catch(''),
		status: z
			.enum(['all', 'visible', 'hidden', 'out_of_stock'])
			.optional()
			.catch('all'),
		inventory: z.enum(['all', 'tracked', 'untracked']).optional().catch('all'),
		category: z.string().optional().catch('all'),
	}),
	component: ItemsPage,
});

function ItemsPage() {
	const [sort, setSort] = useState<'updated_desc' | 'name_asc'>('updated_desc');
	const [sortReady, setSortReady] = useState(false);
	useEffect(() => {
		const stored = window.localStorage.getItem('jiko:catalog:items:sort');
		if (stored === 'updated_desc' || stored === 'name_asc') setSort(stored);
		setSortReady(true);
	}, []);
	useEffect(() => {
		if (sortReady) window.localStorage.setItem('jiko:catalog:items:sort', sort);
	}, [sort, sortReady]);
	const routeSearch = Route.useSearch();
	const search = {
		q: routeSearch.q ?? '',
		status: routeSearch.status ?? 'all',
		inventory: routeSearch.inventory ?? 'all',
		category: routeSearch.category ?? 'all',
	};
	const navigate = Route.useNavigate();
	// Keep typing local. Updating route search state on every keypress can
	// interrupt focus while the route and infinite query are reconciling.
	const [searchInput, setSearchInput] = useState(search.q);
	const lastSubmittedSearch = useRef<string | null>(null);
	const debouncedSearch = useDebouncedValue(searchInput);
	useEffect(() => {
		if (search.q === lastSubmittedSearch.current) {
			lastSubmittedSearch.current = null;
			return;
		}
		setSearchInput(search.q);
	}, [search.q]);
	useEffect(() => {
		if (debouncedSearch === search.q) return;
		lastSubmittedSearch.current = debouncedSearch;
		void navigate({
			search: (previous) => ({ ...previous, q: debouncedSearch }),
			replace: true,
		});
	}, [debouncedSearch, navigate, search.q]);
	const query = useInfiniteQuery(
		orpc.admin.listItems.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 20,
				search: debouncedSearch,
				status: search.status,
				inventory: search.inventory,
				categoryId: search.category === 'all' ? undefined : search.category,
				sort,
			}),
			initialPageParam: null,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			placeholderData: (previous) => previous,
		}),
	);
	const categoriesQuery = useQuery(
		orpc.admin.listItemCategoryFilters.queryOptions(),
	);
	if (query.isPending || categoriesQuery.isPending) return <PageLoading />;
	const loadError = query.error ?? categoriesQuery.error;
	if (loadError)
		return (
			<EmptyState
				icon={<Boxes />}
				title={m.unable_load_items()}
				description={loadError.message}
			/>
		);
	if (!query.data || !categoriesQuery.data) return <PageLoading />;
	return (
		<>
			<PageHeader
				eyebrow={m.catalog()}
				title={m.items()}
				description="Manage an item and its variants together. Prices are stored as integer cents and displayed in USD."
				action={
					<Link
						to="/dashboard/items/$itemSlug"
						params={{ itemSlug: 'new' }}
						className={buttonClassName({ variant: 'primary' })}
					>
						<Plus size={16} /> New item
					</Link>
				}
			/>
			<Card>
				<CardHeader
					title={m.items()}
					description={`${query.data.pages[0]?.total ?? 0} items`}
				/>
				<ListToolbar
					pending={query.isFetching && !query.isFetchingNextPage}
					search={searchInput}
					onSearchChange={setSearchInput}
					placeholder={m.search_items()}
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
							label: m.all_statuses(),
							value: search.status,
							onChange: (status) =>
								void navigate({
									search: (previous) => ({
										...previous,
										status: status as typeof search.status,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_statuses() },
								{ value: 'visible', label: m.visible() },
								{ value: 'hidden', label: m.hidden() },
								{ value: 'out_of_stock', label: m.out_of_stock() },
							],
						},
						{
							label: m.all_inventory(),
							value: search.inventory,
							onChange: (inventory) =>
								void navigate({
									search: (previous) => ({
										...previous,
										inventory: inventory as typeof search.inventory,
									}),
									replace: true,
								}),
							options: [
								{ value: 'all', label: m.all_inventory() },
								{ value: 'tracked', label: m.stock_tracked() },
								{ value: 'untracked', label: m.stock_not_tracked() },
							],
						},
					]}
					onReset={() => {
						setSort('updated_desc');
						setSearchInput('');
						lastSubmittedSearch.current = '';
						void navigate({
							search: {
								q: '',
								status: 'all',
								inventory: 'all',
								category: 'all',
							},
							replace: true,
						});
					}}
				/>
				<div className="flex flex-wrap gap-2 border-b border-ui-border px-4 py-3">
					{[{ id: 'all', name: { en: 'All' } }, ...categoriesQuery.data].map(
						(category) => {
							const selected = search.category === category.id;
							return (
								<button
									key={category.id}
									type="button"
									aria-pressed={selected}
									onClick={() =>
										void navigate({
											search: (previous) => ({
												...previous,
												category: category.id,
											}),
											replace: true,
										})
									}
									className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
										selected
											? 'border-brand bg-brand text-white'
											: 'border-ui-border bg-surface text-muted hover:border-ui-border-strong hover:text-foreground'
									}`}
								>
									{category.name.en}
								</button>
							);
						},
					)}
				</div>
				{query.data.pages.flatMap((page) => page.items).length ? (
					<div className="divide-y divide-neutral-100">
						{query.data.pages
							.flatMap((page) => page.items)
							.map((item) => (
								<div
									key={item.id}
									className="flex items-center gap-4 px-4 py-4"
								>
									{item.imageUrl ? (
										<span className="relative block size-12 shrink-0 overflow-hidden rounded-xl bg-neutral-50">
											<BlurHashPlaceholder
												hash={item.imageBlurHash}
												className="absolute inset-0 size-full scale-110 object-cover blur-sm"
											/>
											<ResponsiveImage
												src={item.imageUrl}
												imageSlot="item-thumbnail"
												alt=""
												loading="lazy"
												className="relative size-full object-contain p-0.5"
											/>
										</span>
									) : (
										<span className="grid size-12 place-items-center rounded-xl bg-neutral-100 text-neutral-400">
											<Boxes size={18} />
										</span>
									)}
									<div className="min-w-0 flex-1">
										<p className="truncate font-bold">{item.name.en}</p>
										{item.name.so && (
											<p className="mt-0.5 truncate text-xs text-neutral-400">
												{item.name.so}
											</p>
										)}
										<p className="mt-1 text-xs text-neutral-400">
											{item.branchCount} branch
											{item.branchCount === 1 ? '' : 'es'} ·{' '}
											{item.trackInventory
												? `${item.stock} stock`
												: 'Stock not tracked'}
										</p>
									</div>
									<div className="hidden gap-1 sm:flex">
										{item.onlineOrderingEnabled && (
											<Tag label={m.online_ordering()} />
										)}
										{!item.isVisible && <Tag label={m.hidden()} />}
										{item.isOutOfStock && <Tag label={m.out_of_stock()} />}
									</div>
									<Link
										to="/dashboard/items/$itemSlug"
										params={{ itemSlug: item.slug }}
										className="ui-icon-button"
										aria-label={`Edit ${item.name.en}`}
									>
										<Pencil size={15} />
									</Link>
								</div>
							))}
					</div>
				) : (
					<EmptyState
						icon={
							search.q ||
							search.status !== 'all' ||
							search.inventory !== 'all' ||
							search.category !== 'all' ? (
								<Search />
							) : (
								<Boxes />
							)
						}
						title={
							search.q ||
							search.status !== 'all' ||
							search.inventory !== 'all' ||
							search.category !== 'all'
								? m.no_filtered_results()
								: 'No items yet'
						}
						description={
							search.q ||
							search.status !== 'all' ||
							search.inventory !== 'all' ||
							search.category !== 'all'
								? m.adjust_filters_hint()
								: 'Create your first item.'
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

export type InventoryData = Awaited<
	ReturnType<typeof orpcClient.admin.inventory>
>;
export type ItemInput = {
	categoryIds: string[];
	name: LocalizedText;
	description: LocalizedText;
	costPrice: number;
	salePrice: number;
	imageUrl: string;
	imageBlurHash: string;
	stock: number;
	trackInventory: boolean;
	onlineOrderingEnabled: boolean;
	adjustablePrice: boolean;
	isVisible: boolean;
	isOutOfStock: boolean;
	branchIds: string[];
	availableBranchIds: string[];
};

export function ItemForm({
	item,
	data,
	onCancel,
	onSubmit,
	onCreateVariant,
	onUpdateVariant,
	onDeleteVariant,
	onCreateVariantGroup,
	onUpdateVariantGroup,
	onDeleteVariantGroup,
}: {
	item: InventoryData['items'][number] | null;
	data: InventoryData;
	onCancel: () => void;
	onSubmit: (value: ItemInput) => Promise<unknown>;
	onCreateVariant: (value: {
		itemId: string;
		name: LocalizedText;
		costPrice: number | null;
		salePrice: number | null;
		isAddonPrice: boolean;
		groupId: string;
		stock: number;
	}) => Promise<unknown>;
	onUpdateVariant: (value: {
		id: string;
		name: LocalizedText;
		costPrice: number | null;
		salePrice: number | null;
		isAddonPrice: boolean;
		stock: number;
		isAvailable: boolean;
	}) => Promise<unknown>;
	onDeleteVariant: (value: { id: string }) => Promise<unknown>;
	onCreateVariantGroup: (value: {
		itemId: string;
		name: LocalizedText;
		displayType: VariantDisplayType;
	}) => Promise<unknown>;
	onUpdateVariantGroup: (value: {
		id: string;
		name: LocalizedText;
		displayType: VariantDisplayType;
	}) => Promise<unknown>;
	onDeleteVariantGroup: (value: { id: string }) => Promise<unknown>;
}) {
	// Variant and option-group saves refresh the inventory query. Keep the item
	// draft stable across those refreshes so they can never replace base pricing
	// (or any other unsaved item field) with newly fetched defaults.
	const [initialValues] = useState<ItemInput>(() => ({
		categoryIds: item
			? data.categoryAssignments
					.filter((row) => row.itemId === item.id)
					.map((row) => row.categoryId)
			: [],
		name: item?.name ?? { en: '' },
		description: item?.description ?? { en: '' },
		costPrice: (item?.costPrice ?? 0) / 100,
		salePrice: (item?.salePrice ?? 0) / 100,
		imageUrl: item?.imageUrl ?? '',
		imageBlurHash: item?.imageBlurHash ?? '',
		stock: item?.stock ?? 0,
		trackInventory: item?.trackInventory ?? false,
		onlineOrderingEnabled: item?.onlineOrderingEnabled ?? false,
		adjustablePrice: item?.adjustablePrice ?? false,
		isVisible: item?.isVisible ?? true,
		isOutOfStock: item?.isOutOfStock ?? false,
		branchIds: item
			? data.assignments
					.filter((row) => row.itemId === item.id)
					.map((row) => row.restaurantId)
			: [data.activeBranch.id],
		availableBranchIds: item
			? data.assignments
					.filter((row) => row.itemId === item.id && row.isAvailable)
					.map((row) => row.restaurantId)
			: [data.activeBranch.id],
	}));
	const form = useAppForm({
		defaultValues: initialValues,
		onSubmit: async ({ value }) => onSubmit(value),
	});
	const itemVariants = item
		? data.variants.filter((variant) => variant.itemId === item.id)
		: [];
	return (
		<Card className="mb-6">
			<CardHeader
				title={
					item ? m.edit_item_title({ name: item.name.en }) : m.create_item()
				}
				description={
					item
						? m.edit_item_form_description()
						: m.create_item_form_description()
				}
			/>
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<div className="grid gap-6 p-4 lg:grid-cols-2">
					<section className="space-y-4">
						<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
							{m.basic_details()}
						</h3>
						<form.AppField
							name="name"
							validators={{
								onChange: ({ value }) =>
									value.en.trim() ? undefined : m.english_required(),
							}}
							children={(field) => (
								<LocalizedTextField
									id={field.name}
									label={m.item_name()}
									value={field.state.value}
									onChange={field.handleChange}
									onBlur={field.handleBlur}
									error={fieldErrorMessage(field.state.meta.errors)}
									maxLength={100}
								/>
							)}
						/>
						<div>
							<p className="mb-2 text-sm font-semibold">{m.categories()}</p>
							<form.AppField
								name="categoryIds"
								children={(field) => (
									<CategoryMultiSelect
										categories={data.categories}
										value={field.state.value}
										onChange={field.handleChange}
									/>
								)}
							/>
						</div>
						<form.AppField
							name="costPrice"
							validators={{
								onChange: ({ value }) =>
									Number.isFinite(value) && value >= 0
										? undefined
										: m.cost_price_non_negative(),
							}}
							children={(field) => (
								<field.TextField label={m.base_cost_price()} type="number" />
							)}
						/>
						<form.AppField
							name="salePrice"
							validators={{
								onChange: ({ value }) =>
									Number.isFinite(value) && value >= 0
										? undefined
										: m.sale_price_non_negative(),
							}}
							children={(field) => (
								<field.TextField label={m.base_sale_price()} type="number" />
							)}
						/>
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
						<form.AppField
							name="imageUrl"
							children={(field) => (
								<ImageUpload
									value={field.state.value}
									onChange={(url, blurHash) => {
										field.handleChange(url);
										form.setFieldValue('imageBlurHash', blurHash ?? '');
									}}
									scope="items"
									label={m.item_image()}
								/>
							)}
						/>
					</section>
					<section className="space-y-4">
						<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
							{m.availability()}
						</h3>
						<form.AppField
							name="trackInventory"
							children={(field) => (
								<field.CheckboxField
									label={m.track_stock()}
									hint={m.track_stock_item_hint()}
								/>
							)}
						/>
						<form.Subscribe selector={(state) => state.values.trackInventory}>
							{(trackInventory) =>
								trackInventory ? (
									<form.AppField
										name="stock"
										validators={{
											onChange: ({ value }) =>
												Number.isFinite(value) && value >= 0
													? undefined
													: m.stock_non_negative(),
										}}
										children={(field) => (
											<field.TextField
												label={m.base_stock_quantity()}
												type="number"
											/>
										)}
									/>
								) : null
							}
						</form.Subscribe>
						<form.AppField
							name="onlineOrderingEnabled"
							children={(field) => (
								<field.CheckboxField
									label={m.online_ordering()}
									hint={m.online_ordering_item_hint()}
								/>
							)}
						/>
						<form.AppField
							name="adjustablePrice"
							children={(field) => (
								<field.CheckboxField
									label={m.adjustable_pos_price()}
									hint={m.adjustable_pos_price_hint()}
								/>
							)}
						/>
						<form.AppField
							name="isVisible"
							children={(field) => (
								<field.CheckboxField
									label={m.visible()}
									hint={m.visible_item_hint()}
								/>
							)}
						/>
						<form.Subscribe selector={(state) => state.values.trackInventory}>
							{(trackInventory) =>
								trackInventory ? (
									<form.AppField
										name="isOutOfStock"
										children={(field) => (
											<field.CheckboxField
												label={m.out_of_stock()}
												hint={m.out_of_stock_item_hint()}
											/>
										)}
									/>
								) : null
							}
						</form.Subscribe>
						<div>
							<div className="mb-2">
								<div>
									<p className="text-sm font-semibold">{m.branches()}</p>
									<p className="mt-1 text-xs text-muted">
										{m.branch_item_availability_description()}
									</p>
								</div>
							</div>
							<form.AppField
								name="branchIds"
								validators={{
									onChange: ({ value }) =>
										value.length ? undefined : m.select_at_least_one_location(),
								}}
								children={(branchField) => (
									<form.AppField
										name="availableBranchIds"
										children={(availabilityField) => (
											<div>
												<div className="grid gap-2">
													{data.branches.map((branch) => {
														const assigned = branchField.state.value.includes(
															branch.id,
														);
														const available =
															availabilityField.state.value.includes(branch.id);
														return (
															<div
																key={branch.id}
																className="overflow-hidden rounded-ui border border-ui-border bg-surface"
															>
																<div className="flex items-center gap-2 bg-surface-muted px-3 py-2.5 text-sm font-bold">
																	<span className="truncate">
																		{branch.name}
																	</span>
																	{branch.isPrimary ? (
																		<span className="text-xs text-brand">
																			{m.primary_branch()}
																		</span>
																	) : null}
																</div>
																<div className="divide-y divide-ui-border border-t border-ui-border">
																	<div className="flex items-center gap-4 p-3">
																		<div className="min-w-0 flex-1">
																			<p className="text-sm font-semibold">
																				{m.offer_at_branch()}
																			</p>
																			<p className="mt-0.5 text-xs text-muted">
																				{m.offer_at_branch_hint()}
																			</p>
																		</div>
																		<Switch
																			checked={assigned}
																			label={`Offer ${item?.name.en ?? 'item'} at ${branch.name}`}
																			onCheckedChange={(checked) => {
																				if (checked) {
																					branchField.handleChange([
																						...branchField.state.value,
																						branch.id,
																					]);
																					availabilityField.handleChange([
																						...availabilityField.state.value,
																						branch.id,
																					]);
																				} else {
																					branchField.handleChange(
																						branchField.state.value.filter(
																							(id) => id !== branch.id,
																						),
																					);
																					availabilityField.handleChange(
																						availabilityField.state.value.filter(
																							(id) => id !== branch.id,
																						),
																					);
																				}
																			}}
																		/>
																	</div>
																	<div className="flex items-center gap-4 p-3">
																		<div className="min-w-0 flex-1">
																			<p className="text-sm font-semibold">
																				{m.branch_stock_status()}
																			</p>
																			<p className="mt-0.5 text-xs text-muted">
																				{assigned && available
																					? m.available_for_ordering()
																					: m.out_of_stock_at_location()}
																			</p>
																		</div>
																		<Switch
																			disabled={!assigned}
																			checked={assigned && available}
																			label={`Mark ${item?.name.en ?? 'item'} available at ${branch.name}`}
																			onCheckedChange={(checked) =>
																				availabilityField.handleChange(
																					checked
																						? [
																								...availabilityField.state
																									.value,
																								branch.id,
																							]
																						: availabilityField.state.value.filter(
																								(id) => id !== branch.id,
																							),
																				)
																			}
																		/>
																	</div>
																</div>
															</div>
														);
													})}
												</div>
												<p
													id={`${branchField.name}-feedback`}
													className="ui-field-feedback"
													data-error={branchField.state.meta.errors.length > 0}
												>
													{fieldErrorMessage(branchField.state.meta.errors) ||
														'\u00A0'}
												</p>
											</div>
										)}
									/>
								)}
							/>
						</div>
					</section>
				</div>
				<div className="flex justify-end gap-2 border-t border-ui-border bg-surface-muted p-4">
					<Button type="button" onClick={onCancel}>
						{m.close()}
					</Button>
					<form.AppForm>
						<form.SubmitButton>
							{item ? m.save_item() : m.create_item()}
						</form.SubmitButton>
					</form.AppForm>
				</div>
			</form>
			{item && (
				<VariantsEditor
					itemId={item.id}
					trackInventory={item.trackInventory}
					groups={data.variantGroups.filter(
						(group) => group.itemId === item.id,
					)}
					variants={itemVariants}
					onCreate={onCreateVariant}
					onUpdate={onUpdateVariant}
					onDelete={onDeleteVariant}
					onCreateGroup={onCreateVariantGroup}
					onUpdateGroup={onUpdateVariantGroup}
					onDeleteGroup={onDeleteVariantGroup}
				/>
			)}
		</Card>
	);
}

function VariantsEditor({
	itemId,
	trackInventory,
	groups,
	variants,
	onCreate,
	onUpdate,
	onDelete,
	onCreateGroup,
	onUpdateGroup,
	onDeleteGroup,
}: {
	itemId: string;
	trackInventory: boolean;
	groups: InventoryData['variantGroups'];
	variants: InventoryData['variants'];
	onCreate: (value: {
		itemId: string;
		groupId: string;
		name: LocalizedText;
		costPrice: number | null;
		salePrice: number | null;
		isAddonPrice: boolean;
		stock: number;
	}) => Promise<unknown>;
	onUpdate: (value: {
		id: string;
		name: LocalizedText;
		costPrice: number | null;
		salePrice: number | null;
		isAddonPrice: boolean;
		stock: number;
		isAvailable: boolean;
	}) => Promise<unknown>;
	onDelete: (value: { id: string }) => Promise<unknown>;
	onCreateGroup: (value: {
		itemId: string;
		name: LocalizedText;
		displayType: VariantDisplayType;
	}) => Promise<unknown>;
	onUpdateGroup: (value: {
		id: string;
		name: LocalizedText;
		displayType: VariantDisplayType;
	}) => Promise<unknown>;
	onDeleteGroup: (value: { id: string }) => Promise<unknown>;
}) {
	const [selected, setSelected] = useState<{
		groupId: string;
		variantId?: string;
	} | null>(null);
	const [deleting, setDeleting] = useState<{
		type: 'group' | 'variant';
		id: string;
		name: string;
	} | null>(null);
	return (
		<div className="border-t border-ui-border p-4">
			<div className="mb-4 flex items-center justify-between">
				<div>
					<h3 className="font-bold">{m.option_groups()}</h3>
					<p className="mt-1 text-xs text-neutral-400">
						{m.option_groups_hint()}
					</p>
				</div>
				<Button
					type="button"
					onClick={async () => {
						await onCreateGroup({
							itemId,
							name: { en: '' },
							displayType: 'radio',
						});
						successFeedback();
					}}
					size="small"
				>
					<Plus size={14} /> {m.add_option_group()}
				</Button>
			</div>
			<div className="space-y-4">
				{groups.map((group) => {
					const groupVariants = variants.filter(
						(row) => row.groupId === group.id,
					);
					const selectedVariant =
						selected?.groupId === group.id && selected.variantId
							? groupVariants.find((row) => row.id === selected.variantId)
							: null;
					return (
						<div
							key={group.id}
							className="overflow-hidden rounded-ui border border-ui-border bg-surface"
						>
							<div className="border-b border-ui-border bg-surface-muted p-4">
								<InlineVariantGroupFields
									group={group}
									onSave={onUpdateGroup}
								/>
								<div className="mt-4 flex items-center justify-between border-t border-ui-border pt-4">
									<p className="text-xs font-semibold text-muted">
										{groupVariants.length} {m.options().toLowerCase()}
									</p>
									<div className="flex gap-2">
										<Button
											type="button"
											onClick={() => setSelected({ groupId: group.id })}
											variant="primary"
											size="small"
										>
											<Plus size={13} /> {m.add_option()}
										</Button>
										<Button
											type="button"
											onClick={() =>
												setDeleting({
													type: 'group',
													id: group.id,
													name: group.name.en || m.options(),
												})
											}
											variant="ghost"
											size="small"
											className="text-accent"
										>
											{m.delete()}
										</Button>
									</div>
								</div>
							</div>
							{selected?.groupId === group.id && (
								<VariantInlineForm
									key={selected.variantId ?? 'new'}
									itemId={itemId}
									trackInventory={trackInventory}
									variant={selectedVariant ?? null}
									onCancel={() => setSelected(null)}
									onSubmit={async (value) => {
										if (selectedVariant)
											await onUpdate({ ...value, id: selectedVariant.id });
										else
											await onCreate({ ...value, itemId, groupId: group.id });
										successFeedback();
										setSelected(null);
									}}
								/>
							)}
							<div className="divide-y divide-ui-border">
								{groupVariants.map((row) => (
									<div
										key={row.id}
										className="flex w-full items-center gap-3 px-4 py-3"
									>
										<PackageOpen size={16} className="text-muted" />
										<div className="min-w-0 flex-1">
											<p className="truncate text-sm font-bold">
												{row.name.en}
											</p>
											{row.name.so && (
												<p className="truncate text-xs text-muted">
													{row.name.so}
												</p>
											)}
											<p className="mt-1 text-xs text-muted">
												{row.salePrice === null
													? m.use_item_price()
													: row.isAddonPrice
														? `${m.add_to_item_price()} · +$${(row.salePrice / 100).toFixed(2)}`
														: `${m.replace_item_price()} · $${(row.salePrice / 100).toFixed(2)}`}
											</p>
										</div>
										{!row.isAvailable && (
											<StatusBadge>{m.unavailable()}</StatusBadge>
										)}
										<Button
											type="button"
											onClick={() =>
												setSelected({ groupId: group.id, variantId: row.id })
											}
											size="small"
										>
											{m.edit()}
										</Button>
										<Button
											type="button"
											onClick={() =>
												setDeleting({
													type: 'variant',
													id: row.id,
													name: row.name.en,
												})
											}
											variant="ghost"
											size="small"
											className="text-accent"
										>
											{m.delete()}
										</Button>
									</div>
								))}
							</div>
							{groupVariants.length === 0 && (
								<p className="px-4 py-6 text-center text-sm text-muted">
									{m.no_options()}
								</p>
							)}
						</div>
					);
				})}
				{groups.length === 0 && (
					<p className="rounded-ui border border-dashed border-ui-border p-6 text-center text-sm text-muted">
						{m.no_variant_groups()}
					</p>
				)}
			</div>
			{deleting && (
				<DeleteConfirmDialog
					open
					entityName={deleting.name}
					title={
						deleting.type === 'group'
							? m.delete_variant_group()
							: m.delete_variant()
					}
					description={
						deleting.type === 'group'
							? m.delete_variant_group_description()
							: m.delete_variant_description()
					}
					onCancel={() => setDeleting(null)}
					onConfirm={async () => {
						if (deleting.type === 'group')
							await onDeleteGroup({ id: deleting.id });
						else await onDelete({ id: deleting.id });
						destructiveFeedback();
						setDeleting(null);
					}}
				/>
			)}
		</div>
	);
}

function InlineVariantGroupFields({
	group,
	onSave,
}: {
	group: InventoryData['variantGroups'][number];
	onSave: (value: {
		id: string;
		name: LocalizedText;
		displayType: VariantDisplayType;
	}) => Promise<unknown>;
}) {
	const [name, setName] = useState(group.name);
	const [displayType, setDisplayType] = useState(group.displayType);
	const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>(
		'idle',
	);
	const [saveError, setSaveError] = useState('');
	const onSaveRef = useRef(onSave);
	onSaveRef.current = onSave;
	useEffect(() => {
		const cleanName: LocalizedText = {
			en: name.en.trim(),
			...(name.so?.trim() ? { so: name.so.trim() } : {}),
		};
		const unchangedName =
			cleanName.en === group.name.en &&
			(cleanName.so ?? '') === (group.name.so ?? '');
		if (unchangedName && displayType === group.displayType) return;
		const timeout = window.setTimeout(() => {
			setSaveState('saving');
			setSaveError('');
			void onSaveRef
				.current({
					id: group.id,
					name: cleanName,
					displayType,
				})
				.then(() => {
					setSaveState('saved');
					successFeedback();
					window.setTimeout(() => setSaveState('idle'), 1200);
				})
				.catch((cause: unknown) => {
					setSaveState('idle');
					setSaveError(
						cause instanceof Error
							? cause.message
							: 'Unable to save option group',
					);
				});
		}, 500);
		return () => window.clearTimeout(timeout);
	}, [
		name.en,
		name.so,
		displayType,
		group.id,
		group.name.en,
		group.name.so,
		group.displayType,
	]);
	return (
		<div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_22rem] md:gap-x-4 md:gap-y-0">
			<LocalizedTextField
				label={m.option_group_name()}
				value={name}
				onChange={setName}
				maxLength={80}
				englishRequired={false}
			/>
			<div>
				<label
					htmlFor={`variant-group-display-${group.id}`}
					className="flex min-h-8 items-center text-sm font-semibold text-foreground"
				>
					{m.selection_style()}
				</label>
				<select
					id={`variant-group-display-${group.id}`}
					value={displayType}
					onChange={(event) =>
						setDisplayType(event.target.value as VariantDisplayType)
					}
					className="ui-control mt-2 font-semibold"
				>
					<option value="radio">{m.single_choice()}</option>
					<option value="checkboxes">{m.multiple_choices()}</option>
					<option value="pills">{m.button_choices()}</option>
					<option value="select">{m.dropdown_choice()}</option>
				</select>
				<span
					data-error={Boolean(saveError)}
					className="ui-field-feedback"
					aria-live="polite"
				>
					{saveError ||
						(saveState === 'saving'
							? m.saving()
							: saveState === 'saved'
								? m.saved()
								: '\u00A0')}
				</span>
			</div>
		</div>
	);
}

function CategoryMultiSelect({
	categories,
	value,
	onChange,
}: {
	categories: InventoryData['categories'];
	value: string[];
	onChange: (value: string[]) => void;
}) {
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState('');
	const rootRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const close = (event: MouseEvent) => {
			if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
		};
		document.addEventListener('mousedown', close);
		return () => document.removeEventListener('mousedown', close);
	}, []);
	const selected = categories.filter((category) => value.includes(category.id));
	const results = categories.filter(
		(category) =>
			category.name.en.toLowerCase().includes(search.trim().toLowerCase()) ||
			category.name.so?.toLowerCase().includes(search.trim().toLowerCase()),
	);
	const toggle = (id: string) =>
		onChange(
			value.includes(id)
				? value.filter((valueId) => valueId !== id)
				: [...value, id],
		);
	return (
		<div ref={rootRef} className="relative">
			<div className="flex min-h-10 flex-wrap items-center gap-2 rounded-ui border border-ui-border bg-surface p-1 focus-within:border-brand">
				{selected.map((category) => (
					<span
						key={category.id}
						className="inline-flex items-center gap-1 rounded-ui bg-info-tint px-2 py-1 text-xs font-bold text-brand"
					>
						{category.name.en}
						<button
							type="button"
							onClick={() => toggle(category.id)}
							aria-label={m.remove_category({
								name: category.name.en,
							})}
							className="rounded-ui p-1 hover:bg-surface-muted"
						>
							<X size={12} />
						</button>
					</span>
				))}
				<button
					type="button"
					onClick={() => setOpen((current) => !current)}
					className="flex min-w-32 flex-1 items-center gap-2 px-2 py-1 text-left text-sm text-muted"
				>
					{selected.length ? m.add_category() : m.search_categories()}
					<ChevronDown size={15} className="ml-auto" />
				</button>
			</div>
			{open && (
				<div className="ui-menu absolute z-30 mt-2 w-full">
					<div className="relative border-b border-ui-border p-2">
						<Search
							size={15}
							className="absolute left-5 top-1/2 -translate-y-1/2 text-muted"
						/>
						<input
							autoFocus
							value={search}
							onChange={(event) => setSearch(event.target.value)}
							placeholder="Search categories…"
							className="ui-control h-9 bg-surface-muted pl-9 pr-3"
						/>
					</div>
					<div className="max-h-56 overflow-y-auto p-1.5">
						{results.map((category) => {
							const isSelected = value.includes(category.id);
							return (
								<button
									key={category.id}
									type="button"
									onClick={() => toggle(category.id)}
									className="flex min-h-10 w-full items-center gap-2 rounded-ui px-3 py-2 text-left text-sm hover:bg-surface-muted"
								>
									<span
										className={`grid size-5 place-items-center rounded-ui border ${isSelected ? 'border-brand bg-brand text-white' : 'border-ui-border'}`}
									>
										{isSelected && <Check size={13} />}
									</span>
									<span className="min-w-0">
										<span className="block truncate font-semibold">
											{category.name.en}
										</span>
										{category.name.so && (
											<span className="block truncate text-xs text-muted">
												{category.name.so}
											</span>
										)}
									</span>
								</button>
							);
						})}
						{results.length === 0 && (
							<p className="px-3 py-6 text-center text-sm text-muted">
								No categories found
							</p>
						)}
					</div>
				</div>
			)}
		</div>
	);
}

function VariantInlineForm({
	itemId,
	trackInventory,
	variant,
	onCancel,
	onSubmit,
}: {
	itemId: string;
	trackInventory: boolean;
	variant: InventoryData['variants'][number] | null;
	onCancel: () => void;
	onSubmit: (value: {
		name: LocalizedText;
		costPrice: number | null;
		salePrice: number | null;
		isAddonPrice: boolean;
		stock: number;
		isAvailable: boolean;
	}) => Promise<unknown>;
}) {
	void itemId;
	type PricingMode = 'inherit' | 'replace' | 'addon';
	const initialPricingMode: PricingMode = variant?.isAddonPrice
		? 'addon'
		: (variant?.salePrice !== null && variant?.salePrice !== undefined) ||
				(variant?.costPrice !== null && variant?.costPrice !== undefined)
			? 'replace'
			: 'inherit';
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useAppForm({
		defaultValues: {
			name: variant?.name ?? { en: '' },
			pricingMode: initialPricingMode,
			costPrice:
				variant?.costPrice === null || variant?.costPrice === undefined
					? null
					: variant.costPrice / 100,
			salePrice:
				variant?.salePrice === null || variant?.salePrice === undefined
					? null
					: variant.salePrice / 100,
			stock: variant?.stock ?? 0,
			isAvailable: variant?.isAvailable ?? true,
		},
		onSubmit: async ({ value }) => {
			setSubmitError(null);
			try {
				await onSubmit({
					name: value.name,
					costPrice: value.pricingMode === 'inherit' ? null : value.costPrice,
					salePrice: value.pricingMode === 'inherit' ? null : value.salePrice,
					isAddonPrice: value.pricingMode === 'addon',
					stock: value.stock,
					isAvailable: value.isAvailable,
				});
			} catch (cause) {
				setSubmitError(
					cause instanceof Error ? cause.message : m.unable_save_variant(),
				);
			}
		},
	});
	return (
		<form
			noValidate
			onSubmit={(event) => {
				event.stopPropagation();
				void submitFormAndFocusFirstError(event, form.handleSubmit);
			}}
			className="border-b border-ui-border bg-info-tint/30 p-4"
		>
			<FormError message={submitError} />
			<div className="grid gap-4">
				<form.AppField
					name="name"
					validators={{
						onChange: ({ value }) =>
							value.en.trim() ? undefined : m.english_required(),
					}}
					children={(field) => (
						<LocalizedTextField
							id={field.name}
							label={m.option_name()}
							value={field.state.value}
							onChange={field.handleChange}
							onBlur={field.handleBlur}
							error={fieldErrorMessage(field.state.meta.errors)}
							maxLength={80}
						/>
					)}
				/>
				<div>
					<p className="mb-2 text-sm font-semibold">{m.pricing()}</p>
					<form.AppField
						name="pricingMode"
						children={(field) => (
							<div className="grid gap-2 sm:grid-cols-3">
								{(
									[
										['inherit', m.use_item_price(), m.use_item_price_hint()],
										[
											'replace',
											m.replace_item_price(),
											m.replace_item_price_hint(),
										],
										[
											'addon',
											m.add_to_item_price(),
											m.add_to_item_price_hint(),
										],
									] as const
								).map(([value, label, hint]) => (
									<button
										key={value}
										type="button"
										onClick={() => field.handleChange(value)}
										className={`rounded-ui border p-3 text-left transition ${
											field.state.value === value
												? 'border-brand bg-info-tint ring-2 ring-info/20'
												: 'border-ui-border bg-surface hover:border-ui-border-strong'
										}`}
									>
										<span className="block text-sm font-bold">{label}</span>
										<span className="mt-1 block text-xs leading-5 text-neutral-400">
											{hint}
										</span>
									</button>
								))}
							</div>
						)}
					/>
				</div>
				<form.Subscribe selector={(state) => state.values.pricingMode}>
					{(pricingMode) =>
						pricingMode === 'inherit' ? null : (
							<div className="grid gap-3 sm:grid-cols-2">
								<form.AppField
									name="salePrice"
									validators={{
										onChange: ({ value }) =>
											value === null || (Number.isFinite(value) && value >= 0)
												? undefined
												: m.sale_price_non_negative(),
									}}
									children={(field) => (
										<field.TextField
											label={
												pricingMode === 'addon'
													? m.additional_price()
													: m.option_sale_price()
											}
											type="number"
										/>
									)}
								/>
								<form.AppField
									name="costPrice"
									validators={{
										onChange: ({ value }) =>
											value === null || (Number.isFinite(value) && value >= 0)
												? undefined
												: m.cost_price_non_negative(),
									}}
									children={(field) => (
										<field.TextField
											label={m.option_cost_price()}
											type="number"
										/>
									)}
								/>
							</div>
						)
					}
				</form.Subscribe>
				<div className={`grid gap-3 ${trackInventory ? 'sm:grid-cols-2' : ''}`}>
					{trackInventory && (
						<form.AppField
							name="stock"
							validators={{
								onChange: ({ value }) =>
									Number.isInteger(value) && value >= 0
										? undefined
										: m.stock_non_negative(),
							}}
							children={(field) => (
								<field.TextField label={m.stock()} type="number" />
							)}
						/>
					)}
					<form.AppField
						name="isAvailable"
						children={(field) => <field.CheckboxField label={m.enabled()} />}
					/>
				</div>
			</div>
			<div className="mt-3 flex justify-end gap-2">
				<Button type="button" onClick={onCancel} size="small">
					{m.cancel()}
				</Button>
				<form.AppForm>
					<form.SubmitButton>{m.save_variant()}</form.SubmitButton>
				</form.AppForm>
			</div>
		</form>
	);
}

function Tag({ label }: { label: string }) {
	return <StatusBadge>{label}</StatusBadge>;
}
