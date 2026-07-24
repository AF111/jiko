import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import {
	BookOpen,
	Building2,
	Copy,
	KeyRound,
	MapPin,
	Plus,
	Star,
	Trash2,
	X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
	Card,
	CardHeader,
	EmptyState,
	Feedback,
	FormError,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { useAppForm } from '#/components/admin/app-form';
import { ImageUpload } from '#/components/admin/image-upload';
import { LocalizedTextField } from '#/components/admin/localized-text-field';
import {
	type ApiAccess,
	type ApiResource,
	apiResources,
} from '#/lib/business-rules';
import { errorMessage } from '#/lib/errors';
import { successFeedback } from '#/lib/feedback';
import type { LocalizedText } from '#/lib/localized-text';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/settings')({
	component: SettingsPage,
});

type BranchInput = {
	id?: string;
	name: string;
	address: string;
	phone: string;
	trackInventory: boolean;
};

function SettingsPage() {
	const client = useQueryClient();
	const router = useRouter();
	const query = useQuery(orpc.admin.restaurantSettings.queryOptions());
	const [branchForm, setBranchForm] = useState<BranchInput | null>(null);
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const refresh = async () => {
		await client.invalidateQueries();
		await router.invalidate();
	};
	const restaurantMutation = useMutation(
		orpc.admin.updateRestaurant.mutationOptions(),
	);
	const createBranch = useMutation(orpc.admin.createBranch.mutationOptions());
	const updateBranch = useMutation(orpc.admin.updateBranch.mutationOptions());
	const primary = useMutation(orpc.admin.setPrimaryBranch.mutationOptions());
	const canManageApiKeys = query.data?.permissions.includes('staff') ?? false;
	const apiKeys = useQuery({
		...orpc.admin.listApiKeys.queryOptions(),
		enabled: canManageApiKeys,
	});
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Building2 />}
				title="Unable to load settings"
				description={query.error.message}
			/>
		);
	return (
		<>
			<PageHeader
				eyebrow={m.settings()}
				title={m.restaurant_branches()}
				description={m.restaurant_branches_description()}
			/>
			{feedback && <Feedback {...feedback} />}
			<RestaurantForm
				value={query.data.restaurant}
				onSubmit={async (value) => {
					setFeedback(null);
					try {
						await restaurantMutation.mutateAsync(value);
						await refresh();
						successFeedback();
						setFeedback({
							kind: 'success',
							message: 'Restaurant details saved and published.',
						});
					} catch (cause) {
						setFeedback({
							kind: 'error',
							message:
								cause instanceof Error
									? cause.message
									: 'Unable to save restaurant details.',
						});
						throw cause;
					}
				}}
			/>
			<section className="mt-6">
				<div className="mb-4 flex items-end justify-between">
					<div>
						<h2 className="text-xl font-bold">{m.branches()}</h2>
					</div>
					<button
						type="button"
						onClick={() =>
							setBranchForm({
								name: '',
								address: '',
								phone: '',
								trackInventory: false,
							})
						}
						className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white"
					>
						<Plus size={16} /> {m.add_branch()}
					</button>
				</div>
				{branchForm && (
					<BranchForm
						value={branchForm}
						onCancel={() => setBranchForm(null)}
						onSubmit={async (value) => {
							if (branchForm.id)
								await updateBranch.mutateAsync({ ...value, id: branchForm.id });
							else await createBranch.mutateAsync(value);
							await refresh();
							setBranchForm(null);
							setFeedback({ kind: 'success', message: 'Branch saved' });
						}}
					/>
				)}
				<div className="grid gap-4 md:grid-cols-2">
					{query.data.branches.map((branch) => (
						<Card key={branch.id} className="p-5">
							<div className="flex items-start gap-3">
								<span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand">
									<MapPin size={18} />
								</span>
								<div className="min-w-0 flex-1">
									<div className="flex items-center gap-2">
										<h3 className="font-bold">{branch.name}</h3>
										{branch.isPrimary && (
											<span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand">
												Primary
											</span>
										)}
									</div>
									<p className="mt-1 text-xs text-neutral-400">
										{branch.trackInventory
											? 'Tracks stock'
											: 'No stock tracking'}
									</p>
									<p className="mt-2 text-sm text-neutral-500">
										{branch.address || 'No address set'}
									</p>
								</div>
							</div>
							<div className="mt-4 flex gap-2 border-t pt-4">
								<button
									type="button"
									onClick={() =>
										setBranchForm({
											id: branch.id,
											name: branch.name,
											address: branch.address,
											phone: branch.phone,
											trackInventory: branch.trackInventory,
										})
									}
									className="rounded-lg border px-3 py-2 text-xs font-bold"
								>
									{m.edit()}
								</button>
								{!branch.isPrimary && (
									<button
										type="button"
										onClick={async () => {
											await primary.mutateAsync({ id: branch.id });
											await refresh();
										}}
										className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold"
									>
										<Star size={13} /> Make primary
									</button>
								)}
							</div>
						</Card>
					))}
				</div>
			</section>
			{canManageApiKeys && (
				<ApiKeysSection query={apiKeys} onChanged={refresh} />
			)}
		</>
	);
}

