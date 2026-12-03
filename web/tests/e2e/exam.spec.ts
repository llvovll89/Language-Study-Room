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

  /* 모든 문제에서 첫 보기를 고르고 결과까지 간다 */
  const finishExam = async (page: Page) => {
    const dialog = page.locator("dialog.quiz-dialog");
    const total = Number((await dialog.locator(".quiz-progress").innerText()).split("/")[1]);
    for(let n = 0; n < total; n++){
      await expect(dialog.locator(".quiz-progress")).toHaveText(`${n + 1} / ${total}`);
      await press(page, dialog.locator(".quiz-choices button").first());
      await press(page, dialog.locator(".quiz-next"));
    }
    const score = Number((await dialog.locator(".quiz-result p").first().innerText()).split("/")[0].trim());
    return { dialog, total, score };
  };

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

  test("시험 문제에는 단계와 주제가 보이고, 결과에 틀린 문제와 그 주제 링크가 나온다", async ({ page }) => {
    await page.goto("/exam"); await hydrated(page);
    await press(page, start(page));
    const dialog = page.locator("dialog.quiz-dialog");
    await expect(dialog.locator(".quiz-type")).toContainText(" · 기본 › ");
    const { total, score } = await finishExam(page);
    expect(total).toBe(10);
    const wrong = dialog.locator(".exam-wrong li");
    await expect(wrong).toHaveCount(10 - score);
    for(const href of await wrong.locator("a").evaluateAll(as => as.map(a => a.getAttribute("href")))) expect(href).toMatch(/^\/basic\/[a-z0-9-]+$/);
  });

  test("시험에서 틀린 문제는 그 주제의 오답 다시 풀기에 잡힌다", async ({ page }) => {
    await page.goto("/exam"); await hydrated(page);
    await press(page, start(page));
    const { dialog, score } = await finishExam(page);
    // 첫 보기만 고르면 10문제를 모두 맞힐 확률은 (1/4)^10 정도라 사실상 틀린 문제가 있다
    expect(score).toBeLessThan(10);
    const link = dialog.locator(".exam-wrong a").first();
    const href = (await link.getAttribute("href"))!;
    await press(page, link);
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await hydrated(page);
    await expect(page.locator(".quiz-retry")).toBeVisible();
  });

  // 서비스 워커가 저장본으로 응답하면 요청 실패를 흉내 낼 수 없으므로 막는다
  test.describe(() => {
    test.use({ serviceWorkers: "block" });
    test("같은 난이도로 다시 시작하면 받아 둔 데이터를 써서, 다시 받기 실패로 시험 화면이 사라지지 않는다", async ({ page }) => {
      await page.goto("/exam"); await hydrated(page);
      await press(page, start(page));
      const dialog = page.locator("dialog.quiz-dialog");
      await expect(dialog.locator(".quiz-progress")).toHaveText("1 / 10");
      await press(page, dialog.getByRole("button", { name: "닫기" }));
      await expect(dialog).toHaveCount(0);
      // 이후 단계 데이터 요청은 실패한다 (예: 오프라인이고 저장본 없음)
      await page.route("**/basic.data*", r => r.abort());
      await press(page, start(page));
      await expect(dialog.locator(".quiz-progress")).toHaveText("1 / 10");
      await page.waitForTimeout(1000);
      await expect(page.locator(".exam-error")).toHaveCount(0);
      await expect(dialog).toBeVisible();
    });

  });
});
