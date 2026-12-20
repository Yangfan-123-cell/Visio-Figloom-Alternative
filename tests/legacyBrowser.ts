import type { Page } from '@playwright/test'

// 模拟没有系统文件选择器的浏览器，验证上传与下载的兼容路径。
export async function withoutPickers(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showOpenFilePicker', { value: undefined })
    Object.defineProperty(window, 'showSaveFilePicker', { value: undefined })
  })
}
