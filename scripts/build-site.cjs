"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "_site");
const pages = ["index.html", "flashcards.html", "quiz.html", "writing.html"];

for (const page of pages) {
  const source = path.join(root, page);
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
    throw new Error("Missing required public page: " + page);
  }
}

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

for (const page of pages) {
  fs.copyFileSync(path.join(root, page), path.join(output, page));
}

for (const optional of ["404.html", "robots.txt", "sitemap.xml"]) {
  const source = path.join(root, optional);
  if (fs.existsSync(source) && fs.statSync(source).isFile()) {
    fs.copyFileSync(source, path.join(output, optional));
  }
}

console.log("Built Wortin static site: " + pages.join(", "));
