import { Flame } from 'lucide-react'
import { useState } from 'react'
import LeadModal from './lead-modal'

export default function JikoBadge() {
  const [showLead, setShowLead] = useState(false)

  return (
    <>
      <div className="bg-slate-900 py-4 px-4">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4 text-sm">
          <div className="flex items-center gap-1.5">
            <Flame size={14} className="text-orange-400" />
            <span className="text-neutral-400">Powered by</span>
            <span className="font-bold text-orange-400">Jiko</span>
          </div>
          <span className="hidden sm:block text-neutral-700">·</span>
          <button
            onClick={() => setShowLead(true)}
            className="text-neutral-400 hover:text-orange-400 transition-colors text-xs sm:text-sm"
          >
            Own a restaurant? Get your digital QR menu with Jiko →
          </button>
        </div>
      </div>
      {showLead && <LeadModal onClose={() => setShowLead(false)} />}
    </>
  )
}
