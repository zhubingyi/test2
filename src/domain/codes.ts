import type { AppData } from '../types/models'

const two = (value: number) => String(value).padStart(2, '0')

/** 本地时区 YYYYMMDD；编号流水按天计数。 */
export function localDateKey(date: Date): string {
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}`
}

export interface NextCode {
  code: string
  counter: number
}

/** 只计算下一个编号，不修改 data；调用方在写入时更新 counters。 */
export function nextRequirementCode(data: AppData, date: Date): NextCode {
  const key = localDateKey(date)
  const next = (data.counters[key] ?? 0) + 1
  return { code: `PR-${key}-${String(next).padStart(3, '0')}`, counter: next }
}

export function commitRequirementCounter(
  data: AppData,
  date: Date,
  counter: number,
): void {
  data.counters[localDateKey(date)] = counter
}
