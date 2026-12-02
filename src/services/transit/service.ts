import { supabase } from '../supabase/client'
import type { Provider, Station, Movement, LineNotice } from './model'
import { dbStations, tflStations, dbMovements, tflMovements, tflNotices } from './normalize'

async function request(name: string, body: Record<string, unknown>, provider: string, action?: string) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) throw error
  if (!data || data.provider !== provider || (action && data.action !== action)) throw new Error('Unerwartete Verkehrsdaten-Antwort.')
  return data
}

export async function searchStations(provider: Provider, query: string): Promise<{ stations: Station[]; hasMore: boolean }> {
  if (provider === 'db') {
    const data = await request('db-openstation', { query }, 'db-openstation')
    if (!Array.isArray(data.stations)) throw new Error('Ungültige Bahnhofsliste.')
    return { stations: dbStations(data), hasMore: data.hasMore === true }
  }
  const data = await request('tfl-live', { action: 'search', query }, 'tfl', 'search')
  if (!Array.isArray(data.result?.matches)) throw new Error('Ungültige Haltestellenliste.')
  return { stations: tflStations(data), hasMore: Number(data.result.total) > data.result.matches.length }
}

export async function stationBoard(station: Station, kind: 'arrival' | 'departure', minutes = 60): Promise<Movement[]> {
  if (station.provider === 'tfl') {
    if (kind !== 'arrival') throw new Error('TfL liefert hier nur Ankunftsprognosen.')
    const data = await request('tfl-live', { action: 'arrivals', stopId: station.id }, 'tfl', 'arrivals')
    if (!Array.isArray(data.result)) throw new Error('Ungültige Ankunftsliste.')
    return tflMovements(data)
  }
  const evas = [...new Set(station.evaNumbers)]
  if (!evas.length) throw new Error('Keine EVA-Nummer vorhanden.')
  const action = kind === 'arrival' ? 'arrivals' : 'departures'
  const boards = await Promise.all(evas.map(async eva => {
    const data = await request('db-openboards', { action, eva, minutes }, 'db-openboards', action)
    if (!Array.isArray(data.board?.[action])) throw new Error('Ungültige Fahrplantafel.')
    return dbMovements(data)
  }))
  return [...new Map(boards.flat().map(m => [m.id, m])).values()].sort((a,b) => Date.parse(a.expected ?? a.scheduled ?? '') - Date.parse(b.expected ?? b.scheduled ?? ''))
}

export async function londonLineStatus(): Promise<LineNotice[]> {
  const data = await request('tfl-live', { action: 'status' }, 'tfl', 'status')
  if (!Array.isArray(data.result)) throw new Error('Ungültiger Linienstatus.')
  return tflNotices(data)
}
