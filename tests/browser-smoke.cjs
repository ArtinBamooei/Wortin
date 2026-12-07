"use strict";

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = (process.env.WORTIN_TEST_URL || "http://127.0.0.1:4173/").replace(/\/?$/, "/");
const fa = value => String(value).replace(/[0-9]/g, digit => "۰۱۲۳۴۵۶۷۸۹"[digit]);
const latin = value => String(value).replace(/[۰-۹]/g, digit => "۰۱۲۳۴۵۶۷۸۹".indexOf(digit)).replace(/[٠-٩]/g, digit => "٠١٢٣٤٥٦٧٨٩".indexOf(digit));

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
  const levels = page.locator(".levels .lv");
  assert.equal(await levels.count(), 3, "Schreiben must show exactly the three supplied levels.");
  assert.deepEqual(await levels.locator(".hd b").allTextContents(), ["A1", "A2", "B1"]);
  assert.deepEqual(await levels.evaluateAll(cards => cards.map(card => card.getAttribute("href"))),
    ["#/writing/a1", "#/writing/a2", "#/writing/b1"], "Level routes must remain identical to the supplied source.");
  assert.equal((await page.locator("#subs .ni.on").innerText()).trim(), "نوشتن (Schreiben)");
  await page.locator("#grp").click();
  assert.equal(await page.locator("#grp").getAttribute("aria-expanded"), "false");
  await page.locator("#grp").click();
  assert.equal(await page.locator("#grp").getAttribute("aria-expanded"), "true");
  await page.locator('[data-t="light"]').click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  for (const width of [320, 360, 390, 430, 720, 768, 900, 1024, 1440]) {
    await assertNoHorizontalOverflow(page, width, "Schreiben");
    if (width <= 900) {
      assert.equal(await page.locator(".mobile-write").evaluate(node => getComputedStyle(node).display !== "none"), true,
        "A direct Schreiben entry must remain available in the mobile navigation.");
    }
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
    await dashboard.locator('a[href="./flashcards.html"]').first().waitFor();
    await dashboard.locator('a[href="./quiz.html"]').first().waitFor();
    await dashboard.locator('a[href="./writing.html"]').first().waitFor();
    for (const width of [320, 360, 390, 430, 768, 900, 1024, 1440]) {
      await assertNoHorizontalOverflow(dashboard, width, "Dashboard");
    }
    await dashboard.close();

    await testQuiz(browser, failures);
    await testFlashcards(browser, failures);
    await testWriting(browser, failures);

    const mobileQuiz = await browser.newPage({ viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true });
    mobileQuiz.on("pageerror", error => failures.push("Mobile quiz page error: " + error.message));
    await mobileQuiz.goto(BASE_URL + "quiz.html", { waitUntil: "domcontentloaded" });
    for (const width of [320, 360, 390, 430, 768, 900, 1024]) {
      await assertNoHorizontalOverflow(mobileQuiz, width, "Quiz");
    }
    await mobileQuiz.close();

    assert.deepEqual(failures, [], "Pages must not emit uncaught browser errors.");
    console.log("Wortin browser smoke tests passed: dashboard links, quiz answers/results/restart/keyboard/theme, flashcard reveal/bookmark/theme, writing A1/A2/B1 cards, menu/theme toggle, and responsive widths.");
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
