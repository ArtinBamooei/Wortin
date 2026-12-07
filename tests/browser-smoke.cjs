"use strict";

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = (process.env.WORTIN_TEST_URL || "http://127.0.0.1:4173/").replace(/\/?$/, "/");
const fa = value => String(value).replace(/[0-9]/g, digit => "۰۱۲۳۴۵۶۷۸۹"[digit]);
const latin = value => String(value).replace(/[۰-۹]/g, digit => "۰۱۲۳۴۵۶۷۸۹".indexOf(digit)).replace(/[٠-٩]/g, digit => "٠١٢٣٤٥٦٧٨٩".indexOf(digit));

const EXPECTED_MENU = [
  "داشبورد", "یادگیری", "فلش کارت‌ها", "آزمون واژگان", "یادگیری روزانه",
  "نوشتن (Schreiben)", "آزمون", "آزمون سطح‌بندی", "آزمون‌های من",
  "واژگان من", "ذخیره‌شده‌ها", "نیازمند مرور", "پیشرفت من",
  "آمار هفتگی", "دستاوردها", "تنظیمات"
];

async function assertSharedSidebar(page, activeLabel) {
  const sidebar = page.locator(".wortin-sidebar");
  assert.equal(await sidebar.count(), 1, "Every page must render exactly one shared sidebar.");

  const labels = await page.locator(".wortin-nav-item, .wortin-sub-link").evaluateAll(nodes =>
    nodes.map(node => node.innerText.trim().replace(/\s+/g, " "))
  );
  assert.deepEqual(labels, EXPECTED_MENU, "Every page must use exactly the dashboard menu structure and order.");

  const current = sidebar.locator('[aria-current="page"]');
  assert.equal(await current.count(), 1, "Exactly one sidebar link must identify the current page.");
  assert.equal((await current.innerText()).trim(), activeLabel, "The active sidebar item must match the current page.");
  assert.equal(await current.evaluate(node => node.classList.contains("is-current")), true,
    "The current page must use the shared active state.");

  const learningToggle = sidebar.locator('[aria-controls="wortin-learning"]');
  const learningSubmenu = sidebar.locator("#wortin-learning");
  assert.equal(await learningToggle.getAttribute("aria-expanded"), "true");
  assert.equal(await learningSubmenu.isVisible(), true);
  await learningToggle.click();
  assert.equal(await learningToggle.getAttribute("aria-expanded"), "false");
  assert.equal(await learningSubmenu.isVisible(), false, "Learning submenu must close when toggled.");
  await learningToggle.click();
  assert.equal(await learningToggle.getAttribute("aria-expanded"), "true");
  assert.equal(await learningSubmenu.isVisible(), true, "Learning submenu must reopen when toggled.");

  const width = page.viewportSize()?.width || 1440;
  if (width > 860) {
    const boxes = await page.evaluate(() => ({
      sidebar: document.querySelector(".wortin-sidebar").getBoundingClientRect().toJSON(),
      main: document.querySelector(".wortin-layout > .main").getBoundingClientRect().toJSON()
    }));
    assert.ok(boxes.sidebar.left > boxes.main.right,
      "The shared sidebar must remain on the right side of the main content in RTL desktop layout.");
  } else {
    const position = await sidebar.evaluate(node => getComputedStyle(node).position);
    assert.equal(position, "relative", "Mobile navigation must follow the dashboard's full vertical sidebar layout.");
  }
}

async function assertNoHorizontalOverflow(page, width, path) {
  await page.setViewportSize({ width, height: 844 });
  await page.waitForTimeout(80);
  const metrics = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  assert.ok(metrics.document <= metrics.viewport + 1,
    path + " overflows horizontally at " + width + "px: " + JSON.stringify(metrics));
}

