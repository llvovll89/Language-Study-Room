import { expect, test, type Page } from "@playwright/test";
import { fakeSpeech, hydrated, openSettings, press } from "./helpers";

/* v2.5 랜덤 시험: /exam에서 난이도와 문항 수를 골라 여러 주제에서 출제 */
test.describe("랜덤 시험 (JS 없음)", () => {
  test.skip(({ javaScriptEnabled }) => javaScriptEnabled !== false, "JS 끔 전용");

  test("JS 없이도 시험 페이지 안내와 단계 링크, 홈의 시험 입구가 HTML에 있다", async ({ page }) => {
    await page.goto("/exam");
    await expect(page.locator("h1")).toHaveText("랜덤 시험");
    await expect(page.locator(".exam-nojs")).toContainText("시험은 JavaScript가 켜져 있어야 볼 수 있어요");
    for(const slug of ["basic", "intermediate", "advanced"]) await expect(page.locator(`.exam-nojs a[href="/${slug}"]`)).toHaveCount(1);
    await page.goto("/");
    await expect(page.locator('a.exam-card[href="/exam"]')).toHaveCount(1);
  });
});

test.describe("랜덤 시험", () => {
  test.skip(({ javaScriptEnabled }) => javaScriptEnabled === false, "JS 켬 전용");
  test.beforeEach(async ({ page }) => { await fakeSpeech(page); });

  const start = (page: Page) => page.locator(".exam-start");

  test("기본+중급 10문항으로 시작하면 시험이 열린다", async ({ page }) => {
    await page.goto("/exam"); await hydrated(page);
    await expect(page.locator(".exam-nojs")).toHaveCount(0);
    await expect(page.locator("#exam-basic")).toHaveAttribute("aria-checked", "true");
    await press(page, page.locator("#exam-intermediate"));
    await expect(page.getByRole("radio", { name: "10문항" })).toHaveAttribute("aria-checked", "true");
    await press(page, start(page));
    await expect(page.locator("dialog.quiz-dialog .quiz-progress")).toHaveText("1 / 10");
  });

  test("공부할 언어를 모두 끄거나 난이도를 모두 끄면 시작할 수 없다", async ({ page }) => {
    await page.goto("/exam"); await hydrated(page);
    await expect(start(page)).toBeEnabled();
    await openSettings(page);
    for(const l of ["ja", "zh", "en"]) await press(page, page.locator(`#show-${l}`));
    await page.keyboard.press("Escape");
    await expect(start(page)).toBeDisabled();
    await openSettings(page);
    await press(page, page.locator("#show-en"));
    await page.keyboard.press("Escape");
    await expect(start(page)).toBeEnabled();
    await press(page, page.locator("#exam-basic"));
    await expect(start(page)).toBeDisabled();
  });

  test("단계 데이터를 못 불러오면 출제하지 않고 안내한다", async ({ page }) => {
    await page.goto("/exam"); await hydrated(page);
    await page.route("**/basic.data*", r => r.abort());
    await press(page, start(page));
    await expect(page.locator(".exam-error")).toHaveText("시험 문제를 불러오지 못했어요");
    await expect(page.locator("dialog.quiz-dialog")).toHaveCount(0);
  });
});
