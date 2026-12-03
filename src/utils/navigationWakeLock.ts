/** Non-fatal, lifecycle-bound screen wake lock for active navigation. */
type ScreenLock = {
  readonly released: boolean
  release(): Promise<void>
  addEventListener(type: 'release', listener: () => void, options?: { once: boolean }): void
}

export class NavigationWakeLock {
  private wanted = false
  private disposed = false
  private revision = 0
  private current: ScreenLock | null = null
  private pending: Promise<void> | null = null

  constructor(
    private readonly request?: () => Promise<ScreenLock>,
    private readonly onHeld: (held: boolean) => void = () => {},
  ) {}

  async setWanted(wanted: boolean): Promise<void> {
    if (this.disposed) return
    if (wanted !== this.wanted) this.revision++
    this.wanted = wanted
    if (!wanted) {
      await this.releaseCurrent()
      return
    }
    await this.acquire()
  }

  private async releaseCurrent(): Promise<void> {
    const lock = this.current
    this.current = null
    this.onHeld(false)
    if (lock) await this.safeRelease(lock)
  }

  private async safeRelease(lock: ScreenLock): Promise<void> {
    try { if (!lock.released) await lock.release() } catch { /* Navigation must remain usable. */ }
  }

  private async acquire(): Promise<void> {
    if (!this.request || this.disposed || !this.wanted || (this.current && !this.current.released)) return
    if (this.pending) {
      await this.pending
      return
    }
    const revision = this.revision
    const request = this.request
    // Defer request invocation so even a synchronous failure cannot leave a stale pending promise.
    const task = Promise.resolve().then(async () => {
      try {
        const lock = await request()
        if (this.disposed || !this.wanted || revision !== this.revision) {
          await this.safeRelease(lock)
          return
        }
        if (lock.released) return
        this.current = lock
        lock.addEventListener('release', () => {
          if (this.current === lock) {
            this.current = null
            this.onHeld(false)
          }
          // No immediate retry on OS release (battery / permission / visibility).
          // A later visible-page or navigation state event may request again.
        }, { once: true })
        this.onHeld(true)
      } catch { /* Unsupported / denied / low battery: do not interrupt navigation. */ }
    })
    this.pending = task
    await task
    if (this.pending === task) this.pending = null
    // A pause/resume or hide/show may have happened while the request was pending.
    if (!this.disposed && this.wanted && revision !== this.revision) await this.acquire()
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.wanted = false
    this.revision++
    await this.releaseCurrent()
    await this.pending
  }
}