async function testQuiz(browser, failures) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.on("pageerror", error => failures.push("Quiz page error: " + error.message));
  await page.goto(BASE_URL + "quiz.html", { waitUntil: "domcontentloaded" });
  assert.match(await page.title(), /آزمون واژگان/);
  await assertSharedSidebar(page, "آزمون واژگان");
  assert.equal(await page.locator("#opts .opt").count(), 4, "Each question must have four choices.");

  for (let question = 0; question < 10; question++) {
    const options = page.locator("#opts .opt");
    assert.equal(await options.count(), 4);
    await options.nth(question % 4).click();
    assert.equal(await page.locator("#opts .opt.sel").count(), 1, "Exactly one answer should be selected.");
    await page.locator("#btn:not(:disabled)").waitFor();
    await page.locator("#btn").click();
    await page.locator("#opts.lock").waitFor();
    assert.equal(await page.locator("#opts .opt.ok, #opts .opt.bad").count(), 1,
      "The checked answer must show a single selected result.");
    if (question < 9) {
      await page.locator("#btn").click();
      await page.waitForFunction(expected => document.querySelector("#count")?.textContent.includes(expected),
        fa(question + 2));
      assert.equal(await page.locator("#opts .opt").count(), 4);
    }
  }

  await page.locator("#result").waitFor({ state: "visible" });
  assert.notEqual(await page.locator("#correct-count").innerText(), "");
  assert.notEqual(await page.locator("#wrong-count").innerText(), "");
  const finalScore = Number(latin(await page.locator("#rbig").innerText()));
  assert.ok(finalScore >= 0 && finalScore <= 100, "Final score must be within 0–100.");

  await page.locator("#again").click();
  await page.locator("#quiz").waitFor({ state: "visible" });
  assert.equal(await page.locator("#opts .opt").count(), 4, "Restart must create a new question set.");
  await page.keyboard.press("1");
  assert.equal(await page.locator("#opts .opt.sel").count(), 1, "Number keys must select an option.");
  await page.keyboard.press("Enter");
  await page.locator("#opts.lock").waitFor();
  await page.locator('[data-t="light"]').click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.close();
}

async function testFlashcards(browser, failures) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.on("pageerror", error => failures.push("Flashcards page error: " + error.message));
  await page.goto(BASE_URL + "flashcards.html", { waitUntil: "domcontentloaded" });
  assert.match(await page.title(), /فلش کارت/);
  await assertSharedSidebar(page, "فلش کارت‌ها");
  await page.locator("#fc").waitFor();
  await page.locator("#show").click();
  assert.equal(await page.locator("#reveal").evaluate(node => node.classList.contains("show")), true);
  await page.locator("#next").click();
  assert.match(await page.locator("#word").innerText(), /Haus/);
  assert.equal(await page.locator("#reveal").evaluate(node => node.classList.contains("show")), false);
  await page.locator("#bm").click();
  assert.equal(await page.locator("#bm").getAttribute("aria-pressed"), "true");
  await page.locator('[data-theme-choice="light"]').click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.close();
}

async function testWriting(browser, failures) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.on("pageerror", error => failures.push("Schreiben page error: " + error.message));
  await page.goto(BASE_URL + "writing.html", { waitUntil: "domcontentloaded" });
  assert.match(await page.title(), /نوشتن متن/);
  await assertSharedSidebar(page, "نوشتن (Schreiben)");
  const levels = page.locator(".levels .lv");
  assert.equal(await levels.count(), 3, "Schreiben must show exactly the three supplied levels.");
  assert.deepEqual(await levels.locator(".hd b").allTextContents(), ["A1", "A2", "B1"]);
  assert.deepEqual(await levels.evaluateAll(cards => cards.map(card => card.getAttribute("href"))),
    ["#/writing/a1", "#/writing/a2", "#/writing/b1"], "Level routes must remain identical to the supplied source.");
  await page.locator('[data-t="light"]').click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  for (const width of [320, 360, 390, 430, 720, 768, 900, 1024, 1440]) {
    await assertNoHorizontalOverflow(page, width, "Schreiben");
    if (width <= 860) await assertSharedSidebar(page, "نوشتن (Schreiben)");
  }
  await page.close();
}

async function run() {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const failures = [];
  try {
    const dashboard = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    dashboard.on("pageerror", error => failures.push("Dashboard page error: " + error.message));
    await dashboard.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await assertSharedSidebar(dashboard, "داشبورد");
    for (const width of [320, 360, 390, 430, 768, 900, 1024, 1440]) {
      await assertNoHorizontalOverflow(dashboard, width, "Dashboard");
      if (width <= 860) await assertSharedSidebar(dashboard, "داشبورد");
    }
    await dashboard.close();

    await testQuiz(browser, failures);
    await testFlashcards(browser, failures);
    await testWriting(browser, failures);

    const mobileQuiz = await browser.newPage({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true });
    mobileQuiz.on("pageerror", error => failures.push("Mobile quiz page error: " + error.message));
    await mobileQuiz.goto(BASE_URL + "quiz.html", { waitUntil: "domcontentloaded" });
    await assertSharedSidebar(mobileQuiz, "آزمون واژگان");
    for (const width of [320, 360, 390, 430, 768, 900, 1024]) {
      await assertNoHorizontalOverflow(mobileQuiz, width, "Quiz");
    }
    await mobileQuiz.close();

    assert.deepEqual(failures, [], "Pages must not emit uncaught browser errors.");
    console.log("Wortin browser smoke tests passed: one shared right-side dashboard menu on every page, active-route state, accessible submenu toggles, dashboard-style mobile navigation, responsive widths, plus quiz, flashcard and Schreiben interactions.");
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
