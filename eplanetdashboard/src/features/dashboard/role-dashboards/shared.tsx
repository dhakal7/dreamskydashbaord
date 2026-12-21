import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn, formatNumber } from '@/lib/utils'

export interface RoleStat {
  label: string
  value: number | string
  icon: LucideIcon
  color: string
  sub?: string
  to?: string
  onClick?: () => void
  active?: boolean
}

export function RoleStatCards({ stats }: { stats: RoleStat[] }) {
  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((stat, i) => {
        const interactive = Boolean(stat.to || stat.onClick)
        const cardContent = (
          <Card
            className={cn(
              'h-full p-3 transition-all duration-200',
              interactive &&
                'group cursor-pointer hover:border-primary/50 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0',
              stat.active && 'ring-2 ring-primary border-primary bg-primary/[0.03]'
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide truncate">
                    {stat.label}
                  </p>
                  {interactive && (
                    <ArrowUpRight className="size-3 shrink-0 text-muted-foreground/60 opacity-0 transition-opacity group-hover:opacity-100" />
                  )}
                </div>
                <p className="mt-1 text-xl font-semibold tracking-tight font-tabular text-foreground">
                  {typeof stat.value === 'number' ? formatNumber(stat.value) : stat.value}
                </p>
              </div>
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-200',
                  interactive && 'group-hover:scale-105'
                )}
                style={{ backgroundColor: `${stat.color}18`, color: stat.color }}
              >
                <stat.icon className="size-4" />
              </span>
            </div>
            {stat.sub && <p className="mt-2.5 text-xs text-muted-foreground">{stat.sub}</p>}
          </Card>
        )

        return (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04, duration: 0.3 }}
          >
            {stat.to ? (
              <Link to={stat.to} className="block h-full no-underline">
                {cardContent}
              </Link>
            ) : stat.onClick ? (
              <button
                type="button"
                onClick={stat.onClick}
                className="block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
              >
                {cardContent}
              </button>
            ) : (
              cardContent
            )}
          </motion.div>
        )
      })}
    </div>
  )
}
