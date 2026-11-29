import { expect, test } from '@playwright/test'

const APP_ROUTES = [
  '/',
  '/achievements',
  '/ngare',
  '/co-tuong',
  '/saigon-tycoon',
  '/anime-farm',
  '/oop-flashcards',
  '/hom-nay-an-gi',
  '/oracle-tarot',
  '/neon-typing',
  '/mini-piano',
  '/color-game',
] as const

const INTERACTIVE_ABOVE_FOLD_ROUTES = [
  '/ngare',
  '/oop-flashcards',
  '/hom-nay-an-gi',
  '/oracle-tarot',
  '/neon-typing',
  '/mini-piano',
  '/color-game',
] as const

test.describe('Vibe Platform Layout & Easter Eggs E2E', () => {
  test('has zero horizontal overflow on Desktop 1366x720 and fits interactive mini-apps above the fold', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 720 })

    for (const route of APP_ROUTES) {
      await page.goto(route, { waitUntil: 'networkidle' })
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        scrollHeight: document.documentElement.scrollHeight,
      }))
      expect(metrics.scrollWidth, `Horizontal overflow on ${route} (1366x720)`).toBeLessThanOrEqual(
        metrics.clientWidth,
      )

      if ((INTERACTIVE_ABOVE_FOLD_ROUTES as readonly string[]).includes(route)) {
        expect(metrics.scrollHeight, `Vertical overflow > 720 on ${route}`).toBeLessThanOrEqual(720)
      }
    }
  })

  test('has zero horizontal overflow on Mobile 390x844 across all routes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })

    for (const route of APP_ROUTES) {
      await page.goto(route, { waitUntil: 'networkidle' })
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(metrics.scrollWidth, `Horizontal overflow on ${route} (390x844)`).toBeLessThanOrEqual(
        metrics.clientWidth,
      )
    }
  })

  test('triggers Konami Code Retro CRT theme and Command Palette /about-dev secret', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 720 })
    await page.goto('/', { waitUntil: 'networkidle' })

    const konami = [
      'ArrowUp',
      'ArrowUp',
      'ArrowDown',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ArrowLeft',
      'ArrowRight',
      'b',
      'a',
    ]
    for (const key of konami) {
      await page.keyboard.press(key)
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'retro')

    await page.keyboard.press('Control+k')
    await expect(page.locator('#palette-opt-0')).toHaveAttribute('aria-selected', 'true')
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('ArrowDown')
    }
    await expect(page.locator('#palette-opt-8')).toHaveAttribute('aria-selected', 'true')
    const scrollTopAfterDown = await page
      .locator('.palette-list')
      .evaluate((el) => el.scrollTop)
    expect(scrollTopAfterDown).toBeGreaterThan(0)
    await page.keyboard.press('ArrowUp')
    await expect(page.locator('#palette-opt-7')).toHaveAttribute('aria-selected', 'true')

    const searchInput = page.locator('.palette-dialog').getByLabel('Tìm kiếm ứng dụng')
    await searchInput.fill('/about-dev')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Trương Đình Anh' })).toBeVisible()
    await page.keyboard.press('Escape')

    // Click Khám phá danh mục in Sidebar -> spotlights toolbar & moves DOM focus to category pill
    await page.getByRole('button', { name: 'Khám phá danh mục' }).click()
    await expect(page.locator('.controls-toolbar')).toHaveClass(/is-spotlight/)
    await expect(page.locator('.category-pills .cat-pill').first()).toBeFocused()

    // Open Settings -> click Xóa dữ liệu -> displays centered confirmation alertdialog
    await page.getByRole('button', { name: 'Mở cài đặt hệ thống' }).click()
    await page.getByRole('button', { name: /Xóa dữ liệu/ }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await page.getByRole('button', { name: 'Hủy bỏ' }).click()
    await expect(page.getByRole('alertdialog')).toBeHidden()
    await page.keyboard.press('Escape')

    // OOP Flashcards -> click Reset -> centered alertdialog appears
    await page.goto('/oop-flashcards', { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: /Reset/ }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await page.getByRole('button', { name: 'Hủy bỏ' }).click()
    await expect(page.getByRole('alertdialog')).toBeHidden()

    // Anime Farm -> toast sits above modal-backdrop & profile reset shows centered alertdialog
    await page.goto('/anime-farm', { waitUntil: 'networkidle' })
    const farmFrame = page.frameLocator('iframe')
    await farmFrame.locator('#hud-profile-card').click()
    await farmFrame.locator('#btn-reset-farm').click()
    await expect(farmFrame.locator('#confirm-reset-modal[role="alertdialog"]')).toBeVisible()
    await farmFrame.locator('#btn-cancel-reset-farm').click()
    await expect(farmFrame.locator('#confirm-reset-modal')).toBeHidden()

    // Co Tuong: switching to Hard + Black (bot moves immediately in Web Worker) and clicking Về Launcher stays responsive
    await page.goto('/co-tuong', { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Khó' }).click()
    await page.getByRole('button', { name: 'Đen (Đi sau)' }).click()
    await page.getByRole('link', { name: /Về Launcher/ }).click()
    await expect(page).toHaveURL(/\/$/)
  })
})
