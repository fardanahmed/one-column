import { expect, test } from '@playwright/test';

// The browser's own letter size, twice as big, as people set it on a phone.
test.use({ launchOptions: { args: ['--blink-settings=defaultFontSize=32'] } });

test('letters twice as big fit a phone', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expect(page.locator('.page')).not.toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('32px');
    for (const summary of await page.locator('summary').all()) await summary.click();
    for (const step of ['mine', 'bad']) {
      if (step === 'bad') await page.click('#bad');
      await expect(page.locator('#verdict')).toContainText(step === 'bad' ? 'A bad one' : 'Reads straight down');
      // Nothing wider than the screen, and no field or button that cuts its own words.
      const cut = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('h1, h2, button, .button, dt, dd, li, p')]
        .filter((node) => !node.closest('.page, #print') && node.scrollWidth > node.clientWidth + 1 && node.clientWidth)
        .map((node) => `${node.tagName} ${node.textContent.trim().slice(0, 30)}`));
      expect(cut, `${step} at ${width}`).toEqual([]);
    }
  }
});
