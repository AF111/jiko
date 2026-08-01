import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
	ArrowDown,
	ArrowLeft,
	ArrowUp,
	Ban,
	Coins,
	DollarSign,
	Gift,
	Plus,
	Trash2,
	Users,
	WalletCards,
	ShieldCheck,
	X,
} from 'lucide-react';
import { useState } from 'react';
import {
	Card,
	CardHeader,
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { CustomerForm } from '#/components/admin/customer-form';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import {
	destructiveFeedback,
	notifyError,
	notifySuccess,
} from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/customers/$customerId')({
	component: EditCustomerPage,
});

function EditCustomerPage() {
	const { customerId } = Route.useParams();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const query = useQuery(
		orpc.admin.getCustomer.queryOptions({ input: { id: customerId } }),
	);
	const balances = useQuery(
		orpc.admin.getCustomerBalanceHistory.queryOptions({
			input: { id: customerId },
		}),
	);
	const update = useMutation(orpc.admin.updateCustomer.mutationOptions());
	const remove = useMutation(orpc.admin.deleteCustomer.mutationOptions());
	const setStatus = useMutation(orpc.admin.setCustomerStatus.mutationOptions());
	const adjust = useMutation(
		orpc.admin.adjustCustomerBalance.mutationOptions(),
	);
	const [deleting, setDeleting] = useState(false);
	const [deleteError, setDeleteError] = useState('');
	const [adjusting, setAdjusting] = useState(false);
	const [adjustmentOperation, setAdjustmentOperation] = useState<
		'add' | 'deduct'
	>('add');
	const [adjustmentBalance, setAdjustmentBalance] = useState<
		'credit' | 'points'
	>('credit');
	const [adjustmentAmount, setAdjustmentAmount] = useState('');
	const [adjustmentNote, setAdjustmentNote] = useState('');
	const [adjustmentError, setAdjustmentError] = useState('');
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<Users />}
				title={m.unable_load_customer()}
				description={query.error.message}
			/>
		);
	const customer = query.data;
	return (
		<>
			<PageHeader
				eyebrow={m.customers()}
				title={customer.name}
				description={m.edit_customer_description()}
				action={
					<Link
						to="/dashboard/customers"
						className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold"
					>
						<ArrowLeft size={16} /> {m.customers()}
					</Link>
				}
			/>
			<CustomerForm
				key={customer.id}
				defaultValues={{
					name: customer.name,
					email: customer.email,
					phone: customer.phone,
					notes: customer.notes,
				}}
				submitLabel={m.save_customer()}
				onSubmit={async (value) => {
					try {
						await update.mutateAsync({ id: customer.id, ...value });
						await Promise.all([
							queryClient.invalidateQueries({
								queryKey: orpc.admin.listCustomers.key(),
							}),
							queryClient.invalidateQueries({
								queryKey: orpc.admin.getCustomer.key(),
							}),
						]);
						notifySuccess(m.customer_saved());
					} catch (cause) {
						notifyError(cause, m.unable_save_customer());
						throw cause;
					}
				}}
			/>
			<div className="mt-6 grid gap-4 lg:grid-cols-[300px_1fr]">
				<div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
					<div className="flex items-center justify-between">
						<span className="grid size-10 place-items-center rounded-xl bg-violet-50 text-violet-700">
							<WalletCards size={18} />
						</span>
						<button
							type="button"
							onClick={() => {
								setAdjustmentOperation('add');
								setAdjustmentBalance('credit');
								setAdjustmentAmount('');
								setAdjustmentNote('');
								setAdjustmentError('');
								setAdjusting(true);
							}}
							className="inline-flex h-9 items-center gap-2 rounded-xl bg-brand px-3 text-xs font-bold text-white"
						>
							<Plus size={14} /> {m.adjust_balance()}
						</button>
					</div>
					<p className="mt-5 text-xs font-black uppercase tracking-wider text-neutral-400">
						{m.customer_credit_title()}
					</p>
					<p className="mt-1 text-3xl font-black">
						${((balances.data?.customer.creditBalance ?? 0) / 100).toFixed(2)}
					</p>
					<div className="mt-4 flex items-center gap-3 rounded-xl bg-amber-50 p-3">
						<Gift className="text-amber-700" size={18} />
						<div>
							<p className="text-xs font-black text-amber-900">
								{balances.data?.customer.loyaltyPoints ?? 0}{' '}
								{m.loyalty_points().toLowerCase()}
							</p>
							<p className="text-[11px] text-amber-700">
								{m.lifetime_points({
									points: balances.data?.customer.lifetimeLoyaltyPoints ?? 0,
								})}
							</p>
						</div>
					</div>
				</div>
				<div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
					<div className="border-b p-4">
						<h2 className="font-black">{m.credit_loyalty_activity()}</h2>
						<p className="mt-1 text-xs text-neutral-400">
							{m.credit_loyalty_activity_hint()}
						</p>
					</div>
					<div className="max-h-72 divide-y overflow-y-auto">
						{balances.data?.transactions.map((transaction) => (
							<div
								key={transaction.id}
								className="flex items-center justify-between gap-4 px-4 py-3"
							>
								<div className="min-w-0">
									<p className="truncate text-sm font-bold capitalize">
										{transaction.kind.replaceAll('_', ' ')}
									</p>
									<p className="mt-0.5 truncate text-xs text-neutral-400">
										{transaction.note} ·{' '}
										{new Date(transaction.createdAt).toLocaleString()}
									</p>
								</div>
								<div className="shrink-0 text-right text-xs font-bold">
									{transaction.creditAmount !== 0 && (
										<p
											className={
												transaction.creditAmount > 0
													? 'text-emerald-700'
													: 'text-red-600'
											}
										>
											{transaction.creditAmount > 0 ? '+' : ''}$
											{(transaction.creditAmount / 100).toFixed(2)}
										</p>
									)}
									{transaction.pointsAmount !== 0 && (
										<p
											className={
												transaction.pointsAmount > 0
													? 'text-amber-700'
													: 'text-red-600'
											}
										>
											{transaction.pointsAmount > 0 ? '+' : ''}
											{transaction.pointsAmount} pts
										</p>
									)}
								</div>
							</div>
						))}
						{balances.data?.transactions.length === 0 && (
							<p className="p-8 text-center text-sm text-neutral-400">
								{m.no_credit_activity()}
							</p>
						)}
					</div>
				</div>
			</div>
			<Card className="mt-6 border-amber-200">
				<CardHeader
					title={
						customer.status === 'banned' ? m.banned_customer() : m.active()
					}
					description={m.ban_customer_description()}
					action={
						<button
							type="button"
							disabled={setStatus.isPending}
							onClick={async () => {
								try {
									const status =
										customer.status === 'banned' ? 'active' : 'banned';
									await setStatus.mutateAsync({ id: customer.id, status });
									await Promise.all([
										queryClient.invalidateQueries({
											queryKey: orpc.admin.getCustomer.key(),
										}),
										queryClient.invalidateQueries({
											queryKey: orpc.admin.listCustomers.key(),
										}),
									]);
									notifySuccess(
										status === 'banned'
											? m.customer_banned()
											: m.customer_unbanned(),
									);
								} catch (cause) {
									notifyError(cause, m.unable_save_customer());
								}
							}}
							className={
								customer.status === 'banned'
									? 'ui-button ui-button--secondary'
									: 'ui-button border-amber-300 bg-amber-50 text-amber-800'
							}
						>
							{customer.status === 'banned' ? (
								<ShieldCheck size={15} />
							) : (
								<Ban size={15} />
							)}
							{customer.status === 'banned'
								? m.unban_customer()
								: m.ban_customer()}
						</button>
					}
				/>
			</Card>
			<Card className="mt-6 border-primary/30">
				<CardHeader
					title={m.delete_customer()}
					description={
						customer.hasOrders
							? m.delete_customer_blocked_orders()
							: m.delete_customer_description()
					}
					action={
						<button
							type="button"
							disabled={customer.hasOrders}
							onClick={() => {
								setDeleteError('');
								remove.reset();
								setDeleting(true);
							}}
							className="ui-button ui-button--danger disabled:cursor-not-allowed disabled:opacity-40"
						>
							<Trash2 size={15} /> {m.delete_customer()}
						</button>
					}
				/>
			</Card>
			{deleting && (
				<DeleteConfirmDialog
					open
					entityName={customer.name}
					title={m.delete_customer()}
					description={m.delete_customer_description()}
					pending={remove.isPending}
					error={deleteError}
					onCancel={() => {
						setDeleteError('');
						setDeleting(false);
					}}
					onConfirm={async () => {
						setDeleteError('');
						try {
							await remove.mutateAsync({ id: customer.id });
							setDeleting(false);
							queryClient.removeQueries({
								queryKey: orpc.admin.listCustomers.key(),
							});
							destructiveFeedback();
							await navigate({ to: '/dashboard/customers' });
							queryClient.removeQueries({
								queryKey: orpc.admin.getCustomer.key(),
							});
							queryClient.removeQueries({
								queryKey: orpc.admin.getCustomerBalanceHistory.key(),
							});
							notifySuccess(m.customer_deleted());
						} catch (cause) {
							notifyError(cause, m.unable_delete_customer());
							setDeleteError(
								cause instanceof Error
									? cause.message
									: m.unable_delete_customer(),
							);
						}
					}}
				/>
			)}
			{adjusting && (
				<div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4">
					<form
						className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl"
						onSubmit={async (event) => {
							event.preventDefault();
							setAdjustmentError('');
							try {
								const amount = Number(adjustmentAmount);
								if (!Number.isFinite(amount) || amount <= 0)
									throw new Error(m.positive_amount_required());
								await adjust.mutateAsync({
									id: customer.id,
									operation: adjustmentOperation,
									balance: adjustmentBalance,
									amount,
									note: adjustmentNote,
								});
								await queryClient.invalidateQueries({
									queryKey: orpc.admin.getCustomerBalanceHistory.key(),
								});
								setAdjusting(false);
								setAdjustmentAmount('');
								setAdjustmentNote('');
								notifySuccess(m.customer_balance_updated());
							} catch (cause) {
								notifyError(cause, m.unable_adjust_balance());
								setAdjustmentError(
									cause instanceof Error
										? cause.message
										: m.unable_adjust_balance(),
								);
							}
						}}
					>
						<div className="flex items-center justify-between border-b p-5">
							<div>
								<h2 className="font-black">{m.manage_customer_balance()}</h2>
								<p className="mt-1 text-xs text-neutral-400">
									{m.manage_customer_balance_hint()}
								</p>
							</div>
							<button
								type="button"
								onClick={() => setAdjusting(false)}
								className="grid size-9 place-items-center rounded-xl bg-neutral-100"
							>
								<X size={16} />
							</button>
						</div>
						<div className="space-y-5 p-5">
							<div className="grid grid-cols-2 gap-2 rounded-2xl bg-neutral-100 p-1.5">
								<button
									type="button"
									onClick={() => setAdjustmentOperation('add')}
									className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-black transition ${
										adjustmentOperation === 'add'
											? 'bg-white text-emerald-700 shadow-sm'
											: 'text-neutral-500'
									}`}
								>
									<ArrowUp size={16} /> {m.add_balance()}
								</button>
								<button
									type="button"
									onClick={() => setAdjustmentOperation('deduct')}
									className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-black transition ${
										adjustmentOperation === 'deduct'
											? 'bg-white text-red-700 shadow-sm'
											: 'text-neutral-500'
									}`}
								>
									<ArrowDown size={16} /> {m.deduct_balance()}
								</button>
							</div>
							<div className="grid grid-cols-2 gap-3">
								<button
									type="button"
									onClick={() => {
										setAdjustmentBalance('credit');
										setAdjustmentAmount('');
									}}
									className={`rounded-2xl border p-4 text-left transition ${
										adjustmentBalance === 'credit'
											? 'border-violet-300 bg-violet-50 ring-2 ring-violet-100'
											: 'border-neutral-200'
									}`}
								>
									<DollarSign size={18} className="text-violet-700" />
									<span className="mt-3 block text-sm font-black">
										{m.customer_credit_title()}
									</span>
									<span className="mt-1 block text-xs text-neutral-500">
										$
										{(
											(balances.data?.customer.creditBalance ?? 0) / 100
										).toFixed(2)}{' '}
										{m.available().toLowerCase()}
									</span>
								</button>
								<button
									type="button"
									onClick={() => {
										setAdjustmentBalance('points');
										setAdjustmentAmount('');
									}}
									className={`rounded-2xl border p-4 text-left transition ${
										adjustmentBalance === 'points'
											? 'border-amber-300 bg-amber-50 ring-2 ring-amber-100'
											: 'border-neutral-200'
									}`}
								>
									<Coins size={18} className="text-amber-700" />
									<span className="mt-3 block text-sm font-black">
										{m.loyalty_points()}
									</span>
									<span className="mt-1 block text-xs text-neutral-500">
										{balances.data?.customer.loyaltyPoints ?? 0}{' '}
										{m.available().toLowerCase()}
									</span>
								</button>
							</div>
							<label className="block text-sm font-bold">
								{adjustmentBalance === 'credit'
									? m.credit_amount()
									: m.points_amount()}
								<div className="relative mt-2">
									{adjustmentBalance === 'credit' && (
										<span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-neutral-400">
											$
										</span>
									)}
									<input
										autoFocus
										type="number"
										min="0"
										max={
											adjustmentOperation === 'deduct'
												? adjustmentBalance === 'credit'
													? (balances.data?.customer.creditBalance ?? 0) / 100
													: (balances.data?.customer.loyaltyPoints ?? 0)
												: 100000
										}
										step={adjustmentBalance === 'credit' ? '0.01' : '1'}
										inputMode="decimal"
										value={adjustmentAmount}
										onChange={(event) => {
											if (
												event.target.value === '' ||
												Number(event.target.value) >= 0
											)
												setAdjustmentAmount(event.target.value);
										}}
										className={`h-14 w-full rounded-2xl border bg-neutral-50 pr-4 text-xl font-black outline-none focus:border-brand ${
											adjustmentBalance === 'credit' ? 'pl-9' : 'pl-4'
										}`}
									/>
								</div>
							</label>
							<label className="block text-sm font-bold">
								{m.reason()}
								<textarea
									required
									minLength={2}
									maxLength={200}
									value={adjustmentNote}
									onChange={(event) => setAdjustmentNote(event.target.value)}
									className="mt-2 min-h-20 w-full rounded-2xl border bg-neutral-50 p-3 outline-none focus:border-brand"
								/>
							</label>
							{adjustmentError && (
								<p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">
									{adjustmentError}
								</p>
							)}
						</div>
						<div className="flex justify-end gap-2 border-t bg-neutral-50 p-4">
							<button
								type="button"
								onClick={() => setAdjusting(false)}
								className="h-10 rounded-xl border bg-white px-4 text-sm font-bold"
							>
								{m.cancel()}
							</button>
							<button
								type="submit"
								disabled={
									adjust.isPending ||
									!adjustmentAmount ||
									Number(adjustmentAmount) <= 0
								}
								className="h-10 rounded-xl bg-brand px-4 text-sm font-bold text-white disabled:opacity-40"
							>
								{adjust.isPending
									? m.saving()
									: adjustmentOperation === 'add'
										? m.confirm_addition()
										: m.confirm_deduction()}
							</button>
						</div>
					</form>
				</div>
			)}
		</>
	);
}
