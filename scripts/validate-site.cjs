"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const pages = ["index.html", "flashcards.html", "quiz.html", "writing.html"];
const errors = [];
const fail = message => errors.push(message);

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

  if (/service_role|sb_secret_[a-z0-9_]+/i.test(html)) fail(name + ": server-side Supabase secret detected.");
  if (!html.includes("prefers-reduced-motion")) fail(name + ": reduced-motion handling is missing.");
}

const readPage = name => fs.existsSync(path.join(root, name)) ? fs.readFileSync(path.join(root, name), "utf8") : "";
const dashboard = readPage("index.html");
const flashcards = readPage("flashcards.html");
const quiz = readPage("quiz.html");

if (!dashboard.includes("./flashcards.html") || !dashboard.includes("./quiz.html") || !dashboard.includes("./writing.html")) fail("Dashboard learning menu must link to flashcards, quiz and Schreiben.");
if (!flashcards.includes("./quiz.html") || !flashcards.includes("./index.html") || !flashcards.includes("./writing.html")) fail("Flashcards page navigation is incomplete.");
if (!quiz.includes("./writing.html")) fail("Quiz page must link to Schreiben.");
for (const token of ["function buildQuiz()", "function checkAnswer()", "function finish()", "aria-checked", "data-t"]) {
  if (!quiz.includes(token)) fail("Quiz functionality is missing: " + token);
}
for (const token of ["function render()", "function setShown", "speechSynthesis", "data-theme-choice"]) {
  if (!flashcards.includes(token)) fail("Flashcard functionality is missing: " + token);
}


const writing = readPage("writing.html");
for (const token of ['href="#/writing/a1"', 'href="#/writing/a2"', 'href="#/writing/b1"', "نوشتن (Schreiben)", "function setTheme", "data-tilt"]) {
  if (!writing.includes(token)) fail("Schreiben page is missing required source feature: " + token);
}
if (!writing.includes("./flashcards.html") || !writing.includes("./quiz.html") || !writing.includes("./index.html")) fail("Schreiben navigation is incomplete.");

if (errors.length) {
  for (const error of errors) console.error("Site validation failed: " + error);
  process.exit(1);
}
console.log("Wortin static pages validated: HTML structure, local links, inline JavaScript, responsive motion support and learning interactions.");
