"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "_site");
const pages = ["index.html", "flashcards.html", "quiz.html", "writing.html"];
const sidebarPath = path.join(root, "components", "wortin-sidebar.html");
const publicAssets = [
  "assets/wortin-sidebar.css",
  "assets/wortin-sidebar.js"
];

if (!fs.existsSync(sidebarPath)) {
  throw new Error("Missing shared sidebar template: components/wortin-sidebar.html");
}
const sidebarTemplate = fs.readFileSync(sidebarPath, "utf8");

function renderSidebar(page) {
  const current = page.replace(/\.html$/, "");
  const values = {
    DASHBOARD_CLASS: current === "index" ? "is-current" : "",
    DASHBOARD_CURRENT: current === "index" ? 'aria-current="page"' : "",
    LEARNING_CONTEXT: ["flashcards", "quiz", "writing"].includes(current) ? "is-context" : "",
    FLASHCARDS_CLASS: current === "flashcards" ? "is-current" : "",
    FLASHCARDS_CURRENT: current === "flashcards" ? 'aria-current="page"' : "",
    QUIZ_CLASS: current === "quiz" ? "is-current" : "",
    QUIZ_CURRENT: current === "quiz" ? 'aria-current="page"' : "",
    WRITING_CLASS: current === "writing" ? "is-current" : "",
    WRITING_CURRENT: current === "writing" ? 'aria-current="page"' : ""
  };

  const rendered = sidebarTemplate.replace(/\{\{([A-Z_]+)\}\}/g, (token, key) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) {
      throw new Error("Unknown sidebar template token: " + token);
    }
    return values[key];
  });
  if (/\{\{[A-Z_]+\}\}/.test(rendered)) {
    throw new Error("Unresolved sidebar template token for " + page);
  }
  return rendered;
}

for (const asset of publicAssets) {
  const source = path.join(root, asset);
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
    throw new Error("Missing required public asset: " + asset);
  }
}

for (const page of pages) {
  const source = path.join(root, page);
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
    throw new Error("Missing required public page: " + page);
  }
}

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

for (const page of pages) {
  const sourceHtml = fs.readFileSync(path.join(root, page), "utf8");
  const marker = "<!-- WORTIN_SHARED_SIDEBAR -->";
  const markerCount = sourceHtml.split(marker).length - 1;
  if (markerCount !== 1) {
    throw new Error(page + " must contain exactly one shared sidebar marker; found " + markerCount);
  }
  if (!sourceHtml.includes('<div class="app wortin-layout">')) {
    throw new Error(page + " is missing the shared layout class.");
  }

  let html = sourceHtml.replace(marker, renderSidebar(page));
  if (!html.includes("</head>") || !html.includes("</body>")) {
    throw new Error(page + " is missing a closing head or body element.");
  }
  html = html.replace("</head>", '  <link rel="stylesheet" href="./assets/wortin-sidebar.css">\n</head>');
  html = html.replace("</body>", '  <script src="./assets/wortin-sidebar.js" defer></script>\n</body>');

  if ((html.match(/class="wortin-sidebar"/g) || []).length !== 1) {
    throw new Error(page + " must render exactly one shared sidebar.");
  }
  fs.writeFileSync(path.join(output, page), html, "utf8");
}

for (const asset of publicAssets) {
  const target = path.join(output, asset);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, asset), target);
}

for (const optional of ["404.html", "robots.txt", "sitemap.xml"]) {
  const source = path.join(root, optional);
  if (fs.existsSync(source) && fs.statSync(source).isFile()) {
    fs.copyFileSync(source, path.join(output, optional));
  }
}

console.log("Built Wortin static site with one shared dashboard sidebar: " + pages.join(", "));
