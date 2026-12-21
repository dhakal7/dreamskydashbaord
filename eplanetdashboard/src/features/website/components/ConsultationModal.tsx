import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, CheckCircle2, Send, X } from 'lucide-react'
import { useSubmitInquiry } from '@/hooks/use-public'

interface ConsultationModalProps {
  isOpen: boolean
  defaultDestination?: string
  onClose: () => void
}

export function ConsultationModal({
  isOpen,
  defaultDestination = '',
  onClose,
}: ConsultationModalProps) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [destination, setDestination] = useState(defaultDestination)
  const [notes, setNotes] = useState('')
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const submitInquiry = useSubmitInquiry()

  useEffect(() => {
    setDestination(defaultDestination)
    setFeedback(null)
  }, [defaultDestination, isOpen])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!name.trim() || !phone.trim() || submitInquiry.isPending) return
    setFeedback(null)

    submitInquiry.mutate(
      {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        preferredCountry: destination.trim() || undefined,
        message: notes.trim() || `Consultation request for ${destination || 'study abroad'}`,
      },
      {
        onSuccess: () => {
          setName('')
          setPhone('')
          setEmail('')
          setNotes('')
          setFeedback({
            type: 'success',
            text: 'Thank you! Your consultation request has been submitted. Our counselor will reach out within 24 hours.',
          })
        },
        onError: (err) => {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Could not submit your request. Please try again.',
          })
        },
      }
    )
  }

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/65 backdrop-blur-md transition-all duration-300"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-white rounded-3xl p-6 sm:p-8 shadow-2xl border border-gray-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 w-9 h-9 rounded-full bg-gray-100 text-gray-400 hover:bg-redAccent hover:text-white flex items-center justify-center transition-all duration-200 z-10 cursor-pointer"
          aria-label="Close modal"
        >
          <X className="size-4" />
        </button>

        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-2 mb-2">
            <img
              src="/Dream Sky Logo.jpeg"
              alt="DreamSky"
              className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 shadow-sm border border-gray-100"
            />
            <span className="font-black text-lg text-gray-900">
              Dream<span className="text-blue-600">Sky</span>
            </span>
          </div>
          <h3 className="text-xl font-black text-slate-900">Book Free Consultation</h3>
          <p className="text-xs text-gray-500 mt-1">
            Share your details and our counselor will reach out within 24 hours.
          </p>
        </div>

        {feedback?.type === 'success' ? (
          <div className="space-y-4 text-center py-2">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="size-6" />
            </div>
            <p className="text-sm font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
              {feedback.text}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full bg-slate-900 text-white font-bold text-sm py-3 rounded-full hover:bg-slate-800 transition duration-200 cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          {feedback?.type === 'error' && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
              <span>{feedback.text}</span>
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Aarav Shrestha"
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-900 focus:border-redAccent focus:outline-none"
              disabled={submitInquiry.isPending}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Phone Number *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+977 98XXXXXXXX"
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-900 focus:border-redAccent focus:outline-none"
                disabled={submitInquiry.isPending}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Email (Optional)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@email.com"
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-900 focus:border-redAccent focus:outline-none"
                disabled={submitInquiry.isPending}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Preferred Destination</label>
            <select
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-900 focus:border-redAccent focus:outline-none bg-white"
              disabled={submitInquiry.isPending}
            >
              <option value="">Select destination...</option>
              <option value="Australia">Australia</option>
              <option value="Canada">Canada</option>
              <option value="United Kingdom">United Kingdom</option>
              <option value="United States">United States</option>
              <option value="New Zealand">New Zealand</option>
              <option value="Europe">Europe</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Academic Background / Questions</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Bachelor in IT, planning for next intake"
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-900 focus:border-redAccent focus:outline-none"
              disabled={submitInquiry.isPending}
            />
          </div>

          <button
            type="submit"
            disabled={submitInquiry.isPending}
            className="w-full bg-gradient-to-r from-red-600 to-red-700 text-white font-bold text-sm py-3 rounded-full hover:shadow-lg transition duration-300 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Send className="size-4" />
            <span>{submitInquiry.isPending ? 'Submitting...' : 'Submit Consultation Request'}</span>
          </button>
        </form>
        )}
      </div>
    </div>
  )
}
