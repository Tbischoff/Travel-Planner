import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { TripPlace } from '../services/supabase/places'
import NearbyPlacesPanel from './NearbyPlacesPanel.vue'

const items = Array.from({ length: 8 }, (_, i) => ({
  place: {
    id: 'place-' + i, name: 'Ort ' + i, address: null, latitude: 51.5, longitude: -0.12,
    category: 'sight', note: null, website: null, phone: null, opening_hours: null, google_place_id: null,
    is_local_tip: false, favorite: false, visited: i === 1, planned_day: null, planned_order: null,
    start_time: null, end_time: null, stay_from: null, stay_until: null,
  } satisfies TripPlace,
  distanceKm: (i + 1) / 10,
  openingLabel: 'Öffnungszeiten unbekannt',
}))
const props = { items, radius: 1, full: false, locationAvailable: true, locationLoading: false, locationStatus: '', mapAllowed: true, mapActive: false }

describe('NearbyPlacesPanel', () => {
  it('limits Today to five and exposes the actual count', async () => {
    const wrapper = mount(NearbyPlacesPanel, { props })
    expect(wrapper.findAll('[data-nearby-place]')).toHaveLength(5)
    expect(wrapper.text()).toContain('5 von 8 Orten')
    await wrapper.findAll('button').find(button => button.text() === 'Alle 8 Orte anzeigen')!.trigger('click')
    expect(wrapper.emitted('all')).toHaveLength(1)
    await wrapper.setProps({ full: true })
    expect(wrapper.findAll('[data-nearby-place]')).toHaveLength(8)
    expect(wrapper.text()).toContain('8 Orte im Umkreis von 1 km')
    await wrapper.get('.nearby-back').trigger('click')
    expect(wrapper.emitted('back')).toHaveLength(1)
    wrapper.unmount()
  })
  it('emits radius selection and keeps the selected place actionable', async () => {
    const wrapper = mount(NearbyPlacesPanel, { props })
    expect(wrapper.get('select').element.value).toBe('1')
    await wrapper.get('select').setValue('0.5')
    expect(wrapper.emitted('radius')).toEqual([[0.5]])
    await wrapper.get('[data-nearby-place="place-2"]').trigger('click')
    expect(wrapper.emitted('open')).toEqual([[items[2]!.place]])
    await wrapper.findAll('button').find(button => button.text() === 'Auf Karte anzeigen')!.trigger('click')
    expect(wrapper.emitted('map')).toHaveLength(1)
    wrapper.unmount()
  })
  it('renders empty results and offers no empty map or full list', async () => {
    const wrapper = mount(NearbyPlacesPanel, { props: { ...props, items: [], radius: 0.5 } })
    expect(wrapper.text()).toContain('Keine gespeicherten Orte im Umkreis von 500 m')
    expect(wrapper.text()).not.toContain('Auf Karte anzeigen')
    expect(wrapper.findAll('[data-nearby-place]')).toHaveLength(0)
    await wrapper.setProps({ locationAvailable: false })
    expect(wrapper.text()).toContain('Standort verwenden')
    expect(wrapper.text()).not.toContain('Keine gespeicherten Orte')
    wrapper.unmount()
  })
  it('hides the full list shortcut for at most five results and does not interrupt navigation', () => {
    const wrapper = mount(NearbyPlacesPanel, { props: { ...props, items: items.slice(0, 5), mapAllowed: false } })
    expect(wrapper.findAll('[data-nearby-place]')).toHaveLength(5)
    expect(wrapper.text()).not.toContain('Alle 5 Orte anzeigen')
    expect(wrapper.text()).not.toContain('Auf Karte anzeigen')
    wrapper.unmount()
  })
})
