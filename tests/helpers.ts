import type { StorageLike } from '../src/data/storage'

export class MemoryStorage implements StorageLike {
  map = new Map<string, string>()
  failWrites = false

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError')
    this.map.set(key, value)
  }

  removeItem(key: string): void {
    this.map.delete(key)
  }
}

export function fixedNow(iso = '2026-12-14T08:00:00.000Z'): () => Date {
  return () => new Date(iso)
}
