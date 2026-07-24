import { X, Flame } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useState } from 'react'

export default function LeadModal({ onClose }: { onClose: () => void }) {
  const [submitted, setSubmitted] = useState(false)

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
        onClick={e => e.target === e.currentTarget && onClose()}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl"
        >
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="bg-orange-500 p-2.5 rounded-xl">
                <Flame size={20} className="text-white" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900">Get Jiko for Your Restaurant</h2>
                <p className="text-xs text-neutral-500">Digital QR menus + online ordering</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-neutral-100 rounded-full transition-colors"
            >
              <X size={18} className="text-neutral-500" />
            </button>
          </div>

          {!submitted ? (
            <form
              onSubmit={e => {
                e.preventDefault()
                setSubmitted(true)
              }}
              className="space-y-3"
            >
              <input
                type="text"
                placeholder="Restaurant Name"
                required
                className="w-full border border-neutral-200 rounded-2xl px-4 py-3 text-sm outline-none focus:border-orange-500 transition-colors"
              />
              <input
                type="text"
                placeholder="Your Name"
                required
                className="w-full border border-neutral-200 rounded-2xl px-4 py-3 text-sm outline-none focus:border-orange-500 transition-colors"
              />
              <input
                type="tel"
                placeholder="WhatsApp / Phone Number"
                required
                className="w-full border border-neutral-200 rounded-2xl px-4 py-3 text-sm outline-none focus:border-orange-500 transition-colors"
              />
              <select
                required
                defaultValue=""
                className="w-full border border-neutral-200 rounded-2xl px-4 py-3 text-sm outline-none focus:border-orange-500 transition-colors bg-white"
              >
                <option value="" disabled>
                  City / Country
                </option>
                <option>Mogadishu, Somalia</option>
                <option>Hargeisa, Somaliland</option>
                <option>Djibouti City, Djibouti</option>
                <option>Nairobi, Kenya</option>
                <option>Other</option>
              </select>
              <button
                type="submit"
                className="w-full bg-orange-500 hover:bg-orange-600 text-white font-semibold py-3.5 rounded-2xl transition-colors"
              >
                Request a Free Demo →
              </button>
            </form>
          ) : (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center py-6"
            >
              <div className="text-5xl mb-3">🎉</div>
              <h3 className="font-bold text-slate-900 text-lg mb-2">We'll be in touch!</h3>
              <p className="text-neutral-500 text-sm">
                Our team will contact you on WhatsApp within 24 hours to set up your demo.
              </p>
              <button
                onClick={onClose}
                className="mt-5 bg-slate-900 text-white font-semibold px-6 py-2.5 rounded-xl hover:bg-slate-800 transition-colors"
              >
                Close
              </button>
            </motion.div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
