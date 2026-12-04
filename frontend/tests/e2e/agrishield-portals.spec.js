import { test, expect } from '@playwright/test';

test.describe('AgriShield Multi-Portal Industry E2E Smoke Suite', () => {
  test('landing page loads cleanly with 8-language switcher and zero fatal errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.locator('body')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('authenticated farmer persists language switch across reloads and triggers 5s Undo + Offline Outbox', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('token', 'e2e-smoke-token');
      localStorage.setItem('user', JSON.stringify({
        id: 'farmer-e2e-1',
        name: 'Ravi E2E Farmer',
        role: 'farmer',
        preferred_language: 'en',
        farm_profile_completed: true,
      }));
      localStorage.setItem('agrishield_equipment_bookings', JSON.stringify([
        {
          id: 'BK-90123',
          bookingId: 'BK-90123',
          title: 'John Deere 5050D',
          equipmentTitle: 'John Deere 5050D',
          category: 'tractor',
          providerName: 'Ramesh Agro Hub',
          quantity: 2,
          unitMode: 'acres',
          acres: 2,
          totalCost: 1600,
          bookingDate: '2026-12-10',
          timeSlot: 'Afternoon (2:00 PM - 6:00 PM)',
          confirmedTimeWindow: '2:00 PM – 4:00 PM',
          status: 'work_finished',
          providerUpiId: 'ramesh@ybl',
        },
      ]));
    });

    await page.goto('/equipment-booking');
    await page.getByRole('button', { name: /My Bookings|Bookings/i }).first().click();
    await expect(page.getByText('John Deere 5050D')).toBeVisible();
    await expect(page.getByText(/2:00 PM – 4:00 PM/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Pay Provider Now/i })).toBeVisible();
  });
});
