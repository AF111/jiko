import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from '@tanstack/react-query';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import {
	Armchair,
	BookOpen,
	Building2,
	Copy,
	ExternalLink,
	KeyRound,
	MonitorUp,
	Pencil,
	Plus,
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
	InfiniteListFooter,
	ListToolbar,
	PageHeader,
	PageLoading,
	useDebouncedValue,
} from '#/components/admin/admin-ui';
import {
	fieldErrorMessage,
	submitFormAndFocusFirstError,
	useAppForm,
} from '#/components/admin/app-form';
import { BrandedQrCode } from '#/components/admin/branded-qr-code';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { ImageUpload } from '#/components/admin/image-upload';
import { LocalizedTextField } from '#/components/admin/localized-text-field';
import {
	StorefrontStylePicker,
	StorefrontThemePicker,
} from '#/components/storefront/storefront-style-picker';
import {
	type ApiAccess,
	type ApiResource,
	apiResources,
} from '#/lib/business-rules';
import { requireDashboardRole } from '#/lib/dashboard-route-access';
import { errorMessage } from '#/lib/errors';
import { notifySuccess } from '#/lib/feedback';
import type { LocalizedText } from '#/lib/localized-text';
import type { StorefrontStyle } from '#/lib/storefront-style';
import {
	formatOpeningTime,
	type OpeningHourDay,
	type OpeningHours,
	openingHourDays,
	type TimeFormat,
} from '#/lib/opening-hours';
import { orpc, type client as orpcClient } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { getLocale } from '#/paraglide/runtime';

export const Route = createFileRoute('/dashboard/settings')({
	beforeLoad: ({ context }) =>
		requireDashboardRole(context.dashboard.role, ['admin', 'super_admin']),
	component: SettingsPage,
});

export type BranchInput = {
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
	const canManageApiKeys = query.data?.permissions.includes('staff') ?? false;
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Building2 />}
				title={m.unable_load_settings()}
				description={query.error.message}
			/>
		);
	return (
		<>
			<PageHeader
				eyebrow={m.settings()}
				title={m.restaurant_settings()}
				description={m.restaurant_settings_description()}
			/>
			{feedback && <Feedback {...feedback} />}
			<RestaurantForm
				value={query.data.restaurant}
				onSubmit={async (value) => {
					setFeedback(null);
					try {
						await restaurantMutation.mutateAsync(value);
						await refresh();
						notifySuccess(m.restaurant_details_saved());
					} catch (cause) {
						setFeedback({
							kind: 'error',
							message:
								cause instanceof Error
									? cause.message
									: m.unable_save_restaurant_details(),
						});
						throw cause;
					}
				}}
			/>
			<MenuQrCodeSection
				restaurantSlug={query.data.restaurant.slug}
				branches={query.data.branches}
				activeBranchSlug={query.data.activeBranch.slug}
			/>
			{canManageApiKeys && <ApiKeysSection onChanged={refresh} />}
		</>
	);
}

export type SettingsBranch = Awaited<
	ReturnType<typeof orpcClient.admin.restaurantSettings>
>['branches'][number];

export function OpeningHoursSection({
	branches,
	useSharedOpeningHours: initialShared,
	timeFormat: initialTimeFormat,
	fixedBranchId,
}: {
	branches: SettingsBranch[];
	useSharedOpeningHours: boolean;
	timeFormat: TimeFormat;
	fixedBranchId?: string;
}) {
	const client = useQueryClient();
	const primary = branches.find((branch) => branch.isPrimary) ?? branches[0];
	const [branchId, setBranchId] = useState(fixedBranchId ?? primary?.id ?? '');
	const selected = branches.find((branch) => branch.id === branchId) ?? primary;
	const [shared, setShared] = useState(initialShared);
	const [hours, setHours] = useState<OpeningHours | null>(
		(selected?.openingHours as OpeningHours) ?? null,
	);
	const [timeFormat, setTimeFormat] = useState<TimeFormat>(initialTimeFormat);
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const update = useMutation(orpc.admin.updateOpeningHours.mutationOptions());
	useEffect(() => {
		if (selected?.openingHours) setHours(selected.openingHours as OpeningHours);
	}, [selected?.openingHours]);
	if (!selected || !hours) return null;
	const updateDay = (
		day: OpeningHourDay,
		value: Partial<OpeningHours[OpeningHourDay]>,
	) =>
		setHours((current) =>
			current
				? {
						...current,
						[day]: { ...current[day], ...value },
					}
				: current,
		);
	return (
		<section className="mt-8">
			<div className="mb-4">
				<h2 className="text-xl font-bold">{m.opening_hours()}</h2>
				<p className="mt-1 text-sm text-neutral-500">
					{m.opening_hours_hint()}
				</p>
			</div>
			{feedback && <Feedback {...feedback} />}
			<Card>
				<div className="flex flex-wrap items-center justify-between gap-4 border-b p-5">
					{branches.length > 1 && (
						<label className="flex items-start gap-3">
							<input
								type="checkbox"
								checked={shared}
								onChange={(event) => setShared(event.target.checked)}
								className="mt-1 size-4 accent-brand"
							/>
							<span>
								<span className="block text-sm font-bold">
									{m.same_hours_all_branches()}
								</span>
								<span className="mt-1 block text-xs text-neutral-500">
									{m.same_hours_all_branches_hint()}
								</span>
							</span>
						</label>
					)}
					{branches.length > 1 && !shared && !fixedBranchId && (
						<select
							value={selected.id}
							onChange={(event) => setBranchId(event.target.value)}
							className="h-11 rounded-xl border bg-white px-3 text-sm font-bold"
						>
							{branches.map((branch) => (
								<option key={branch.id} value={branch.id}>
									{branch.name}
								</option>
							))}
						</select>
					)}
				</div>
				<div className="flex justify-end border-b p-5">
					<div>
						<span className="block text-sm font-bold">{m.time_format()}</span>
						<fieldset className="mt-2 inline-flex h-11 rounded-xl border bg-neutral-100 p-1">
							<legend className="sr-only">{m.time_format()}</legend>
							{(['12h', '24h'] as const).map((value) => (
								<label
									key={value}
									className={`grid min-w-16 cursor-pointer place-items-center rounded-lg px-3 text-sm font-bold ${
										timeFormat === value
											? 'bg-white text-neutral-950 shadow-sm'
											: 'text-neutral-500'
									}`}
								>
									<input
										type="radio"
										name="time-format"
										value={value}
										checked={timeFormat === value}
										onChange={() => setTimeFormat(value)}
										className="sr-only"
									/>
									{value === '12h' ? m.twelve_hour() : m.twenty_four_hour()}
								</label>
							))}
						</fieldset>
					</div>
				</div>
				<div className="divide-y px-5">
					{openingHourDays.map((day, index) => {
						const period = hours[day];
						const dayLabel = new Intl.DateTimeFormat(getLocale(), {
							weekday: 'long',
						}).format(new Date(Date.UTC(2024, 0, index + 1)));
						return (
							<div
								key={day}
								className="grid min-h-16 items-center gap-3 py-3 sm:grid-cols-[1fr_120px_120px_100px]"
							>
								<span className="text-sm font-bold capitalize">{dayLabel}</span>
								<ClockInput
									value={period.open}
									disabled={period.closed}
									timeFormat={timeFormat}
									onChange={(open) => updateDay(day, { open })}
								/>
								<ClockInput
									value={period.close}
									disabled={period.closed}
									timeFormat={timeFormat}
									onChange={(close) => updateDay(day, { close })}
								/>
								<label className="flex items-center gap-2 text-sm font-semibold">
									<input
										type="checkbox"
										checked={period.closed}
										onChange={(event) =>
											updateDay(day, { closed: event.target.checked })
										}
										className="size-4 accent-brand"
									/>
									{m.closed()}
								</label>
							</div>
						);
					})}
				</div>
				<div className="flex justify-end border-t p-4">
					<button
						type="button"
						disabled={update.isPending}
						onClick={async () => {
							setFeedback(null);
							try {
								await update.mutateAsync({
									branchId: selected.id,
									useSharedOpeningHours: shared,
									openingHours: hours,
									timeFormat,
								});
								await client.invalidateQueries();
								setFeedback({ kind: 'success', message: m.hours_saved() });
							} catch (cause) {
								setFeedback({
									kind: 'error',
									message:
										cause instanceof Error
											? cause.message
											: m.hours_save_failed(),
								});
							}
						}}
						className="h-11 rounded-xl bg-brand px-5 text-sm font-bold text-white disabled:opacity-50"
					>
						{update.isPending ? m.saving() : m.save_hours()}
					</button>
				</div>
			</Card>
		</section>
	);
}

