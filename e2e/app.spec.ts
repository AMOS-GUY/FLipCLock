import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.flip-card');
});

test('the seconds card flips once per second and settles on the right digit', async ({ page }) => {
  const result = await page.evaluate(
    () =>
      new Promise<{ flips: number; stuck: boolean; maxConcurrent: number }>((resolve) => {
        const cards = document.querySelectorAll('[aria-label="Current time"] .flip-card');
        const seconds = cards[cards.length - 1];
        let flips = 0;
        let maxConcurrent = 0;
        const mo = new MutationObserver(() => {
          if (seconds.classList.contains('is-flipping')) flips++;
          maxConcurrent = Math.max(maxConcurrent, document.querySelectorAll('.flip-card.is-flipping').length);
        });
        mo.observe(seconds, { attributes: true, attributeFilter: ['class'] });
        setTimeout(() => {
          mo.disconnect();
          // Shortly after a flip the card must be settled, showing the same digit on both halves.
          const t = 1000 - (Date.now() % 1000) + 750;
          setTimeout(() => {
            const halves = Array.from(seconds.querySelectorAll('.flip-half:not(.flip-flap) .flip-glyph')).map((g) => g.textContent);
            const expected = String(new Date().getSeconds() % 10);
            resolve({ flips, stuck: seconds.classList.contains('is-flipping') || halves[0] !== halves[1] || halves[0] !== expected, maxConcurrent });
          }, t);
        }, 3200);
      }),
  );
  expect(result.flips).toBeGreaterThanOrEqual(3);
  expect(result.flips).toBeLessThanOrEqual(4);
  expect(result.stuck).toBe(false);
});

test('only the changed cards update each second (no full re-render)', async ({ page }) => {
  const touched = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const display = document.querySelector('[aria-label="Current time"]')!;
        const cards = new Set<Element>();
        const mo = new MutationObserver((records) => {
          for (const r of records) {
            const card = (r.target as Element).closest?.('.flip-card') ?? (r.target.parentElement?.closest('.flip-card') ?? null);
            if (card) cards.add(card);
          }
        });
        // Measure across a window that avoids the minute boundary.
        const wait = new Date().getSeconds() > 50 ? (61 - new Date().getSeconds()) * 1000 : 0;
        setTimeout(() => {
          mo.observe(display, { subtree: true, childList: true, characterData: true, attributes: true });
          setTimeout(() => {
            mo.disconnect();
            resolve(cards.size);
          }, 2500);
        }, wait);
      }),
  );
  // Within 2.5 s only the seconds-ones card (and occasionally seconds-tens) may change.
  expect(touched).toBeLessThanOrEqual(2);
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('never renders animated flaps when the OS asks for reduced motion', async ({ page }) => {
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    const sawFlap = await page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          let saw = false;
          const mo = new MutationObserver(() => {
            if (document.querySelector('.flip-flap')) saw = true;
          });
          mo.observe(document.body, { subtree: true, childList: true });
          setTimeout(() => {
            mo.disconnect();
            resolve(saw);
          }, 2300);
        }),
    );
    expect(sawFlap).toBe(false);
  });
});

test('countdown keeps exact time even when the page timers are starved', async ({ page }) => {
  await page.getByRole('radio', { name: 'Timer' }).click();
  await page.getByRole('spinbutton', { name: 'Minutes' }).fill('00');
  await page.getByRole('spinbutton', { name: 'Minutes' }).press('Enter');
  await page.getByRole('spinbutton', { name: 'Seconds' }).fill('03');
  await page.getByRole('spinbutton', { name: 'Seconds' }).press('Enter');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  // Block the main thread for 2.2 s: no ticks can run.
  await page.evaluate(() => {
    const end = performance.now() + 2200;
    while (performance.now() < end) {
      /* busy */
    }
  });
  await expect(page.getByRole('timer', { name: 'Time remaining' })).toHaveText(/00:0[01]/, { timeout: 600 });
  await expect(page.getByRole('status').filter({ hasText: 'Time’s up' })).toBeVisible({ timeout: 2500 });
});

test('settings and a running timer survive a reload', async ({ page }) => {
  await page.keyboard.press(',');
  await page.getByRole('tab', { name: 'Appearance' }).click();
  await page.getByRole('radio', { name: /Forest/ }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('3');
  await page.getByRole('button', { name: '10m', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'forest');
  await expect(page.getByRole('radio', { name: 'Timer' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(page.getByRole('timer', { name: 'Time remaining' })).toHaveText(/09:5\d/);
});

test('keyboard: stopwatch laps, shortcut sheet, Escape closes layers', async ({ page }) => {
  await page.keyboard.press('2');
  await page.keyboard.press(' ');
  await page.waitForTimeout(300);
  await page.keyboard.press('l');
  await page.keyboard.press('l');
  await expect(page.getByRole('table', { name: 'Laps' }).getByRole('row')).toHaveCount(3);
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the clock is never clipped at small and large window sizes', async ({ page }) => {
  for (const size of [
    { width: 480, height: 340 },
    { width: 800, height: 500 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    const box = await page.locator('[aria-label="Current time"]').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(size.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);
  }
});
