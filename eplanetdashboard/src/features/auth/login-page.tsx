import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AlertTriangle, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { useAuthStore, demoPassword } from '@/store/auth-store'
import { dashboardPaths } from '@/lib/rbac'
import { isPublicWebsitePath } from '@/components/auth/public-website-gate'
import { demoUsers } from '@/mock/current-user'
import { consumeSessionExpiredNotice, isMockMode, tokenStore } from '@/lib/api-client'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const isLoading = useAuthStore((state) => state.isLoading)
  const login = useAuthStore((state) => state.login)
  const storeExpiredMessage = useAuthStore((state) => state.sessionExpiredMessage)
  const clearSessionExpiredMessage = useAuthStore((state) => state.clearSessionExpiredMessage)
  const [notice, setNotice] = useState<string | null>(() => storeExpiredMessage ?? consumeSessionExpiredNotice())
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(() => tokenStore.getRemember())

  useEffect(() => {
    if (storeExpiredMessage) {
      setNotice(storeExpiredMessage)
      consumeSessionExpiredNotice()
    }
  }, [storeExpiredMessage])

  if (isAuthenticated) {
    return <Navigate to={dashboardPaths[useAuthStore.getState().currentUser.role]} replace />
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice(null)
    clearSessionExpiredMessage()
    try {
      const success = await login(email, password, remember)
      if (!success) {
        // mock mode returns false for bad credentials
        toast.error('Invalid email or password')
        return
      }
    } catch (err) {
      // real mode throws on bad credentials or network errors
      toast.error(err instanceof Error ? err.message : 'Login failed. Please try again.')
      return
    }
    const role = useAuthStore.getState().currentUser.role
    const from = (location.state as { from?: string } | null)?.from
    const safeTarget = from && !isPublicWebsitePath(from) ? from : dashboardPaths[role]
    navigate(safeTarget, { replace: true })
    toast.success('Welcome back')
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white shadow-soft ring-1 ring-border/70">
            <img src="/dreamsky-logo.jpeg" alt="DreamSky logo" className="h-full w-full object-cover" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Sign in to DreamSky</h1>
            <p className="text-sm text-muted-foreground">Education Consultancy CRM</p>
          </div>
        </div>

        <form className="space-y-4" onSubmit={submit}>
          {notice && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <span>{notice}</span>
            </div>
          )}
          <Input
            icon={<Mail />}
            type="email"
            required
            placeholder="Work email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={isLoading}
          />
          <div className="relative">
            <Input
              icon={<LockKeyhole />}
              type={showPassword ? 'text' : 'password'}
              required
              placeholder="Password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={isLoading}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground disabled:opacity-50"
              disabled={isLoading}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <label
            htmlFor="remember-me"
            className="flex cursor-pointer select-none items-center gap-2 text-sm text-muted-foreground"
          >
            <Checkbox
              id="remember-me"
              checked={remember}
              onCheckedChange={(checked) => setRemember(Boolean(checked))}
              disabled={isLoading}
            />
            Remember me
          </label>
          <Button className="w-full" type="submit" disabled={isLoading}>
            {isLoading ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        {/* Demo hint — only shown in mock mode */}
        {isMockMode() && (
          <div className="mt-6 rounded-lg border border-border/70 bg-secondary/40 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Demo access</p>
            <p className="mt-1">
              Use any demo user email with password <span className="font-mono">{demoPassword}</span>.
            </p>
            <div className="mt-2 space-y-1">
              {Object.values(demoUsers).map((user) => (
                <p key={user.id}>
                  {user.role}: {user.email}
                </p>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
