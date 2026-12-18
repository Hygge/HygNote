import { createElement, type ReactNode } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";

function parseInline(
  text: string,
  query = "",
  images: Record<string, string> = {},
  onImageClick?: (src: string) => void
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(!\[([^\]]*)\]\(([^)]+)\)|\*\*([^*]+)\*\*)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text))) {
    if (match.index > last) {
      nodes.push(highlight(text.slice(last, match.index), query, `t-${key++}`));
    }
    if (match[1].startsWith("![")) {
      const src = images[match[3]] || convertFileSrc(match[3]);
      nodes.push(
        createElement("img", {
          key: `img-${key++}`,
          src,
          alt: match[2] || "图片",
          className: "note-image",
          title: "点击查看大图",
          onClick: (event: { stopPropagation: () => void }) => {
            event.stopPropagation();
            onImageClick?.(src);
          },
          onDoubleClick: (event: { stopPropagation: () => void }) => {
            event.stopPropagation();
          },
        })
      );
    } else {
      nodes.push(
        createElement(
          "strong",
          { key: `b-${key++}` },
          highlight(match[4], query, `b-${key}`)
        )
      );
    }
    last = match.index + match[0].length;
  }

  if (last < text.length) {
    nodes.push(highlight(text.slice(last), query, `t-${key++}`));
  }
  return nodes;
}

function highlight(text: string, query: string, key: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  const lower = q.toLowerCase();
  return parts.map((part, index) =>
    part.toLowerCase() === lower
      ? createElement(
          "mark",
          { key: `${key}-${index}`, className: "search-hit" },
          part
        )
      : part
  );
}

export function renderMarkdown(
  content: string,
  query = "",
  images: Record<string, string> = {},
  onImageClick?: (src: string) => void
): ReactNode {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; start?: number; items: string[] } | null = null;
  let key = 0;

  const flushList = () => {
    if (!list) return;
    const tag = list.ordered ? "ol" : "ul";
    blocks.push(
      createElement(
        tag,
        {
          key: `list-${key++}`,
          className: list.ordered ? "note-ol" : "note-ul",
          start: list.start,
        },
        list.items.map((item, index) =>
          createElement("li", { key: index }, parseInline(item, query, images, onImageClick))
        )
      )
    );
    list = null;
  };

  for (const line of lines) {
    const unordered = line.match(/^\s*[-*]\s+(.*)$/);
    const ordered = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (unordered) {
      if (!list || list.ordered) {
        flushList();
        list = { ordered: false, items: [] };
      }
      list.items.push(unordered[1]);
      continue;
    }
    if (ordered) {
      if (!list || !list.ordered) {
        flushList();
        list = { ordered: true, start: Number(ordered[1]), items: [] };
      }
      list.items.push(ordered[2]);
      continue;
    }
    flushList();
    if (!line.trim()) {
      blocks.push(createElement("div", { key: `br-${key++}`, className: "note-gap" }));
      continue;
    }
    blocks.push(
      createElement(
        "p",
        { key: `p-${key++}`, className: "note-p" },
        parseInline(line, query, images, onImageClick)
      )
    );
  }
  flushList();
  return blocks;
}

export function wrapSelection(
  value: string,
  start: number,
  end: number,
  before: string,
  after = before
) {
  const selected = value.slice(start, end) || "文本";
  const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
  return {
    value: next,
    start: start + before.length,
    end: start + before.length + selected.length,
  };
}

export function prefixLines(
  value: string,
  start: number,
  end: number,
  prefix: string
) {
  const lineStart = value.slice(0, start).lastIndexOf("\n") + 1;
  const lineEnd = value.indexOf("\n", end > start && value[end - 1] === "\n" ? end - 1 : end);
  const blockEnd = lineEnd === -1 ? value.length : lineEnd;
  const block = value.slice(lineStart, blockEnd);
  const first = Number(block.match(/^\s*(\d+)\.\s/)?.[1] ?? 1);
  const nextBlock = block
    .split("\n")
    .map((line, index) => {
      const indent = line.match(/^\s*/)?.[0] ?? "";
      const text = line.slice(indent.length).replace(/^(?:\d+\.|[-*])\s+/, "");
      const marker = prefix === "1. " ? `${first + index}. ` : prefix;
      return `${indent}${marker}${text || "列表项"}`;
    })
    .join("\n");
  return {
    value: `${value.slice(0, lineStart)}${nextBlock}${value.slice(blockEnd)}`,
    start: lineStart,
    end: lineStart + nextBlock.length,
  };
}

export function continueList(value: string, cursor: number) {
  const lineStart = value.lastIndexOf("\n", Math.max(0, cursor - 1)) + 1;
  const line = value.slice(lineStart, cursor);
  const unordered = line.match(/^(\s*)[-*]\s+(.*)$/);
  if (unordered) {
    if (!unordered[2].trim()) {
      return { value: `${value.slice(0, lineStart)}${value.slice(cursor)}`, cursor: lineStart };
    }
    const insert = `\n${unordered[1]}- `;
    return {
      value: `${value.slice(0, cursor)}${insert}${value.slice(cursor)}`,
      cursor: cursor + insert.length,
    };
  }
  const ordered = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
  if (ordered) {
    if (!ordered[3].trim()) {
      return { value: `${value.slice(0, lineStart)}${value.slice(cursor)}`, cursor: lineStart };
    }
    const next = Number(ordered[2]) + 1;
    const insert = `\n${ordered[1]}${next}. `;
    return {
      value: `${value.slice(0, cursor)}${insert}${value.slice(cursor)}`,
      cursor: cursor + insert.length,
    };
  }
  return null;
}

export function insertAtCursor(value: string, cursor: number, text: string) {
  const nextCursor = cursor + text.length;
  return {
    value: `${value.slice(0, cursor)}${text}${value.slice(cursor)}`,
    start: nextCursor,
    cursor: nextCursor,
  };
}