type ApiKeyFormValue = {
	name: string;
	durationDays: number;
	enabled: boolean;
	access: Record<ApiResource, ApiAccess>;
};
type ApiKeys = Awaited<ReturnType<typeof orpcClient.admin.listApiKeys>>;
const resources = apiResources;

function ApiKeysSection({
	query,
	onChanged,
}: {
	query: {
		isPending: boolean;
		isError: boolean;
		error: Error | null;
		data?: ApiKeys;
	};
	onChanged: () => Promise<void>;
}) {
	const client = useQueryClient();
	const create = useMutation(orpc.admin.createApiKey.mutationOptions());
	const update = useMutation(orpc.admin.updateApiKey.mutationOptions());
	const remove = useMutation(orpc.admin.deleteApiKey.mutationOptions());
	const [editing, setEditing] = useState<ApiKeys[number] | 'new' | null>(null);
	const [secret, setSecret] = useState<string | null>(null);
	const refresh = async () => {
		await client.invalidateQueries({ queryKey: orpc.admin.listApiKeys.key() });
		await onChanged();
	};
	return (
		<section className="mt-8">
			<div className="mb-4 flex flex-wrap items-end justify-between gap-3">
				<div>
					<h2 className="text-xl font-bold">{m.api_access()}</h2>
					<p className="mt-1 text-sm text-neutral-500">
						{m.api_access_description()}
					</p>
				</div>
				<div className="flex gap-2">
					<a
						href="/api/v1/docs"
						target="_blank"
						rel="noreferrer"
						className="inline-flex h-10 items-center gap-2 rounded-lg border bg-white px-4 text-sm font-bold"
					>
						<BookOpen size={16} /> {m.api_docs()}
					</a>
					<button
						type="button"
						onClick={() => setEditing('new')}
						className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-bold text-white"
					>
						<KeyRound size={16} /> {m.new_api_key()}
					</button>
				</div>
			</div>
			{secret && (
				<div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
					<p className="font-bold text-amber-900">{m.copy_key_now()}</p>
					<p className="mt-1 text-xs text-amber-800">{m.copy_key_warning()}</p>
					<div className="mt-3 flex gap-2">
						<code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-white p-3 text-xs">
							{secret}
						</code>
						<button
							type="button"
							onClick={() => navigator.clipboard.writeText(secret)}
							className="grid size-10 place-items-center rounded-lg border bg-white"
						>
							<Copy size={15} />
						</button>
					</div>
				</div>
			)}
			{editing && (
				<ApiKeyEditor
					value={editing === 'new' ? null : editing}
					onCancel={() => setEditing(null)}
					onSubmit={async (value) => {
						const payload = {
							name: value.name,
							expiresIn: Math.round(value.durationDays * 86400),
							access: value.access,
						};
						if (editing === 'new') {
							const created = await create.mutateAsync(payload);
							setSecret(created.key);
						} else
							await update.mutateAsync({
								...payload,
								id: editing.id,
								enabled: value.enabled,
							});
						await refresh();
						setEditing(null);
						successFeedback();
					}}
				/>
			)}
			<Card>
				<CardHeader
					title="API keys"
					description="Keys are hashed at rest and rate-limited to 120 requests per minute."
				/>
				{query.isPending ? (
					<PageLoading />
				) : query.isError ? (
					<EmptyState
						icon={<KeyRound />}
						title="Unable to load API keys"
						description={query.error?.message ?? 'Unable to load API keys.'}
					/>
				) : query.data?.length ? (
					<div className="divide-y">
						{query.data.map((key) => (
							<div
								key={key.id}
								className="flex flex-wrap items-center gap-3 p-4"
							>
								<span className="grid size-10 place-items-center rounded-xl bg-neutral-100">
									<KeyRound size={16} />
								</span>
								<div className="min-w-40 flex-1">
									<p className="font-bold">{key.name}</p>
									<p className="text-xs text-neutral-400">
										{key.prefix}
										{key.start}•••• ·{' '}
										{key.expiresAt
											? `expires ${new Date(key.expiresAt).toLocaleDateString()}`
											: 'no expiry'}
									</p>
								</div>
								<span
									className={`rounded-full px-2 py-1 text-xs font-bold ${key.enabled ? 'bg-green-50 text-green-700' : 'bg-neutral-100 text-neutral-500'}`}
								>
									{key.enabled ? 'Active' : 'Disabled'}
								</span>
								<button
									type="button"
									onClick={() => setEditing(key)}
									className="rounded-lg border px-3 py-2 text-xs font-bold"
								>
									Edit
								</button>
								<button
									type="button"
									onClick={async () => {
										await remove.mutateAsync({ id: key.id });
										await refresh();
									}}
									className="grid size-9 place-items-center rounded-lg border border-red-200 text-red-600"
								>
									<Trash2 size={14} />
								</button>
							</div>
						))}
					</div>
				) : (
					<EmptyState
						icon={<KeyRound />}
						title="No API keys"
						description="Create a scoped key for your first integration."
					/>
				)}
			</Card>
		</section>
	);
}

