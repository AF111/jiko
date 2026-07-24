import { createFileRoute, Link } from '@tanstack/react-router'


import { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Search,
  ShoppingCart,
  Coffee,
  Fish,
  Droplets,
  Utensils,
  Star,
  Flame,
  MapPin,
  Grid3x3,
} from 'lucide-react'
import { items, CATEGORIES, USD_TO_SOS } from '../data/menu-data'
import type { MenuItem } from '../types'
import { useCart } from '../context/cart-context'
import ItemModal from '../components/item-modal'
import CartDrawer from '../components/cart-drawer'
import JikoBadge from '../components/jiko-badge'

export const Route = createFileRoute('/menu')({
  component: RouteComponent,
})

const CATEGORY_ICONS: Record<string, React.ElementType> = {
  All: Grid3x3,
  'Breakfast & Shaah': Coffee,
  'Grills & Suqaar': Utensils,
  Seafood: Fish,
  'Fresh Juices': Droplets,
  Desserts: Star,
}

const BADGE_STYLES: Record<string, string> = {
  Popular: 'bg-orange-500 text-white',
  'Chef Special': 'bg-amber-600 text-white',
  Spicy: 'bg-red-500 text-white',
}

function fmt(usd: number, useSOS: boolean) {
  return useSOS ? `S.S. ${Math.round(usd * USD_TO_SOS).toLocaleString()}` : `$${usd.toFixed(2)}`
}

  function RouteComponent() {
  const tableNo = ''; // useSearch({from: '/menu', select: (s) => s?.table})
  const [activeCategory, setActiveCategory] = useState('All')
  const [search, setSearch] = useState('')
  const [useSOS, setUseSOS] = useState(false)
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null)
  const { dispatch, totalItems, totalUSD } = useCart()

  const filtered = useMemo(() => {
    return items.filter(item => {
      const matchCat = activeCategory === 'All' || item.category === activeCategory
      const q = search.toLowerCase()
      const matchSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      return matchCat && matchSearch
    })
  }, [activeCategory, search])

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-neutral-100 shadow-sm">
        <div className="max-w-2xl mx-auto px-4 pt-3 pb-0">
          <div className="flex items-center justify-between mb-3">
            <Link to="/" disabled className="flex items-center gap-2 group">
              {/* <ArrowLeft
                size={16}
                className="text-neutral-400 group-hover:text-orange-500 transition-colors"
              /> */}
              <div className="w-8 h-8 bg-orange-500 rounded-lg flex items-center justify-center shadow-md shadow-orange-200">
                <Flame size={15} className="text-white" />
              </div>
              <div className="leading-tight">
                <p className="font-bold text-slate-900 text-xs">Lido Beach</p>
                <p className="text-neutral-400 text-[10px]">Lounge</p>
              </div>
            </Link>

            <div className="hidden flex items-center gap-2">
              {tableNo && (
                <span className="bg-orange-100 text-orange-600 text-xs font-bold px-2.5 py-1.5 rounded-full flex items-center gap-1 border border-orange-200">
                  <MapPin size={10} />
                  Table {tableNo}
                </span>
              )}

              {/* Currency Toggle */}
              <button
                onClick={() => setUseSOS(v => !v)}
                className="flex bg-neutral-100 rounded-full p-0.5 text-xs font-bold transition-all"
                aria-label="Toggle currency"
              >
                <span
                  className={`px-2.5 py-1 rounded-full transition-all ${
                    !useSOS ? 'bg-white text-orange-500 shadow-sm' : 'text-neutral-400'
                  }`}
                >
                  USD
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full transition-all ${
                    useSOS ? 'bg-white text-green-600 shadow-sm' : 'text-neutral-400'
                  }`}
                >
                  SOS
                </span>
              </button>
            </div>
          </div>

          {/* Search */}
          <div className="relative mb-3">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
            />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search dishes, ingredients..."
              className="w-full bg-neutral-100 rounded-xl py-2.5 pl-8 pr-4 text-sm outline-none focus:bg-neutral-50 focus:ring-2 focus:ring-orange-200 transition-all"
            />
          </div>

          {/* Category Tabs */}
          <div className="flex gap-2 overflow-x-auto pb-3">
            {CATEGORIES.map(cat => {
              const Icon = CATEGORY_ICONS[cat]
              const active = activeCategory === cat
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex-shrink-0 ${
                    active
                      ? 'bg-orange-500 text-white shadow-md shadow-orange-200'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                  }`}
                >
                  {Icon && <Icon size={11} />}
                  {cat}
                </button>
              )
            })}
          </div>
        </div>
      </header>

      {/* Menu Items */}
      <main className="max-w-2xl mx-auto px-4 py-4 pb-36">
        {activeCategory !== 'All' && (
          <p className="text-xs text-neutral-400 mb-3 font-medium">
            {filtered.length} item{filtered.length !== 1 ? 's' : ''} in{' '}
            <span className="text-slate-700">{activeCategory}</span>
          </p>
        )}

        {filtered.length === 0 ? (
          <div className="text-center py-20 text-neutral-400">
            <Utensils size={44} className="mx-auto mb-4 opacity-20" />
            <p className="font-medium text-neutral-500">No dishes found</p>
            <p className="text-sm mt-1">Try a different search or category</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filtered.map((item, i) => (
              <MenuCard
                key={item.id}
                item={item}
                index={i}
                useSOS={useSOS}
                onSelect={() => !item.soldOut && setSelectedItem(item)}
              />
            ))}
          </div>
        )}
      </main>

      {/* Floating Cart Bar */}
      <AnimatePresence>
        {totalItems > 0 && (
          <motion.div
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="fixed bottom-0 left-0 right-0 z-20 px-4 pb-5 pt-2"
          >
            <div className="max-w-2xl mx-auto">
              <button
                onClick={() => dispatch({ type: 'OPEN' })}
                className="w-full flex items-center justify-between bg-orange-500 hover:bg-orange-600 text-white font-bold py-4 px-5 rounded-2xl shadow-2xl shadow-orange-500/40 transition-colors"
              >
                <span className="bg-white/25 px-2.5 py-1 rounded-lg text-sm">
                  {totalItems} item{totalItems > 1 ? 's' : ''}
                </span>
                <span className="flex items-center gap-2">
                  <ShoppingCart size={17} />
                  View Cart
                </span>
                <span className="text-sm font-semibold opacity-85">
                  {fmt(totalUSD, useSOS)}
                </span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <CartDrawer useSOS={useSOS} tableNo={tableNo} />

      <AnimatePresence>
        {selectedItem && (
          <ItemModal
            item={selectedItem}
            useSOS={useSOS}
            onClose={() => setSelectedItem(null)}
          />
        )}
      </AnimatePresence>

      <JikoBadge />
    </div>
  )
}

