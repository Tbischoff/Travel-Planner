export interface BoundsInstance {
  extend: (position: { lat: number; lng: number }) => void
}
export interface MapInstance {
  addListener: (event: string, handler: (event?: { placeId?: string; stop?: () => void }) => void) => { remove: () => void }
  fitBounds: (bounds: BoundsInstance, padding?: number | { top: number; right: number; bottom: number; left: number }) => void
  panTo: (position: { lat: number; lng: number }) => void
  panBy: (x: number, y: number) => void
  setZoom: (zoom: number) => void
  getZoom: () => number | undefined
}
export interface AdvancedMarkerInstance {
  title?: string
  map: MapInstance | null
  position?: { lat: number; lng: number }
  content?: Node | null
  zIndex?: number
  addEventListener: (event: string, handler: () => void) => void
}
export interface InfoWindowInstance {
  close: () => void
  setPosition: (position: { lat: number; lng: number }) => void
  setContent: (content: string | Node) => void
  open: (options: { map: MapInstance; anchor?: AdvancedMarkerInstance }) => void
}

interface GoogleMapsApi {
  Geocoder: new () => { geocode: (request: { address: string } | { location: { lat: number; lng: number } }) => Promise<{ results?: Array<{ formatted_address?: string; types?: string[]; geometry?: { location?: { lat: () => number; lng: () => number } } }> }> }
  Map: new (element: HTMLElement, options: Record<string, unknown>) => MapInstance
  InfoWindow: new (options?: Record<string, unknown>) => InfoWindowInstance
  LatLngBounds: new () => BoundsInstance
  Polyline: new (options: Record<string, unknown>) => { setMap: (map: MapInstance | null) => void }
  importLibrary: (name: string) => Promise<unknown>
}

export interface GooglePlaceDetails {
  id: string
  displayName?: string
  formattedAddress?: string
  location?: { lat: () => number; lng: () => number }
  websiteURI?: string
  nationalPhoneNumber?: string
  regularOpeningHours?: { weekdayDescriptions?: string[] }
  types?: string[]
  primaryType?: string
}
export interface PlaceAutocompleteInstance extends HTMLElement {
  placeholder: string
  addEventListener: (event: 'gmp-select', handler: (event: Event & { placePrediction?: { toPlace: () => GooglePlaceDetails & { fetchFields: (request: { fields: string[] }) => Promise<void> } } }) => void) => void
}
export interface GooglePlacePrediction {
  placeId: string
  text: { toString: () => string }
  mainText?: { toString: () => string }
  secondaryText?: { toString: () => string }
  toPlace: () => GooglePlaceDetails & { fetchFields: (request: { fields: string[] }) => Promise<void> }
}
interface PlacesLibrary {
  AutocompleteSessionToken?: new () => object
  AutocompleteSuggestion?: { fetchAutocompleteSuggestions: (request: { input: string; includedPrimaryTypes?: string[]; language?: string; sessionToken?: object }) => Promise<{ suggestions: Array<{ placePrediction?: GooglePlacePrediction }> }> }
  Place: { new (options: { id: string }): GooglePlaceDetails & { fetchFields: (request: { fields: string[] }) => Promise<void> }; searchByText?: (request: { textQuery: string; fields: string[]; includedType?: string; useStrictTypeFiltering?: boolean; maxResultCount?: number }) => Promise<{ places: GooglePlaceDetails[] }>; searchNearby?: (request: { fields: string[]; locationRestriction: { center: { lat: number; lng: number }; radius: number }; includedPrimaryTypes: string[]; maxResultCount: number }) => Promise<{ places: GooglePlaceDetails[] }> }
  PlaceAutocompleteElement: new (options?: Record<string, unknown>) => PlaceAutocompleteInstance
}

interface MarkerLibrary {
  AdvancedMarkerElement: new (options: Record<string, unknown>) => AdvancedMarkerInstance
}

declare global {
  interface Window {
    google?: { maps: GoogleMapsApi }
    __travelPlannerGoogleMapsReady?: () => void
  }
}

let loadPromise: Promise<void> | null = null

export function getGoogleMaps(): GoogleMapsApi {
  if (!window.google?.maps) throw new Error('Google Maps ist noch nicht geladen.')
  return window.google.maps
}

export async function getPlacesLibrary(): Promise<PlacesLibrary> {
  const library = await getGoogleMaps().importLibrary('places')
  return library as PlacesLibrary
}

export async function getMarkerLibrary(): Promise<MarkerLibrary> {
  const library = await getGoogleMaps().importLibrary('marker')
  return library as MarkerLibrary
}

export function loadGoogleMaps(): Promise<void> {
  if (window.google?.maps) return Promise.resolve()
  if (loadPromise) return loadPromise
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY
  if (!key) return Promise.reject(new Error('Google-Maps-Konfiguration fehlt.'))
  loadPromise = new Promise((resolve, reject) => {
    window.__travelPlannerGoogleMapsReady = resolve
    const script = document.createElement('script')
    script.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&callback=__travelPlannerGoogleMapsReady&v=weekly&language=de&libraries=marker,places&loading=async'
    script.async = true
    script.defer = true
    script.onerror = () => reject(new Error('Google Maps konnte nicht geladen werden.'))
    document.head.appendChild(script)
  })
  return loadPromise
}

export async function geocodeDestination(destination: string): Promise<{ lat: number; lng: number }> {
  await loadGoogleMaps()
  const geocoder = new (getGoogleMaps().Geocoder)()
  const response = await geocoder.geocode({ address: destination })
  const location = response.results?.[0]?.geometry?.location
  if (!location) throw new Error('Reiseziel konnte nicht gefunden werden.')
  return { lat: location.lat(), lng: location.lng() }
}

export async function parkingLocationDetails(position: { lat: number; lng: number }): Promise<{ address: string; candidates: GooglePlaceDetails[] }> {
  await loadGoogleMaps()
  const [address, candidates] = await Promise.all([
    (async () => {
      try {
        const { results } = await new (getGoogleMaps().Geocoder)().geocode({ location: position })
        return (results?.find(row => row.types?.some(type => ['street_address', 'premise', 'subpremise'].includes(type)))?.formatted_address
          || results?.find(row => row.types?.includes('route'))?.formatted_address || results?.[0]?.formatted_address || '').trim()
      } catch { return '' }
    })(),
    (async () => {
      try {
        const { Place } = await getPlacesLibrary()
        if (!Place.searchNearby) return []
        const { places } = await Place.searchNearby({ fields: ['id', 'displayName', 'formattedAddress', 'location', 'types', 'primaryType'], locationRestriction: { center: position, radius: 50 }, includedPrimaryTypes: ['parking'], maxResultCount: 5 })
        return places.filter(p => p.displayName?.trim() && p.location && (p.primaryType === 'parking' || p.types?.includes('parking')))
      } catch { return [] }
    })(),
  ])
  return { address, candidates }
}