function ApiKeyEditor({
	value,
	onCancel,
	onSubmit,
}: {
	value: ApiKeys[number] | null;
	onCancel: () => void;
	onSubmit: (value: ApiKeyFormValue) => Promise<unknown>;
}) {
	const permissions = (value?.permissions ?? {}) as Record<string, string[]>;
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useAppForm({
		defaultValues: {
			name: value?.name ?? '',
			durationDays: value?.expiresAt
				? Math.max(
						1,
						Math.ceil(
							(new Date(value.expiresAt).getTime() - Date.now()) / 86400000,
						),
					)
				: 90,
			enabled: value?.enabled ?? true,
			access: Object.fromEntries(
				resources.map((resource) => [
					resource,
					permissions[resource]?.includes('write')
						? 'read_write'
						: permissions[resource]?.includes('read')
							? 'read'
							: 'none',
				]),
			) as ApiKeyFormValue['access'],
		},
		onSubmit: async ({ value: input }) => {
			setSubmitError(null);
			if (input.durationDays < 1 || input.durationDays > 365)
				return setSubmitError(
					'Access duration must be between 1 and 365 days.',
				);
			try {
				await onSubmit({ ...input, name: input.name.trim() });
			} catch (cause) {
				setSubmitError(errorMessage(cause, 'Unable to save API key.'));
			}
		},
	});
	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/45 p-4 backdrop-blur-sm"
			role="presentation"
			onMouseDown={(event) => {
				if (event.target === event.currentTarget) onCancel();
			}}
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="api-key-dialog-title"
				className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
			>
				<div className="sticky top-0 z-10 flex items-start gap-4 border-b bg-white p-5">
					<div className="min-w-0 flex-1">
						<h2 id="api-key-dialog-title" className="text-lg font-bold">
							{value ? m.edit_api_key() : m.create_api_key()}
						</h2>
						<p className="mt-1 text-sm text-neutral-500">
							Choose only the data this integration needs.
						</p>
					</div>
					<button
						type="button"
						onClick={onCancel}
						className="grid size-9 place-items-center rounded-lg border text-neutral-500"
						aria-label="Close API key editor"
					>
						<X size={16} />
					</button>
				</div>
				<FormError message={submitError} />
				<form
					onSubmit={(event) => {
						event.preventDefault();
						form.handleSubmit();
					}}
				>
					<div className="grid gap-4 p-5 md:grid-cols-2">
						<form.AppField
							name="name"
							children={(field) => <field.TextField label={m.key_name()} />}
						/>
						<form.AppField
							name="durationDays"
							children={(field) => (
								<field.TextField
									label={m.duration_days()}
									type="number"
									hint={m.duration_hint()}
								/>
							)}
						/>
						<div className="md:col-span-2">
							<form.Subscribe selector={(state) => state.values.access}>
								{(access) => {
									const allRead = resources.every(
										(resource) =>
											access[resource] === 'read' ||
											access[resource] === 'read_write',
									);
									const allWrite = resources.every(
										(resource) => access[resource] === 'read_write',
									);
									return (
										<>
											<div className="mb-2 grid grid-cols-[1fr_64px_64px] items-center gap-2 px-3 text-xs font-bold uppercase tracking-wide text-neutral-400">
												<span>{m.resource()}</span>
												<label className="flex cursor-pointer flex-col items-center gap-1">
													<span>{m.read()}</span>
													<input
														type="checkbox"
														aria-label="Toggle read access for all resources"
														checked={allRead}
														onChange={(event) =>
															resources.forEach((resource) =>
																form.setFieldValue(
																	`access.${resource}`,
																	event.target.checked
																		? access[resource] === 'read_write'
																			? 'read_write'
																			: 'read'
																		: 'none',
																),
															)
														}
														className="size-4 accent-orange-500"
													/>
												</label>
												<label className="flex cursor-pointer flex-col items-center gap-1">
													<span>{m.write()}</span>
													<input
														type="checkbox"
														aria-label="Toggle write access for all resources"
														checked={allWrite}
														onChange={(event) =>
															resources.forEach((resource) =>
																form.setFieldValue(
																	`access.${resource}`,
																	event.target.checked ? 'read_write' : 'read',
																),
															)
														}
														className="size-4 accent-orange-500"
													/>
												</label>
											</div>
											<div className="overflow-hidden rounded-xl border">
												{resources.map((resource) => {
													const level = access[resource];
													return (
														<div
															key={resource}
															className="grid grid-cols-[1fr_64px_64px] items-center gap-2 border-b px-3 py-3 last:border-b-0"
														>
															<span className="text-sm font-semibold capitalize">
																{resource}
															</span>
															<label className="grid place-items-center">
																<input
																	type="checkbox"
																	aria-label={`Read ${resource}`}
																	checked={
																		level === 'read' || level === 'read_write'
																	}
																	onChange={(event) =>
																		form.setFieldValue(
																			`access.${resource}`,
																			event.target.checked
																				? level === 'read_write'
																					? 'read_write'
																					: 'read'
																				: 'none',
																		)
																	}
																	className="size-4 accent-orange-500"
																/>
															</label>
															<label className="grid place-items-center">
																<input
																	type="checkbox"
																	aria-label={`Write ${resource}`}
																	checked={level === 'read_write'}
																	onChange={(event) =>
																		form.setFieldValue(
																			`access.${resource}`,
																			event.target.checked
																				? 'read_write'
																				: level === 'read_write'
																					? 'read'
																					: level,
																		)
																	}
																	className="size-4 accent-orange-500"
																/>
															</label>
														</div>
													);
												})}
											</div>
										</>
									);
								}}
							</form.Subscribe>
							<p className="mt-2 text-xs text-neutral-400">
								{m.write_includes_read()}
							</p>
						</div>
						{value && (
							<div className="md:col-span-2">
								<form.AppField
									name="enabled"
									children={(field) => (
										<field.CheckboxField
											label={m.key_enabled()}
											hint="Disable immediately without deleting it."
										/>
									)}
								/>
							</div>
						)}
					</div>
					<div className="sticky bottom-0 flex justify-end gap-2 border-t bg-neutral-50 p-4">
						<button
							type="button"
							onClick={onCancel}
							className="h-10 rounded-lg border bg-white px-4 text-sm font-bold"
						>
							{m.cancel()}
						</button>
						<form.AppForm>
							<form.SubmitButton>
								{value ? m.save_key() : m.create_api_key()}
							</form.SubmitButton>
						</form.AppForm>
					</div>
				</form>
			</div>
		</div>
	);
}

