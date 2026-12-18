import type { User } from '@supabase/supabase-js'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as authService from '../services/supabase/auth'
import { clearNavigationSession } from '../utils/navigationSession'
import { clearCachedBookingFiles } from '../utils/bookingOffline'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const initialized = ref(false)
  const loading = ref(false)

  const isAuthenticated = computed(() => Boolean(user.value))

  async function initialize(): Promise<void> {
    const session = await authService.getSession()
    user.value = session?.user ?? null
    initialized.value = true
  }

  async function login(email: string, password: string): Promise<void> {
    loading.value = true
    try {
      user.value = await authService.signIn(email.trim(), password)
    } finally {
      loading.value = false
    }
  }

  async function logout(): Promise<void> {
    loading.value = true
    try {
      const userId = user.value?.id
      await authService.signOut()
      if (userId) clearNavigationSession(localStorage, userId)
      user.value = null
      if (userId) try { await clearCachedBookingFiles(userId) } catch (cause) { console.warn('Lokale Dokumentkopien konnten nicht entfernt werden.', cause) }
    } finally {
      loading.value = false
    }
  }

  async function setPassword(password: string): Promise<void> {
    user.value = await authService.updatePassword(password)
  }

  function setUser(nextUser: User | null): void {
    const previous = user.value?.id
    user.value = nextUser
    if (previous && previous !== nextUser?.id) void clearCachedBookingFiles(previous).catch(cause => console.warn('Lokale Dokumentkopien konnten nicht entfernt werden.', cause))
  }

  return { user, initialized, loading, isAuthenticated, initialize, login, logout, setPassword, setUser }
})