function timeZoneOptions(current: string) {
	const supported = Intl.supportedValuesOf?.('timeZone') ?? [];
	return [...new Set([current, 'UTC', ...supported])].sort();
}

function ClockInput({
	value,
	disabled,
	timeFormat,
	onChange,
}: {
	value: string;
	disabled: boolean;
	timeFormat: TimeFormat;
	onChange: (value: string) => void;
}) {
	return (
		<label className="block">
			<input
				type="time"
				value={value}
				disabled={disabled}
				onChange={(event) => onChange(event.target.value)}
				className="h-10 w-full rounded-xl border px-3 text-sm disabled:bg-neutral-100"
			/>
			<span className="mt-1 block text-center text-[11px] font-semibold text-neutral-500">
				{formatOpeningTime(value, timeFormat, getLocale())}
			</span>
		</label>
	);
}

type DiningSetup = Awaited<ReturnType<typeof orpcClient.pos.listDiningSetup>>;
type DiningFloor = DiningSetup['floors'][number];
type DiningTable = DiningSetup['tables'][number];
type DiningEditor =
	| { kind: 'floor'; value: DiningFloor | null }
	| { kind: 'table'; value: DiningTable | null };
type DiningDeleteTarget =
	| { kind: 'floor'; value: DiningFloor; tableCount: number }
	| { kind: 'table'; value: DiningTable };

