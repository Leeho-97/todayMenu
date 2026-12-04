import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn.ts'

const styles = {
  error: { box: 'bg-destructive-soft text-destructive', Icon: CircleAlert },
  success: { box: 'bg-success-soft text-success', Icon: CircleCheck },
  info: { box: 'bg-muted text-foreground', Icon: Info },
} as const

type AlertProps = ComponentProps<'div'> & { variant?: keyof typeof styles }

/** 상태는 아이콘, 문구, 배경 톤으로 표시한다. */
export function Alert({ className, variant = 'info', children, ...props }: AlertProps) {
  const { box, Icon } = styles[variant]
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn('flex items-start gap-2.5 rounded-md px-3.5 py-3 text-sm', box, className)}
      {...props}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
