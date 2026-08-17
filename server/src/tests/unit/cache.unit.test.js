import { describe, expect, it, beforeEach } from 'vitest'
import {
  CACHE_VERSION,
  buildCacheKey,
  clearCache,
  getCache,
  setCache,
} from '../../utils/cache.js'

// Not exported; keep in sync with server/src/utils/cache.js
const MAX_ENTRIES = 100

describe('cache', () => {
  beforeEach(() => {
    clearCache()
  })

  describe('LRU bound', () => {
    it('keeps at most MAX_ENTRIES entries, evicting the oldest', () => {
      const total = MAX_ENTRIES + 30
      for (let i = 0; i < total; i++) {
        setCache(`key-${i}`, i)
      }

      // k0..k29 were evicted as the cache filled past MAX_ENTRIES
      expect(getCache('key-0')).toBeNull()
      expect(getCache('key-29')).toBeNull()
      // The newest 100 survive with their values intact
      expect(getCache('key-30')).toBe(30)
      expect(getCache(`key-${total - 1}`)).toBe(total - 1)
    })

    it('touched (read) keys survive eviction over untouched ones', () => {
      for (let i = 0; i < MAX_ENTRIES; i++) {
        setCache(`key-${i}`, i)
      }

      // Touch the oldest key so it moves to the back of the LRU order
      expect(getCache('key-0')).toBe(0)

      // One more insert evicts key-1 (now the least-recently-used), not key-0
      setCache('extra', 'x')
      expect(getCache('key-0')).toBe(0)
      expect(getCache('key-1')).toBeNull()
      expect(getCache('extra')).toBe('x')
    })
  })

  describe('expired-entry sweep', () => {
    it('returns null for an already-expired entry', () => {
      setCache('stale', 'value', -1)
      setCache('fresh', 'kept')
      expect(getCache('stale')).toBeNull()
      expect(getCache('fresh')).toBe('kept')
    })

    it('sweeps expired entries before enforcing the size bound', () => {
      // Seed the cache with expired entries, then overflow it with fresh ones
      for (let i = 0; i < 20; i++) {
        setCache(`stale-${i}`, i, -1)
      }
      for (let i = 0; i < MAX_ENTRIES + 30; i++) {
        setCache(`fresh-${i}`, i)
      }

      // Expired entries never resurface...
      expect(getCache('stale-0')).toBeNull()
      // ...and the bound still holds: the oldest fresh entries were evicted
      expect(getCache('fresh-0')).toBeNull()
      expect(getCache(`fresh-${MAX_ENTRIES + 29}`)).toBe(MAX_ENTRIES + 29)
    })
  })

  describe('buildCacheKey (_t stripping + versioning)', () => {
    it('strips volatile _t so refreshes share one key', () => {
      const base = buildCacheKey('dashboard:stats', { department: 'Ops' })
      expect(buildCacheKey('dashboard:stats', { department: 'Ops', _t: '1699999999999' })).toBe(base)
      expect(buildCacheKey('dashboard:stats', { _t: 'abc' })).toBe(buildCacheKey('dashboard:stats', {}))
    })

    it('handles missing/empty query without throwing', () => {
      expect(buildCacheKey('ns')).toBe(buildCacheKey('ns', {}))
      expect(buildCacheKey('ns', undefined)).toBe(buildCacheKey('ns', {}))
      expect(buildCacheKey('ns', null)).toBe(buildCacheKey('ns', {}))
    })

    it('prefixes keys with the namespace and CACHE_VERSION', () => {
      const key = buildCacheKey('reports:dashboard', { department: 'Ops' })
      expect(key).toContain('reports:dashboard')
      expect(key).toContain(CACHE_VERSION)
    })
  })
})