export function DiningSetupSection({
	branches,
	fixedBranchId,
}: {
	branches: SettingsBranch[];
	fixedBranchId?: string;
}) {
	const client = useQueryClient();
	const [branchId, setBranchId] = useState(
		fixedBranchId ??
			branches.find((branch) => branch.isPrimary)?.id ??
			branches[0]?.id ??
			'',
	);
	const [floorId, setFloorId] = useState('');
	const [editor, setEditor] = useState<DiningEditor | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<DiningDeleteTarget | null>(
		null,
	);
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const query = useQuery({
		...orpc.pos.listDiningSetup.queryOptions({
			input: { branchId: branchId || undefined },
		}),
		enabled: Boolean(branchId),
	});
	const createFloor = useMutation(orpc.pos.createFloor.mutationOptions());
	const updateFloor = useMutation(orpc.pos.updateFloor.mutationOptions());
	const deleteFloor = useMutation(orpc.pos.deleteFloor.mutationOptions());
	const createTable = useMutation(orpc.pos.createTable.mutationOptions());
	const updateTable = useMutation(orpc.pos.updateTable.mutationOptions());
	const deleteTable = useMutation(orpc.pos.deleteTable.mutationOptions());
	const refresh = () =>
		client.invalidateQueries({ queryKey: orpc.pos.listDiningSetup.key() });
	useEffect(() => {
		const floors = query.data?.floors ?? [];
		if (!floors.some((floor) => floor.id === floorId))
			setFloorId(floors[0]?.id ?? '');
	}, [floorId, query.data?.floors]);
	const selectedFloor = query.data?.floors.find(
		(floor) => floor.id === floorId,
	);
	const selectedTables =
		query.data?.tables.filter((table) => table.floorId === floorId) ?? [];
	const deleting = deleteFloor.isPending || deleteTable.isPending;
	return (
		<section className="mt-8">
			<div className="mb-4 flex flex-wrap items-end justify-between gap-3">
				<div>
					<h2 className="text-xl font-bold">{m.floors_tables()}</h2>
					<p className="mt-1 text-sm text-neutral-500">
						{m.floors_tables_hint()}
					</p>
				</div>
				{branches.length > 1 && !fixedBranchId && (
					<label>
						<span className="mb-1 block text-xs font-bold text-neutral-400">
							{m.branch()}
						</span>
						<select
							value={branchId}
							onChange={(event) => {
								setBranchId(event.target.value);
								setFloorId('');
								setFeedback(null);
							}}
							className="h-10 min-w-48 rounded-xl border bg-white px-3 text-sm font-semibold"
						>
							{branches.map((branch) => (
								<option key={branch.id} value={branch.id}>
									{branch.name}
								</option>
							))}
						</select>
					</label>
				)}
			</div>
			{feedback && <Feedback {...feedback} />}
			<Card className="overflow-hidden">
				{query.isPending ? (
					<PageLoading />
				) : query.isError ? (
					<EmptyState
						icon={<Armchair />}
						title={m.unable_load_dining_setup()}
						description={query.error.message}
					/>
				) : (
					<div className="grid min-h-[28rem] lg:grid-cols-[280px_1fr]">
						<aside className="border-b bg-neutral-50/70 p-4 lg:border-b-0 lg:border-r">
							<div className="mb-3 flex items-center justify-between gap-3">
								<div>
									<p className="font-bold">{m.floors()}</p>
									<p className="text-xs text-neutral-400">
										{m.floors_count({ count: query.data.floors.length })}
									</p>
								</div>
								<button
									type="button"
									onClick={() => setEditor({ kind: 'floor', value: null })}
									className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-bold text-white"
								>
									<Plus size={14} /> {m.add_floor()}
								</button>
							</div>
							{query.data.floors.length ? (
								<div className="space-y-1.5">
									{query.data.floors.map((floor) => {
										const tableCount = query.data.tables.filter(
											(table) => table.floorId === floor.id,
										).length;
										return (
											<div
												key={floor.id}
												className={`group flex items-center gap-1 rounded-xl border p-1.5 transition ${
													floor.id === floorId
														? 'border-brand bg-white shadow-sm'
														: 'border-transparent hover:border-neutral-200 hover:bg-white'
												}`}
											>
												<button
													type="button"
													onClick={() => setFloorId(floor.id)}
													className="min-w-0 flex-1 px-2 py-1.5 text-left"
												>
													<span className="block truncate text-sm font-bold">
														{floor.name}
													</span>
													<span className="block text-xs text-neutral-400">
														{m.tables_count({ count: tableCount })}
													</span>
												</button>
												<button
													type="button"
													onClick={() =>
														setEditor({ kind: 'floor', value: floor })
													}
													className="grid size-8 place-items-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
													aria-label={m.edit_floor()}
												>
													<Pencil size={14} />
												</button>
												<button
													type="button"
													onClick={() =>
														setDeleteTarget({
															kind: 'floor',
															value: floor,
															tableCount,
														})
													}
													className="grid size-8 place-items-center rounded-lg text-neutral-300 hover:bg-red-50 hover:text-red-600"
													aria-label={m.delete_floor()}
												>
													<Trash2 size={14} />
												</button>
											</div>
										);
									})}
								</div>
							) : (
								<div className="rounded-xl border border-dashed p-5 text-center">
									<Armchair className="mx-auto text-neutral-300" size={24} />
									<p className="mt-2 text-sm font-bold">{m.no_floors_yet()}</p>
									<p className="mt-1 text-xs leading-5 text-neutral-400">
										{m.no_floors_hint()}
									</p>
								</div>
							)}
						</aside>
						<div className="p-4 sm:p-5">
							{selectedFloor ? (
								<>
									<div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
										<div>
											<h3 className="text-lg font-bold">
												{selectedFloor.name}
											</h3>
											<p className="mt-0.5 text-sm text-neutral-400">
												{m.tables_count({ count: selectedTables.length })}
											</p>
										</div>
										<button
											type="button"
											onClick={() => setEditor({ kind: 'table', value: null })}
											className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white"
										>
											<Plus size={16} /> {m.add_table()}
										</button>
									</div>
									{selectedTables.length ? (
										<div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
											{selectedTables.map((table) => (
												<article
													key={table.id}
													className={`rounded-2xl border bg-white p-4 transition hover:border-brand/40 ${
														table.isActive ? '' : 'opacity-60'
													}`}
												>
													<div className="flex items-start gap-3">
														<span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
															<Armchair size={18} />
														</span>
														<div className="min-w-0 flex-1">
															<p className="truncate font-bold">{table.name}</p>
															<p className="mt-0.5 text-xs text-neutral-400">
																{m.seats_count({ count: table.seats })}
															</p>
														</div>
														<span
															className={`size-2 rounded-full ${
																table.isActive ? 'bg-success' : 'bg-neutral-300'
															}`}
														/>
													</div>
													<div className="mt-4 flex gap-2 border-t pt-3">
														<button
															type="button"
															onClick={() =>
																setEditor({ kind: 'table', value: table })
															}
															className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border text-xs font-bold text-neutral-600"
														>
															<Pencil size={13} /> {m.edit()}
														</button>
														<button
															type="button"
															onClick={() =>
																setDeleteTarget({
																	kind: 'table',
																	value: table,
																})
															}
															className="grid size-8 place-items-center rounded-lg border border-red-100 text-red-500"
															aria-label={m.delete_table()}
														>
															<Trash2 size={13} />
														</button>
													</div>
												</article>
											))}
										</div>
									) : (
										<div className="grid min-h-72 place-items-center text-center">
											<div>
												<span className="mx-auto grid size-14 place-items-center rounded-2xl bg-neutral-100 text-neutral-400">
													<Armchair size={24} />
												</span>
												<p className="mt-3 font-bold">{m.no_tables_yet()}</p>
												<p className="mt-1 text-sm text-neutral-400">
													{m.no_tables_hint()}
												</p>
												<button
													type="button"
													onClick={() =>
														setEditor({ kind: 'table', value: null })
													}
													className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white"
												>
													<Plus size={15} /> {m.add_table()}
												</button>
											</div>
										</div>
									)}
								</>
							) : (
								<div className="grid min-h-80 place-items-center text-center">
									<div>
										<Armchair className="mx-auto text-neutral-300" size={32} />
										<p className="mt-3 font-bold">{m.add_floor_first()}</p>
										<p className="mt-1 text-sm text-neutral-400">
											{m.add_floor_first_hint()}
										</p>
									</div>
								</div>
							)}
						</div>
					</div>
				)}
			</Card>
			{editor && query.data && (
				<DiningEditorDialog
					editor={editor}
					floors={query.data.floors}
					defaultFloorId={floorId}
					onCancel={() => setEditor(null)}
					onSubmit={async (value) => {
						setFeedback(null);
						let nextFloorId: string | null = null;
						try {
							if (editor.kind === 'floor') {
								if (editor.value)
									await updateFloor.mutateAsync({
										branchId,
										id: editor.value.id,
										name: value.name,
									});
								else {
									const created = await createFloor.mutateAsync({
										branchId,
										name: value.name,
									});
									nextFloorId = created.id;
								}
								setFeedback({
									kind: 'success',
									message: m.floor_saved(),
								});
							} else {
								if (editor.value)
									await updateTable.mutateAsync({
										branchId,
										id: editor.value.id,
										floorId: value.floorId,
										name: value.name,
										seats: value.seats,
										isActive: value.isActive,
									});
								else
									await createTable.mutateAsync({
										branchId,
										floorId: value.floorId,
										name: value.name,
										seats: value.seats,
									});
								nextFloorId = value.floorId;
								setFeedback({
									kind: 'success',
									message: m.table_saved(),
								});
							}
							await refresh();
							if (nextFloorId) setFloorId(nextFloorId);
							setEditor(null);
						} catch (cause) {
							throw new Error(
								errorMessage(cause, m.unable_save_dining_setup()),
							);
						}
					}}
				/>
			)}
			<DeleteConfirmDialog
				key={
					deleteTarget
						? `${deleteTarget.kind}-${deleteTarget.value.id}`
						: 'none'
				}
				open={Boolean(deleteTarget)}
				entityName={deleteTarget?.value.name ?? ''}
				title={
					deleteTarget?.kind === 'floor' ? m.delete_floor() : m.delete_table()
				}
				description={
					deleteTarget?.kind === 'floor'
						? m.delete_floor_hint({ count: deleteTarget.tableCount })
						: m.delete_table_hint()
				}
				pending={deleting}
				onCancel={() => setDeleteTarget(null)}
				onConfirm={async () => {
					if (!deleteTarget) return;
					try {
						if (deleteTarget.kind === 'floor')
							await deleteFloor.mutateAsync({
								branchId,
								id: deleteTarget.value.id,
							});
						else
							await deleteTable.mutateAsync({
								branchId,
								id: deleteTarget.value.id,
							});
						if (
							deleteTarget.kind === 'floor' &&
							deleteTarget.value.id === floorId
						)
							setFloorId('');
						await refresh();
						setDeleteTarget(null);
						setFeedback({
							kind: 'success',
							message: m.dining_setup_deleted(),
						});
					} catch (cause) {
						setDeleteTarget(null);
						setFeedback({
							kind: 'error',
							message: errorMessage(cause, m.unable_delete_dining_setup()),
						});
					}
				}}
			/>
		</section>
	);
}

