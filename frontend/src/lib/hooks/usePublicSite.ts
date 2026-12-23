'use client';

import { useEffect, useState } from 'react';
import { siteContentService } from '@/services/site-content.service';
import { defaultPublicSite, PublicSiteData } from '@/lib/site-content';

let cached: Promise<PublicSiteData> | null = null;

/** Loads the public website content once per page load. Defaults show until it arrives, so nothing is blank. */
export function usePublicSite(): PublicSiteData {
  const [data, setData] = useState<PublicSiteData>(defaultPublicSite);
  useEffect(() => {
    cached ??= siteContentService
      .publicSite()
      .then((res) => res.data)
      .catch(() => defaultPublicSite());
    let alive = true;
    cached.then((value) => {
      if (alive) setData(value);
    });
    return () => {
      alive = false;
    };
  }, []);
  return data;
}

/** Splits legal text into paragraphs on blank lines. Text is rendered as plain text, never as HTML. */
export function paragraphs(text: string): string[] {
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}
