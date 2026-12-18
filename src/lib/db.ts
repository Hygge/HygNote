import { invoke } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";
import { daysAgo } from "./date";
import { extractImageRefs, purgeUnusedImages } from "./images";
import { collectTags } from "./tags";
import type { Note } from "./types";

type NoteRow = Omit<Note, "tags"> & { tags?: string | string[] | null };
type TagRow = { tags?: string | string[] | null };

const PAGE_SIZE = 40;

let db: Promise<Database> | undefined;

export function getDb(): Promise<Database> {
  db ??= invoke<string>("get_data_dir")
    .then((dir) => Database.load(`sqlite:${dir}/notes.db`))
    .catch((error) => {
      db = undefined;
      throw error;
    });
  return db;
}

function parseTags(raw: NoteRow["tags"]): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item) => typeof item === "string" && item.trim());
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item) => typeof item === "string" && item.trim())
      : [];
  } catch {
    return [];
  }
}

function mapNote(row: NoteRow): Note {
  return {
    ...row,
    locked: Number(row.locked) ? 1 : 0,
    tags: parseTags(row.tags),
  };
}

function like(value: string) {
  return `%${value.replace(/[%_\\]/g, "\\$&")}%`;
}

export async function createNote(
  content: string,
  tags: string[] = []
): Promise<string> {
  const database = await getDb();
  const id = crypto.randomUUID();
  const createdAt = Date.now();

  await database.execute(
    "INSERT INTO notes (id, content, created_at, tags) VALUES ($1, $2, $3, $4)",
    [id, content, createdAt, JSON.stringify(tags)]
  );

  return id;
}

export type NoteFilters = { query: string; tag: string; dateKey: string };

function dateRange(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return [new Date(year, month - 1, day).getTime(), new Date(year, month - 1, day + 1).getTime()];
}

// Use the same ordering for the cursor and the query, even for simultaneous saves.
export async function getNotePage({ query, tag, dateKey }: NoteFilters, before?: Note) {
  const database = await getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];
  const bind = (value: unknown) => "$" + params.push(value);
  const order = "ORDER BY pinned DESC, created_at DESC, id DESC";
  const recent: NoteRow[] = [];

  if (dateKey) {
    const [start, end] = dateRange(dateKey);
    conditions.push(`created_at >= ${bind(start)} AND created_at < ${bind(end)}`);
  }
  if (query.trim()) {
    const pattern = bind(like(query.trim()));
    conditions.push(`(content LIKE ${pattern} ESCAPE '\\' OR tags LIKE ${pattern} ESCAPE '\\')`);
  }
  if (tag) {
    conditions.push(`EXISTS (
      SELECT 1 FROM json_each(CASE WHEN json_valid(notes.tags) THEN notes.tags ELSE '[]' END)
      WHERE type = 'text' AND value = ${bind(tag)} COLLATE NOCASE
    )`);
  }
  if (before) {
    conditions.push(`(pinned, created_at, id) < (${bind(before.pinned)}, ${bind(before.created_at)}, ${bind(before.id)})`);
  } else if (!conditions.length) {
    const since = daysAgo(6);
    const rows = await database.select<NoteRow[]>(
      `SELECT * FROM notes WHERE pinned = 1 OR created_at >= $1 ${order}`, [since]
    );
    // An empty week still needs a first page of history.
    if (rows.some((row) => !row.pinned)) {
      const older = await database.select<{ id: string }[]>(
        "SELECT id FROM notes WHERE pinned = 0 AND created_at < $1 LIMIT 1", [since]
      );
      return { notes: rows.map(mapNote), hasMore: older.length > 0 };
    }
    recent.push(...rows);
    conditions.push(`pinned = 0 AND created_at < ${bind(since)}`);
  }

  const rows = await database.select<NoteRow[]>(
    `SELECT * FROM notes WHERE ${conditions.join(" AND ")} ${order} LIMIT ${PAGE_SIZE + 1}`,
    params
  );
  return {
    notes: [...recent, ...rows.slice(0, PAGE_SIZE)].map(mapNote),
    hasMore: rows.length > PAGE_SIZE,
  };
}

export type TimelineItemRow = {
  date_key: string;
  created_at: number;
  count: number;
};

export async function getTimelineCounts(
  limit = 7,
  offset = 0
): Promise<TimelineItemRow[]> {
  const database = await getDb();
  return database.select<TimelineItemRow[]>(
    `SELECT
       strftime('%Y-%m-%d', created_at / 1000, 'unixepoch', 'localtime') as date_key,
       MAX(created_at) as created_at,
       COUNT(*) as count
     FROM notes
     GROUP BY date_key
     ORDER BY date_key DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
}

export async function getDateNoteInfo(
  dateKey: string
): Promise<TimelineItemRow | null> {
  const database = await getDb();
  const rows = await database.select<TimelineItemRow[]>(
    `SELECT
       strftime('%Y-%m-%d', created_at / 1000, 'unixepoch', 'localtime') as date_key,
       MAX(created_at) as created_at,
       COUNT(*) as count
     FROM notes
     WHERE created_at >= $1 AND created_at < $2
     GROUP BY date_key`,
    dateRange(dateKey)
  );
  return rows[0] ?? null;
}

export async function getAllTagNames(): Promise<string[]> {
  const database = await getDb();
  const rows = await database.select<TagRow[]>("SELECT DISTINCT tags FROM notes");
  return collectTags(rows.map((row) => ({ tags: parseTags(row.tags) })));
}

export async function deleteNote(note: Note): Promise<void> {
  const database = await getDb();
  await database.execute("DELETE FROM notes WHERE id = $1", [note.id]);
  void cleanRemovedImages(note.content, "").catch(console.warn);
}

export async function togglePin(id: string, pinned: boolean): Promise<void> {
  const database = await getDb();
  await database.execute("UPDATE notes SET pinned = $1 WHERE id = $2", [
    pinned ? 1 : 0,
    id,
  ]);
}

export async function toggleLock(id: string, locked: boolean): Promise<void> {
  const database = await getDb();
  await database.execute("UPDATE notes SET locked = $1 WHERE id = $2", [
    locked ? 1 : 0,
    id,
  ]);
}

export async function updateNote(note: Note, content: string, tags: string[]): Promise<void> {
  const database = await getDb();
  const result = await database.execute(
    "UPDATE notes SET content = $1, tags = $2 WHERE id = $3",
    [content, JSON.stringify(tags), note.id]
  );
  if (!result.rowsAffected) throw new Error("笔记已不存在");
  void cleanRemovedImages(note.content, content).catch(console.warn);
}

async function cleanRemovedImages(previous: string, next: string) {
  const remaining = new Set(extractImageRefs(next));
  const candidates = extractImageRefs(previous)
    .filter((ref) => !remaining.has(ref) && /^images\/[a-f0-9]{64}\.jpg$/.test(ref))
    .map((ref) => ref.slice("images/".length));
  if (!candidates.length) return;

  const database = await getDb();
  const unused = await database.select<{ name: string }[]>(
    `SELECT value AS name FROM json_each($1) AS file
     WHERE NOT EXISTS (SELECT 1 FROM notes WHERE content LIKE '%' || file.value || '%')`,
    [JSON.stringify(candidates)]
  );
  if (unused.length) await purgeUnusedImages([], unused.map((row) => row.name));
}

export async function gcImages(): Promise<void> {
  const database = await getDb();
  const rows = await database.select<{ content: string }[]>(
    "SELECT content FROM notes WHERE instr(content, '![') > 0"
  );
  await purgeUnusedImages([...new Set(rows.flatMap((row) => extractImageRefs(row.content)))]);
}
