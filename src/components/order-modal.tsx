import { motion } from 'framer-motion'
import { CheckCircle, Clock, Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CartItem } from '../types'
import { USD_TO_SOS } from '../data/menu-data'

interface Props {
  items: CartItem[]
  totalUSD: number
  payment: string
  phone: string
  tableNo: string
  useSOS: boolean
  onClose: () => void
}

const STEPS = [
  { id: 'received', Icon: CheckCircle, label: 'Order Received', sub: 'Your order has been confirmed' },
  { id: 'preparing', Icon: Clock, label: 'Kitchen Preparing', sub: 'Chef is working on your meal' },
  { id: 'ready', Icon: Bell, label: 'Almost Ready!', sub: 'Your food will be with you shortly' },
]

export default function OrderModal({ items, totalUSD, payment, phone, tableNo, useSOS, onClose }: Props) {
  const [step, setStep] = useState(0)

  useEffect(() => {
    const t1 = setTimeout(() => setStep(1), 1800)
    const t2 = setTimeout(() => setStep(2), 4500)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [])

  const fmt = (usd: number) =>
    useSOS ? `S.S. ${Math.round(usd * USD_TO_SOS).toLocaleString()}` : `$${usd.toFixed(2)}`

  const orderNo = useState(() => Math.floor(Math.random() * 900 + 100))[0]

  const paymentLabel =
    payment === 'evc'
      ? 'EVC Plus'
      : payment === 'zaad'
        ? 'Zaad'
        : payment === 'sahal'
          ? 'Sahal'
          : 'Cash at Table'

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.85, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', damping: 22, stiffness: 300 }}
        className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-2xl"
      >
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', delay: 0.15, stiffness: 260, damping: 20 }}
          className="flex justify-center mb-4"
        >
          <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
            <CheckCircle size={30} className="text-green-500" />
          </div>
        </motion.div>

        <h2 className="font-display text-center font-bold text-xl text-slate-900 mb-0.5">
          Order #{orderNo} Placed!
        </h2>
        {tableNo && <p className="text-center text-sm text-neutral-500 mb-4">Table {tableNo}</p>}
        {!tableNo && <p className="text-center text-sm text-neutral-500 mb-4">Walk-in Order</p>}

        <div className="space-y-2.5 mb-5">
          {STEPS.map((s, i) => {
            const { Icon } = s
            const active = i <= step
            const current = i === step
            return (
              <motion.div
                key={s.id}
                animate={{ opacity: active ? 1 : 0.3 }}
                transition={{ duration: 0.5 }}
                className={`flex items-center gap-3 p-3 rounded-xl transition-all ${
                  current
                    ? 'bg-orange-50 border border-orange-200'
                    : active
                      ? 'bg-neutral-50'
                      : ''
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                    active ? 'bg-orange-500' : 'bg-neutral-200'
                  }`}
                >
                  <Icon size={16} className="text-white" />
                </div>
                <div className="flex-1">
                  <p
                    className={`text-sm font-semibold ${active ? 'text-slate-900' : 'text-neutral-400'}`}
                  >
                    {s.label}
                  </p>
                  {current && <p className="text-xs text-neutral-500">{s.sub}</p>}
                </div>
                {current && step < 2 && (
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ repeat: Infinity, duration: 1.4, ease: 'linear' }}
                  >
                    <div className="w-4 h-4 rounded-full border-2 border-orange-200 border-t-orange-500" />
                  </motion.div>
                )}
                {active && i < step && (
                  <CheckCircle size={15} className="text-green-500 flex-shrink-0" />
                )}
              </motion.div>
            )
          })}
        </div>

        <div className="bg-neutral-50 rounded-2xl p-4 mb-4 text-sm">
          {items.slice(0, 3).map(item => (
            <div key={item.cartId} className="flex justify-between py-0.5">
              <span className="text-neutral-600 truncate mr-2">
                {item.quantity}× {item.menuItem.name}
              </span>
              <span className="font-medium text-slate-900 flex-shrink-0">{fmt(item.lineTotal)}</span>
            </div>
          ))}
          {items.length > 3 && (
            <p className="text-neutral-400 text-xs mt-0.5">+{items.length - 3} more items</p>
          )}
          <div className="border-t border-neutral-200 mt-2.5 pt-2.5 flex justify-between font-bold">
            <span>Total</span>
            <span className="text-orange-500">{fmt(totalUSD)}</span>
          </div>
          <p className="text-xs text-neutral-400 mt-1.5">
            Payment: {paymentLabel}
            {payment !== 'cash' && phone && ` · ${phone}`}
          </p>
        </div>

        <button
          onClick={onClose}
          className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3.5 rounded-2xl transition-colors"
        >
          Done — Back to Menu
        </button>
      </motion.div>
    </motion.div>
  )
}