type DiningEditorValue = {
	name: string;
	floorId: string;
	seats: number;
	isActive: boolean;
};

function DiningEditorDialog({
	editor,
	floors,
	defaultFloorId,
	onCancel,
	onSubmit,
}: {
	editor: DiningEditor;
	floors: DiningFloor[];
	defaultFloorId: string;
	onCancel: () => void;
	onSubmit: (value: DiningEditorValue) => Promise<void>;
}) {
	const [submitError, setSubmitError] = useState<string | null>(null);
	const isFloor = editor.kind === 'floor';
	const table = editor.kind === 'table' ? editor.value : null;
	const form = useAppForm({
		defaultValues: {
			name: editor.value?.name ?? '',
			floorId: table?.floorId ?? defaultFloorId,
			seats: table?.seats ?? 2,
			isActive: table?.isActive ?? true,
		},
		onSubmit: async ({ value }) => {
			setSubmitError(null);
			if (!value.name.trim())
				return setSubmitError(
					isFloor ? m.floor_name_required() : m.table_name_required(),
				);
			if (
				!isFloor &&
				(!Number.isInteger(value.seats) || value.seats < 1 || value.seats > 100)
			)
				return setSubmitError(m.seats_range_error());
			try {
				await onSubmit({
					...value,
					name: value.name.trim(),
				});
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_dining_setup()));
			}
		},
	});
	const title = isFloor
		? editor.value
			? m.edit_floor()
			: m.add_floor()
		: editor.value
			? m.edit_table()
			: m.add_table();
	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
			<button
				type="button"
				aria-label={m.close()}
				className="absolute inset-0 bg-overlay backdrop-blur-sm"
				onClick={onCancel}
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="dining-editor-title"
				className="relative w-full max-w-md overflow-hidden rounded-ui border border-ui-border bg-surface text-foreground shadow-2xl"
			>
				<div className="flex items-start gap-3 border-b border-ui-border p-5">
					<span className="grid size-10 place-items-center rounded-ui bg-info-tint text-brand">
						<Armchair size={18} />
					</span>
					<div className="min-w-0 flex-1">
						<h2 id="dining-editor-title" className="font-bold">
							{title}
						</h2>
						<p className="mt-1 text-sm text-muted">
							{isFloor ? m.floor_editor_hint() : m.table_editor_hint()}
						</p>
					</div>
					<button
						type="button"
						onClick={onCancel}
						className="grid size-9 place-items-center rounded-ui border border-ui-border text-muted hover:bg-surface-muted hover:text-foreground"
						aria-label={m.close()}
					>
						<X size={16} />
					</button>
				</div>
				<FormError message={submitError} />
				<form
					noValidate
					onSubmit={(event) =>
						void submitFormAndFocusFirstError(event, form.handleSubmit)
					}
				>
					<div className="space-y-4 p-5">
						<form.AppField
							name="name"
							validators={{
								onChange: ({ value }) =>
									value.trim()
										? undefined
										: isFloor
											? m.floor_name_required()
											: m.table_name_required(),
							}}
							children={(field) => (
								<field.TextField
									label={isFloor ? m.floor_name() : m.table_name()}
									placeholder={isFloor ? m.floor_example() : m.table_example()}
								/>
							)}
						/>
						{!isFloor && (
							<>
								<form.AppField
									name="floorId"
									children={(field) => (
										<field.SelectField
											label={m.floor()}
											options={floors.map((floor) => ({
												label: floor.name,
												value: floor.id,
											}))}
										/>
									)}
								/>
								<form.AppField
									name="seats"
									validators={{
										onChange: ({ value }) =>
											Number.isInteger(value) && value >= 1 && value <= 100
												? undefined
												: m.seats_range_error(),
									}}
									children={(field) => (
										<field.TextField label={m.seats()} type="number" />
									)}
								/>
								<form.AppField
									name="isActive"
									children={(field) => (
										<field.CheckboxField
											label={m.table_active()}
											hint={m.table_active_hint()}
										/>
									)}
								/>
							</>
						)}
					</div>
					<div className="flex justify-end gap-2 border-t border-ui-border bg-surface-muted p-4">
						<button
							type="button"
							onClick={onCancel}
							className="ui-button ui-button--secondary"
						>
							{m.cancel()}
						</button>
						<form.AppForm>
							<form.SubmitButton>{m.save()}</form.SubmitButton>
						</form.AppForm>
					</div>
				</form>
			</div>
		</div>
	);
}

