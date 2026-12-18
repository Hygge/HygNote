import { useEffect, useMemo, useState } from "react";
import { extractImageRefs, resolveImageSrc } from "../lib/images";

export function useNoteImages(content: string) {
  const refs = useMemo(() => extractImageRefs(content), [content]);
  const [images, setImages] = useState<Record<string, string>>({});
  // Ordinary typing should not repeat the same path lookups across the Tauri bridge.
  const key = JSON.stringify(refs);
  useEffect(() => {
    const paths: string[] = JSON.parse(key);
    if (!paths.length) {
      setImages((current) => Object.keys(current).length ? {} : current);
      return;
    }
    let cancelled = false;
    Promise.all(paths.map(async (path) => {
      const src = await resolveImageSrc(path).catch(() => "");
      return [path, src] as const;
    })).then((entries) => {
      if (!cancelled) setImages(Object.fromEntries(entries));
    });
    return () => { cancelled = true; };
  }, [key]);
  return { refs, images };
}
