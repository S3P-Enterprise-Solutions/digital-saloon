import { expect, test } from '@playwright/test'

import { de } from '../src/i18n/messages'
import { signInAsDemo } from './helpers'

test.describe('admin @smoke', () => {
  test('admin opens the week planner and confirms a pending seed reservation', async ({ page }) => {
    await signInAsDemo(page)

    await page.goto('/admin/settings')
    await page.getByRole('button', { name: 'Kalender' }).click()
    await expect(page).toHaveURL(/\/admin\?week=/)
    await expect(page.getByRole('region', { name: 'Wochenkalender' })).toBeVisible()

    await page.goto('/admin?week=2026-04-06')
    const entry = page
      .getByRole('region', { name: 'Wochenkalender' })
      .getByRole('button', { name: /Max Mustermann/ })
    await expect(entry).toBeVisible({ timeout: 15_000 })

    await entry.click()
    await page.getByRole('menuitem', { name: 'Details anzeigen' }).click()
    await expect(page).toHaveURL(/\/admin\/reservations\//)
    await expect(page.getByRole('heading', { name: 'Termin-Details' })).toBeVisible()
    const details = page.getByRole('region', { name: 'Termin-Details' })
    await expect(details.getByText('Ausstehend')).toBeVisible()

    await details.getByRole('button', { name: 'Bestätigen' }).click()
    await expect(details.getByText('Bestätigt')).toBeVisible({ timeout: 15_000 })
  })

  test('admin can create a manual reservation', async ({ page }) => {
    await signInAsDemo(page)
    await page.goto('/admin/manual')

    await expect(page.getByRole('button', { name: de['book.continueToDate'] })).toHaveCount(0)

    await page.getByRole('button', { name: /^Herrenhaarschnitt/ }).click()
    await page.getByRole('button', { name: /^Kinderhaarschnitt/ }).click()

    const continueButton = page.getByRole('button', { name: de['book.continueToDate'] })
    await expect(continueButton).toBeVisible()
    await continueButton.click()

    const dateSection = page.locator('[aria-labelledby="admin-manual-date"]')
    await expect(dateSection).toBeVisible()
    await expect(dateSection.getByRole('progressbar')).toHaveCount(0, { timeout: 15_000 })

    // The first free date and slot are automatically selected upon entering step 2.
    const firstSlot = page.getByRole('button', { name: /^\d{2}:\d{2}/ }).first()
    await expect(firstSlot).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText(de['admin.nextFreeSlotHint'])).toBeVisible()

    await page.getByLabel('Vorname').fill('Telefon')
    await page.getByLabel('Nachname').fill('Kunde')
    await page.getByLabel('Telefon').fill('+43 660 5555555')
    await page.getByRole('button', { name: 'Termin anlegen' }).click()

    await expect(page).toHaveURL(/\/admin\/reservations\//)
    const details = page.getByRole('region', { name: 'Termin-Details' })
    await expect(details.getByText('Telefon Kunde')).toBeVisible()
    await expect(details.getByText('Bestätigt')).toBeVisible()
  })
})