function RestaurantForm({
	value,
	onSubmit,
}: {
	value: {
		name: string;
		slug: string;
		description: LocalizedText;
		logoUrl: string | null;
		coverUrl: string | null;
		website: string;
		defaultCurrency: string;
		trackInventoryByDefault: boolean;
	};
	onSubmit: (value: {
		name: string;
		description: LocalizedText;
		logoUrl: string;
		coverUrl: string;
		website: string;
		trackInventoryByDefault: boolean;
	}) => Promise<unknown>;
}) {
	const form = useAppForm({
		defaultValues: {
			name: value.name,
			description: value.description,
			logoUrl: value.logoUrl ?? '',
			coverUrl: value.coverUrl ?? '',
			website: value.website,
			trackInventoryByDefault: value.trackInventoryByDefault,
		},
		onSubmit: async ({ value: input }) => onSubmit(input),
	});
	return (
		<Card>
			<CardHeader
				title={m.restaurant_details()}
				description="One identity shared across every branch."
			/>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					form.handleSubmit();
				}}
			>
				<div className="grid gap-5 p-5 md:grid-cols-2">
					<form.AppField
						name="name"
						children={(field) => (
							<field.TextField label={m.restaurant_name()} />
						)}
					/>
					<label className="text-sm font-semibold">
						{m.public_url_slug()}
						<input
							value={value.slug}
							disabled
							className="mt-2 h-11 w-full rounded-lg border bg-neutral-100 px-3 text-sm text-neutral-500"
						/>
						<span className="mt-1 block text-xs font-normal text-neutral-400">
							Generated automatically when the restaurant is created.
						</span>
					</label>
					<div className="md:col-span-2">
						<form.AppField
							name="description"
							children={(field) => (
								<LocalizedTextField
									label={m.description()}
									value={field.state.value}
									onChange={field.handleChange}
									multiline
									maxLength={4000}
									englishRequired={false}
								/>
							)}
						/>
					</div>
					<form.AppField
						name="website"
						children={(field) => <field.TextField label={m.website()} />}
					/>
					<label className="text-sm font-semibold">
						{m.currency()}
						<input
							value="USD"
							disabled
							className="mt-2 h-11 w-full rounded-lg border bg-neutral-100 px-3 text-sm"
						/>
					</label>
					<form.AppField
						name="trackInventoryByDefault"
						children={(field) => (
							<field.CheckboxField
								label={m.track_stock_default()}
								hint="Items and branches can override this."
							/>
						)}
					/>
					<form.AppField
						name="logoUrl"
						children={(field) => (
							<ImageUpload
								value={field.state.value}
								onChange={field.handleChange}
								scope="business"
								label={m.restaurant_logo()}
							/>
						)}
					/>
					<form.AppField
						name="coverUrl"
						children={(field) => (
							<ImageUpload
								value={field.state.value}
								onChange={field.handleChange}
								scope="business"
								label={m.cover_image()}
							/>
						)}
					/>
				</div>
				<div className="flex justify-end border-t p-4">
					<form.AppForm>
						<form.SubmitButton>{m.save_restaurant()}</form.SubmitButton>
					</form.AppForm>
				</div>
			</form>
		</Card>
	);
}

