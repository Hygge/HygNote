import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, DatePicker, Icon, Input } from "animal-island-ui";
import { TitleBar } from "../components/TitleBar";
import { SettingsPanel } from "../components/SettingsPanel";
import { Composer } from "../components/Composer";
import { Timeline } from "../components/Timeline";
import { NoteCard } from "../components/NoteCard";
import { useTheme } from "../hooks/useTheme";
import { useNotes } from "../hooks/useNotes";
import { deleteNote, toggleLock, togglePin, updateNote } from "../lib/db";
import { formatDateKey, formatDateLabelFromKey, groupNotesByDate } from "../lib/date";
import type { Note } from "../lib/types";
import "./MainWindow.css";

const TIMELINE_KEY = "note.timeline.visible";

export function MainWindow() {
  const [timelineOpen, setTimelineOpen] = useState(() => {
    return localStorage.getItem(TIMELINE_KEY) !== "0";
  });
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [draft, setDraft] = useState("");
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [activeDateKey, setActiveDateKey] = useState<string>("");
  const [activeTag, setActiveTag] = useState<string>("");
  const [query, setQuery] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Note | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { themeId, setThemeId } = useTheme();
  const listRef = useRef<HTMLDivElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const {
    notes, allTags, revision, refresh, filtering, loadingMore, hasMore, loadMore, loadError, appliedQuery,
  } = useNotes({ query: query.trim(), tag: activeTag, dateKey: activeDateKey });

  useEffect(() => {
    localStorage.setItem(TIMELINE_KEY, timelineOpen ? "1" : "0");
  }, [timelineOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        searchWrapRef.current
          ?.querySelector<HTMLInputElement>("input")
          ?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const noteGroups = useMemo(() => {
    const pinned = notes.filter((note) => note.pinned);
    const grouped = groupNotesByDate(notes.filter((note) => !note.pinned));
    const groups = Array.from(grouped, ([key, items]) => ({
      key, label: formatDateLabelFromKey(key), notes: items,
    }));
    if (pinned.length) groups.unshift({ key: "pinned", label: "置顶", notes: pinned });
    // Keep the editor mounted while a filter or cross-window refresh hides its row.
    if (editingNote && !notes.some((note) => note.id === editingNote.id)) {
      const key = editingNote.pinned ? "pinned" : formatDateKey(editingNote.created_at);
      const group = groups.find((item) => item.key === key);
      if (group) group.notes.unshift(editingNote);
      else groups.unshift({ key, label: "正在编辑", notes: [editingNote] });
    }
    return groups;
  }, [notes, editingNote]);

  const onListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
      loadMore();
    }
  };

  const scrollToTop = useCallback(() => {
    listRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, []);
  const selectDate = useCallback((key: string) => {
    setActiveDateKey(key);
    scrollToTop();
  }, [scrollToTop]);

  const cancelDelete = () => {
    if (!deleting) setPendingDelete(null);
  };

  const confirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setError("");
    try {
      await deleteNote(pendingDelete);
      setPendingDelete(null);
      refresh();
    } catch {
      setError("删除失败，请重试。");
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const changePin = useCallback(async (note: Note) => {
    setError("");
    try {
      await togglePin(note.id, !note.pinned);
      refresh();
    } catch {
      setError("置顶状态更新失败，请重试。");
    }
  }, [refresh]);

  const changeLock = useCallback(async (note: Note) => {
    setError("");
    try {
      await toggleLock(note.id, !note.locked);
      refresh();
    } catch {
      setError("私密状态更新失败，请重试。");
    }
  }, [refresh]);

  const startEdit = useCallback((note: Note) => {
    if (editingNote) {
      setError("请先保存或取消正在编辑的笔记。");
      listRef.current?.querySelector(".is-editing")?.scrollIntoView({ block: "nearest" });
      return;
    }
    setError("");
    setEditingNote(note);
    setDraft(note.content);
    setDraftTags(note.tags);
  }, [editingNote]);

  const cancelEdit = () => {
    if (saving) return;
    setEditingNote(null);
    setDraft("");
    setDraftTags([]);
    setError("");
  };

  const saveEdit = async () => {
    if (!editingNote || !draft.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      await updateNote(editingNote, draft.trim(), draftTags);
      cancelEdit();
      refresh();
    } catch {
      setError("保存失败，修改已保留，请重试。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`main-window ${timelineOpen ? "" : "timeline-collapsed"}`}>
      <TitleBar
        title="HygNote"
        extra={
          <>
            <div className="titlebar-search" ref={searchWrapRef}>
              <Input
                size="small"
                allowClear
                shadow={false}
                value={query}
                placeholder="搜索内容和标签"
                prefix={<Icon name="icon-critterpedia" size={16} />}
                onChange={(e) => setQuery(e.target.value)}
                onClear={() => setQuery("")}
                aria-label="搜索笔记"
              />
            </div>
            <div className="titlebar-datepicker">
              <DatePicker
                size="small"
                allowClear
                placeholder="按日期筛选"
                value={activeDateKey || null}
                onChange={(val) => selectDate(typeof val === "string" ? val : "")}
              />
            </div>
            <Button
              size="small"
              type={timelineOpen ? "primary" : "default"}
              onClick={() => setTimelineOpen((v) => !v)}
            >
              {timelineOpen ? "隐藏时间轴" : "显示时间轴"}
            </Button>
          </>
        }
        settingsOpen={settingsOpen}
        onSettings={() => setSettingsOpen((v) => !v)}
      />

      <div className="main-body">
        <Timeline
          revision={revision}
          activeDateKey={activeDateKey}
          activeTag={activeTag}
          allTags={allTags}
          onDate={selectDate}
          onTag={setActiveTag}
        />
        <div className="main-content">
          {(error || loadError) && (
            <div className="note-error" role="alert">
              {error || loadError}
              {loadError && <Button size="small" onClick={refresh}>重试</Button>}
            </div>
          )}
          <div className="notes-list" ref={listRef} onScroll={onListScroll}>
            {noteGroups.map((group) => (
              <div key={group.key} className="note-group" id={`date-${group.key}`}>
                <div className="date-header">{group.label}</div>
                {group.notes.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    query={appliedQuery}
                    activeTag={activeTag}
                    onTag={setActiveTag}
                    onEdit={startEdit}
                    onDelete={setPendingDelete}
                    onPin={changePin}
                    onLock={changeLock}
                    tagSuggestions={allTags}
                    editing={editingNote?.id === note.id ? {
                      content: draft,
                      tags: draftTags,
                      setContent: setDraft,
                      setTags: setDraftTags,
                      saving,
                      cancel: cancelEdit,
                      save: saveEdit,
                    } : undefined}
                  />
                ))}
              </div>
            ))}

            {notes.length === 0 && !filtering && !loadError && (
              <Card type="dashed" className="empty-state">
                <p>
                  {query.trim()
                    ? `没有找到「${query.trim()}」`
                    : activeTag
                      ? `没有「${activeTag}」相关笔记`
                      : activeDateKey
                        ? `「${formatDateLabelFromKey(activeDateKey)}」暂无笔记`
                        : "小岛还很安静"}
                </p>
                <span>
                  {query.trim()
                    ? "试试别的关键词，或点标签筛选"
                    : activeDateKey
                      ? "当天没有记录笔记，您可以点此清除筛选或在下方记录"
                      : "在下方记下一条，Enter 发送"}
                </span>
                {activeDateKey && (
                  <div className="empty-state-action">
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => setActiveDateKey("")}
                    >
                      返回全部笔记
                    </Button>
                  </div>
                )}
              </Card>
            )}

            {hasMore && notes.length > 0 && (
              <div className="load-more">
                <Button size="small" loading={loadingMore} onClick={loadMore}>
                  {loadingMore ? "加载中" : "加载更多笔记"}
                </Button>
              </div>
            )}
          </div>

          <Composer tags={allTags} onSaved={() => { refresh(); scrollToTop(); }} />
        </div>
      </div>

      <SettingsPanel
        open={settingsOpen}
        themeId={themeId}
        onClose={() => setSettingsOpen(false)}
        onThemeChange={setThemeId}
      />

      {pendingDelete ? (
        <div
          className="confirm-mask"
          onClick={cancelDelete}
          role="presentation"
        >
          <div
            className="confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-confirm-title"
            onClick={(event) => event.stopPropagation()}
          >
            <strong id="delete-confirm-title">删除这条笔记？</strong>
            <p>删除后无法恢复。</p>
            <div className="confirm-actions">
              <Button size="small" disabled={deleting} onClick={cancelDelete}>
                取消
              </Button>
              <Button
                size="small"
                danger
                loading={deleting}
                onClick={confirmDelete}
              >
                确认删除
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
