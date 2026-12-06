import { FeeManagementPanel } from './components/fee-management-panel'
import { useAuthStore } from '@/store/auth-store'
import { hasPermission } from '@/lib/rbac'

export default function FeesPage() {
  const role = useAuthStore((s) => s.currentUser.role)
  const canManageFees = hasPermission(role, 'fees.manage')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground">Fee & Payment Management</h1>
        <p className="text-xs text-muted-foreground">
          {canManageFees
            ? 'View due & fully paid student fees, record new payment collections, and dispatch email reminders.'
            : 'View student fee schedules, payment statuses, and transaction history (view-only access).'}
        </p>
      </div>
      <FeeManagementPanel />
    </div>
  )
}