function BranchForm({
	value,
	onCancel,
	onSubmit,
}: {
	value: BranchInput;
	onCancel: () => void;
	onSubmit: (value: Omit<BranchInput, 'id'>) => Promise<unknown>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const form = useAppForm({
		defaultValues: {
			name: value.name,
			address: value.address,
			phone: value.phone,
			trackInventory: value.trackInventory,
		},
		onSubmit: async ({ value: input }) => {
			setSubmitError(null);
			if (input.name.trim().length < 2)
				return setSubmitError(
					'Branch name must contain at least 2 characters.',
				);
			try {
				await onSubmit({
					...input,
					name: input.name.trim(),
					address: input.address.trim(),
					phone: input.phone.trim(),
				});
			} catch (cause) {
				setSubmitError(errorMessage(cause, 'Unable to save branch.'));
			}
		},
	});
	useEffect(() => {
		const close = (event: KeyboardEvent) => {
			if (event.key === 'Escape') onCancel();
		};
		document.addEventListener('keydown', close);
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.removeEventListener('keydown', close);
			document.body.style.overflow = previousOverflow;
		};
	}, [onCancel]);
	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/45 p-4 backdrop-blur-sm"
			role="presentation"
			onMouseDown={(event) => {
				if (event.target === event.currentTarget) onCancel();
			}}
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="branch-dialog-title"
				className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl"
			>
				<div className="flex items-start gap-4 border-b p-5">
					<div className="min-w-0 flex-1">
						<h2 id="branch-dialog-title" className="text-lg font-bold">
							{value.id ? 'Edit branch' : 'New branch'}
						</h2>
						<p className="mt-1 text-sm text-neutral-500">
							This branch uses the main restaurant identity and logo.
						</p>
					</div>
					<button
						type="button"
						onClick={onCancel}
						className="grid size-9 place-items-center rounded-lg border text-neutral-500"
						aria-label="Close branch editor"
					>
						<X size={16} />
					</button>
				</div>
				<FormError message={submitError} />
				<form
					onSubmit={(event) => {
						event.preventDefault();
						form.handleSubmit();
					}}
				>
					<div className="grid gap-4 p-5 md:grid-cols-2">
						<form.AppField
							name="name"
							children={(field) => <field.TextField label={m.branch_name()} />}
						/>
						<form.AppField
							name="phone"
							children={(field) => <field.TextField label={m.phone()} />}
						/>
						<div className="md:col-span-2">
							<form.AppField
								name="address"
								children={(field) => <field.TextField label={m.address()} />}
							/>
						</div>
						<div className="md:col-span-2">
							<form.AppField
								name="trackInventory"
								children={(field) => (
									<field.CheckboxField label={m.track_stock_branch()} />
								)}
							/>
						</div>
					</div>
					<div className="flex justify-end gap-2 border-t bg-neutral-50 p-4">
						<button
							type="button"
							onClick={onCancel}
							className="h-10 rounded-lg border bg-white px-4 text-sm font-bold"
						>
							{m.cancel()}
						</button>
						<form.AppForm>
							<form.SubmitButton>{m.save_branch()}</form.SubmitButton>
						</form.AppForm>
					</div>
				</form>
			</div>
		</div>
	);
}
