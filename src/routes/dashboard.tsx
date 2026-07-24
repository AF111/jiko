import { Link, Outlet, createFileRoute, redirect } from '@tanstack/react-router'
import {
  BadgePercent,
  Boxes,
  ExternalLink,
  Layers3,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  UserCircle,
  UserCog,
  Settings,
  UtensilsCrossed,
} from 'lucide-react'
import { authClient } from '#/auth/auth-client'
import ParaglideLocaleSwitcher from '#/components/LocaleSwitcher'
import { getDashboard, getSessionUser } from '#/data/restaurants.functions'
import { m } from '#/paraglide/messages'

export const Route = createFileRoute('/dashboard')({
  beforeLoad: async () => {
    if (!(await getSessionUser())) throw redirect({ to: '/login' })
  },
  loader: () => getDashboard(),
  component: DashboardLayout,
})

const mainNavigation = [
  { to: '/dashboard', label: m.overview, icon: LayoutDashboard, exact: true },
  { to: '/dashboard/items', label: m.items, icon: Users, exact: false },
  { to: '/dashboard/categories', label: m.categories, icon: Layers3, exact: false },
  { to: '/dashboard/customers', label: m.customers, icon: Boxes, exact: false },
  { to: '/dashboard/discounts', label: m.discounts, icon: BadgePercent, exact: false },
  { to: '/dashboard/staff', label: m.staff_access, icon: UserCog, exact: false },
] as const

function DashboardLayout() {
  const { user, restaurant, role } = Route.useLoaderData()
  const canCatalog = role === 'sales_manager' || role === 'admin' || role === 'super_admin'
  const canDiscounts = role === 'sales_manager' || role === 'admin' || role === 'super_admin'
  const canSettings = role === 'admin' || role === 'super_admin'
  const canStaff = role === 'super_admin'
  const availableNavigation = restaurant ? mainNavigation.filter((item) => (item.to !== '/dashboard/discounts' || canDiscounts) && (item.to !== '/dashboard/staff' || canStaff)) : mainNavigation.slice(0, 1)
  return (
    <div className="min-h-screen bg-[#f7f7f5] text-[#17211b]">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-neutral-200 bg-white p-5 md:flex">
        <Link to="/" className="flex items-center gap-2 px-2 text-xl font-bold">
          <span className="grid size-9 place-items-center rounded-xl bg-brand text-white">
            <UtensilsCrossed size={17} />
          </span>
          Jiko
        </Link>
        <nav className="mt-9 space-y-1">
          {availableNavigation.map(({ to, label, icon: Icon, exact }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact }}
              activeProps={{ className: 'bg-brand/10 text-brand-dark' }}
              inactiveProps={{ className: 'text-neutral-500 hover:bg-neutral-50' }}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition"
            >
              <Icon size={18} /> {label()}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-1 border-t border-neutral-100 pt-4">
          {canSettings && <Link to="/dashboard/settings" activeProps={{ className: 'bg-brand/10 text-brand-dark' }} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-neutral-500"><Settings size={17} /> {m.settings()}</Link>}
          <Link to="/dashboard/profile" activeProps={{ className: 'bg-brand/10 text-brand-dark' }} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-neutral-500"><UserCircle size={17} /> {m.profile()}</Link>
          <div className="pt-3">
          <p className="truncate px-3 text-sm font-bold">{restaurant?.name ?? 'Jiko workspace'}</p>
          <p className="mt-0.5 truncate px-3 text-xs text-neutral-400">{user.email} · {role?.replace('_', ' ')}</p>
          <button
            type="button"
            onClick={async () => {
              await authClient.signOut()
              window.location.href = '/login'
            }}
            className="mt-3 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-neutral-500 hover:bg-neutral-50"
          >
            <LogOut size={17} /> {m.sign_out()}
          </button>
          </div>
        </div>
      </aside>

      <div className="md:ml-64">
        <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white/90 px-5 py-3.5 backdrop-blur md:px-8">
          <div className="mx-auto flex max-w-6xl items-center justify-between">
            <div className="flex items-center gap-3 md:hidden">
              <span className="grid size-9 place-items-center rounded-xl bg-brand text-white"><Menu size={18} /></span>
              <span className="font-bold">Jiko</span>
            </div>
            <div className="hidden md:block">
              <p className="text-sm font-semibold">{restaurant?.name ?? 'Restaurant admin'}</p>
              <p className="text-xs text-neutral-400">{m.manage_restaurant()}</p>
            </div>
            <div className="flex items-center gap-2">
              <ParaglideLocaleSwitcher />
              {restaurant && (
                <Link
                  to="/r/$restaurantSlug"
                  params={{ restaurantSlug: restaurant.slug }}
                  target="_blank"
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold shadow-sm hover:border-brand"
                >
                  View restaurant <ExternalLink size={14} />
                </Link>
              )}
            </div>
          </div>
        </header>

        <div className="border-b border-neutral-200 bg-white px-3 py-2 md:hidden">
          <nav className="flex gap-1 overflow-x-auto">
            {availableNavigation.map(({ to, label, icon: Icon, exact }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact }}
                activeProps={{ className: 'bg-brand/10 text-brand-dark' }}
                inactiveProps={{ className: 'text-neutral-500' }}
                className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold"
              >
                <Icon size={15} /> {label()}
              </Link>
            ))}
            {restaurant && canCatalog && <Link to="/dashboard/items" activeProps={{ className: 'bg-brand/10 text-brand-dark' }} className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold"><Boxes size={15} /> {m.items()}</Link>}
            <Link to="/dashboard/profile" activeProps={{ className: 'bg-brand/10 text-brand-dark' }} className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold"><UserCircle size={15} /> {m.profile()}</Link>
            {canSettings && <Link to="/dashboard/settings" activeProps={{ className: 'bg-brand/10 text-brand-dark' }} className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold"><Settings size={15} /> {m.settings()}</Link>}
          </nav>
        </div>

        <main className="mx-auto max-w-6xl px-5 py-7 md:px-8 md:py-9">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
