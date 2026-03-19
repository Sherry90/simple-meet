import { test, expect } from '@playwright/test';

test.describe('화상회의 E2E', () => {
  test('홈에서 새 회의 생성 후 방 페이지 이동', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Simple Meet' })).toBeVisible();
    await page.getByRole('button', { name: '새 회의 시작' }).click();
    await expect(page).toHaveURL(/\/room\/[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}/);
  });

  test('방 코드 입력으로 방 참가', async ({ page }) => {
    await page.goto('/');
    await page.getByPlaceholder('방 코드 입력').fill('ABC-D23');
    await page.getByRole('button', { name: '방 참가' }).click();
    await expect(page).toHaveURL('/room/ABC-D23');
  });

  test('잘못된 방 코드 입력 시 에러 표시', async ({ page }) => {
    await page.goto('/');
    await page.getByPlaceholder('방 코드 입력').fill('invalid');
    await page.getByRole('button', { name: '방 참가' }).click();
    await expect(page.getByText('방 코드 형식')).toBeVisible();
  });

  test('두 참가자가 같은 방에서 화상회의 연결', async ({ browser }) => {
    const ctx1 = await browser.newContext({
      permissions: ['camera', 'microphone'],
      ignoreHTTPSErrors: true,
    });
    const ctx2 = await browser.newContext({
      permissions: ['camera', 'microphone'],
      ignoreHTTPSErrors: true,
    });

    const page1 = await ctx1.newPage();
    const page2 = await ctx2.newPage();

    // Page 1: create room
    await page1.goto('/');
    await page1.getByRole('button', { name: '새 회의 시작' }).click();
    const roomUrl = page1.url();
    const roomId = roomUrl.split('/room/')[1];

    // Page 1: join
    await page1.getByPlaceholder('닉네임 입력').fill('Alice');
    await page1.getByRole('button', { name: '입장' }).click();

    // Page 2: join same room
    await page2.goto(`/room/${roomId}`);
    await page2.getByPlaceholder('닉네임 입력').fill('Bob');
    await page2.getByRole('button', { name: '입장' }).click();

    // Both should see remote video tiles
    await expect(page1.locator('[data-testid="remote-video"]')).toBeVisible({ timeout: 15000 });
    await expect(page2.locator('[data-testid="remote-video"]')).toBeVisible({ timeout: 15000 });

    await ctx1.close();
    await ctx2.close();
  });

  test('참가자 퇴장 시 상대방 비디오 타일 제거', async ({ browser }) => {
    const ctx1 = await browser.newContext({
      permissions: ['camera', 'microphone'],
      ignoreHTTPSErrors: true,
    });
    const ctx2 = await browser.newContext({
      permissions: ['camera', 'microphone'],
      ignoreHTTPSErrors: true,
    });

    const page1 = await ctx1.newPage();
    const page2 = await ctx2.newPage();

    await page1.goto('/');
    await page1.getByRole('button', { name: '새 회의 시작' }).click();
    const roomId = page1.url().split('/room/')[1];

    await page1.getByPlaceholder('닉네임 입력').fill('Alice');
    await page1.getByRole('button', { name: '입장' }).click();

    await page2.goto(`/room/${roomId}`);
    await page2.getByPlaceholder('닉네임 입력').fill('Bob');
    await page2.getByRole('button', { name: '입장' }).click();

    await expect(page1.locator('[data-testid="remote-video"]')).toBeVisible({ timeout: 15000 });

    // Bob leaves
    await page2.getByLabel('회의 나가기').click();

    // Alice should no longer see remote video
    await expect(page1.locator('[data-testid="remote-video"]')).not.toBeVisible({ timeout: 10000 });

    await ctx1.close();
    await ctx2.close();
  });

  test('채팅 메시지 실시간 전달', async ({ browser }) => {
    const ctx1 = await browser.newContext({
      permissions: ['camera', 'microphone'],
      ignoreHTTPSErrors: true,
    });
    const ctx2 = await browser.newContext({
      permissions: ['camera', 'microphone'],
      ignoreHTTPSErrors: true,
    });

    const page1 = await ctx1.newPage();
    const page2 = await ctx2.newPage();

    await page1.goto('/');
    await page1.getByRole('button', { name: '새 회의 시작' }).click();
    const roomId = page1.url().split('/room/')[1];

    await page1.getByPlaceholder('닉네임 입력').fill('Alice');
    await page1.getByRole('button', { name: '입장' }).click();

    await page2.goto(`/room/${roomId}`);
    await page2.getByPlaceholder('닉네임 입력').fill('Bob');
    await page2.getByRole('button', { name: '입장' }).click();

    // Wait for connection
    await expect(page1.locator('[data-testid="remote-video"]')).toBeVisible({ timeout: 15000 });

    // Open chat on both
    await page1.getByLabel('채팅 열기').click();
    await page2.getByLabel('채팅 열기').click();

    // Alice sends message
    await page1.getByLabel('메시지 입력').fill('안녕하세요!');
    await page1.getByLabel('전송').click();

    // Bob should see the message
    await expect(page2.getByText('안녕하세요!')).toBeVisible({ timeout: 5000 });

    await ctx1.close();
    await ctx2.close();
  });

  test('음소거 버튼이 오디오 트랙 비활성화', async ({ browser }) => {
    const ctx = await browser.newContext({
      permissions: ['camera', 'microphone'],
      ignoreHTTPSErrors: true,
    });
    const page = await ctx.newPage();

    await page.goto('/');
    await page.getByRole('button', { name: '새 회의 시작' }).click();
    await page.getByPlaceholder('닉네임 입력').fill('Alice');
    await page.getByRole('button', { name: '입장' }).click();

    // Wait for connected state
    await page.waitForTimeout(2000);

    // Toggle mute
    await page.getByLabel('음소거').click();
    await expect(page.getByLabel('음소거 해제')).toBeVisible();

    // Unmute
    await page.getByLabel('음소거 해제').click();
    await expect(page.getByLabel('음소거')).toBeVisible();

    await ctx.close();
  });
});
