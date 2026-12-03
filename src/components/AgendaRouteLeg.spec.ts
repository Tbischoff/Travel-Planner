import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import AgendaRouteLeg from './AgendaRouteLeg.vue'

// Mock the imported module before evaluation: a mount stub alone does not prevent
// the real child from importing the Supabase client in CI.
vi.mock('./TransitLiveHint.vue', () => ({ default: { template: '<span data-test="live-hint">Live-Daten</span>' } }))

const connection={line:'Circle',headsign:'Hammersmith',from:'South Kensington',to:'Embankment',icon:'🚇',departure:'10:00',arrival:'10:15',stops:5}
const props={metric:{mode:'transit' as const,distanceMeters:3000,durationMillis:900000},duration:'15 Min.',distance:'3 km',connections:[connection],busy:false,offline:false,mapsUrl:'https://www.google.com/maps/dir/?api=1',country:'GB',tripPreview:true,contextKey:'test-trip-leg'}
const global={stubs:{TransitLiveHint:{template:'<span data-test="live-hint">Live-Daten</span>'}}}
describe('AgendaRouteLeg regression',()=>{
  it('shows planned transit details and live controls online',()=>{
    const wrapper=mount(AgendaRouteLeg,{props,global})
    expect(wrapper.text()).toContain('Circle')
    expect(wrapper.text()).toContain('South Kensington → Embankment')
    expect(wrapper.find('[data-test="live-hint"]').exists()).toBe(true)
    expect(wrapper.find('a').attributes('href')).toBe(props.mapsUrl)
    wrapper.unmount()
  })
  it('preserves planned details but removes live controls and external link offline',async()=>{
    const wrapper=mount(AgendaRouteLeg,{props,global})
    await wrapper.setProps({offline:true})
    expect(wrapper.text()).toContain('Offline · gespeicherte Verbindung')
    expect(wrapper.text()).toContain('Circle')
    expect(wrapper.find('[data-test="live-hint"]').exists()).toBe(false)
    expect(wrapper.find('a').exists()).toBe(false)
    wrapper.unmount()
  })
  it('emits retry only through the online retry control',async()=>{
    const wrapper=mount(AgendaRouteLeg,{props:{...props,connections:[]},global})
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({busy:true})
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    await wrapper.setProps({offline:true})
    expect(wrapper.find('button').exists()).toBe(false)
    wrapper.unmount()
  })
  it('does not render a transit panel for walking or an absent metric',async()=>{
    const wrapper=mount(AgendaRouteLeg,{props:{...props,metric:{...props.metric,mode:'walking'}},global})
    expect(wrapper.text()).toContain('Fußweg')
    expect(wrapper.find('details').exists()).toBe(false)
    await wrapper.setProps({metric:undefined})
    expect(wrapper.find('.today-leg').exists()).toBe(false)
    wrapper.unmount()
  })
})
