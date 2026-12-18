import { useState, type FormEvent } from "react";
import { Button } from "animal-island-ui";
import { createNote } from "../lib/db";
import { TagInput } from "./TagInput";

export function Composer({ tags, onSaved }: { tags: string[]; onSaved: () => void }) {
  const [input, setInput] = useState("");
  const [inputTags, setInputTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    setLoading(true);
    setError("");
    try {
      await createNote(input.trim(), inputTags);
      setInput("");
      setInputTags([]);
      onSaved();
    } catch {
      setError("保存失败，内容已保留，请重试。");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="composer">
      {error && <div role="alert" className="note-error">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="composer-fields">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="记一条小岛日记... Enter 发送，Shift+Enter 换行"
            rows={2}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            disabled={loading}
          />
          <TagInput
            tags={inputTags}
            onChange={setInputTags}
            suggestions={tags}
            placeholder="标签，如 工作、想法"
            disabled={loading}
          />
        </div>
        <Button
          htmlType="submit"
          type="primary"
          loading={loading}
          disabled={!input.trim()}
        >
          发送
        </Button>
      </form>
    </div>
  );
}
