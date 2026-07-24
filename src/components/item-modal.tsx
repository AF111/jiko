import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Plus, Minus } from 'lucide-react'
import type { MenuItem, CartItem } from '../types'
import { useCart } from '../context/cart-context'
import { USD_TO_SOS } from '../data/menu-data'

interface Props {
  item: MenuItem
  useSOS: boolean
  onClose: () => void
}

const BADGE_STYLES: Record<string, string> = {
  Popular: 'bg-orange-500 text-white',
  'Chef Special': 'bg-amber-600 text-white',
  Spicy: 'bg-red-500 text-white',
}

export default function ItemModal({ item, useSOS, onClose }: Props) {
  const { dispatch } = useCart()
  const [qty, setQty] = useState(1)
  const [selected, setSelected] = useState<Record<string, string[]>>(() => {
    const init: Record<string, string[]> = {}
    item.modifiers?.forEach(g => {
      if (g.type === 'radio' && g.options.length > 0) {
        init[g.id] = [g.options[0].id]
      } else {
        init[g.id] = []
      }
    })
    return init
  })

  const addonsTotal =
    item.modifiers?.reduce((sum, group) => {
      const picked = selected[group.id] || []
      return sum + group.options.filter(o => picked.includes(o.id)).reduce((s, o) => s + o.price, 0)
    }, 0) ?? 0

  const unitPrice = item.price + addonsTotal
  const totalPrice = unitPrice * qty

  const fmt = (usd: number) =>
    useSOS ? `S.S. ${Math.round(usd * USD_TO_SOS).toLocaleString()}` : `$${usd.toFixed(2)}`

  function toggle(groupId: string, optionId: string, type: 'radio' | 'checkbox') {
    setSelected(prev => {
      if (type === 'radio') return { ...prev, [groupId]: [optionId] }
      const cur = prev[groupId] || []
      return {
        ...prev,
        [groupId]: cur.includes(optionId) ? cur.filter(id => id !== optionId) : [...cur, optionId],
      }
    })
  }

  function addToCart() {
    const cartId = `${item.id}-${JSON.stringify(selected)}`
    const cartItem: CartItem = {
      cartId,
      menuItem: item,
      quantity: qty,
      selectedOptions: selected,
      addonsTotal,
      lineTotal: totalPrice,
    }
    dispatch({ type: 'ADD', item: cartItem })
    dispatch({ type: 'OPEN' })
    onClose()
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
        onClick={e => e.target === e.currentTarget && onClose()}
      >
        <motion.div
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 60 }}
          transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          className="bg-white rounded-t-3xl sm:rounded-2xl w-full sm:max-w-md max-h-[92vh] overflow-y-auto shadow-2xl"
        >
          <div className="relative h-52 bg-neutral-200 rounded-t-3xl sm:rounded-t-2xl overflow-hidden">
            <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
            <button
              onClick={onClose}
              className="absolute top-3 right-3 bg-white/90 backdrop-blur-sm p-2 rounded-full shadow-md hover:bg-white transition-colors"
            >
              <X size={18} className="text-slate-900" />
            </button>
            {item.badge && (
              <span
                className={`absolute top-3 left-3 px-2.5 py-1 text-xs font-bold rounded-full ${BADGE_STYLES[item.badge]}`}
              >
                {item.badge}
              </span>
            )}
          </div>

          <div className="p-5">
            <h2 className="font-display font-bold text-2xl text-slate-900 mb-1 leading-tight">
              {item.name}
            </h2>
            <p className="text-sm text-neutral-500 leading-relaxed mb-5">{item.desc}</p>

            {item.modifiers?.map(group => (
              <div key={group.id} className="mb-5">
                <h3 className="font-semibold text-sm text-slate-700 mb-2.5">{group.label}</h3>
                <div className="space-y-2">
                  {group.options.map(opt => {
                    const isSelected = (selected[group.id] || []).includes(opt.id)
                    return (
                      <button
                        key={opt.id}
                        onClick={() => toggle(group.id, opt.id, group.type)}
                        className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border transition-all ${
                          isSelected
                            ? 'border-orange-500 bg-orange-50'
                            : 'border-neutral-200 hover:border-neutral-300 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                              isSelected ? 'border-orange-500 bg-orange-500' : 'border-neutral-300'
                            }`}
                          >
                            {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                          </div>
                          <span className="text-sm text-slate-800">{opt.label}</span>
                        </div>
                        {opt.price > 0 && (
                          <span className="text-xs font-semibold text-orange-600">
                            +{fmt(opt.price)}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}

            <div className="flex items-center justify-between pt-4 border-t border-neutral-100">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setQty(q => Math.max(1, q - 1))}
                  className="w-10 h-10 rounded-full border border-neutral-200 flex items-center justify-center hover:bg-neutral-50 transition-colors"
                >
                  <Minus size={15} />
                </button>
                <span className="font-bold text-slate-900 text-lg w-6 text-center">{qty}</span>
                <button
                  onClick={() => setQty(q => q + 1)}
                  className="w-10 h-10 rounded-full bg-orange-500 flex items-center justify-center hover:bg-orange-600 transition-colors shadow-md shadow-orange-200"
                >
                  <Plus size={15} className="text-white" />
                </button>
              </div>
              <button
                onClick={addToCart}
                className="bg-orange-500 hover:bg-orange-600 text-white font-bold px-6 py-3 rounded-2xl transition-colors shadow-lg shadow-orange-200 text-sm"
              >
                Add to Cart · {fmt(totalPrice)}
              </button>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
