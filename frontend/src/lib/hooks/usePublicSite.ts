'use client';

import { useEffect, useState } from 'react';
import { siteContentService } from '@/services/site-content.service';
import { defaultPublicSite, PublicSiteData } from '@/lib/site-content';

let cached: Promise<PublicSiteData> | null = null;
/** Once the saved content has arrived, later pages use it straight away, with no flash of defaults. */
let resolved: PublicSiteData | null = null;

export interface PublicSiteState extends PublicSiteData {
  /** False until the saved content has loaded. Until then the values are defaults and must not be shown. */
  ready: boolean;
}

/**
 * Loads the public website content once per page load. Components that show text should wait for `ready`,
 * so the default sample wording is never shown before the content saved in the admin screen.
 */
export function usePublicSiteState(): PublicSiteState {
  const [data, setData] = useState<PublicSiteData | null>(resolved);

  useEffect(() => {
    if (resolved) {
      setData(resolved);
      return;
    }
    cached ??= siteContentService
      .publicSite()
      .then((res) => res.data)
      .catch(() => defaultPublicSite());
    let alive = true;
    cached.then((value) => {
      resolved = value;
      if (alive) setData(value);
    });
    return () => {
      alive = false;
    };
  }, []);

  const value = data ?? defaultPublicSite();
  return { ...value, ready: data !== null };
}

/** Same content as `usePublicSiteState`, for components that can show defaults safely (the sign-in panel). */
export function usePublicSite(): PublicSiteData {
  const { site, legalPages } = usePublicSiteState();
  return { site, legalPages };
}

/** Splits legal text into paragraphs on blank lines. Text is rendered as plain text, never as HTML. */
export function paragraphs(text: string): string[] {
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}