function MenuQrCodeSection({
	restaurantSlug,
	branches,
	activeBranchSlug,
}: {
	restaurantSlug: string;
	branches: SettingsBranch[];
	activeBranchSlug: string;
}) {
	const [origin, setOrigin] = useState('');
	const [branchSlug, setBranchSlug] = useState(activeBranchSlug);
	const [copied, setCopied] = useState(false);
	useEffect(() => setOrigin(window.location.origin), []);
	useEffect(() => setBranchSlug(activeBranchSlug), [activeBranchSlug]);
	const menuUrl = origin
		? `${origin}/r/${encodeURIComponent(restaurantSlug)}/menu${
				branchSlug ? `?branch=${encodeURIComponent(branchSlug)}` : ''
			}`
		: '';
	const selectedName =
		branches.find((branch) => branch.slug === branchSlug)?.name ??
		m.default_menu();

	return (
		<section className="mt-8">
			<div className="mb-4">
				<h2 className="text-xl font-bold">{m.menu_qr_code()}</h2>
				<p className="mt-1 max-w-2xl text-sm text-neutral-500">
					{m.menu_qr_code_description()}
				</p>
			</div>
			<Card>
				<div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:p-7">
					<div>
						{branches.length > 1 && (
							<label className="block text-xs font-bold text-neutral-500">
								{m.menu_qr_destination()}
								<select
									value={branchSlug}
									onChange={(event) => setBranchSlug(event.target.value)}
									className="mt-1.5 h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm font-bold outline-none focus:border-brand"
								>
									<option value="">{m.default_menu()}</option>
									{branches.map((branch) => (
										<option key={branch.id} value={branch.slug}>
											{branch.name}
										</option>
									))}
								</select>
							</label>
						)}
						<div className="mt-4 rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
							<p className="text-xs font-black uppercase tracking-wide text-neutral-400">
								{selectedName}
							</p>
							<code className="mt-2 block break-all text-xs leading-5 text-neutral-600">
								{menuUrl}
							</code>
							<div className="mt-4 flex flex-wrap gap-2">
								<button
									type="button"
									disabled={!menuUrl}
									onClick={async () => {
										await navigator.clipboard.writeText(menuUrl);
										setCopied(true);
										window.setTimeout(() => setCopied(false), 1800);
									}}
									className="inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 text-xs font-black disabled:opacity-40"
								>
									<Copy size={14} />
									{copied ? m.copied() : m.copy_menu_link()}
								</button>
								<a
									href={menuUrl || undefined}
									target="_blank"
									rel="noreferrer"
									aria-disabled={!menuUrl}
									className="inline-flex h-10 items-center gap-2 rounded-ui bg-brand px-4 text-xs font-bold text-white aria-disabled:pointer-events-none aria-disabled:opacity-40"
								>
									<ExternalLink size={14} /> {m.open_menu()}
								</a>
							</div>
						</div>
						<p className="mt-3 text-xs leading-5 text-neutral-500">
							{m.menu_qr_public_hint()}
						</p>
					</div>
					{menuUrl && (
						<BrandedQrCode
							value={menuUrl}
							name={`jiko-menu-${restaurantSlug}${branchSlug ? `-${branchSlug}` : ''}`}
							size={230}
						/>
					)}
				</div>
			</Card>
		</section>
	);
}

export function CustomerDisplayLinksSection({
	branches,
}: {
	branches: SettingsBranch[];
}) {
	const client = useQueryClient();
	const primary = branches.find((branch) => branch.isPrimary) ?? branches[0];
	const [branchId, setBranchId] = useState(primary?.id ?? '');
	const [name, setName] = useState<string>(m.display_name_example());
	const [createdUrl, setCreatedUrl] = useState<string | null>(null);
	const [feedback, setFeedback] = useState<{
		kind: 'success' | 'error';
		message: string;
	} | null>(null);
	const query = useQuery(
		orpc.pos.listCustomerDisplayTokens.queryOptions({
			input: { branchId: branchId || undefined },
		}),
	);
	const create = useMutation(
		orpc.pos.createCustomerDisplayToken.mutationOptions(),
	);
	const remove = useMutation(
		orpc.pos.deleteCustomerDisplayToken.mutationOptions(),
	);
	const removeAll = useMutation(
		orpc.pos.deleteAllCustomerDisplayTokens.mutationOptions(),
	);
	const refresh = () =>
		client.invalidateQueries({
			queryKey: orpc.pos.listCustomerDisplayTokens.key(),
		});
	const active = query.data ?? [];
	return (
		<section id="display-links" className="mt-8 scroll-mt-24">
			<div className="mb-4 flex flex-wrap items-end justify-between gap-3">
				<div>
					<h2 className="text-xl font-bold">{m.display_links()}</h2>
					<p className="mt-1 max-w-2xl text-sm text-neutral-500">
						{m.display_links_description()}
					</p>
				</div>
				{active.length > 1 && (
					<button
						type="button"
						disabled={removeAll.isPending}
						onClick={async () => {
							if (!window.confirm(m.delete_display_link_confirm())) return;
							await removeAll.mutateAsync({});
							await refresh();
							setFeedback({ kind: 'success', message: m.deleted() });
						}}
						className="inline-flex h-10 items-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-bold text-red-600 disabled:opacity-50"
					>
						<Trash2 size={16} /> {m.delete_all()}
					</button>
				)}
			</div>
			{feedback && <Feedback {...feedback} />}
			<Card>
				<div
					className={`grid gap-3 border-b border-ui-border bg-surface-muted p-5 ${
						branches.length > 1
							? 'md:grid-cols-[1fr_1fr_auto]'
							: 'md:grid-cols-[1fr_auto]'
					}`}
				>
					{branches.length > 1 && (
						<label>
							<span className="mb-1.5 block text-xs font-bold text-neutral-500">
								{m.select_branch()}
							</span>
							<select
								value={branchId}
								onChange={(event) => setBranchId(event.target.value)}
								className="h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm font-semibold outline-none focus:border-brand"
							>
								{branches.map((branch) => (
									<option key={branch.id} value={branch.id}>
										{branch.name}
									</option>
								))}
							</select>
						</label>
					)}
					<label>
						<span className="mb-1.5 block text-xs font-bold text-neutral-500">
							{m.display_name()}
						</span>
						<input
							value={name}
							maxLength={80}
							onChange={(event) => setName(event.target.value)}
							placeholder={m.display_name_example()}
							className="h-11 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm outline-none focus:border-brand"
						/>
					</label>
					<button
						type="button"
						disabled={!branchId || !name.trim() || create.isPending}
						onClick={async () => {
							setFeedback(null);
							const displayWindow = window.open('', '_blank');
							if (displayWindow) displayWindow.opener = null;
							try {
								const result = await create.mutateAsync({
									branchId,
									name: name.trim(),
								});
								const url = `${window.location.origin}/display/${encodeURIComponent(result.token)}`;
								setCreatedUrl(url);
								if (displayWindow) displayWindow.location.href = url;
								await refresh();
								setFeedback({
									kind: 'success',
									message: m.display_link_created(),
								});
							} catch (cause) {
								displayWindow?.close();
								setFeedback({
									kind: 'error',
									message: errorMessage(cause, m.unable_create_display()),
								});
							}
						}}
						className="mt-auto inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-white shadow-sm disabled:opacity-50"
					>
						{create.isPending ? (
							m.saving()
						) : (
							<>
								<MonitorUp size={17} /> {m.create_display_link()}
							</>
						)}
					</button>
				</div>
				{createdUrl && (
					<div className="border-b border-ui-border bg-success-tint p-4">
						<p className="text-sm font-bold text-success">{m.copy_link()}</p>
						<div className="mt-2 flex gap-2">
							<code className="min-w-0 flex-1 truncate rounded-ui border border-ui-border bg-surface px-3 py-2.5 text-xs text-foreground">
								{createdUrl}
							</code>
							<button
								type="button"
								onClick={async () => {
									await navigator.clipboard.writeText(createdUrl);
									setFeedback({
										kind: 'success',
										message: m.link_copied(),
									});
								}}
								className="grid size-10 place-items-center rounded-ui border border-ui-border bg-surface text-success"
								aria-label={m.copy_link()}
							>
								<Copy size={16} />
							</button>
							<a
								href={createdUrl}
								target="_blank"
								rel="noreferrer"
								className="grid size-10 place-items-center rounded-ui bg-success text-white"
								aria-label={m.open_display()}
							>
								<ExternalLink size={16} />
							</a>
						</div>
					</div>
				)}
				<CardHeader
					title={m.active_display_links()}
					description={m.active_display_count({ count: active.length })}
				/>
				{query.isPending ? (
					<PageLoading />
				) : query.isError ? (
					<EmptyState
						icon={<MonitorUp />}
						title={m.invalid_display_link()}
						description={query.error.message}
					/>
				) : query.data.length ? (
					<div className="divide-y">
						{query.data.map((token) => (
							<div
								key={token.id}
								className="flex flex-wrap items-center gap-3 p-4"
							>
								<span className="grid size-10 place-items-center rounded-xl bg-success-tint text-success">
									<MonitorUp size={17} />
								</span>
								<div className="min-w-40 flex-1">
									<p className="font-bold">{token.name}</p>
									<p className="mt-0.5 text-xs text-neutral-400">
										{token.branchName} · {token.tokenPrefix}•••• · {m.created()}{' '}
										{new Date(token.createdAt).toLocaleDateString(getLocale())}
									</p>
								</div>
								<span className="rounded-full bg-success-tint px-2.5 py-1 text-xs font-bold text-success">
									{m.live()}
								</span>
								<button
									type="button"
									disabled={remove.isPending}
									onClick={async () => {
										if (!window.confirm(m.delete_display_link_confirm()))
											return;
										await remove.mutateAsync({ id: token.id });
										await refresh();
										setFeedback({
											kind: 'success',
											message: m.deleted(),
										});
									}}
									className="inline-flex h-9 items-center gap-2 rounded-lg border border-red-200 px-3 text-xs font-bold text-red-600 disabled:opacity-50"
								>
									<Trash2 size={14} /> {m.delete()}
								</button>
							</div>
						))}
					</div>
				) : (
					<EmptyState
						icon={<MonitorUp />}
						title={m.no_display_links()}
						description={m.no_display_links_hint()}
					/>
				)}
			</Card>
		</section>
	);
}

