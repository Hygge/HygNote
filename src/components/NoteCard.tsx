import { memo, useState } from "react";
import { Button, Card, Tag } from "animal-island-ui";
import { formatTime } from "../lib/date";
import type { Note } from "../lib/types";
import { tagColor } from "../lib/theme";
import { NoteEditor } from "./NoteEditor";
import { NoteContent } from "./NoteContent";
import { TagInput } from "./TagInput";

export interface EditDraft {
  content: string;
  tags: string[];
  setContent: (value: string) => void;
  setTags: (value: string[]) => void;
  saving: boolean;
  cancel: () => void;
  save: () => void;
}

interface NoteCardProps {
  note: Note;
  query: string;
  activeTag: string;
  onTag: (tag: string) => void;
  onEdit: (note: Note) => void;
  onDelete: (note: Note) => void;
  onPin: (note: Note) => void;
  onLock: (note: Note) => void;
  editing?: EditDraft;
  tagSuggestions: string[];
}

export const NoteCard = memo(function NoteCard({
  note, query, activeTag, onTag, onEdit, onDelete, onPin, onLock, editing, tagSuggestions,
}: NoteCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [uploading, setUploading] = useState(false);
  const edit = () => {
    setUploading(false);
    setExpanded(true);
    onEdit(note);
  };
  return (
    <Card
      hoverable={!editing}
      color={note.pinned ? "app-yellow" : "default"}
      className={`note-item ${editing ? "is-editing" : ""} ${note.locked ? "is-locked" : ""}`}
    >
      <div className="note-header">
        <span className="note-time">
          {formatTime(note.created_at)}
          {note.pinned ? " · 置顶" : ""}
          {note.locked ? " · 私密" : ""}
          <button
            type="button"
            className={`note-lock ${note.locked ? "is-on" : ""}`}
            title={note.locked ? "取消私密" : "设为私密"}
            aria-label={note.locked ? "取消私密" : "设为私密"}
            onClick={(event) => {
              event.stopPropagation();
              onLock(note);
            }}
          >
            <span className="note-lock-icon" aria-hidden="true" />
          </button>
        </span>
        <div className="note-actions">
          {editing ? (
            <>
              <Button
                size="small"
                type="primary"
                disabled={!editing.content.trim() || editing.saving || uploading}
                onClick={editing.save}
              >
                保存
              </Button>
              <Button size="small" onClick={editing.cancel} disabled={editing.saving}>
                取消
              </Button>
            </>
          ) : (
            <>
              <Button size="small" onClick={edit}>
                编辑
              </Button>
              <Button size="small" onClick={() => onPin(note)}>
                {note.pinned ? "取消置顶" : "置顶"}
              </Button>
              <Button
                size="small"
                danger
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete(note);
                }}
              >
                删除
              </Button>
            </>
          )}
        </div>
      </div>
      {editing ? (
        <>
          <NoteEditor
            value={editing.content}
            disabled={editing.saving}
            onBusyChange={setUploading}
            onChange={editing.setContent}
            onSubmit={editing.save}
            onEscape={editing.cancel}
            submitHint="Ctrl+Enter 保存"
          />
          <TagInput
            tags={editing.tags}
            disabled={editing.saving}
            onChange={editing.setTags}
            suggestions={tagSuggestions}
            placeholder="给这条笔记加标签"
          />
        </>
      ) : (
        <>
          <NoteContent
            content={note.content}
            query={query}
            expanded={expanded}
            onToggle={() => setExpanded((value) => !value)}
            onDoubleClick={edit}
          />
          {note.tags.length > 0 ? (
            <div className="tag-list">
              {note.tags.map((tag) => (
                <Tag
                  key={tag}
                  size="small"
                  variant={activeTag === tag ? "solid" : "soft"}
                  color={tagColor(tag)}
                  onClick={() =>
                    onTag(activeTag === tag ? "" : tag)
                  }
                >
                  {tag}
                </Tag>
              ))}
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
});
