"use strict";

const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const BASE_URL = process.env.WORTIN_TEST_URL || "https://artinbamooei.github.io/Wortin/";
const MANIFEST_CHECK_KEY = "wortin.vocabulary.manifest-check.v1";

function normalizeNumber(value) {
  return String(value || "")
    .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٬,\s]/g, "");
}

async function getProductionConfig() {
  const appUrl = new URL("app.js?live-sync-check=" + Date.now(), BASE_URL);
  const appResponse = await fetch(appUrl, { cache: "no-store" });
  assert.equal(appResponse.status, 200, "The deployed app.js must be reachable.");
  const source = await appResponse.text();
  const url = source.match(/const SUPABASE_URL="([^"]+)"/)?.[1];
  const key = source.match(/const SUPABASE_KEY="([^"]+)"/)?.[1];
  assert.ok(url && key, "The deployed app must expose its Supabase endpoint and publishable key.");
  return { url, key };
}

async function getLiveManifest({ url, key }) {
  const endpoint = url + "/rest/v1/vocabulary_manifest?select=version,row_count,updated_at&singleton=eq.true";
  const response = await fetch(endpoint, {
    headers: { apikey: key, Authorization: "Bearer " + key, Accept: "application/json" },
    cache: "no-store"
  });
  assert.equal(response.status, 200, "The live anonymous manifest request must succeed.");
  const rows = await response.json();
  assert.ok(Array.isArray(rows) && rows.length === 1, "The live manifest must return exactly one singleton row.");
  const manifest = rows[0];
  assert.ok(Number.isSafeInteger(Number(manifest.version)) && Number(manifest.version) > 1,
    "The live manifest must be newer than the seeded version 1.");
  assert.ok(Number.isSafeInteger(Number(manifest.row_count)) && Number(manifest.row_count) > 0,
    "The live manifest must declare a positive vocabulary row count.");
  assert.ok(manifest.updated_at, "The live manifest must include updated_at.");
  return {
    version: Number(manifest.version),
    rowCount: Number(manifest.row_count),
    updatedAt: String(manifest.updated_at)
  };
}

async function seedOldIndexedDbSnapshot(page, manifest) {
  const oldVersion = manifest.version - 1;
  await page.evaluate(async ({ record, check }) => {
    localStorage.setItem("wortin.vocabulary.manifest-check.v1", JSON.stringify(check));
    const request = indexedDB.open("wortin-cache", 1);
    const db = await new Promise((resolve, reject) => {
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("cache")) request.result.createObjectStore("cache");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open the vocabulary cache."));
      request.onblocked = () => reject(new Error("The vocabulary cache database is blocked."));
    });
    try {
      await new Promise((resolve, reject) => {
        const transaction = db.transaction("cache", "readwrite");
        transaction.objectStore("cache").put(record, "vocabulary");
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error || new Error("Could not seed the old cache."));
        transaction.onabort = () => reject(transaction.error || new Error("The old-cache seed was aborted."));
      });
    } finally {
      db.close();
    }
  }, {
    record: {
      schemaVersion: 5,
      manifestVersion: oldVersion,
      rowCount: manifest.rowCount,
      updatedAt: manifest.updatedAt,
      items: [{
        id: -1,
        source_number: -1,
        record_code: "live-e2e-cache-sentinel",
        progress_key: "live-e2e-cache-sentinel",
        record_section: "test",
        word: "wortin-cache-sentinel",
        word_type: "Nomen",
        meaning_fa: "واژهٔ آزمایشیِ کش قبلی",
        example_de: "This sentinel must be replaced by the live database.",
        examples_de: [],
        extra_examples_de: [],
        case_info: null,
        preposition: null,
        pdf_page: null,
        thematic_group: null,
        equivalent: null
      }]
    },
    check: {
      version: oldVersion,
      rowCount: manifest.rowCount,
      checkedAt: Date.now() - 6 * 60 * 1000
    }
  });
}

async function readFinalSnapshot(page) {
  return page.evaluate(async () => {
    const request = indexedDB.open("wortin-cache", 1);
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not reopen the vocabulary cache."));
    });
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction("cache", "readonly");
        const get = transaction.objectStore("cache").get("vocabulary");
        get.onsuccess = () => resolve(get.result || null);
        get.onerror = () => reject(get.error || new Error("Could not read the final vocabulary snapshot."));
      });
    } finally {
      db.close();
    }
  });
}