function MenuCard({
  item,
  index,
  useSOS,
  onSelect,
}: {
  item: MenuItem
  index: number
  useSOS: boolean
  onSelect: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.035, duration: 0.3 }}
      className={`bg-white rounded-2xl overflow-hidden shadow-sm border border-neutral-100 hover:shadow-md transition-shadow ${
        item.soldOut ? 'opacity-55' : ''
      }`}
    >
      <div className="flex">
        {/* Image */}
        <div className="relative w-28 h-28 flex-shrink-0 bg-neutral-200">
          <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
          {item.soldOut && (
            <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
              <span className="text-white text-[10px] font-bold bg-black/60 px-2 py-1 rounded-full">
                Sold Out
              </span>
            </div>
          )}
          {item.badge && !item.soldOut && (
            <span
              className={`absolute top-1.5 left-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full ${BADGE_STYLES[item.badge]}`}
            >
              {item.badge}
            </span>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 p-3 flex flex-col justify-between min-w-0">
          <div>
            <h3 className="font-bold text-sm text-slate-900 leading-snug mb-1">{item.name}</h3>
            <p className="text-xs text-neutral-500 line-clamp-2 leading-relaxed">{item.desc}</p>
          </div>
          <div className="flex items-center justify-between mt-2">
            <span className="font-bold text-orange-500 text-sm">{fmt(item.price, useSOS)}</span>
            {!item.soldOut && (
              <motion.button
                whileTap={{ scale: 0.93 }}
                onClick={onSelect}
                className="bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl transition-colors shadow-sm shadow-orange-200"
              >
                + Add
              </motion.button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  )
}
