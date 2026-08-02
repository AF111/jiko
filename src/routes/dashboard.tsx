import {
	createFileRoute,
	Link,
	Outlet,
	redirect,
	useRouterState,
} from '@tanstack/react-router';
import {
	BadgePercent,
	BarChart3,
	Boxes,
	Building2,
	ChefHat,
	ChevronDown,
	ExternalLink,
	Gift,
	Headphones,
	History,
	Layers3,
	LayoutDashboard,
	ListOrdered,
	LogOut,
	type LucideIcon,
	MapPin,
	Menu,
	MonitorUp,
	MonitorSmartphone,
	ScrollText,
	Settings,
	ShoppingCart,
	UserCircle,
	UserCog,
	Users,
	UtensilsCrossed,
	WalletCards,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { authClient } from '#/auth/auth-client';
import ParaglideLocaleSwitcher from '#/components/locale-switcher';
import { BranchSwitcher } from '#/components/admin/branch-switcher';
import {
	NotificationCenterButton,
	useOrderNotificationFeed,
} from '#/components/admin/notification-center';
import { ThemeSwitcher } from '#/components/theme-switcher';
import { getDashboard, getSessionUser } from '#/data/restaurants.functions';
import { roleHasPermission } from '#/lib/business-rules';
import { m } from '#/paraglide/messages';

export const Route = createFileRoute('/dashboard')({
	beforeLoad: async () => {
		const sessionUser = await getSessionUser();
		if (!sessionUser) throw redirect({ to: '/login' });
		if (sessionUser.posLocked) throw redirect({ to: '/pos' });
		const dashboard = await getDashboard();
		if (dashboard.role === 'cashier') throw redirect({ to: '/pos' });
		if (dashboard.restaurant && !dashboard.branches.length)
			throw redirect({ to: '/select-branch' });
		return { dashboard };
	},
	loader: ({ context }) => context.dashboard,
	component: DashboardLayout,
});

const navigationGroups = [
	{
		label: m.workspace,
		items: [
			{
				to: '/dashboard',
				label: m.overview,
				icon: LayoutDashboard,
				exact: true,
			},
			{
				to: '/dashboard/staff',
				label: m.staff_access,
				icon: UserCog,
				exact: false,
			},
			{
				to: '/dashboard/customers',
				label: m.customers,
				icon: Users,
				exact: false,
			},
		],
	},
	{
		label: m.operations,
		items: [
			{
				to: '/dashboard/orders',
				label: m.orders,
				icon: ListOrdered,
				exact: false,
			},
			{
				to: '/dashboard/pos-sessions',
				label: m.pos_sessions,
				icon: History,
				exact: false,
			},
			{
				to: '/dashboard/audit-log',
				label: m.audit_log,
				icon: ScrollText,
				exact: false,
			},
		],
	},
	{
		label: m.insights,
		items: [
			{
				to: '/dashboard/reports',
				label: m.advanced_reports,
				icon: BarChart3,
				exact: false,
			},
			{
				to: '/dashboard/expenses',
				label: m.expenses,
				icon: WalletCards,
				exact: false,
			},
		],
	},
	{
		label: m.catalog,
		items: [
			{
				to: '/dashboard/items',
				label: m.items,
				icon: Boxes,
				exact: false,
			},
			{
				to: '/dashboard/categories',
				label: m.categories,
				icon: Layers3,
				exact: false,
			},
			{
				to: '/dashboard/discounts',
				label: m.discounts,
				icon: BadgePercent,
				exact: false,
			},
		],
	},
] as const;

function DashboardLayout() {
	const { user, restaurant, role, branches, activeBranch } =
		Route.useLoaderData();
	const canCatalog = roleHasPermission(role, 'catalog');
	const canDiscounts = roleHasPermission(role, 'discounts');
	const canSettings = roleHasPermission(role, 'settings');
	const canStaff = roleHasPermission(role, 'staff');
	const canOrders = roleHasPermission(role, 'orders');
	const canFinance =
		roleHasPermission(role, 'reports') && roleHasPermission(role, 'expenses');
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const notificationFeed = useOrderNotificationFeed({
		branchId: activeBranch?.id,
		onOrdersPage: pathname.startsWith('/dashboard/orders'),
	});
	const availableGroups = navigationGroups
		.map((group) => ({
			...group,
			items: group.items.filter(
				(item) =>
					(item.to === '/dashboard' || Boolean(restaurant)) &&
					(item.to !== '/dashboard/discounts' || canDiscounts) &&
					(item.to !== '/dashboard/staff' || canStaff) &&
					(item.to !== '/dashboard/orders' || canOrders) &&
					(item.to !== '/dashboard/reports' || canFinance) &&
					(item.to !== '/dashboard/expenses' || canFinance) &&
					(item.to !== '/dashboard/pos-sessions' || canSettings) &&
					(item.to !== '/dashboard/items' || canCatalog) &&
					(item.to !== '/dashboard/categories' || canCatalog),
			),
		}))
		.filter((group) => group.items.length > 0);
	const mobileNavRef = useRef<HTMLDetailsElement>(null);
	return (
		<div className="admin-shell min-h-screen bg-canvas text-foreground">
			<aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-ui-border bg-surface p-4 md:flex">
				<Link to="/" className="flex items-center gap-2 px-2 text-xl font-bold">
					<span className="grid size-9 place-items-center rounded-ui bg-brand text-white">
						<UtensilsCrossed size={17} />
					</span>
					Jiko
				</Link>
				<nav className="mt-8 flex-1 overflow-y-auto">
					{availableGroups.map((group) => (
						<section key={group.label()} className="mb-4">
							<p className="mb-2 px-3 text-xs font-bold uppercase tracking-wider text-muted">
								{group.label()}
							</p>
							<div className="space-y-1">
								{group.items.map(({ to, label, icon: Icon, exact }) => (
									<Link
										key={to}
										to={to}
										activeOptions={{ exact }}
										activeProps={{
											className: 'bg-info-tint text-brand',
										}}
										inactiveProps={{
											className: 'text-muted hover:bg-surface-muted',
										}}
										className="flex min-h-10 items-center gap-3 rounded-ui px-3 py-2 text-sm font-semibold transition"
									>
										<Icon size={17} /> <span>{label()}</span>
										{to === '/dashboard/orders' &&
											notificationFeed.unreadOrderCount > 0 && (
												<span className="ml-auto grid min-h-5 min-w-5 place-items-center rounded-ui bg-accent px-1 text-[0.625rem] font-black text-white">
													{notificationFeed.unreadOrderCount > 99
														? '99+'
														: notificationFeed.unreadOrderCount}
												</span>
											)}
									</Link>
								))}
							</div>
						</section>
					))}
				</nav>
				<div className="mt-auto space-y-1 border-t border-ui-border pt-4">
					<Link
						to="/dashboard/profile"
						activeProps={{ className: 'bg-info-tint text-brand' }}
						className="flex min-h-10 items-center gap-3 rounded-ui px-3 py-2 text-sm font-semibold text-muted"
					>
						<UserCircle size={17} /> {m.profile()}
					</Link>
					{canSettings && <SettingsNavigation />}
					<div className="pt-3">
						<p className="truncate px-3 text-sm font-bold">
							{restaurant?.name ?? 'Jiko workspace'}
						</p>
						<p className="mt-1 truncate px-3 text-xs text-muted">
							{user.email} · {role?.replace('_', ' ')}
						</p>
						<button
							type="button"
							onClick={async () => {
								await authClient.signOut();
								window.location.href = '/login';
							}}
							className="mt-2 flex min-h-10 w-full items-center gap-3 rounded-ui px-3 py-2 text-sm font-medium text-muted hover:bg-surface-muted hover:text-foreground"
						>
							<LogOut size={17} /> {m.sign_out()}
						</button>
					</div>
				</div>
			</aside>

			<div className="flex min-h-screen flex-col md:ml-64">
				<header className="sticky top-0 z-20 h-16 border-b border-ui-border bg-surface/90 px-4 backdrop-blur md:px-8">
					<div className="mx-auto flex h-full max-w-6xl items-center justify-between">
						<div className="flex items-center gap-3 md:hidden">
							<span className="grid size-9 place-items-center rounded-ui bg-brand text-white">
								<Menu size={18} />
							</span>
							<span className="font-bold">Jiko</span>
						</div>
						<div className="hidden md:block">
							<p className="text-sm font-semibold">
								{restaurant?.name ?? 'Restaurant admin'}
							</p>
							<p className="text-xs text-muted">{m.manage_restaurant()}</p>
						</div>
						<div className="flex items-center gap-2">
							{restaurant && (
								<div className="hidden pr-2 lg:block">
									<div className="grid grid-cols-2 gap-2">
										<Link
											to="/pos"
											className="ui-button ui-button--primary ui-button--small"
										>
											<ShoppingCart size={19} /> POS
										</Link>
										<Link
											to="/dashboard/settings/display-links"
											className="ui-button ui-button--secondary ui-button--small text-accent"
										>
											<ChefHat size={19} /> {m.displays()}
										</Link>
									</div>
								</div>
							)}

							{activeBranch && (
								<BranchSwitcher
									branches={branches}
									activeBranchId={activeBranch.id}
								/>
							)}
							{activeBranch && (
								<NotificationCenterButton feed={notificationFeed} />
							)}
							<ThemeSwitcher />
							<ParaglideLocaleSwitcher />
							{restaurant && (
								<Link
									to="/r/$restaurantSlug"
									params={{ restaurantSlug: restaurant.slug }}
									search={{ branch: activeBranch?.slug }}
									target="_blank"
									className="ui-button ui-button--secondary ui-button--small hidden xl:inline-flex"
								>
									<span className="hidden lg:inline">View restaurant</span>{' '}
									<ExternalLink size={14} />
								</Link>
							)}
						</div>
					</div>
				</header>

				<div className="border-b border-ui-border bg-surface px-4 py-2 md:hidden">
					<details ref={mobileNavRef} className="group">
						<summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-ui px-2 text-sm font-bold text-muted">
							<Menu size={17} />
							{m.navigation()}
							<span className="ml-auto text-xs font-semibold text-muted group-open:hidden">
								{restaurant?.name}
							</span>
							<span className="ml-auto hidden text-xs font-semibold text-brand group-open:inline">
								{m.close()}
							</span>
						</summary>
						<nav className="space-y-4 pb-4 pt-4">
							{restaurant && (
								<section>
									<p className="mb-2 px-2 text-xs font-bold uppercase tracking-wider text-muted">
										{m.quick_actions()}
									</p>
									<div className="grid grid-cols-2 gap-2">
										<Link
											to="/pos"
											onClick={(event) =>
												event.currentTarget
													.closest('details')
													?.removeAttribute('open')
											}
											className="ui-button ui-button--primary"
										>
											<ShoppingCart size={16} /> POS
										</Link>
										<Link
											to="/dashboard/settings/display-links"
											onClick={(event) =>
												event.currentTarget
													.closest('details')
													?.removeAttribute('open')
											}
											className="ui-button ui-button--secondary text-accent"
										>
											<ChefHat size={16} /> {m.displays()}
										</Link>
									</div>
								</section>
							)}
							{availableGroups.map((group) => (
								<section key={group.label()}>
									<p className="mb-2 px-2 text-xs font-bold uppercase tracking-wider text-muted">
										{group.label()}
									</p>
									<div className="grid grid-cols-2 gap-1">
										{group.items.map(({ to, label, icon: Icon, exact }) => (
											<Link
												key={to}
												to={to}
												onClick={(event) =>
													event.currentTarget
														.closest('details')
														?.removeAttribute('open')
												}
												activeOptions={{ exact }}
												activeProps={{
													className: 'bg-info-tint text-brand',
												}}
												inactiveProps={{
													className: 'text-muted',
												}}
												className="flex min-h-10 items-center gap-2 rounded-ui px-3 text-xs font-semibold"
											>
												<Icon size={15} /> <span>{label()}</span>
												{to === '/dashboard/orders' &&
													notificationFeed.unreadOrderCount > 0 && (
														<span className="ml-auto grid min-h-5 min-w-5 place-items-center rounded-ui bg-accent px-1 text-[0.625rem] font-black text-white">
															{notificationFeed.unreadOrderCount > 99
																? '99+'
																: notificationFeed.unreadOrderCount}
														</span>
													)}
											</Link>
										))}
									</div>
								</section>
							))}
							<div className="grid grid-cols-2 gap-1 border-t border-ui-border pt-4">
								<Link
									to="/dashboard/profile"
									onClick={(event) =>
										event.currentTarget
											.closest('details')
											?.removeAttribute('open')
									}
									activeProps={{
										className: 'bg-info-tint text-brand',
									}}
									className="col-span-2 flex min-h-10 items-center gap-2 rounded-ui px-3 text-xs font-semibold text-muted"
								>
									<UserCircle size={15} /> {m.profile()}
								</Link>
								{canSettings && (
									<div className="col-span-2">
										<SettingsNavigation
											compact
											onNavigate={() =>
												mobileNavRef.current?.removeAttribute('open')
											}
										/>
									</div>
								)}
							</div>
						</nav>
					</details>
				</div>

				<main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 md:px-8">
					<Outlet />
				</main>
			</div>
		</div>
	);
}

function SettingsNavigation({
	compact = false,
	onNavigate,
}: {
	compact?: boolean;
	onNavigate?: () => void;
}) {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const active =
		pathname.startsWith('/dashboard/settings') ||
		pathname.startsWith('/dashboard/branches');
	const [open, setOpen] = useState(active);

	useEffect(() => {
		if (active) setOpen(true);
	}, [active]);

	return (
		<div>
			<button
				type="button"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				className={`flex w-full items-center rounded-ui font-semibold transition ${
					compact ? 'min-h-10 gap-2 px-3 text-xs' : 'gap-3 px-3 py-2.5 text-sm'
				} ${
					active
						? 'bg-info-tint text-brand'
						: 'text-muted hover:bg-surface-muted'
				}`}
			>
				<Settings size={compact ? 15 : 17} />
				<span className="flex-1 text-left">{m.settings()}</span>
				<ChevronDown
					size={compact ? 13 : 15}
					className={`text-muted transition-transform ${
						open ? 'rotate-180' : ''
					}`}
				/>
			</button>
			{open && (
				<div
					className={
						compact
							? 'mt-1 grid grid-cols-2 gap-1 pl-3'
							: 'ml-4 mt-1 space-y-1 border-l border-ui-border pl-2'
					}
				>
					<SettingsLink
						to="/dashboard/settings"
						exact
						icon={Building2}
						label={m.restaurant_settings()}
						compact={compact}
						onClick={onNavigate}
					/>
					<SettingsLink
						to="/dashboard/branches"
						icon={MapPin}
						label={m.branches()}
						compact={compact}
						onClick={onNavigate}
					/>
					<SettingsLink
						to="/dashboard/settings/payments"
						icon={WalletCards}
						label={m.payment_settings()}
						compact={compact}
						onClick={onNavigate}
					/>
					<SettingsLink
						to="/dashboard/settings/loyalty"
						icon={Gift}
						label={m.loyalty_system()}
						compact={compact}
						onClick={onNavigate}
					/>
					<SettingsLink
						to="/dashboard/settings/display-links"
						icon={MonitorUp}
						label={m.display_links()}
						compact={compact}
						onClick={onNavigate}
					/>
					<SettingsLink
						to="/dashboard/settings/pos-devices"
						icon={MonitorSmartphone}
						label={m.pos_devices()}
						compact={compact}
						onClick={onNavigate}
					/>
					<SettingsLink
						to="/dashboard/settings/support"
						icon={Headphones}
						label={m.support_channels()}
						compact={compact}
						onClick={onNavigate}
					/>
				</div>
			)}
		</div>
	);
}

type SettingsPath =
	| '/dashboard/settings'
	| '/dashboard/branches'
	| '/dashboard/settings/payments'
	| '/dashboard/settings/loyalty'
	| '/dashboard/settings/display-links'
	| '/dashboard/settings/pos-devices'
	| '/dashboard/settings/support';

function SettingsLink({
	to,
	label,
	icon: Icon,
	compact,
	exact = false,
	onClick,
}: {
	to: SettingsPath;
	label: string;
	icon: LucideIcon;
	compact: boolean;
	exact?: boolean;
	onClick?: () => void;
}) {
	return (
		<Link
			to={to}
			activeOptions={{ exact }}
			onClick={onClick}
			activeProps={{ className: 'bg-info-tint text-brand' }}
			inactiveProps={{ className: 'text-muted hover:bg-surface-muted' }}
			className={`flex items-center rounded-ui font-semibold transition ${
				compact ? 'min-h-10 gap-2 px-3 text-xs' : 'gap-2 px-3 py-2 text-xs'
			}`}
		>
			<Icon size={16} />
			{label}
		</Link>
	);
}
