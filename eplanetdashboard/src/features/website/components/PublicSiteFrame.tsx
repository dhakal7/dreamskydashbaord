import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/store/auth-store'
import { dashboardPaths } from '@/lib/rbac'
import { ConsultationModal } from './ConsultationModal'

export type PublicSitePageKey =
  | 'home'
  | 'australia'
  | 'canada'
  | 'uk'
  | 'usa'
  | 'newzealand'
  | 'europe'
  | 'team'
  | 'mission-vision'
  | 'privacy'
  | 'terms'

const PAGE_LOADERS: Record<PublicSitePageKey, () => Promise<{ default: string }>> = {
  home: () => import('../html/index.html?raw'),
  australia: () => import('../html/australia.html?raw'),
  canada: () => import('../html/canada.html?raw'),
  uk: () => import('../html/uk.html?raw'),
  usa: () => import('../html/usa.html?raw'),
  newzealand: () => import('../html/newzealand.html?raw'),
  europe: () => import('../html/europe.html?raw'),
  team: () => import('../html/team.html?raw'),
  'mission-vision': () => import('../html/mission-vision.html?raw'),
  privacy: () => import('../html/privacy.html?raw'),
  terms: () => import('../html/terms.html?raw'),
}

interface PublicSiteFrameProps {
  pageKey: PublicSitePageKey
  title: string
  defaultDestination?: string
}

export default function PublicSiteFrame({
  pageKey,
  title,
  defaultDestination = '',
}: PublicSiteFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const userRole = useAuthStore((s) => s.currentUser?.role ?? 'super_admin')
  const dashboardPath = dashboardPaths[userRole] || '/dashboard/super-admin'

  const [html, setHtml] = useState<string>('')
  const [consultModal, setConsultModal] = useState<{ open: boolean; destination: string }>({
    open: false,
    destination: defaultDestination,
  })

  useEffect(() => {
    let active = true
    const prevTitle = document.title
    setHtml('')
    document.title = title
    PAGE_LOADERS[pageKey]()
      .then((mod) => {
        if (active) setHtml(mod.default)
      })
      .catch(() => {
        if (active) setHtml('')
      })
    return () => {
      active = false
      document.title = prevTitle
    }
  }, [pageKey, title])

  const syncIframeState = useCallback(() => {
    const win = iframeRef.current?.contentWindow
    if (!win || typeof window === 'undefined') return
    win.postMessage(
      {
        type: 'DREAMSKY_AUTH_STATE',
        isAuthenticated,
        dashboardPath,
      },
      '*'
    )
    if (location.hash) {
      win.postMessage(
        {
          type: 'DREAMSKY_SCROLL_HASH',
          hash: location.hash,
        },
        '*'
      )
    }
  }, [dashboardPath, isAuthenticated, location.hash])

  useEffect(() => {
    syncIframeState()
  }, [syncIframeState])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return
      if (event.origin !== window.location.origin && event.origin !== 'null') return
      const data = event.data as { type?: string; to?: string; destination?: string } | null
      if (!data || typeof data.type !== 'string') return

      if (data.type === 'DREAMSKY_IFRAME_READY') {
        syncIframeState()
      } else if (data.type === 'DREAMSKY_NAVIGATE' && typeof data.to === 'string' && data.to.startsWith('/')) {
        navigate(data.to)
      } else if (data.type === 'DREAMSKY_OPEN_CONSULTATION') {
        setConsultModal({
          open: true,
          destination: data.destination || defaultDestination,
        })
      }
    }

    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [defaultDestination, navigate, syncIframeState])

  if (!html) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-slate-600 text-sm">
        <div className="flex items-center gap-3">
          <div className="size-4 animate-spin rounded-full border-2 border-red-600 border-t-transparent" />
          <span>Loading DreamSky...</span>
        </div>
      </div>
    )
  }

  return (
    <>
      <iframe
        ref={iframeRef}
        srcDoc={html}
        title={title}
        onLoad={syncIframeState}
        className="fixed inset-0 h-screen w-screen border-0 bg-white"
      />
      <ConsultationModal
        isOpen={consultModal.open}
        defaultDestination={consultModal.destination}
        onClose={() => setConsultModal((prev) => ({ ...prev, open: false }))}
      />
    </>
  )
}
