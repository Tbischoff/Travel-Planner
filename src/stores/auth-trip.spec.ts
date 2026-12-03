import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@supabase/supabase-js'
import { useAuthStore } from './auth'
import { useTripStore } from './trip'
import type { Trip, TripRole } from '../services/supabase/trips'
import { createRouter, createMemoryHistory } from 'vue-router'
import { registerRouterGuards } from '../app/guards'

const mocks=vi.hoisted(()=>({getSession:vi.fn(),signIn:vi.fn(),signOut:vi.fn(),listTrips:vi.fn(),deleteTrip:vi.fn(),leaveTrip:vi.fn()}))
vi.mock('../services/supabase/auth',()=>({...mocks,withSessionRecovery:(read:()=>Promise<unknown>)=>read()}))
vi.mock('../services/supabase/trips',()=>({...mocks}))
const user={id:'user-a'} as User
const trip=(role:TripRole|null):Trip=>({id:'trip-a',name:'London',destination:'London',start_date:'2027-01-01',end_date:'2027-01-05',updated_at:null,current_user_role:role,sort_position:null})
beforeEach(()=>{setActivePinia(createPinia());localStorage.clear();vi.resetAllMocks();mocks.getSession.mockResolvedValue(null);mocks.listTrips.mockResolvedValue([])})
describe('auth and trip state',()=>{
  it('initializes the session and trims the email on login',async()=>{
    const auth=useAuthStore()
    await auth.initialize()
    expect(auth.initialized).toBe(true)
    expect(auth.isAuthenticated).toBe(false)
    mocks.signIn.mockResolvedValue(user)
    await auth.login('  a@example.test  ','password')
    expect(mocks.signIn).toHaveBeenCalledWith('a@example.test','password')
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.loading).toBe(false)
  })
  it('clears loading after a rejected login',async()=>{
    const auth=useAuthStore()
    mocks.signIn.mockRejectedValue(new Error('invalid login'))
    await expect(auth.login('a@example.test','wrong')).rejects.toThrow('invalid login')
    expect(auth.loading).toBe(false)
    expect(auth.isAuthenticated).toBe(false)
  })
  it('clears local auth state after successful logout',async()=>{
    const auth=useAuthStore();auth.setUser(user);mocks.signOut.mockResolvedValue(undefined)
    await auth.logout()
    expect(auth.user).toBeNull()
    expect(auth.loading).toBe(false)
  })
  it.each([['owner',true,true],['editor',true,false],['viewer',false,false],[null,false,false]] as const)('enforces UI permissions for %s',(role,edit,owner)=>{
    const store=useTripStore();store.select(trip(role))
    expect(store.canEditContent).toBe(edit)
    expect(store.isOwner).toBe(owner)
    expect(localStorage.getItem('travelPlannerLastTripId')).toBe('trip-a')
    store.clear()
    expect(store.canEditContent).toBe(false)
  })
  it('clears remembered trip when leaving it and reloads the list',async()=>{
    const store=useTripStore();store.select(trip('viewer'))
    mocks.leaveTrip.mockResolvedValue(undefined)
    await store.leave('trip-a','user-a')
    expect(mocks.leaveTrip).toHaveBeenCalledWith('trip-a')
    expect(mocks.listTrips).toHaveBeenCalledWith('user-a')
    expect(localStorage.getItem('travelPlannerLastTripId')).toBeNull()
    expect(store.loading).toBe(false)
  })
  it('clears loading after a failed trip-list request',async()=>{
    const store=useTripStore();mocks.listTrips.mockRejectedValue(new Error('network'))
    await expect(store.load('user-a')).rejects.toThrow('network')
    expect(store.loading).toBe(false)
  })
})
describe('router authentication guard',()=>{
  function routerForTest(){
    const component={render:()=>null}
    const router=createRouter({history:createMemoryHistory(),routes:[
      {path:'/login',name:'login',component,meta:{guestOnly:true}},
      {path:'/trips',name:'trips',component,meta:{requiresAuth:true}},
      {path:'/trip',name:'trip',component,meta:{requiresAuth:true}},
      {path:'/reset-password',name:'reset-password',component}
    ]})
    registerRouterGuards(router)
    return router
  }
  it('redirects guests away from protected trips',async()=>{
    const router=routerForTest();await router.push('/trip')
    expect(router.currentRoute.value.name).toBe('login')
    expect(mocks.getSession).toHaveBeenCalledTimes(1)
  })
  it('redirects authenticated users away from login',async()=>{
    mocks.getSession.mockResolvedValue({user})
    const router=routerForTest();await router.push('/login')
    expect(router.currentRoute.value.name).toBe('trips')
  })
  it('allows the password recovery route without a session',async()=>{
    const router=routerForTest();await router.push('/reset-password?type=recovery')
    expect(router.currentRoute.value.name).toBe('reset-password')
    expect(router.currentRoute.value.query.type).toBe('recovery')
  })
})
