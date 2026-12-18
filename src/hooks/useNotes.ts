import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { gcImages, getAllTagNames, getNotePage, type NoteFilters } from "../lib/db";
import type { Note } from "../lib/types";

export function useNotes({ query, tag, dateKey }: NoteFilters) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [appliedQuery, setAppliedQuery] = useState("");
  const [allTags, setAllTags] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [filtering, setFiltering] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [tagError, setTagError] = useState("");
  const version = useRef(0);
  const paging = useRef(false);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const cleanup = window.setTimeout(() => void gcImages().catch(console.warn), 0);
    const unlisten = listen("notes-changed", refresh);
    return () => {
      window.clearTimeout(cleanup);
      void unlisten.then((fn) => fn()).catch(console.warn);
    };
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    getAllTagNames().then((tags) => {
      if (cancelled) return;
      setAllTags(tags);
      setTagError("");
    }).catch(() => {
      if (!cancelled) setTagError("标签加载失败");
    });
    return () => { cancelled = true; };
  }, [revision]);

  useEffect(() => {
    const request = ++version.current;
    paging.current = false;
    setLoadingMore(false);
    setFiltering(true);
    setHasMore(false);
    setError("");
    const timer = window.setTimeout(async () => {
      try {
        const page = await getNotePage({ query, tag, dateKey });
        if (request !== version.current) return;
        setNotes(page.notes);
        setAppliedQuery(query);
        setHasMore(page.hasMore);
      } catch {
        if (request === version.current) setError("笔记加载失败，请重试。");
      } finally {
        if (request === version.current) setFiltering(false);
      }
    }, query ? 180 : 0);
    return () => {
      ++version.current;
      window.clearTimeout(timer);
    };
  }, [query, tag, dateKey, revision]);

  const loadMore = async () => {
    if (filtering || paging.current || !hasMore || !notes.length) return;
    const request = version.current;
    paging.current = true;
    setLoadingMore(true);
    setError("");
    try {
      const page = await getNotePage({ query, tag, dateKey }, notes[notes.length - 1]);
      if (request !== version.current) return;
      setNotes((current) => current.concat(page.notes));
      setHasMore(page.hasMore);
    } catch {
      if (request === version.current) setError("加载更多笔记失败，请重试。");
    } finally {
      if (request === version.current) {
        paging.current = false;
        setLoadingMore(false);
      }
    }
  };

  return {
    notes, allTags, revision, refresh, filtering, hasMore, loadingMore, loadMore,
    loadError: error || tagError, appliedQuery,
  };
}
