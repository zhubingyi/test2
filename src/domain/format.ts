export function charLength(value: string): number {
  return Array.from(value).length
}

const two = (value: number) => String(value).padStart(2, '0')

/** 本地时区的 YYYY-MM-DD，不使用 toISOString（避免 UTC 偏移）。 */
export function todayLocalISO(now: Date = new Date()): string {
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

/** 本地时区的 YYYYMMDD。 */
export function localDateKey(now: Date = new Date()): string {
  return `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`
}

export function formatMoney(value: number): string {
  return `¥ ${new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)}`
}

export function formatMoneyPlain(value: number): string {
  return new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

export function formatDate(iso: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

export function formatDateTime(iso: string | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return `${formatDate(iso)} ${two(date.getHours())}:${two(date.getMinutes())}`
}

export function formatClock(date: Date = new Date()): string {
  return `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`
}

/** 文件名中的非法字符与控制字符替换为下划线。 */
export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
}

export function formatPercent(value: number): string {
  return `${value}%`
}
