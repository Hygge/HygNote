import { useEffect, useState, type FormEvent } from "react";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Button } from "animal-island-ui";
import { TitleBar } from "../components/TitleBar";
import { TagInput } from "../components/TagInput";
import { NoteEditor } from "../components/NoteEditor";
import { useTheme } from "../hooks/useTheme";
import { createNote, getAllTagNames } from "../lib/db";
import "./FloatWindow.css";

export function FloatWindow() {
  const [input, setInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const win = getCurrentWindow();
  useTheme();

  useEffect(() => {
    getAllTagNames()
      .then(setSuggestions)
      .catch(() => undefined);
  }, []);

  const close = () => win.close();

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || loading || uploading) return;

    setLoading(true);
    setError("");
    try {
      await createNote(input.trim(), tags);
    } catch {
      setError("保存失败，内容已保留，请重试。");
      setLoading(false);
      return;
    }
    setInput("");
    setTags([]);
    try {
      await emit("notes-changed");
      await close();
    } catch {
      setError("笔记已保存，请手动关闭窗口并刷新主窗口。");
      setLoading(false);
    }
  };

  return (
    <div className="float-window">
      <TitleBar title="快速笔记" variant="float" />
      <form onSubmit={handleSubmit} className="float-form">
        <NoteEditor
          value={input}
          onChange={setInput}
          placeholder="随手记一条，支持加粗、列表和粘贴图片，点缩略图可预览"
          disabled={loading}
          onBusyChange={setUploading}
          autoFocus
          onSubmit={() => handleSubmit()}
          onEscape={close}
          submitHint="Ctrl+Enter 发送"
        />
        <TagInput
          tags={tags}
          onChange={setTags}
          suggestions={suggestions}
          placeholder="标签，回车添加"
          disabled={loading}
        />
        {error && <div role="alert" className="note-error">{error}</div>}
        <div className="float-actions">
          <Button onClick={close} disabled={loading}>
            取消
          </Button>
          <Button
            htmlType="submit"
            type="primary"
            loading={loading}
            disabled={!input.trim() || uploading || loading}
          >
            发送
          </Button>
        </div>
      </form>
    </div>
  );
}
