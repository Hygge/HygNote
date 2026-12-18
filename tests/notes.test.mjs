import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { renderToStaticMarkup } from "react-dom/server";
import { mockIPC } from "@tauri-apps/api/mocks";
import { createServer } from "vite";
import { searchPublicNotes } from "../mcp/db.mjs";

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
const db = await vite.ssrLoadModule("/src/lib/db.ts");
const date = await vite.ssrLoadModule("/src/lib/date.ts");
const markdown = await vite.ssrLoadModule("/src/lib/markdown.ts");
const sql = new DatabaseSync(":memory:");
sql.exec(`CREATE TABLE notes (
  id TEXT PRIMARY KEY, content TEXT, created_at INTEGER,
  pinned INTEGER DEFAULT 0, tags TEXT DEFAULT '[]', locked INTEGER DEFAULT 0
)`);
const add = sql.prepare("INSERT INTO notes VALUES (?,?,?,?,?,?)");
const filters = { query: "", tag: "", dateKey: "" };
const old = date.daysAgo(12);
const purges = [];
let loads = 0;
globalThis.window = {};
mockIPC((command, args) => {
  if (command === "get_data_dir") return "memory";
  if (command === "plugin:sql|load") {
    loads++;
    return args.db;
  }
  if (command === "purge_unused_images") return purges.push(args);
  const stmt = sql.prepare(args.query);
  const params = Object.fromEntries(args.values.map((value, i) => ["$" + (i + 1), value]));
  if (command === "plugin:sql|select") return stmt.all(params);
  if (command === "plugin:sql|execute") return [stmt.run(params).changes, 0];
  throw new Error(command);
});

beforeEach(() => {
  sql.exec("DELETE FROM notes");
  purges.length = 0;
});
after(async () => {
  sql.close();
  await vite.close();
  delete globalThis.window;
});

test("concurrent initialization opens one database", async () => {
  await Promise.all([db.getDb(), db.getAllTagNames(), db.getTimelineCounts()]);
  assert.equal(loads, 1);
});

test("empty recent week falls back to history with a stable timestamp tie-breaker", async () => {
  for (let i = 0; i < 41; i++) add.run(String(i), "旧笔记", old, 0, "[]", 0);
  const first = await db.getNotePage(filters);
  assert.equal(first.notes.length, 40);
  assert.equal(first.hasMore, true);
  const second = await db.getNotePage(filters, first.notes.at(-1));
  assert.equal(second.hasMore, false);
  assert.equal(new Set([...first.notes, ...second.notes].map((n) => n.id)).size, 41);
});

test("pinned notes appear once and recent notes precede older pages", async () => {
  add.run("pin", "旧置顶", old, 1, "[]", 0);
  add.run("old", "旧", old, 0, "[]", 0);
  add.run("new", "新", Date.now(), 0, "[]", 0);
  const first = await db.getNotePage(filters);
  assert.deepEqual(first.notes.map((n) => n.id), ["pin", "new"]);
  const second = await db.getNotePage(filters, first.notes.at(-1));
  assert.deepEqual(second.notes.map((n) => n.id), ["old"]);
});

test("desktop and MCP apply exact tag before limit, MCP excludes private notes", async () => {
  add.run("exact", "计划", old, 0, '["工作"]', 0);
  add.run("private", "计划", old + 1, 0, '["工作"]', 1);
  for (let i = 0; i < 205; i++) add.run(String(i), "计划", old + 2, 0, '["工作日"]', 0);
  for (const query of ["", "计划"]) {
    const page = await db.getNotePage({ ...filters, query, tag: "工作" });
    assert.deepEqual(page.notes.map((n) => n.id), ["private", "exact"]);
    assert.deepEqual(searchPublicNotes(sql, query, "工作", 1).map((n) => n.id), ["exact"]);
  }
});

test("search pages through more than 200 hits including a pinned boundary", async () => {
  for (let i = 0; i < 205; i++) add.run(String(i), "hit", old, i < 40 ? 1 : 0, '["test"]', 0);
  const search = { ...filters, query: "hit", tag: "test" };
  const ids = new Set();
  let page = await db.getNotePage(search);
  for (;;) {
    for (const note of page.notes) {
      assert.equal(ids.has(note.id), false);
      ids.add(note.id);
    }
    if (!page.hasMore) break;
    assert.ok(page.notes.length);
    page = await db.getNotePage(search, page.notes.at(-1));
  }
  assert.equal(ids.size, 205);
});

test("date and tag filters combine with literal backslashes and LIKE wildcards", async () => {
  const query = "C:\\100%_";
  add.run("yes", query, old, 0, '["Dev"]', 0);
  add.run("wrong", "C:\\100xy", old, 0, '["Dev"]', 0);
  add.run("later", query, date.daysAgo(11), 0, '["Dev"]', 0);
  const page = await db.getNotePage({ query, tag: "dev", dateKey: date.formatDateKey(old) });
  assert.deepEqual(page.notes.map((n) => n.id), ["yes"]);
});

test("timeline offset counts only pages, past years keep separate days", async () => {
  for (let day = 1; day <= 16; day++) add.run(String(day), "x", new Date(2020, 2, day).getTime(), 0, "[]", 0);
  const first = await db.getTimelineCounts(7);
  const extra = await db.getDateNoteInfo("2020-03-01");
  assert.equal(extra.date_key, "2020-03-01");
  const second = await db.getTimelineCounts(7, first.length);
  assert.equal(second[0].date_key, "2020-03-09");
  assert.equal(date.groupNotesByDate([...first, ...second]).size, 14);
  assert.notEqual(date.formatDateLabel(first[0].created_at), date.formatDateLabel(first[1].created_at));
});

test("image cleanup skips shared files and only submits removed hashes", async () => {
  const file = "a".repeat(64) + ".jpg";
  const content = "![x](images/" + file + ")";
  add.run("a", content, old, 0, "[]", 0);
  add.run("b", content, old, 0, "[]", 0);
  await db.updateNote({ id: "a", content }, "plain", []);
  await new Promise(setImmediate);
  assert.equal(purges.length, 0);
  await db.deleteNote({ id: "b", content });
  await new Promise(setImmediate);
  assert.deepEqual(purges, [{ used: [], candidates: [file] }]);
});

test("ordered lists preserve the starting number and continue after multi-line edits", () => {
  const input = "3. 甲\n乙\n丙";
  const result = markdown.prefixLines(input, 0, input.indexOf("丙"), "1. ");
  assert.equal(result.value, "3. 甲\n4. 乙\n丙");
  assert.equal(markdown.continueList(result.value, result.end).value, "3. 甲\n4. 乙\n5. \n丙");
  const html = renderToStaticMarkup(markdown.renderMarkdown("3. 甲\n4. 乙\n- 项"));
  assert.match(html, /start="3"><li>甲<\/li><li>乙<\/li>/);
  assert.match(html, /<ul class="note-ul">/);
});
