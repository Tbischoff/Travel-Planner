import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './app/App.vue'
import router from './app/router'
import { registerRouterGuards } from './app/guards'
import { onAuthStateChange } from './services/supabase/auth'
import { useAuthStore } from './stores/auth'
import { clearNavigationSession } from './utils/navigationSession'
import './styles/main.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

registerRouterGuards(router)

const auth = useAuthStore(pinia)
onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' && auth.user) clearNavigationSession(localStorage, auth.user.id)
  auth.setUser(session?.user ?? null)
  if (event === 'SIGNED_OUT' && router.currentRoute.value.meta.requiresAuth) {
    void router.replace('/login')
  }
  if (event === 'PASSWORD_RECOVERY') {
    void router.replace('/reset-password?type=recovery')
  }
})

app.mount('#app')

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(console.warn) })
}
