import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
	createFileRoute,
	getRouteApi,
	Link,
	useNavigate,
} from '@tanstack/react-router';
import { ArrowLeft, Ban, ReceiptText } from 'lucide-react';
import { useState } from 'react';
import {
	Button,
	Card,
	CardHeader,
	EmptyState,
	PageHeader,
	PageLoading,
} from '#/components/admin/admin-ui';
import { DeleteConfirmDialog } from '#/components/admin/delete-confirm-dialog';
import { ExpenseForm } from '#/components/admin/expense-form';
import { notifySuccess } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/expenses/$expenseId')({
	component: EditExpensePage,
});

function EditExpensePage() {
	const { expenseId } = Route.useParams();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { branches } = getRouteApi('/dashboard').useLoaderData();
	const query = useQuery(
		orpc.finance.getExpense.queryOptions({ input: { id: expenseId } }),
	);
	const update = useMutation(orpc.finance.updateExpense.mutationOptions());
	const voidExpense = useMutation(orpc.finance.voidExpense.mutationOptions());
	const [voiding, setVoiding] = useState(false);
	if (query.isPending) return <PageLoading />;
	if (query.isError)
		return (
			<EmptyState
				icon={<ReceiptText />}
				title={m.unable_load_expenses()}
				description={query.error.message}
				action={
					<div className="flex flex-wrap justify-center gap-2">
						<Button type="button" onClick={() => void query.refetch()}>
							{m.try_again()}
						</Button>
						<Link
							to="/dashboard/expenses"
							className="ui-button ui-button--secondary"
						>
							<ArrowLeft size={16} /> {m.expenses()}
						</Link>
					</div>
				}
			/>
		);
	const expense = query.data;

	return (
		<>
			<PageHeader
				eyebrow={m.expenses()}
				title={expense.description}
				description={`${expense.branchName} · ${expense.expenseDate}`}
				action={
					<Link
						to="/dashboard/expenses"
						className="ui-button ui-button--secondary"
					>
						<ArrowLeft size={16} /> {m.expenses()}
					</Link>
				}
			/>
			{expense.branchDisabled ? (
				<Card>
					<CardHeader
						title={m.read_only_financial_history()}
						description={m.branch_financial_history_hint()}
					/>
					<dl className="grid gap-4 border-t p-5 text-sm md:grid-cols-2">
						<div>
							<dt className="font-semibold text-muted">{m.amount()}</dt>
							<dd className="mt-1 font-bold">
								${(expense.amount / 100).toFixed(2)}
							</dd>
						</div>
						<div>
							<dt className="font-semibold text-muted">
								{m.expense_category()}
							</dt>
							<dd className="mt-1">{expense.category.replaceAll('_', ' ')}</dd>
						</div>
						<div>
							<dt className="font-semibold text-muted">{m.payee()}</dt>
							<dd className="mt-1">{expense.payee || '-'}</dd>
						</div>
						<div>
							<dt className="font-semibold text-muted">{m.payment_method()}</dt>
							<dd className="mt-1">
								{expense.paymentMethod.replaceAll('_', ' ')}
							</dd>
						</div>
						{expense.reference && (
							<div className="md:col-span-2">
								<dt className="font-semibold text-muted">
									{m.expense_reference()}
								</dt>
								<dd className="mt-1">{expense.reference}</dd>
							</div>
						)}
						{expense.notes && (
							<div className="md:col-span-2">
								<dt className="font-semibold text-muted">{m.notes()}</dt>
								<dd className="mt-1 whitespace-pre-wrap">{expense.notes}</dd>
							</div>
						)}
					</dl>
				</Card>
			) : expense.voidedAt ? (
				<Card>
					<CardHeader
						title={m.expense_voided()}
						description={m.void_expense_description()}
					/>
					<div className="p-4 text-sm text-muted">
						{expense.description} · ${(expense.amount / 100).toFixed(2)}
					</div>
				</Card>
			) : (
				<>
					<ExpenseForm
						key={expense.id}
						branches={branches}
						defaultValues={{
							branchId: expense.restaurantId,
							category: expense.category,
							description: expense.description,
							amount: expense.amount / 100,
							expenseDate: expense.expenseDate,
							payee: expense.payee,
							paymentMethod: expense.paymentMethod,
							reference: expense.reference,
							notes: expense.notes,
							receiptUrl: expense.receiptUrl ?? '',
						}}
						submitLabel={m.save_changes()}
						onSubmit={async (value) => {
							await update.mutateAsync({ id: expense.id, ...value });
							await Promise.all([
								queryClient.invalidateQueries({
									queryKey: orpc.finance.getExpense.key({
										input: { id: expense.id },
									}),
								}),
								queryClient.invalidateQueries({
									queryKey: orpc.finance.listExpenses.key(),
								}),
								queryClient.invalidateQueries({
									queryKey: orpc.finance.report.key(),
								}),
							]);
							notifySuccess(m.expense_saved());
						}}
					/>
					<Card className="mt-6 border-primary/30">
						<CardHeader
							title={m.void_expense()}
							description={m.void_expense_description()}
							action={
								<button
									type="button"
									className="ui-button ui-button--danger"
									onClick={() => setVoiding(true)}
								>
									<Ban size={16} /> {m.void_expense()}
								</button>
							}
						/>
					</Card>
				</>
			)}
			{voiding && !expense.branchDisabled ? (
				<DeleteConfirmDialog
					open
					entityName={expense.description}
					title={m.void_expense()}
					description={m.void_expense_description()}
					pending={voidExpense.isPending}
					confirmLabel={m.void_expense()}
					pendingLabel={m.please_wait()}
					icon={<Ban size={18} />}
					onCancel={() => setVoiding(false)}
					onConfirm={async () => {
						await voidExpense.mutateAsync({ id: expense.id });
						await Promise.all([
							queryClient.invalidateQueries({
								queryKey: orpc.finance.listExpenses.key(),
							}),
							queryClient.invalidateQueries({
								queryKey: orpc.finance.report.key(),
							}),
						]);
						setVoiding(false);
						notifySuccess(m.expense_voided());
						await navigate({ to: '/dashboard/expenses' });
					}}
				/>
			) : null}
		</>
	);
}
