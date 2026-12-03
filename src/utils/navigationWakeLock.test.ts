import { describe, expect, it, vi } from 'vitest'
import { NavigationWakeLock } from './navigationWakeLock'

function fakeLock() {
  const events: Array<() => void> = []
  const lock = {
    released: false,
    release: vi.fn(async () => {
      lock.released = true
      events.forEach(fn => fn())
    }),
    addEventListener: vi.fn((_type: 'release', listener: () => void) => { events.push(listener) }),
  }
  return lock
}

describe('N01-W: navigation screen wake lock', () => {
  it('holds a single lock during active navigation', async () => {
    const lock = fakeLock(), request = vi.fn(async () => lock), held = vi.fn()
    const control = new NavigationWakeLock(request, held)
    await control.setWanted(true)
    await control.setWanted(true)
    expect(request).toHaveBeenCalledTimes(1)
    expect(held).toHaveBeenLastCalledWith(true)
    await control.dispose()
    expect(lock.release).toHaveBeenCalledTimes(1)
  })
  it('releases on pause or hide and reacquires on resume or show', async () => {
    const first = fakeLock(), second = fakeLock()
    const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const held = vi.fn(), control = new NavigationWakeLock(request, held)
    await control.setWanted(true)
    await control.setWanted(false)
    expect(first.release).toHaveBeenCalledTimes(1)
    expect(held).toHaveBeenLastCalledWith(false)
    await control.setWanted(true)
    expect(request).toHaveBeenCalledTimes(2)
    expect(held).toHaveBeenLastCalledWith(true)
    await control.dispose()
    expect(second.release).toHaveBeenCalledTimes(1)
  })
  it('does not interrupt navigation when the API is absent or denied', async () => {
    await expect(new NavigationWakeLock().setWanted(true)).resolves.toBeUndefined()
    const request = vi.fn().mockRejectedValue(new Error('denied'))
    const held = vi.fn(), control = new NavigationWakeLock(request, held)
    await expect(control.setWanted(true)).resolves.toBeUndefined()
    expect(held).not.toHaveBeenCalledWith(true)
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('allows a later request after an operating system release without a busy retry loop', async () => {
    const first = fakeLock(), second = fakeLock()
    const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const held = vi.fn(), control = new NavigationWakeLock(request, held)
    await control.setWanted(true)
    await first.release()
    expect(held).toHaveBeenLastCalledWith(false)
    expect(request).toHaveBeenCalledTimes(1)
    await control.setWanted(true)
    expect(request).toHaveBeenCalledTimes(2)
    expect(held).toHaveBeenLastCalledWith(true)
    await control.dispose()
  })
  it('releases a lock arriving after a pause', async () => {
    const lock = fakeLock()
    let resolve!: (value: typeof lock) => void
    const request = vi.fn(() => new Promise<typeof lock>(r => { resolve = r }))
    const held = vi.fn(), control = new NavigationWakeLock(request, held)
    const start = control.setWanted(true)
    await Promise.resolve()
    await control.setWanted(false)
    resolve(lock)
    await start
    expect(lock.release).toHaveBeenCalledTimes(1)
    expect(held).not.toHaveBeenCalledWith(true)
  })
  it('handles quick pause/resume while the first request is pending', async () => {
    const first = fakeLock(), second = fakeLock()
    let resolve!: (value: typeof first) => void
    const request = vi.fn().mockImplementationOnce(() => new Promise<typeof first>(r => { resolve = r })).mockResolvedValueOnce(second)
    const held = vi.fn(), control = new NavigationWakeLock(request, held)
    const start = control.setWanted(true)
    await Promise.resolve()
    await control.setWanted(false)
    const resume = control.setWanted(true)
    resolve(first)
    await Promise.all([start, resume])
    expect(first.release).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledTimes(2)
    expect(held).toHaveBeenLastCalledWith(true)
    await control.dispose()
  })
  it('disposes safely during a pending request and ignores later resume', async () => {
    const lock = fakeLock()
    let resolve!: (value: typeof lock) => void
    const request = vi.fn(() => new Promise<typeof lock>(r => { resolve = r }))
    const held = vi.fn(), control = new NavigationWakeLock(request, held)
    const start = control.setWanted(true)
    await Promise.resolve()
    const disposed = control.dispose()
    resolve(lock)
    await Promise.all([start, disposed])
    await control.setWanted(true)
    expect(request).toHaveBeenCalledTimes(1)
    expect(lock.release).toHaveBeenCalledTimes(1)
    expect(held).not.toHaveBeenCalledWith(true)
  })
  it('tolerates release failure', async () => {
    const lock = fakeLock()
    lock.release.mockRejectedValueOnce(new Error('release failed'))
    const control = new NavigationWakeLock(async () => lock)
    await control.setWanted(true)
    await expect(control.setWanted(false)).resolves.toBeUndefined()
  })
})
