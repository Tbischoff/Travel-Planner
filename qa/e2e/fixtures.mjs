import { Buffer } from 'node:buffer'
import { expect } from '@playwright/test'

export const appOrigin = 'http://127.0.0.1:4173'
export const apiOrigin = 'https://qa-supabase.invalid'
const user = {
  id: '00000000-0000-4000-8000-000000000001',
  aud: 'authenticated', role: 'authenticated', email: 'qa@example.invalid',
  app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {},
  created_at: '2020-01-01T00:00:00Z',
}
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
function session() {
  const now = Math.floor(Date.now() / 1000)
  return {
    access_token: encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: user.id, aud: 'authenticated', role: 'authenticated', iat: now, exp: now + 3600 }) + '.fixture',
    token_type: 'bearer', expires_in: 3600, expires_at: now + 3600,
    refresh_token: 'qa-refresh-fixture', user,
  }
}
function initialTrips() {
  return [
    { id: 'owner-trip', name: 'QA London', destination: 'London', start_date: '2099-01-01', end_date: '2099-01-05', updated_at: null, role: 'owner' },
    { id: 'viewer-trip', name: 'QA Paris', destination: 'Paris', start_date: '2099-02-01', end_date: '2099-02-05', updated_at: null, role: 'viewer' },
    { id: 'past-trip', name: 'QA Berlin', destination: 'Berlin', start_date: '2000-01-01', end_date: '2000-01-05', updated_at: null, role: 'editor' },
  ]
}

// All external HTTP requests are intercepted. No real credentials or databases.
export async function installFixtures(context, rows = initialTrips()) {
  const calls = []
  const unexpected = []
  let serial = 0
  await context.addInitScript(() => {
    window.google = { maps: { Geocoder: class {
      async geocode() {
        return { results: [{ geometry: { location: { lat: () => 51.5, lng: () => -0.12 } } }] }
      }
    } } }
  })
  await context.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === appOrigin) return route.continue()
    if (url.origin !== apiOrigin) return route.abort('blockedbyclient')
    const method = req.method()
    const path = url.pathname
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*',
    }
    const reply = (json, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(json) })
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const body = req.postData() ? req.postDataJSON() : null
    calls.push({ method, path, body, search: url.search })
    if (path === '/auth/v1/token' && method === 'POST') {
      if (url.searchParams.get('grant_type') === 'refresh_token' || (body?.email === user.email && body?.password === 'qa-password')) return reply(session())
      return reply({ code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
    }
    if (path === '/auth/v1/user' && method === 'GET') return reply(user)
    if (path === '/auth/v1/logout' && method === 'POST') return route.fulfill({ status: 204, headers: cors })
    if (path === '/auth/v1/recover' && method === 'POST') return reply({})
    if (method === 'GET' && path === '/rest/v1/trips') return reply(rows.map(({ role, ...row }) => { void role; return row }))
    if (method === 'GET' && path === '/rest/v1/trip_members') return reply(rows.map(row => ({ trip_id: row.id, role: row.role })))
    if (method === 'GET' && path === '/rest/v1/trip_user_preferences') return reply([])
    if (method === 'POST' && path === '/rest/v1/rpc/create_trip') {
      if (rows.some(row => row.name === body.p_name && row.destination === body.p_destination && row.start_date === body.p_start_date && row.end_date === body.p_end_date)) {
        return reply({ message: 'Diese Reise existiert bereits.', code: 'P0001', details: null, hint: null }, 400)
      }
      rows.push({ id: 'created-' + (++serial), name: body.p_name, destination: body.p_destination, start_date: body.p_start_date, end_date: body.p_end_date, updated_at: null, role: 'owner' })
      return reply(null)
    }
    if (method === 'POST' && path === '/rest/v1/rpc/update_trip') {
      const row = rows.find(row => row.id === body.p_trip_id && row.role === 'owner')
      if (!row) return reply({ message: 'Forbidden' }, 403)
      Object.assign(row, { name: body.p_name, destination: body.p_destination, start_date: body.p_start_date, end_date: body.p_end_date })
      return reply(null)
    }
    if (method === 'POST' && path === '/rest/v1/rpc/delete_trip') {
      const index = rows.findIndex(row => row.id === body.p_trip_id && row.role === 'owner')
      if (index < 0) return reply({ message: 'Forbidden' }, 403)
      rows.splice(index, 1)
      return reply(null)
    }
    unexpected.push(method + ' ' + path)
    return reply({ message: 'Unmocked QA request' }, 501)
  })
  return { calls, rows, unexpected }
}

export async function login(page) {
  await page.goto('/login')
  await page.getByLabel('E-Mail').fill(user.email)
  await page.getByLabel('Passwort', { exact: true }).fill('qa-password')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Meine Reisen' })).toBeVisible()
  await expect(page.getByText('QA London', { exact: true })).toBeVisible()
}
