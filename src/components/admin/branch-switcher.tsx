import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { orpc } from '#/orpc/client';
import { m } from '#/paraglide/messages';
import { ChoiceMenu } from './choice-menu';

type BranchOption = {
	id: string;
	name: string;
	isPrimary: boolean;
};

export function BranchSwitcher({
	branches,
	activeBranchId,
}: {
	branches: BranchOption[];
	activeBranchId: string;
}) {
	const router = useRouter();
	const queryClient = useQueryClient();
	const update = useMutation(orpc.admin.setActiveBranch.mutationOptions());
	const [error, setError] = useState('');

	if (branches.length <= 1) return null;

	return (
		<div className="relative w-36 sm:w-44">
			<ChoiceMenu
				label={m.active_branch()}
				value={activeBranchId}
				icon={<MapPin aria-hidden="true" size={16} className="text-brand" />}
				options={branches.map((branch) => ({
					value: branch.id,
					label: branch.name,
					shortLabel: branch.isPrimary ? 'P' : undefined,
				}))}
				onChange={(branchId) => {
					setError('');
					void update
						.mutateAsync({ branchId })
						.then(async () => {
							await router.invalidate({ sync: true });
							await queryClient.invalidateQueries();
						})
						.catch((cause) => {
							setError(
								cause instanceof Error
									? cause.message
									: m.unable_update_order(),
							);
						});
				}}
				disabled={update.isPending}
				fullWidth
				compact
			/>
			{error && (
				<p
					role="alert"
					className="absolute right-0 top-full z-50 mt-2 w-64 rounded-ui border border-accent/25 bg-surface p-2 text-xs font-semibold text-accent shadow-lg"
				>
					{error}
				</p>
			)}
		</div>
	);
}
