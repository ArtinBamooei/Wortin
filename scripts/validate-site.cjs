"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const pages = ["index.html", "flashcards.html", "quiz.html", "writing.html"];
const errors = [];
const fail = message => errors.push(message);

const sidebarTemplatePath = path.join(root, "components", "wortin-sidebar.html");
const sidebarCssPath = path.join(root, "assets", "wortin-sidebar.css");
const sidebarJsPath = path.join(root, "assets", "wortin-sidebar.js");
for (const file of [sidebarTemplatePath, sidebarCssPath, sidebarJsPath]) {
  if (!fs.existsSync(file)) fail("Shared sidebar file is missing: " + path.relative(root, file));
}

const sidebarTemplate = fs.existsSync(sidebarTemplatePath) ? fs.readFileSync(sidebarTemplatePath, "utf8") : "";
const sidebarCss = fs.existsSync(sidebarCssPath) ? fs.readFileSync(sidebarCssPath, "utf8") : "";
const sidebarJs = fs.existsSync(sidebarJsPath) ? fs.readFileSync(sidebarJsPath, "utf8") : "";

const requiredMenuLabels = [
  "داشبورد", "یادگیری", "فلش کارت‌ها", "آزمون واژگان", "یادگیری روزانه",
  "نوشتن (Schreiben)", "آزمون", "آزمون سطح‌بندی", "آزمون‌های من",
  "واژگان من", "ذخیره‌شده‌ها", "نیازمند مرور", "پیشرفت من",
  "آمار هفتگی", "دستاوردها", "تنظیمات"
];
for (const label of requiredMenuLabels) {
  if (!sidebarTemplate.includes(label)) fail("Shared sidebar is missing dashboard menu item: " + label);
}
for (const target of ["./index.html", "./flashcards.html", "./quiz.html", "./writing.html"]) {
  if (!sidebarTemplate.includes('href="' + target + '"')) fail("Shared sidebar is missing route: " + target);
}
for (const token of ["DASHBOARD_CLASS", "FLASHCARDS_CLASS", "QUIZ_CLASS", "WRITING_CLASS"]) {
  if (!sidebarTemplate.includes("{{" + token + "}}")) fail("Shared sidebar is missing active-page token: " + token);
}
if (!sidebarCss.includes(".app.wortin-layout") || !sidebarCss.includes("@media(max-width:860px)")) {
  fail("Shared sidebar stylesheet is missing desktop/mobile layout rules.");
}
if (!sidebarJs.includes("data-wortin-toggle") || !sidebarJs.includes("aria-expanded")) {
  fail("Shared sidebar script is missing accessible submenu behavior.");
}
if (sidebarJs) {
  try {
    new vm.Script(sidebarJs, { filename: "assets/wortin-sidebar.js" });
  } catch (error) {
    fail("Shared sidebar JavaScript syntax error: " + error.message);
  }
}

for (const name of pages) {
  const file = path.join(root, name);
  if (!fs.existsSync(file)) {
    fail("Required page is missing: " + name);
    continue;
  }

  const html = fs.readFileSync(file, "utf8");
  if (!/^<!doctype html>/i.test(html.trimStart())) fail(name + ": HTML5 doctype is missing.");
  if (!/<html\b[^>]*lang=["']fa["'][^>]*dir=["']rtl["']/i.test(html)) fail(name + ": Persian RTL document declaration is missing.");
  if (!/<meta\s+name=["']viewport["']/i.test(html)) fail(name + ": viewport meta tag is missing.");
  if (!/<title>[^<]+<\/title>/i.test(html)) fail(name + ": page title is missing.");

  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/gi)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) fail(name + ": duplicate IDs: " + [...new Set(duplicates)].join(", "));

  for (const match of html.matchAll(/<(script)\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attributes = match[2];
    const source = match[3];
    if (/\bsrc\s*=/.test(attributes) || !source.trim()) continue;
    try {
      new vm.Script(source, { filename: name + ":inline-script" });
    } catch (error) {
      fail(name + ": JavaScript syntax error: " + error.message);
    }
  }

  for (const match of html.matchAll(/\b(?:href|src)=["'](\.\/[^"'?#]+)(?:\?[^"']*)?["']/gi)) {
    const local = match[1].slice(2);
    if (!fs.existsSync(path.join(root, local))) fail(name + ": local reference does not exist: " + match[1]);
  }

  const markerCount = html.split("<!-- WORTIN_SHARED_SIDEBAR -->").length - 1;
  if (markerCount !== 1) fail(name + ": must use exactly one shared sidebar marker.");
  if (!html.includes('<div class="app wortin-layout">')) fail(name + ": shared layout class is missing.");
  if (/<aside\s+class=["']sidebar["']/i.test(html)) fail(name + ": page still contains a page-specific sidebar.");
  if (/service_role|sb_secret_[a-z0-9_]+/i.test(html)) fail(name + ": server-side Supabase secret detected.");
  if (!html.includes("prefers-reduced-motion")) fail(name + ": reduced-motion handling is missing.");
}

const readPage = name => fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name), "utf8") : "";
const dashboard = readPage("index.html");
const flashcards = readPage("flashcards.html");
const quiz = readPage("quiz.html");

if (!dashboard.includes("function setTheme") || !dashboard.includes("[data-toggle]")) {
  fail("Dashboard interactions are missing.");
}
for (const token of ["function buildQuiz()", "function checkAnswer()", "function finish()", "aria-checked", "data-t"]) {
  if (!quiz.includes(token)) fail("Quiz functionality is missing: " + token);
}
for (const token of ["function render()", "function setShown", "speechSynthesis", "data-theme-choice"]) {
  if (!flashcards.includes(token)) fail("Flashcard functionality is missing: " + token);
}

const writing = readPage("writing.html");
for (const token of ['href="#/writing/a1"', 'href="#/writing/a2"', 'href="#/writing/b1"', "function setTheme", "data-tilt"]) {
  if (!writing.includes(token)) fail("Schreiben page is missing required source feature: " + token);
}

if (errors.length) {
  for (const error of errors) console.error("Site validation failed: " + error);
  process.exit(1);
}
console.log("Wortin source validated: one dashboard-based sidebar template, page active-state slots, RTL/responsive layouts, local source structure and page interactions.");
