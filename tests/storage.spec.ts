import { describe, expect, it } from 'vitest'
import {
  CORRUPT_PREFIX,
  DATA_KEY,
  ROLE_KEY,
  createStorage,
} from '../src/data/storage'
import { MemoryStorage, fixedNow } from './helpers'
import { createSeedData } from '../src/data/seed'

describe('localStorage 适配层', () => {
  it('首次读取植入种子数据并标记 seeded', () => {
    const storage = new MemoryStorage()
    const adapter = createStorage(storage, fixedNow())
    const loaded = adapter.load()
    expect(loaded.status).toBe('seeded')
    expect(loaded.data.requirements).toHaveLength(5)
    expect(storage.getItem(DATA_KEY)).not.toBeNull()
  })

  it('正常读写与角色持久化', () => {
    const storage = new MemoryStorage()
    const adapter = createStorage(storage, fixedNow())
    adapter.load()
    adapter.saveRole('reviewer')
    expect(adapter.loadRole()).toBe('reviewer')
    const data = createSeedData()
    data.requirements[0]!.name = '修改后的名称'
    expect(adapter.save(data).persisted).toBe(true)
    expect(adapter.load().data.requirements[0]!.name).toBe('修改后的名称')
  })

  it('非法 JSON 备份并恢复种子数据', () => {
    const storage = new MemoryStorage()
    storage.setItem(DATA_KEY, '{invalid json')
    const adapter = createStorage(storage, fixedNow())
    const loaded = adapter.load()
    expect(loaded.status).toBe('recovered')
    expect(loaded.warning).toContain('本地数据异常')
    const backupKeys = [...storage.map.keys()].filter((key) => key.startsWith(CORRUPT_PREFIX))
    expect(backupKeys).toHaveLength(1)
    expect(storage.getItem(backupKeys[0]!)).toBe('{invalid json')
    expect(loaded.data.requirements).toHaveLength(5)
  })

  it('schemaVersion 非 1 按损坏处理', () => {
    const storage = new MemoryStorage()
    const data = createSeedData() as unknown as Record<string, unknown>
    data.schemaVersion = 2
    storage.setItem(DATA_KEY, JSON.stringify(data))
    const loaded = createStorage(storage, fixedNow()).load()
    expect(loaded.status).toBe('recovered')
  })

  it('结构缺失按损坏处理', () => {
    const storage = new MemoryStorage()
    storage.setItem(DATA_KEY, JSON.stringify({ schemaVersion: 1, templates: [] }))
    const loaded = createStorage(storage, fixedNow()).load()
    expect(loaded.status).toBe('recovered')
  })

  it('写入配额失败返回 ok=false 且不谎报成功', () => {
    const storage = new MemoryStorage()
    const adapter = createStorage(storage, fixedNow())
    adapter.load()
    storage.failWrites = true
    const result = adapter.save(createSeedData())
    expect(result).toEqual({ ok: false, persisted: false, reason: 'quota' })
  })

  it('storage 不可用时降级为内存模式', () => {
    const adapter = createStorage(null, fixedNow())
    const loaded = adapter.load()
    expect(loaded.status).toBe('unavailable')
    expect(loaded.warning).toContain('无法使用本地存储')
    const save = adapter.save(createSeedData())
    expect(save).toEqual({ ok: true, persisted: false, reason: 'unavailable' })
    expect(adapter.loadRole()).toBe('buyer')
  })

  it('首次种子写入失败时仍返回可用数据并给出警告', () => {
    const storage = new MemoryStorage()
    storage.failWrites = true
    const loaded = createStorage(storage, fixedNow()).load()
    expect(loaded.status).toBe('unavailable')
    expect(loaded.data.requirements).toHaveLength(5)
  })

  it('非法角色回退 buyer', () => {
    const storage = new MemoryStorage()
    storage.setItem(ROLE_KEY, 'admin')
    const adapter = createStorage(storage, fixedNow())
    expect(adapter.loadRole()).toBe('buyer')
  })

  it('重置演示数据保留角色', () => {
    const storage = new MemoryStorage()
    const adapter = createStorage(storage, fixedNow())
    adapter.load()
    adapter.saveRole('reviewer')
    const data = createSeedData()
    data.requirements[0]!.name = '临时修改'
    adapter.save(data)
    const { data: reset, result } = adapter.resetDemoData()
    expect(result.persisted).toBe(true)
    expect(reset.requirements[0]!.name).toBe('办公电脑及外设采购')
    expect(adapter.loadRole()).toBe('reviewer')
  })
})