type ApiKeyFormValue = {
	name: string;
	durationDays: number;
	enabled: boolean;
	access: Record<ApiResource, ApiAccess>;
};
type ApiKeys = Awaited<ReturnType<typeof orpcClient.admin.listApiKeys>>;
type ApiKey = ApiKeys['items'][number];
const resources = apiResources;

function ApiKeysSection({ onChanged }: { onChanged: () => Promise<void> }) {
	const client = useQueryClient();
	const [search, setSearch] = useState('');
	const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
	const debouncedSearch = useDebouncedValue(search);
	const query = useInfiniteQuery(
		orpc.admin.listApiKeys.infiniteOptions({
			input: (cursor: string | null) => ({
				cursor: cursor ?? undefined,
				limit: 20,
				search: debouncedSearch,
				status,
			}),
			initialPageParam: null,
			getNextPageParam: (page) => page.nextCursor ?? undefined,
			placeholderData: (previous) => previous,
		}),
	);
	const create = useMutation(orpc.admin.createApiKey.mutationOptions());
	const update = useMutation(orpc.admin.updateApiKey.mutationOptions());
	const remove = useMutation(orpc.admin.deleteApiKey.mutationOptions());
	const [editing, setEditing] = useState<ApiKey | 'new' | null>(null);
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
				<div className="mb-4 rounded-ui border border-ui-border bg-info-tint p-4">
					<p className="font-bold text-foreground">{m.copy_key_now()}</p>
					<p className="mt-1 text-xs text-muted">{m.copy_key_warning()}</p>
					<div className="mt-3 flex gap-2">
						<code className="min-w-0 flex-1 overflow-x-auto rounded-ui bg-surface p-3 text-xs text-foreground">
							{secret}
						</code>
						<button
							type="button"
							onClick={() => navigator.clipboard.writeText(secret)}
							className="ui-icon-button"
							aria-label={m.copy_key_now()}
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
						notifySuccess(m.api_key_saved());
					}}
				/>
			)}
			<Card>
				<CardHeader
					title={m.api_keys()}
					description={m.api_keys_security_description()}
				/>
				<ListToolbar
					pending={query.isFetching && !query.isFetchingNextPage}
					search={search}
					onSearchChange={setSearch}
					placeholder={m.search_api_keys()}
					filters={[
						{
							label: m.all_statuses(),
							value: status,
							onChange: (value) =>
								setStatus(value as 'all' | 'active' | 'inactive'),
							options: [
								{ value: 'all', label: m.all_statuses() },
								{ value: 'active', label: m.active() },
								{ value: 'inactive', label: m.inactive() },
							],
						},
					]}
					onReset={() => {
						setSearch('');
						setStatus('all');
					}}
				/>
				{query.isPending ? (
					<PageLoading />
				) : query.isError ? (
					<EmptyState
						icon={<KeyRound />}
						title={m.unable_load_api_keys()}
						description={query.error?.message ?? m.unable_load_api_keys()}
					/>
				) : query.data.pages.flatMap((page) => page.items).length ? (
					<div className="divide-y">
						{query.data.pages
							.flatMap((page) => page.items)
							.map((key) => (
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
												? m.expires_on({
														date: new Date(key.expiresAt).toLocaleDateString(
															getLocale(),
														),
													})
												: m.no_expiry()}
										</p>
									</div>
									<span
										className={`ui-badge ${key.enabled ? 'bg-success-tint text-success' : 'bg-surface-muted text-muted'}`}
									>
										{key.enabled ? m.active() : m.disabled()}
									</span>
									<button
										type="button"
										onClick={() => setEditing(key)}
										className="rounded-lg border px-3 py-2 text-xs font-bold"
									>
										{m.edit()}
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
						title={
							search || status !== 'all'
								? m.no_filtered_results()
								: m.no_api_keys()
						}
						description={
							search || status !== 'all'
								? m.adjust_filters_hint()
								: m.create_scoped_key_hint()
						}
					/>
				)}
				{!query.isPending && !query.isError && (
					<InfiniteListFooter
						hasNextPage={query.hasNextPage}
						isFetchingNextPage={query.isFetchingNextPage}
						fetchNextPage={query.fetchNextPage}
						shown={query.data.pages.flatMap((page) => page.items).length}
						total={query.data.pages[0]?.total ?? 0}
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
	value: ApiKey | null;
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
				return setSubmitError(m.duration_hint());
			try {
				await onSubmit({ ...input, name: input.name.trim() });
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_api_key()));
			}
		},
	});
	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
			<button
				type="button"
				aria-label={m.close()}
				className="absolute inset-0 bg-overlay backdrop-blur-sm"
				onClick={onCancel}
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="api-key-dialog-title"
				className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-ui border border-ui-border bg-surface text-foreground shadow-2xl"
			>
				<div className="sticky top-0 z-10 flex items-start gap-4 border-b border-ui-border bg-surface p-5">
					<div className="min-w-0 flex-1">
						<h2 id="api-key-dialog-title" className="text-lg font-bold">
							{value ? m.edit_api_key() : m.create_api_key()}
						</h2>
						<p className="mt-1 text-sm text-muted">{m.api_key_scope_hint()}</p>
					</div>
					<button
						type="button"
						onClick={onCancel}
						className="grid size-9 place-items-center rounded-ui border border-ui-border text-muted hover:bg-surface-muted hover:text-foreground"
						aria-label={m.close()}
					>
						<X size={16} />
					</button>
				</div>
				<FormError message={submitError} />
				<form
					noValidate
					onSubmit={(event) =>
						void submitFormAndFocusFirstError(event, form.handleSubmit)
					}
				>
					<div className="grid gap-4 p-5 md:grid-cols-2">
						<form.AppField
							name="name"
							validators={{
								onChange: ({ value }) =>
									value.trim().length >= 2 ? undefined : m.key_name_required(),
							}}
							children={(field) => <field.TextField label={m.key_name()} />}
						/>
						<form.AppField
							name="durationDays"
							validators={{
								onChange: ({ value }) =>
									Number.isInteger(value) && value >= 1 && value <= 365
										? undefined
										: m.duration_hint(),
							}}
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
											<div className="mb-2 grid grid-cols-[1fr_64px_64px] items-center gap-2 px-3 text-xs font-bold uppercase tracking-wide text-muted">
												<span>{m.resource()}</span>
												<label className="flex cursor-pointer flex-col items-center gap-1">
													<span>{m.read()}</span>
													<input
														type="checkbox"
														aria-label={m.toggle_all_resource_access({
															access: m.read(),
														})}
														checked={allRead}
														onChange={(event) => {
															resources.forEach((resource) => {
																form.setFieldValue(
																	`access.${resource}`,
																	event.target.checked
																		? access[resource] === 'read_write'
																			? 'read_write'
																			: 'read'
																		: 'none',
																);
															});
														}}
														className="size-4 accent-brand"
													/>
												</label>
												<label className="flex cursor-pointer flex-col items-center gap-1">
													<span>{m.write()}</span>
													<input
														type="checkbox"
														aria-label={m.toggle_all_resource_access({
															access: m.write(),
														})}
														checked={allWrite}
														onChange={(event) => {
															resources.forEach((resource) => {
																form.setFieldValue(
																	`access.${resource}`,
																	event.target.checked ? 'read_write' : 'read',
																);
															});
														}}
														className="size-4 accent-brand"
													/>
												</label>
											</div>
											<div className="overflow-hidden rounded-ui border border-ui-border">
												{resources.map((resource) => {
													const level = access[resource];
													return (
														<div
															key={resource}
															className="grid grid-cols-[1fr_64px_64px] items-center gap-2 border-b border-ui-border px-3 py-3 last:border-b-0"
														>
															<span className="text-sm font-semibold capitalize">
																{resource}
															</span>
															<label className="grid place-items-center">
																<input
																	type="checkbox"
																	aria-label={m.resource_access({
																		access: m.read(),
																		resource,
																	})}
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
																	className="size-4 accent-brand"
																/>
															</label>
															<label className="grid place-items-center">
																<input
																	type="checkbox"
																	aria-label={m.resource_access({
																		access: m.write(),
																		resource,
																	})}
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
																	className="size-4 accent-brand"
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
							<p className="mt-2 text-xs text-muted">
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
											hint={m.key_enabled_hint()}
										/>
									)}
								/>
							</div>
						)}
					</div>
					<div className="sticky bottom-0 flex justify-end gap-2 border-t border-ui-border bg-surface-muted p-4">
						<button
							type="button"
							onClick={onCancel}
							className="ui-button ui-button--secondary"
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
		timeZone: string;
		defaultCurrency: string;
		taxRate: number;
		receiptHeader: string;
		receiptFooter: string;
		trackInventoryByDefault: boolean;
		posCashCountingEnabled: boolean;
		storefrontStyle: StorefrontStyle;
		storefrontBrandColor: string;
		storefrontAccentColor: string;
	};
	onSubmit: (value: {
		name: string;
		description: LocalizedText;
		logoUrl: string;
		coverUrl: string;
		website: string;
		timeZone: string;
		taxRate: number;
		receiptHeader: string;
		receiptFooter: string;
		trackInventoryByDefault: boolean;
		posCashCountingEnabled: boolean;
		storefrontStyle: StorefrontStyle;
		storefrontBrandColor: string;
		storefrontAccentColor: string;
	}) => Promise<unknown>;
}) {
	const form = useAppForm({
		defaultValues: {
			name: value.name,
			description: value.description,
			logoUrl: value.logoUrl ?? '',
			coverUrl: value.coverUrl ?? '',
			website: value.website,
			timeZone: value.timeZone,
			taxRate: value.taxRate / 100,
			receiptHeader: value.receiptHeader,
			receiptFooter: value.receiptFooter,
			trackInventoryByDefault: value.trackInventoryByDefault,
			posCashCountingEnabled: value.posCashCountingEnabled,
			storefrontStyle: value.storefrontStyle,
			storefrontBrandColor: value.storefrontBrandColor,
			storefrontAccentColor: value.storefrontAccentColor,
		},
		onSubmit: async ({ value: input }) => onSubmit(input),
	});
	return (
		<Card>
			<CardHeader
				title={m.restaurant_details()}
				description={m.restaurant_identity_hint()}
			/>
			<form
				noValidate
				onSubmit={(event) =>
					void submitFormAndFocusFirstError(event, form.handleSubmit)
				}
			>
				<div className="grid gap-5 p-5 md:grid-cols-2">
					<form.AppField
						name="name"
						validators={{
							onChange: ({ value }) =>
								value.trim().length >= 2
									? undefined
									: m.restaurant_name_required(),
						}}
						children={(field) => (
							<field.TextField label={m.restaurant_name()} />
						)}
					/>
					<label className="text-sm font-semibold">
						{m.public_url_slug()}
						<input value={value.slug} disabled className="ui-control mt-2" />
						<span className="mt-1 block text-xs font-normal text-muted">
							{m.public_url_generated_hint()}
						</span>
					</label>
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
									maxLength={4000}
									englishRequired={false}
								/>
							)}
						/>
					</div>
					<form.AppField
						name="storefrontStyle"
						children={(field) => (
							<StorefrontStylePicker
								value={field.state.value}
								onChange={field.handleChange}
							/>
						)}
					/>
					<form.Subscribe
						selector={(state) => ({
							brandColor: state.values.storefrontBrandColor,
							accentColor: state.values.storefrontAccentColor,
						})}
						children={({ brandColor, accentColor }) => (
							<StorefrontThemePicker
								brandColor={brandColor}
								accentColor={accentColor}
								onBrandColorChange={(next) =>
									form.setFieldValue('storefrontBrandColor', next)
								}
								onAccentColorChange={(next) =>
									form.setFieldValue('storefrontAccentColor', next)
								}
							/>
						)}
					/>
					<form.AppField
						name="website"
						validators={{
							onChange: ({ value }) =>
								!value.trim() || URL.canParse(value.trim())
									? undefined
									: m.website_url_required(),
						}}
						children={(field) => <field.TextField label={m.website()} />}
					/>
					<form.AppField
						name="timeZone"
						children={(field) => (
							<label className="text-sm font-semibold">
								{m.time_zone()}
								<select
									value={field.state.value}
									onChange={(event) => field.handleChange(event.target.value)}
									onBlur={field.handleBlur}
									className="ui-control mt-2"
								>
									{timeZoneOptions(field.state.value).map((zone) => (
										<option key={zone} value={zone}>
											{zone.replaceAll('_', ' ')}
										</option>
									))}
								</select>
							</label>
						)}
					/>
					<label className="text-sm font-semibold">
						{m.currency()}
						<input value="USD" disabled className="ui-control mt-2" />
						<span className="mt-1 block text-xs font-normal text-muted">
							{m.currency_fixed_hint()}
						</span>
					</label>
					<form.AppField
						name="taxRate"
						validators={{
							onChange: ({ value }) =>
								Number.isFinite(value) && value >= 0 && value <= 100
									? undefined
									: m.tax_rate_range(),
						}}
						children={(field) => (
							<field.TextField
								label={m.tax_rate()}
								type="number"
								hint={m.tax_rate_hint()}
							/>
						)}
					/>
					<div className="md:col-span-2 grid gap-4 rounded-ui border border-ui-border bg-surface-muted p-4 md:grid-cols-2">
						<form.AppField
							name="receiptHeader"
							children={(field) => (
								<field.TextAreaField
									label={m.receipt_header()}
									hint={m.receipt_header_hint()}
									maxLength={500}
								/>
							)}
						/>
						<form.AppField
							name="receiptFooter"
							children={(field) => (
								<field.TextAreaField
									label={m.receipt_footer()}
									hint={m.receipt_footer_hint()}
									maxLength={500}
								/>
							)}
						/>
					</div>
					<form.AppField
						name="trackInventoryByDefault"
						children={(field) => (
							<field.CheckboxField
								label={m.track_stock_default()}
								hint={m.track_stock_default_hint()}
							/>
						)}
					/>
					<form.AppField
						name="posCashCountingEnabled"
						children={(field) => (
							<label className="flex cursor-pointer items-center justify-between gap-4 rounded-ui border border-ui-border p-4">
								<span>
									<span className="block text-sm font-semibold">
										{m.cash_counting()}
									</span>
									<span className="mt-1 block text-xs font-normal text-muted">
										{m.cash_counting_hint()}
									</span>
								</span>
								<button
									type="button"
									role="switch"
									aria-checked={field.state.value}
									onClick={() => field.handleChange(!field.state.value)}
									className={`relative h-7 w-12 shrink-0 rounded-ui transition ${field.state.value ? 'bg-brand' : 'bg-ui-border-strong'}`}
								>
									<span
										className={`absolute top-1 size-5 rounded-ui bg-surface shadow transition ${field.state.value ? 'left-6' : 'left-1'}`}
									/>
								</button>
							</label>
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
								shape="square"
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
								shape="cover"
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

export function BranchForm({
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
				return setSubmitError(m.branch_name_error());
			try {
				await onSubmit({
					...input,
					name: input.name.trim(),
					address: input.address.trim(),
					phone: input.phone.trim(),
				});
			} catch (cause) {
				setSubmitError(errorMessage(cause, m.unable_save_branch()));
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
		<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
			<button
				type="button"
				aria-label={m.close()}
				className="absolute inset-0 bg-overlay backdrop-blur-sm"
				onClick={onCancel}
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="branch-dialog-title"
				className="relative w-full max-w-xl overflow-hidden rounded-ui border border-ui-border bg-surface text-foreground shadow-2xl"
			>
				<div className="flex items-start gap-4 border-b border-ui-border p-5">
					<div className="min-w-0 flex-1">
						<h2 id="branch-dialog-title" className="text-lg font-bold">
							{value.id ? m.edit_branch() : m.new_branch()}
						</h2>
						<p className="mt-1 text-sm text-muted">
							{m.branch_identity_hint()}
						</p>
					</div>
					<button
						type="button"
						onClick={onCancel}
						className="grid size-9 place-items-center rounded-ui border border-ui-border text-muted hover:bg-surface-muted hover:text-foreground"
						aria-label={m.close()}
					>
						<X size={16} />
					</button>
				</div>
				<FormError message={submitError} />
				<form
					noValidate
					onSubmit={(event) =>
						void submitFormAndFocusFirstError(event, form.handleSubmit)
					}
				>
					<div className="grid gap-4 p-5 md:grid-cols-2">
						<form.AppField
							name="name"
							validators={{
								onChange: ({ value }) =>
									value.trim().length >= 2 ? undefined : m.branch_name_error(),
							}}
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
					<div className="flex justify-end gap-2 border-t border-ui-border bg-surface-muted p-4">
						<button
							type="button"
							onClick={onCancel}
							className="ui-button ui-button--secondary"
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
