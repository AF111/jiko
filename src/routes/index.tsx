import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight, Check, Menu, Sparkles } from 'lucide-react'
import ParaglideLocaleSwitcher from '#/components/LocaleSwitcher'
import { m } from '#/paraglide/messages'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  return (
    <main className="min-h-screen bg-[#f7f5ef] text-[#17211b]">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link to="/" className="flex items-center gap-2 text-xl font-bold">
          <span className="grid size-9 place-items-center rounded-xl bg-brand text-white">
            <Menu size={18} />
          </span>
          Jiko
        </Link>
        <div className="flex items-center gap-2">
          <ParaglideLocaleSwitcher />
          <Link
            to="/login"
            className="rounded-full border border-[#d9ddd7] bg-white px-5 py-2.5 text-sm font-semibold shadow-sm transition hover:border-brand"
          >
            {m.restaurant_login()}
          </Link>
        </div>
      </nav>

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-24 pt-14 lg:grid-cols-[1.05fr_.95fr] lg:pt-24">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand/10 px-3 py-1.5 text-sm font-semibold text-brand-dark">
            <Sparkles size={14} /> {m.menu_beautifully_online()}
          </div>
          <h1 className="max-w-3xl font-display text-5xl font-bold leading-[1.05] tracking-tight md:text-7xl">
            {m.restaurant_web_home()}
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-[#607066]">
            {m.home_intro()}
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3.5 font-bold text-white shadow-lg shadow-brand/20 transition hover:bg-brand-dark"
            >
              {m.create_restaurant()} <ArrowRight size={17} />
            </Link>
            <span className="text-sm text-[#758078]">{m.free_start()}</span>
          </div>
          <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium text-[#536158]">
            {[m.email_code_login(), m.easy_menu_updates(), m.shareable_link()].map(
              (item) => (
                <span key={item} className="flex items-center gap-2">
                  <Check size={16} className="text-brand" /> {item}
                </span>
              ),
            )}
          </div>
        </div>

        <div className="relative rounded-[2.5rem] bg-[#17211b] p-4 shadow-2xl">
          <div className="overflow-hidden rounded-[1.8rem] bg-white">
            <div className="h-56 bg-[url('https://images.unsplash.com/photo-1517248135467-4c7edcad34c5?w=1200&auto=format&fit=crop')] bg-cover bg-center" />
            <div className="p-7">
              <div className="-mt-14 mb-5 grid size-20 place-items-center rounded-2xl border-4 border-white bg-brand font-display text-3xl font-bold text-white shadow-lg">
                M
              </div>
              <p className="text-xs font-bold uppercase tracking-[.2em] text-brand">
                {m.welcome_to()}
              </p>
              <h2 className="mt-1 font-display text-3xl font-bold">Marigold Kitchen</h2>
              <p className="mt-3 text-sm leading-6 text-neutral-500">
                Seasonal plates, warm hospitality, and food made to bring
                people together.
              </p>
              <div className="mt-6 rounded-xl bg-brand px-4 py-3 text-center text-sm font-bold text-white">
                {m.browse_menu()}
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
