import { test, expect } from '@playwright/test'
import { appOrigin, installFixtures, login } from './fixtures.mjs'

let fixture
test.beforeEach(async ({ context }) => { fixture = await installFixtures(context) })
test.afterEach(() => { expect(fixture.unexpected).toEqual([]) })

for (const path of ['/trip', '/account']) {
  test('A02: protected route redirects guests: ' + path, async ({ page }) => {
    await page.goto(path)
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible()
  })
}

test('A02: login, reload and logout', async ({ page }) => {
  await login(page)
  await page.reload()
  await expect(page.getByText('QA London', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Abmelden' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/trips')
  await expect(page).toHaveURL(/\/login$/)
})

test('A02: failed login displays error', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('E-Mail').fill('qa@example.invalid')
  await page.getByLabel('Passwort', { exact: true }).fill('wrong')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('E-Mail oder Passwort ist nicht korrekt.')
  await expect(page).toHaveURL(/\/login$/)
})

test('A04: password reset request uses recovery route', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Passwort vergessen?' }).click()
  await expect(page.getByRole('heading', { name: 'Passwort zurücksetzen' })).toBeVisible()
  await page.getByLabel('E-Mail').fill('qa@example.invalid')
  await page.getByRole('button', { name: 'Reset-Link senden' }).click()
  await expect(page.getByText(/wurde ein Reset-Link versendet/)).toBeVisible()
  const call = fixture.calls.find(call => call.path === '/auth/v1/recover')
  expect(call?.body?.email).toBe('qa@example.invalid')
  expect(new URLSearchParams(call?.search).get('redirect_to')).toBe(appOrigin + '/reset-password?type=recovery')
  await page.getByRole('button', { name: 'Zurück zur Anmeldung' }).click()
  await expect(page).toHaveURL(/\/login$/)
})

test('R01: date filters and chronological sorting', async ({ page }) => {
  await login(page)
  const cards = page.locator('.trip-card')
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('QA London')
  await expect(page.getByText('QA Berlin', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Vergangen (1)' }).click()
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('QA Berlin')
  await page.getByRole('button', { name: 'Alle (3)' }).click()
  await expect(cards).toHaveCount(3)
  await expect(cards.first()).toContainText('QA Berlin')
})

test('A03: role-dependent controls are rendered', async ({ page }) => {
  await login(page)
  const owner = page.locator('[data-trip-id="owner-trip"]')
  const viewer = page.locator('[data-trip-id="viewer-trip"]')
  await expect(owner.getByRole('button', { name: 'Bearbeiten' })).toBeVisible()
  await expect(owner.getByRole('button', { name: 'Löschen' })).toBeVisible()
  await expect(viewer.getByRole('button', { name: 'Bearbeiten' })).toHaveCount(0)
  await expect(viewer.getByRole('button', { name: 'Löschen' })).toHaveCount(0)
  await expect(viewer.getByRole('button', { name: 'Reise verlassen' })).toBeVisible()
  await page.getByRole('button', { name: 'Alle (3)' }).click()
  await expect(page.locator('[data-trip-id="past-trip"]').getByRole('button', { name: 'Bearbeiten' })).toHaveCount(0)
})

async function fillTrip(page, name, destination, start, end) {
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Reiseziel').fill(destination)
  await page.getByLabel('Startdatum').fill(start)
  await page.getByLabel('Enddatum').fill(end)
}

test('R01: create, edit, reload and delete a fixture trip', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: /Neue Reise/ }).click()
  await fillTrip(page, 'QA Testreise', 'Koblenz', '2099-04-01', '2099-04-03')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.getByText('QA Testreise', { exact: true })).toBeVisible()
  const row = fixture.rows.find(row => row.name === 'QA Testreise')
  expect(row?.destination).toBe('Koblenz')
  const card = page.locator('.trip-card').filter({ hasText: 'QA Testreise' })
  await card.getByRole('button', { name: 'Bearbeiten' }).click()
  await page.getByLabel('Name', { exact: true }).fill('QA Aktualisiert')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.getByText('QA Aktualisiert', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('QA Aktualisiert', { exact: true })).toBeVisible()
  page.once('dialog', dialog => dialog.accept('QA Aktualisiert'))
  await page.locator('.trip-card').filter({ hasText: 'QA Aktualisiert' }).getByRole('button', { name: 'Löschen' }).click()
  await expect(page.getByText('QA Aktualisiert', { exact: true })).toHaveCount(0)
  expect(fixture.rows.some(row => row.name === 'QA Aktualisiert')).toBe(false)
})

test('R01-D: duplicate response is shown without a new trip', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: /Neue Reise/ }).click()
  await fillTrip(page, 'QA London', 'London', '2099-01-01', '2099-01-05')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Diese Reise existiert bereits.')
  expect(fixture.rows).toHaveLength(3)
})

test('A02: independent browser contexts do not share authentication', async ({ page, browser }) => {
  await login(page)
  const other = await browser.newContext({ baseURL: appOrigin, serviceWorkers: 'block' })
  try {
    const secondFixture = await installFixtures(other)
    const guest = await other.newPage()
    await guest.goto('/trips')
    await expect(guest).toHaveURL(/\/login$/)
    await expect(page.getByText('QA London', { exact: true })).toBeVisible()
    expect(secondFixture.unexpected).toEqual([])
  } finally { await other.close() }
})
