import type { AppData, Role } from '../types/models'
import { createSeedData } from './seed'
import { validateAppData } from './schema'

export const DATA_KEY = 'prw:data:v1'
export const ROLE_KEY = 'prw:role:v1'
export const CORRUPT_PREFIX = 'prw:data:corrupt:'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type LoadStatus = 'ok' | 'seeded' | 'recovered' | 'unavailable'

export interface LoadResult {
  data: AppData
  status: LoadStatus
  warning?: string
}

export type SaveReason = 'quota' | 'unavailable' | 'serialize' | 'unknown'

export interface SaveResult {
  ok: boolean
  persisted: boolean
  reason?: SaveReason
}

export interface StorageAdapter {
  load(): LoadResult
  save(data: AppData): SaveResult
  loadRole(): Role
  saveRole(role: Role): SaveResult
  resetDemoData(): { data: AppData; result: SaveResult }
  isAvailable(): boolean
}

/** 浏览器 localStorage 探测；隐私模式/被禁用时返回 null，应用降级为内存模式。 */
export function getBrowserStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null
  try {
    const storage = window.localStorage
    const probe = 'prw:probe'
    storage.setItem(probe, '1')
    storage.removeItem(probe)
    return storage
  } catch {
    return null
  }
}

export function createStorage(
  storage: StorageLike | null,
  now: () => Date = () => new Date(),
): StorageAdapter {
  const unavailable = (): SaveResult => ({
    ok: true,
    persisted: false,
    reason: 'unavailable',
  })

  function save(data: AppData): SaveResult {
    if (!storage) return unavailable()
    let serialized: string
    try {
      serialized = JSON.stringify(data)
    } catch {
      return { ok: false, persisted: false, reason: 'serialize' }
    }
    try {
      storage.setItem(DATA_KEY, serialized)
      return { ok: true, persisted: true }
    } catch {
      return { ok: false, persisted: false, reason: 'quota' }
    }
  }

  function backupCorrupt(raw: string): void {
    if (!storage) return
    try {
      const stamp = now().toISOString().replace(/[:.]/g, '-')
      storage.setItem(`${CORRUPT_PREFIX}${stamp}`, raw)
    } catch {
      // 备份失败不阻塞恢复。
    }
  }

  function load(): LoadResult {
    if (!storage) {
      return {
        data: createSeedData(),
        status: 'unavailable',
        warning: '当前浏览器无法使用本地存储，数据仅保存在内存中，刷新后将丢失。',
      }
    }

    let raw: string | null = null
    try {
      raw = storage.getItem(DATA_KEY)
    } catch {
      return {
        data: createSeedData(),
        status: 'unavailable',
        warning: '读取本地存储失败，数据仅保存在内存中，刷新后将丢失。',
      }
    }

    if (raw === null) {
      const seed = createSeedData()
      const result = save(seed)
      if (!result.persisted) {
        return {
          data: seed,
          status: 'unavailable',
          warning: '演示数据未能写入本地存储，当前数据仅保存在内存中。',
        }
      }
      return { data: seed, status: 'seeded' }
    }

    try {
      const parsed: unknown = JSON.parse(raw)
      if (validateAppData(parsed)) {
        return { data: parsed, status: 'ok' }
      }
      throw new Error('invalid data shape')
    } catch {
      backupCorrupt(raw)
      const seed = createSeedData()
      const result = save(seed)
      return {
        data: seed,
        status: 'recovered',
        warning: result.persisted
          ? '本地数据异常，已恢复演示数据。原始内容已尝试备份。'
          : '本地数据异常，已恢复演示数据；但恢复结果未能写入本地存储。',
      }
    }
  }

  function loadRole(): Role {
    if (!storage) return 'buyer'
    try {
      const raw = storage.getItem(ROLE_KEY)
      return raw === 'reviewer' ? 'reviewer' : 'buyer'
    } catch {
      return 'buyer'
    }
  }

  function saveRole(role: Role): SaveResult {
    if (!storage) return unavailable()
    try {
      storage.setItem(ROLE_KEY, role)
      return { ok: true, persisted: true }
    } catch {
      return { ok: false, persisted: false, reason: 'quota' }
    }
  }

  function resetDemoData(): { data: AppData; result: SaveResult } {
    const data = createSeedData()
    return { data, result: save(data) }
  }

  return {
    load,
    save,
    loadRole,
    saveRole,
    resetDemoData,
    isAvailable: () => storage !== null,
  }
}
