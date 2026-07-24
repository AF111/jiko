import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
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
import { useAppForm } from '#/components/admin/app-form';
import {
	Card,
	CardHeader,
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { ImageUpload } from '#/components/admin/image-upload';
import { LocalizedTextField } from '#/components/admin/localized-text-field';
import { client as orpcClient, orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { destructiveFeedback, successFeedback } from '#/lib/feedback';
import type { VariantDisplayType } from '#/lib/business-rules';
import type { LocalizedText } from '#/lib/localized-text';

export const Route = createFileRoute('/dashboard/items/')({
	component: ItemsPage,
});

function ItemsPage() {
	const query = useQuery(orpc.admin.inventory.queryOptions());
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Boxes />}
				title="Unable to load items"
				description={query.error.message}
			/>
		);
	return (
		<>
			<PageHeader
				eyebrow="Catalog"
				title="Items"
				description="Manage an item and its variants together. Prices are stored as integer cents and displayed in USD."
				action={
					<Link
						to="/dashboard/items/$itemSlug"
						params={{ itemSlug: 'new' }}
						className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white"
					>
						<Plus size={16} /> New item
					</Link>
				}
			/>
			<Card>
				<CardHeader
					title="Items"
					description={`${query.data.items.length} items`}
				/>
				{query.data.items.length ? (
					<div className="divide-y divide-neutral-100">
						{query.data.items.map((item) => {
							const assignments = query.data.assignments.filter(
								(row) => row.itemId === item.id,
							);
							return (
								<div
									key={item.id}
									className="flex items-center gap-4 px-5 py-4"
								>
									{item.imageUrl ? (
										<img
											src={item.imageUrl}
											alt=""
											className="size-12 rounded-xl object-cover"
										/>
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
											{assignments.length} branch
											{assignments.length === 1 ? '' : 'es'} ·{' '}
											{item.trackInventory
												? `${item.stock} stock`
												: 'Stock not tracked'}
										</p>
									</div>
									<div className="hidden gap-1 sm:flex">
										{item.onlineOrderingEnabled && <Tag label="Ordering" />}
										{!item.isVisible && <Tag label="Hidden" />}
										{item.isOutOfStock && <Tag label="Out of stock" />}
									</div>
									<Link
										to="/dashboard/items/$itemSlug"
										params={{ itemSlug: item.slug }}
										className="grid size-9 place-items-center rounded-lg border border-neutral-200 hover:border-brand"
										aria-label={`Edit ${item.name.en}`}
									>
										<Pencil size={15} />
									</Link>
								</div>
							);
						})}
					</div>
				) : (
					<EmptyState
						icon={<Boxes />}
						title="No items yet"
						description="Create your first item."
					/>
				)}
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
	stock: number;
	trackInventory: boolean;
	onlineOrderingEnabled: boolean;
	isVisible: boolean;
	isOutOfStock: boolean;
	branchIds: string[];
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
	const assigned = item
		? data.assignments
				.filter((row) => row.itemId === item.id)
				.map((row) => row.restaurantId)
		: [data.primaryBranch.id];
	const form = useAppForm({
		defaultValues: {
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
			stock: item?.stock ?? 0,
			trackInventory: item?.trackInventory ?? false,
			onlineOrderingEnabled: item?.onlineOrderingEnabled ?? false,
			isVisible: item?.isVisible ?? true,
			isOutOfStock: item?.isOutOfStock ?? false,
			branchIds: assigned,
		},
		onSubmit: async ({ value }) => onSubmit(value),
	});
	const itemVariants = item
		? data.variants.filter((variant) => variant.itemId === item.id)
		: [];
	return (
		<Card className="mb-6 border-brand/20">
			<CardHeader
				title={item ? `Edit ${item.name.en}` : 'Create item'}
				description={
					item
						? 'Details, availability, branches, and variants are managed here.'
						: 'Save the item first, then add variants from the same editor.'
				}
			/>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					form.handleSubmit();
				}}
			>
				<div className="grid gap-6 p-5 lg:grid-cols-[1fr_1fr]">
					<section className="space-y-4">
						<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
							Basic details
						</h3>
						<form.AppField
							name="name"
							children={(field) => (
								<LocalizedTextField
									label={m.item_name()}
									value={field.state.value}
									onChange={field.handleChange}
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
							children={(field) => (
								<field.TextField label={m.base_cost_price()} type="number" />
							)}
						/>
						<form.AppField
							name="salePrice"
							children={(field) => (
								<field.TextField label={m.base_sale_price()} type="number" />
							)}
						/>
						<form.AppField
							name="description"
							children={(field) => (
								<LocalizedTextField
									label={m.description()}
									value={field.state.value}
									onChange={field.handleChange}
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
									onChange={field.handleChange}
									scope="items"
									label="Item image"
								/>
							)}
						/>
					</section>
					<section className="space-y-4">
						<h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
							Availability
						</h3>
						<form.AppField
							name="trackInventory"
							children={(field) => (
								<field.CheckboxField
									label="Track stock"
									hint="Optional. Leave off when quantities do not matter."
								/>
							)}
						/>
						<form.Subscribe selector={(state) => state.values.trackInventory}>
							{(trackInventory) =>
								trackInventory ? (
									<form.AppField
										name="stock"
										children={(field) => (
											<field.TextField
												label="Base stock quantity"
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
									label="Online ordering"
									hint="Allow customers to order this item."
								/>
							)}
						/>
						<form.AppField
							name="isVisible"
							children={(field) => (
								<field.CheckboxField
									label="Visible"
									hint="Show this item on public pages."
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
												label="Out of stock"
												hint="Keep visible but prevent ordering."
											/>
										)}
									/>
								) : null
							}
						</form.Subscribe>
						{data.branches.length > 1 && (
							<div>
								<p className="mb-2 text-sm font-semibold">Branches</p>
								<form.AppField
									name="branchIds"
									children={(field) => (
										<div className="grid gap-2">
											{data.branches.map((branch) => (
												<label
													key={branch.id}
													className="flex items-center gap-2 rounded-lg border border-neutral-200 p-3 text-sm font-semibold"
												>
													<input
														type="checkbox"
														checked={field.state.value.includes(branch.id)}
														onChange={(event) =>
															field.handleChange(
																event.target.checked
																	? [...field.state.value, branch.id]
																	: field.state.value.filter(
																			(id) => id !== branch.id,
																		),
															)
														}
														className="accent-orange-500"
													/>
													{branch.name}
													{branch.isPrimary && (
														<span className="ml-auto text-xs text-brand">
															Primary
														</span>
													)}
												</label>
											))}
										</div>
									)}
								/>
							</div>
						)}
					</section>
				</div>
				<div className="flex justify-end gap-2 border-t border-neutral-100 bg-neutral-50/50 p-4">
					<button
						type="button"
						onClick={onCancel}
						className="rounded-lg border border-neutral-200 px-4 text-sm font-bold"
					>
						Close
					</button>
					<form.AppForm>
						<form.SubmitButton>
							{item ? 'Save item' : 'Create item'}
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
		<div className="border-t border-neutral-200 p-5">
			<div className="mb-4 flex items-center justify-between">
				<div>
					<h3 className="font-bold">{m.option_groups()}</h3>
					<p className="mt-1 text-xs text-neutral-400">
						{m.option_groups_hint()}
					</p>
				</div>
				<button
					type="button"
					onClick={async () => {
						await onCreateGroup({
							itemId,
							name: { en: '' },
							displayType: 'radio',
						});
						successFeedback();
					}}
					className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 px-3 text-xs font-bold"
				>
					<Plus size={14} /> {m.add_option_group()}
				</button>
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
							className="overflow-hidden rounded-2xl border border-neutral-200 bg-white"
						>
							<div className="border-b bg-neutral-50/70 p-4">
								<InlineVariantGroupFields
									group={group}
									onSave={onUpdateGroup}
								/>
								<div className="mt-3 flex items-center justify-between border-t border-neutral-200/70 pt-3">
									<p className="text-xs font-semibold text-neutral-400">
										{groupVariants.length} {m.options().toLowerCase()}
									</p>
									<div className="flex gap-2">
										<button
											type="button"
											onClick={() => setSelected({ groupId: group.id })}
											className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white"
										>
											<Plus size={13} /> {m.add_option()}
										</button>
										<button
											type="button"
											onClick={() =>
												setDeleting({
													type: 'group',
													id: group.id,
													name: group.name.en || m.options(),
												})
											}
											className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-600"
										>
											{m.delete()}
										</button>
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
							<div className="divide-y divide-neutral-100">
								{groupVariants.map((row) => (
									<div
										key={row.id}
										className="flex w-full items-center gap-3 px-4 py-3"
									>
										<PackageOpen size={16} className="text-neutral-400" />
										<div className="min-w-0 flex-1">
											<p className="truncate text-sm font-bold">
												{row.name.en}
											</p>
											{row.name.so && (
												<p className="truncate text-xs text-neutral-400">
													{row.name.so}
												</p>
											)}
											<p className="mt-0.5 text-xs text-neutral-400">
												{row.salePrice === null
													? m.use_item_price()
													: row.isAddonPrice
														? `${m.add_to_item_price()} · +$${(row.salePrice / 100).toFixed(2)}`
														: `${m.replace_item_price()} · $${(row.salePrice / 100).toFixed(2)}`}
											</p>
										</div>
										{!row.isAvailable && (
											<span className="rounded-full bg-neutral-100 px-2 py-1 text-[10px] font-bold text-neutral-500">
												{m.unavailable()}
											</span>
										)}
										<button
											type="button"
											onClick={() =>
												setSelected({ groupId: group.id, variantId: row.id })
											}
											className="rounded-lg border px-3 py-2 text-xs font-bold"
										>
											{m.edit()}
										</button>
										<button
											type="button"
											onClick={() =>
												setDeleting({
													type: 'variant',
													id: row.id,
													name: row.name.en,
												})
											}
											className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600"
										>
											{m.delete()}
										</button>
									</div>
								))}
							</div>
							{groupVariants.length === 0 && (
								<p className="px-4 py-6 text-center text-sm text-neutral-400">
									{m.no_options()}
								</p>
							)}
						</div>
					);
				})}
				{groups.length === 0 && (
					<p className="rounded-xl border border-dashed p-6 text-center text-sm text-neutral-400">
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
	const save = async (nextName = name, nextDisplayType = displayType) => {
		const cleanName: LocalizedText = {
			en: nextName.en.trim(),
			...(nextName.so?.trim() ? { so: nextName.so.trim() } : {}),
		};
		const unchangedName =
			cleanName.en === group.name.en &&
			(cleanName.so ?? '') === (group.name.so ?? '');
		if (unchangedName && nextDisplayType === group.displayType) return;
		setSaveState('saving');
		setSaveError('');
		try {
			await onSave({
				id: group.id,
				name: cleanName,
				displayType: nextDisplayType,
			});
			setSaveState('saved');
			successFeedback();
			window.setTimeout(() => setSaveState('idle'), 1200);
		} catch (cause) {
			setSaveState('idle');
			setSaveError(
				cause instanceof Error ? cause.message : 'Unable to save option group',
			);
		}
	};
	useEffect(() => {
		if (
			name.en.trim() === group.name.en &&
			(name.so?.trim() ?? '') === (group.name.so ?? '')
		)
			return;
		const timeout = window.setTimeout(() => {
			void save(name, displayType);
		}, 500);
		return () => window.clearTimeout(timeout);
	}, [name.en, name.so, displayType, group.name.en, group.name.so]);
	return (
		<div className="grid gap-3 md:grid-cols-[1fr_15rem_auto] md:items-end">
			<LocalizedTextField
				label={m.option_group_name()}
				value={name}
				onChange={setName}
				maxLength={80}
				englishRequired={false}
			/>
			<label className="text-xs font-semibold text-neutral-600">
				{m.selection_style()}
				<select
					value={displayType}
					onChange={async (event) => {
						const next = event.target.value as VariantDisplayType;
						setDisplayType(next);
						await save(name, next);
					}}
					className="mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm font-semibold outline-none focus:border-brand"
				>
					<option value="radio">{m.single_choice()}</option>
					<option value="checkboxes">{m.multiple_choices()}</option>
					<option value="pills">{m.button_choices()}</option>
					<option value="select">{m.dropdown_choice()}</option>
				</select>
			</label>
			<span
				className={`pb-3 text-xs font-semibold ${saveError ? 'text-red-600' : 'text-neutral-400'}`}
				aria-live="polite"
			>
				{saveError ||
					(saveState === 'saving'
						? m.saving()
						: saveState === 'saved'
							? m.saved()
							: '')}
			</span>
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
			<div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-neutral-200 bg-white p-1.5 focus-within:border-brand">
				{selected.map((category) => (
					<span
						key={category.id}
						className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-1 text-xs font-bold text-brand-dark"
					>
						{category.name.en}
						<button
							type="button"
							onClick={() => toggle(category.id)}
							aria-label={`Remove ${category.name.en}`}
							className="rounded-full p-0.5 hover:bg-brand/15"
						>
							<X size={12} />
						</button>
					</span>
				))}
				<button
					type="button"
					onClick={() => setOpen((current) => !current)}
					className="flex min-w-32 flex-1 items-center gap-2 px-2 py-1 text-left text-sm text-neutral-500"
				>
					{selected.length ? 'Add category…' : 'Search categories…'}
					<ChevronDown size={15} className="ml-auto" />
				</button>
			</div>
			{open && (
				<div className="absolute z-30 mt-2 w-full overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl">
					<div className="relative border-b p-2">
						<Search
							size={15}
							className="absolute left-5 top-1/2 -translate-y-1/2 text-neutral-400"
						/>
						<input
							autoFocus
							value={search}
							onChange={(event) => setSearch(event.target.value)}
							placeholder="Search categories…"
							className="h-9 w-full rounded-lg bg-neutral-50 pl-9 pr-3 text-sm outline-none"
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
									className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-50"
								>
									<span
										className={`grid size-5 place-items-center rounded border ${isSelected ? 'border-brand bg-brand text-white' : 'border-neutral-200'}`}
									>
										{isSelected && <Check size={13} />}
									</span>
									<span className="min-w-0">
										<span className="block truncate font-semibold">
											{category.name.en}
										</span>
										{category.name.so && (
											<span className="block truncate text-xs text-neutral-400">
												{category.name.so}
											</span>
										)}
									</span>
								</button>
							);
						})}
						{results.length === 0 && (
							<p className="px-3 py-6 text-center text-sm text-neutral-400">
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
		: variant?.salePrice !== null && variant?.salePrice !== undefined
			? 'replace'
			: 'inherit';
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
		onSubmit: async ({ value }) =>
			onSubmit({
				name: value.name,
				costPrice: value.pricingMode === 'inherit' ? null : value.costPrice,
				salePrice: value.pricingMode === 'inherit' ? null : value.salePrice,
				isAddonPrice: value.pricingMode === 'addon',
				stock: value.stock,
				isAvailable: value.isAvailable,
			}),
	});
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				form.handleSubmit();
			}}
			className="border-b bg-brand/[0.035] p-4"
		>
			<div className="grid gap-4">
				<form.AppField
					name="name"
					children={(field) => (
						<LocalizedTextField
							label={m.option_name()}
							value={field.state.value}
							onChange={field.handleChange}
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
										className={`rounded-xl border p-3 text-left transition ${field.state.value === value ? 'border-brand bg-brand/10 ring-2 ring-brand/10' : 'border-neutral-200 bg-white hover:border-neutral-300'}`}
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
							children={(field) => (
								<field.TextField label="Stock" type="number" />
							)}
						/>
					)}
					<form.AppField
						name="isAvailable"
						children={(field) => <field.CheckboxField label="Enabled" />}
					/>
				</div>
			</div>
			<div className="mt-3 flex justify-end gap-2">
				<button
					type="button"
					onClick={onCancel}
					className="rounded-lg border bg-white px-3 py-2 text-xs font-bold"
				>
					{m.cancel()}
				</button>
				<form.AppForm>
					<form.SubmitButton>{m.save_variant()}</form.SubmitButton>
				</form.AppForm>
			</div>
		</form>
	);
}

function Tag({ label }: { label: string }) {
	return (
		<span className="rounded-full bg-neutral-100 px-2 py-1 text-[10px] font-bold text-neutral-600">
			{label}
		</span>
	);
}
