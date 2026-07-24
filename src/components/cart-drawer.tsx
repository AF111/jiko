import { motion, AnimatePresence } from 'framer-motion'
import { X, Plus, Minus, Trash2, MessageCircle, CreditCard, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { useCart } from '../context/cart-context'
import { USD_TO_SOS } from '../data/menu-data'
import OrderModal from './order-modal'

type Payment = 'evc' | 'zaad' | 'sahal' | 'cash'

const PAYMENT_OPTIONS: { id: Payment; label: string; sub: string }[] = [
  { id: 'evc', label: 'EVC Plus', sub: 'Hormuud' },
  { id: 'zaad', label: 'Zaad', sub: 'Telesom' },
  { id: 'sahal', label: 'Sahal', sub: 'Golis' },
  { id: 'cash', label: 'Cash', sub: 'At Table' },
]

interface Props {
  useSOS: boolean
  tableNo: string
}

export default function CartDrawer({ useSOS, tableNo }: Props) {
  const { state, dispatch, totalUSD } = useCart()
  const [payment, setPayment] = useState<Payment>('evc')
  const [phone, setPhone] = useState('')
  const [showOrder, setShowOrder] = useState(false)

  const fmt = (usd: number) =>
    useSOS ? `S.S. ${Math.round(usd * USD_TO_SOS).toLocaleString()}` : `$${usd.toFixed(2)}`

  function sendWhatsApp() {
    const lines = state.items.map(
      i => `• ${i.quantity}× ${i.menuItem.name} — ${fmt(i.lineTotal)}`,
    )
    const table = tableNo ? `Table ${tableNo}` : 'Walk-in'
    const payLabel = PAYMENT_OPTIONS.find(p => p.id === payment)?.label ?? 'Cash'
    const msg = [
      '🍽 *Order from Lido Beach Lounge*',
      `📍 ${table}`,
      '',
      '*Your Order:*',
      ...lines,
      '',
      `*Total: ${fmt(totalUSD)}*`,
      '',
      `Payment: ${payLabel}`,
      payment !== 'cash' && phone ? `Phone: ${phone}` : '',
      '',
      '_Sent via Jiko Digital Menu_',
    ]
      .filter((l): l is string => l !== '')
      .join('\n')

    window.open(`https://wa.me/252615551234?text=${encodeURIComponent(msg)}`, '_blank')
  }

  return (
    <>
      <AnimatePresence>
        {state.isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black/50"
              onClick={() => dispatch({ type: 'CLOSE' })}
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 32, stiffness: 320 }}
              className="fixed bottom-0 left-0 right-0 z-50 bg-white rounded-t-3xl shadow-2xl max-h-[92vh] flex flex-col"
            >
              <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
                <div className="w-10 h-1 bg-neutral-200 rounded-full" />
              </div>

              <div className="flex items-center justify-between px-5 py-3 border-b border-neutral-100 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <ShoppingBag size={18} className="text-orange-500" />
                  <h2 className="font-bold text-slate-900">Your Order</h2>
                  {tableNo && (
                    <span className="bg-orange-100 text-orange-600 text-xs font-bold px-2.5 py-1 rounded-full">
                      Table {tableNo}
                    </span>
                  )}
                </div>
                <button
                  onClick={() => dispatch({ type: 'CLOSE' })}
                  className="p-1.5 hover:bg-neutral-100 rounded-full transition-colors"
                >
                  <X size={18} className="text-neutral-500" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 min-h-0">
                {state.items.length === 0 ? (
                  <div className="text-center py-12 text-neutral-400">
                    <ShoppingBag size={44} className="mx-auto mb-3 opacity-20" />
                    <p className="text-sm">Your cart is empty</p>
                    <p className="text-xs mt-1 opacity-70">Browse the menu and add items</p>
                  </div>
                ) : (
                  <>
                    {state.items.map(item => (
                      <div
                        key={item.cartId}
                        className="flex items-center gap-3 bg-neutral-50 rounded-2xl p-3"
                      >
                        <img
                          src={item.menuItem.image}
                          alt={item.menuItem.name}
                          className="w-14 h-14 rounded-xl object-cover bg-neutral-200 flex-shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-slate-900 leading-tight truncate">
                            {item.menuItem.name}
                          </p>
                          {Object.entries(item.selectedOptions).map(([groupId, optIds]) => {
                            if (!optIds.length) return null
                            const group = item.menuItem.modifiers?.find(g => g.id === groupId)
                            if (!group) return null
                            const labels = optIds
                              .map(id => group.options.find(o => o.id === id)?.label)
                              .filter(Boolean)
                            return (
                              <p key={groupId} className="text-xs text-neutral-500 truncate">
                                {labels.join(', ')}
                              </p>
                            )
                          })}
                          <p className="text-sm font-bold text-orange-500 mt-0.5">
                            {fmt(item.lineTotal)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button
                            onClick={() => dispatch({ type: 'DEC', cartId: item.cartId })}
                            className="w-7 h-7 rounded-full border border-neutral-200 flex items-center justify-center hover:bg-neutral-100 transition-colors"
                          >
                            {item.quantity === 1 ? (
                              <Trash2 size={11} className="text-red-400" />
                            ) : (
                              <Minus size={11} />
                            )}
                          </button>
                          <span className="font-bold text-sm w-4 text-center">{item.quantity}</span>
                          <button
                            onClick={() => dispatch({ type: 'INC', cartId: item.cartId })}
                            className="w-7 h-7 rounded-full bg-orange-500 flex items-center justify-center hover:bg-orange-600 transition-colors"
                          >
                            <Plus size={11} className="text-white" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <div className="flex items-center justify-between py-2 border-t border-neutral-200">
                      <span className="text-sm text-neutral-500">Subtotal</span>
                      <span className="font-bold text-slate-900 text-base">{fmt(totalUSD)}</span>
                    </div>

                    <div className="pt-1">
                      <h3 className="font-semibold text-sm text-slate-700 mb-2.5">Payment Method</h3>
                      <div className="grid grid-cols-2 gap-2">
                        {PAYMENT_OPTIONS.map(p => (
                          <button
                            key={p.id}
                            onClick={() => setPayment(p.id)}
                            className={`flex flex-col items-start px-3 py-2.5 rounded-xl border transition-all ${
                              payment === p.id
                                ? 'border-orange-500 bg-orange-50'
                                : 'border-neutral-200 hover:border-neutral-300 bg-white'
                            }`}
                          >
                            <span
                              className={`text-xs font-bold ${payment === p.id ? 'text-orange-600' : 'text-slate-900'}`}
                            >
                              {p.label}
                            </span>
                            <span className="text-xs text-neutral-400">{p.sub}</span>
                          </button>
                        ))}
                      </div>

                      <AnimatePresence>
                        {payment !== 'cash' && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden"
                          >
                            <div className="pt-3">
                              <input
                                type="tel"
                                value={phone}
                                onChange={e => setPhone(e.target.value)}
                                placeholder={`${payment === 'evc' ? 'EVC Plus' : payment === 'zaad' ? 'Zaad' : 'Sahal'} phone number`}
                                className="w-full border border-neutral-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-orange-500 transition-colors"
                              />
                              <p className="text-xs text-neutral-400 mt-1.5 pl-1">
                                A payment push notification will be sent to this number
                              </p>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </>
                )}
              </div>

              {state.items.length > 0 && (
                <div className="px-5 pb-6 pt-3 border-t border-neutral-100 space-y-3 flex-shrink-0">
                  <button
                    onClick={() => setShowOrder(true)}
                    className="w-full bg-orange-500 hover:bg-orange-600 text-white font-bold py-4 rounded-2xl transition-colors flex items-center justify-center gap-2 shadow-lg shadow-orange-200"
                  >
                    <CreditCard size={17} />
                    <span>
                      {payment === 'cash' ? 'Place Order' : 'Place Order & Pay'}
                    </span>
                    <span className="opacity-75 text-sm font-semibold">· {fmt(totalUSD)}</span>
                  </button>
                  <button
                    onClick={sendWhatsApp}
                    className="w-full bg-[#25D366] hover:bg-[#1fbc5c] text-white font-semibold py-3.5 rounded-2xl transition-colors flex items-center justify-center gap-2"
                  >
                    <MessageCircle size={17} />
                    Send Order via WhatsApp
                  </button>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {showOrder && (
        <OrderModal
          items={state.items}
          totalUSD={totalUSD}
          payment={payment}
          phone={phone}
          tableNo={tableNo}
          useSOS={useSOS}
          onClose={() => {
            setShowOrder(false)
            dispatch({ type: 'CLEAR' })
            dispatch({ type: 'CLOSE' })
          }}
        />
      )}
    </>
  )
}
