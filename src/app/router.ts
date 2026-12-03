import { createRouter, createWebHistory } from 'vue-router'
import LoginView from '../views/LoginView.vue'
import TripSelectionView from '../views/TripSelectionView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/trips' },
    { path: '/login', name: 'login', component: LoginView, meta: { guestOnly: true } },
    { path: '/forgot-password', name: 'forgot-password', component: () => import('../views/ForgotPasswordView.vue'), meta: { guestOnly: true } },
    { path: '/reset-password', name: 'reset-password', component: () => import('../views/ResetPasswordView.vue') },
    { path: '/trips', name: 'trips', component: TripSelectionView, meta: { requiresAuth: true } },
    { path: '/trip', name: 'trip', component: () => import('../views/TripView.vue'), meta: { requiresAuth: true } },
    { path: '/versions', name: 'versions', component: () => import('../views/VersionsView.vue'), meta: { requiresAuth: true } },
    { path: '/account', name: 'account', component: () => import('../views/AccountView.vue'), meta: { requiresAuth: true } },
  ],
})

export default router
