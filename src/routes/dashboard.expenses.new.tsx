import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
	createFileRoute,
	getRouteApi,
	Link,
	useNavigate,
} from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '#/components/admin/admin-ui';
import { ExpenseForm } from '#/components/admin/expense-form';
import { notifySuccess } from '#/lib/feedback';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard/expenses/new')({
	component: NewExpensePage,
});

function NewExpensePage() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const create = useMutation(orpc.finance.createExpense.mutationOptions());
	const { branches, activeBranch } = getRouteApi('/dashboard').useLoaderData();
	const orderedBranches = [...branches].sort((left, right) =>
		left.id === activeBranch?.id ? -1 : right.id === activeBranch?.id ? 1 : 0,
	);

	return (
		<>
			<PageHeader
				eyebrow={m.expenses()}
				title={m.new_expense()}
				description={m.expense_tracker_description()}
				action={
					<Link
						to="/dashboard/expenses"
						className="ui-button ui-button--secondary"
					>
						<ArrowLeft size={16} /> {m.expenses()}
					</Link>
				}
			/>
			<ExpenseForm
				branches={orderedBranches}
				submitLabel={m.new_expense()}
				onSubmit={async (value) => {
					const expense = await create.mutateAsync(value);
					await queryClient.invalidateQueries({
						queryKey: orpc.finance.listExpenses.key(),
					});
					notifySuccess(m.expense_saved());
					await navigate({
						to: '/dashboard/expenses/$expenseId',
						params: { expenseId: expense.id },
					});
				}}
			/>
		</>
	);
}
