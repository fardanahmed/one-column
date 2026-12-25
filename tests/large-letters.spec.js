import { expect, test } from '@playwright/test';

// The browser's own letter size, twice as big, as people set it on a phone.
test.use({ launchOptions: { args: ['--blink-settings=defaultFontSize=32'] } });

test('letters twice as big fit a phone', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const address of ['/', '/#write']) {
      await page.goto('/?new');
      await page.goto(address);
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('32px');
      await (address === '/' ? expect(page.locator('.glass')).toBeVisible() : expect(page.locator('#verdict')).toContainText('Reads straight down'));
      if (address !== '/') await page.click('summary');
      // Nothing wider than the screen, and no field or button that cuts its own words.
      const cut = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('h1, h2, button, .button, dt, dd, li, p')]
        .filter((node) => !node.closest('.paper, #print') && node.scrollWidth > node.clientWidth + 1 && node.clientWidth > 1)
        .map((node) => `${node.tagName} ${node.textContent.trim().slice(0, 30)}`));
      expect(cut, `${address} at ${width}`).toEqual([]);
    }
  }
});