async function run() {
  assert.ok(BASE_URL.startsWith("https://"), "The live integration test must target HTTPS production.");
  const config = await getProductionConfig();
  const liveManifest = await getLiveManifest(config);
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  const pageErrors = [];
  const manifestResponses = [];
  const vocabularyPageLengths = [];
  let firstVocabularyHeld = false;

  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.pathname === "/rest/v1/vocabulary_manifest") {
      manifestResponses.push((async () => {
        assert.equal(response.status(), 200, "The application's live manifest request must return HTTP 200.");
        return response.json();
      })());
    } else if (url.pathname === "/rest/v1/vocabulary") {
      vocabularyPageLengths.push((async () => {
        assert.equal(response.status(), 200, "Every live vocabulary page must return HTTP 200.");
        const rows = await response.json();
        assert.ok(Array.isArray(rows), "Every live vocabulary page must be a JSON array.");
        return rows.length;
      })());
    }
  });

  try {
    await page.route(url => new URL(url).pathname.endsWith("/app.js"), async route => {
      const response = await route.fetch();
      assert.equal(response.status(), 200, "The browser must receive the production app.js.");
      const body = await response.text();
      assert.ok(body.includes("async function fetchVocabularyManifest()"),
        "The deployed bundle must contain the version-aware vocabulary synchronizer.");
      await seedOldIndexedDbSnapshot(page, liveManifest);
      await route.fulfill({ response, body });
    });

    await page.route(url => new URL(url).pathname === "/rest/v1/vocabulary", async route => {
      if (!firstVocabularyHeld) {
        firstVocabularyHeld = true;
        await new Promise(resolve => setTimeout(resolve, 1200));
      }
      await route.continue();
    });

    const firstPageRequest = page.waitForRequest(
      request => new URL(request.url()).pathname === "/rest/v1/vocabulary",
      { timeout: 30000 }
    );
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
    await firstPageRequest;

    assert.equal(normalizeNumber(await page.locator("#statTotal").innerText()), "1",
      "The old cached vocabulary must remain rendered while the live update is downloading.");
    assert.equal(await page.locator("#vocabularyLoader").evaluate(element => element.hidden), true,
      "A cached update must not display the full-screen first-install loader.");
    assert.ok(await page.locator("#dbStatus").evaluate(element => element.classList.contains("loading")),
      "The compact database status must indicate a live update while the old cache remains usable.");

    await page.waitForFunction(expected => {
      const status = document.getElementById("dbStatus");
      const total = document.getElementById("statTotal");
      const normalize = value => String(value || "")
        .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
        .replace(/[٬,\s]/g, "");
      return status?.classList.contains("ok") &&
        normalize(status.textContent).includes(String(expected.version)) &&
        normalize(total?.textContent) === String(expected.rowCount);
    }, liveManifest, { timeout: 120000 });

    const finalSnapshot = await readFinalSnapshot(page);
    assert.ok(finalSnapshot, "A complete replacement snapshot must be persisted in IndexedDB.");
    assert.equal(finalSnapshot.schemaVersion, 5, "The saved snapshot must use the current cache schema.");
    assert.equal(Number(finalSnapshot.manifestVersion), liveManifest.version,
      "The persisted snapshot must carry the live manifest version.");
    assert.equal(Number(finalSnapshot.rowCount), liveManifest.rowCount,
      "The persisted snapshot row count must match the live manifest.");
    assert.equal(finalSnapshot.items.length, liveManifest.rowCount,
      "The persisted snapshot must contain every live vocabulary row.");

    const storedCheck = await page.evaluate(key => JSON.parse(localStorage.getItem(key) || "null"), MANIFEST_CHECK_KEY);
    assert.equal(Number(storedCheck?.version), liveManifest.version,
      "The successful live manifest check must be saved locally.");
    assert.equal(Number(storedCheck?.rowCount), liveManifest.rowCount,
      "The saved local manifest check must match the live row count.");

    const seenManifests = await Promise.all(manifestResponses);
    assert.ok(seenManifests.length >= 2,
      "The browser must check the live manifest before and after downloading the snapshot.");
    assert.equal(Number(seenManifests[0]?.[0]?.version), liveManifest.version,
      "The browser must discover the current live database version.");
    assert.equal(Number(seenManifests[seenManifests.length - 1]?.[0]?.version), liveManifest.version,
      "The final consistency check must still match the live database version.");

    const pageLengths = await Promise.all(vocabularyPageLengths);
    assert.equal(pageLengths.reduce((sum, length) => sum + length, 0), liveManifest.rowCount,
      "The actual Supabase vocabulary responses must add up to the manifest row count.");
    assert.ok(pageLengths.length >= 2,
      "The live vocabulary must be downloaded through multiple paginated requests.");

    assert.deepEqual(pageErrors, [], "The production browser session must not emit uncaught JavaScript errors.");

    console.log("LIVE SUPABASE VERSION-SYNC E2E PASSED");
    console.log(JSON.stringify({
      productionUrl: BASE_URL,
      previousCachedVersion: liveManifest.version - 1,
      liveManifestVersion: liveManifest.version,
      manifestChecks: seenManifests.length,
      downloadedPages: pageLengths.length,
      downloadedRows: pageLengths.reduce((sum, length) => sum + length, 0),
      oldCacheVisibleDuringDownload: true,
      fullScreenLoaderDuringBackgroundUpdate: false,
      finalIndexedDbSnapshotVersion: finalSnapshot.manifestVersion,
      finalIndexedDbSnapshotRows: finalSnapshot.items.length
    }, null, 2));
  } finally {
    await context.close();
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
