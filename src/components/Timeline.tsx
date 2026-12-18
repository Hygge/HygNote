import { memo, useEffect, useRef, useState } from "react";
import { Divider, Tag, Title } from "animal-island-ui";
import { getDateNoteInfo, getTimelineCounts, type TimelineItemRow } from "../lib/db";
import { formatDateLabel } from "../lib/date";
import { tagColor } from "../lib/theme";

const PAGE_SIZE = 7;

interface TimelineProps {
  revision: number;
  activeDateKey: string;
  activeTag: string;
  allTags: string[];
  onDate: (value: string) => void;
  onTag: (value: string) => void;
}

export const Timeline = memo(function Timeline({
  revision, activeDateKey, activeTag, allTags, onDate, onTag,
}: TimelineProps) {
  const [rows, setRows] = useState<TimelineItemRow[]>([]);
  const [extra, setExtra] = useState<TimelineItemRow | null>(null);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const timelineItemsRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const previous = useRef({ revision, count: 0 });

  useEffect(() => {
    let cancelled = false;
    const offset = previous.current.revision === revision ? previous.current.count : 0;
    const size = limit - offset;
    setLoading(true);
    setError(false);
    getTimelineCounts(size + 1, offset).then((page) => {
      if (cancelled) return;
      const added = page.slice(0, size);
      previous.current = { revision, count: offset + added.length };
      setRows((current) => offset ? current.concat(added) : added);
      setMore(page.length > size);
    }).catch(() => {
      if (!cancelled) setError(true);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [revision, limit]);

  // A date picked outside the loaded range must never advance the SQL offset.
  const missing = activeDateKey && !rows.some((row) => row.date_key === activeDateKey);
  useEffect(() => {
    if (!missing || loading) return;
    let cancelled = false;
    getDateNoteInfo(activeDateKey).then((info) => {
      if (!cancelled) setExtra(info);
    }).catch(console.warn);
    return () => { cancelled = true; };
  }, [activeDateKey, missing, revision, loading]);

  const timeline = missing && extra?.date_key === activeDateKey
    ? [...rows, extra].sort((a, b) => b.date_key.localeCompare(a.date_key))
    : rows;
  const selectedVisible = timeline.some((row) => row.date_key === activeDateKey);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [activeDateKey, selectedVisible]);

  const loadMore = () => {
    if (!loading && (more || error)) setLimit((value) => value + PAGE_SIZE);
  };
  const onTimelineScroll = () => {
    const el = timelineItemsRef.current;
    if (!error && el && el.scrollTop + el.clientHeight >= el.scrollHeight - 30) loadMore();
  };
  const now = new Date();

  return (
    <aside className="timeline">
      <div className="timeline-today">
        <strong>{now.toLocaleDateString("zh-CN", { dateStyle: "long" })}</strong>
        <span>{now.toLocaleDateString("zh-CN", { weekday: "long" })}</span>
      </div>
      <div className="timeline-section-header">
        <Title size="small">时间轴</Title>
        {activeDateKey && (
          <button
            type="button"
            className="timeline-clear-btn"
            onClick={() => onDate("")}
          >
            清除过滤
          </button>
        )}
      </div>
      <div
        className="timeline-items"
        ref={timelineItemsRef}
        onScroll={onTimelineScroll}
      >
        {timeline.map((item) => (
          <button
            key={item.date_key}
            ref={activeDateKey === item.date_key ? selectedRef : null}
            data-date-key={item.date_key}
            type="button"
            className={`timeline-item ${activeDateKey === item.date_key ? "active" : ""}`}
            onClick={() => onDate(activeDateKey === item.date_key ? "" : item.date_key)}
          >
            <span>{formatDateLabel(item.created_at)}</span>
            <span className="count">{item.count}</span>
          </button>
        ))}
        {loading && (
          <div className="timeline-loading-tip">加载中...</div>
        )}
        {!loading && (more || error) && (
          <button type="button" className="timeline-loading-tip" onClick={loadMore}>
            {error ? "加载失败，点击重试" : "加载更早日期"}
          </button>
        )}
        {!loading && !more && !error && timeline.length > 0 && (
          <div className="timeline-loading-tip">已无更多日期</div>
        )}
      </div>

      <Divider type="wave-yellow" />
      <div className="timeline-tag-section">
        <Title size="small">标签</Title>
        <div className="tag-filter">
          <Tag
            size="small"
            variant={activeTag ? "soft" : "solid"}
            color="app-teal"
            onClick={() => onTag("")}
          >
            全部
          </Tag>
          {allTags.map((tag) => (
            <Tag
              key={tag}
              size="small"
              variant={activeTag === tag ? "solid" : "soft"}
              color={tagColor(tag)}
              onClick={() => onTag(activeTag === tag ? "" : tag)}
            >
              {tag}
            </Tag>
          ))}
        </div>
      </div>
    </aside>
  );
});
