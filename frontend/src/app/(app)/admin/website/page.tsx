'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Alert, Button, Card, Input, LoadingRegion, Skeleton, Textarea, useToast } from '@/components/ui';
import { PageHeader } from '@/components/layout/PageHeader';
import { AdminSiteData, SiteContentInput, siteContentService } from '@/services';
import { errorMessage } from '@/services/errors';
import { LEGAL_SLUGS, LegalPageContent, LegalSlug } from '@/lib/site-content';

type Form = Required<Omit<SiteContentInput, 'authHighlights' | 'contactTopics'>> & { authHighlights: string[]; contactTopicsText: string };

function toForm(site: AdminSiteData['site']): Form {
  return {
    companyName: site.companyName,
    registeredAddress: site.registeredAddress,
    supportEmail: site.supportEmail,
    phone: site.phone,
    footerText: site.footerText,
    authBadge: site.authBadge,
    authHeadline: site.authHeadline,
    authIntro: site.authIntro,
    authHighlights: [...site.authHighlights, '', '', ''].slice(0, 3),
    authFooterLine: site.authFooterLine,
    contactTopicsText: site.contactTopics.join('\n'),
  };
}

/** Platform admin: edits company details, footer, sign-in panel, logo and legal pages. Every save is audit-logged. */
export default function WebsiteContentPage() {
  const { toast } = useToast();
  const [data, setData] = useState<AdminSiteData | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [pages, setPages] = useState<Record<LegalSlug, LegalPageContent> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);

  const load = async () => {
    setLoadError(null);
    try {
      const res = await siteContentService.adminSite();
      setData(res.data);
      setForm(toForm(res.data.site));
      setPages(Object.fromEntries(res.data.legalPages.map((p) => [p.slug, p])) as Record<LegalSlug, LegalPageContent>);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loadError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Website content" />
        <Alert tone="error" title="Could not load website content" onRetry={() => void load()}>
          {loadError}
        </Alert>
      </div>
    );
  }
  if (!form || !pages || !data) {
    return (
      <LoadingRegion label="Loading website content">
        <div className="space-y-4">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </LoadingRegion>
    );
  }

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));
  const setHighlight = (index: number, value: string) =>
    setForm((f) => (f ? { ...f, authHighlights: f.authHighlights.map((h, i) => (i === index ? value : h)) } : f));

  async function saveSite(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const { contactTopicsText, ...rest } = form;
      const highlights = form.authHighlights.map((h) => h.trim()).filter(Boolean);
      const topics = contactTopicsText.split('\n').map((t) => t.trim()).filter(Boolean);
      await siteContentService.updateSite({ ...rest, authHighlights: highlights, contactTopics: topics });
      toast({ tone: 'success', title: 'Website content saved' });
      await load();
    } catch (err) {
      toast({ tone: 'error', title: 'Could not save', description: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  async function uploadLogo() {
    if (!logoFile) return;
    setLogoError(null);
    setSaving(true);
    try {
      await siteContentService.uploadLogo(logoFile);
      setLogoFile(null);
      toast({ tone: 'success', title: 'Logo saved' });
      await load();
    } catch (err) {
      setLogoError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function savePage(slug: LegalSlug) {
    const page = pages?.[slug];
    if (!page) return;
    setSaving(true);
    try {
      const res = await siteContentService.updateLegalPage(slug, { title: page.title, body: page.body });
      setPages((p) => (p ? { ...p, [slug]: res.data } : p));
      toast({ tone: 'success', title: `${res.data.title} saved` });
    } catch (err) {
      toast({ tone: 'error', title: 'Could not save', description: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Website content" description="Company details, footer, sign-in panel, logo and legal pages. Changes go live within five minutes." />

      <form onSubmit={saveSite} className="space-y-6">
        <Card padding="md" className="space-y-4">
          <h2 className="text-lg font-semibold text-ink">Company details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Company legal name" value={form.companyName} onChange={(e) => set('companyName', e.target.value)} maxLength={200} />
            <Input label="Support email" type="email" value={form.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} maxLength={254} />
            <Input label="Phone" value={form.phone} onChange={(e) => set('phone', e.target.value)} maxLength={40} />
            <Input label="Registered address" value={form.registeredAddress} onChange={(e) => set('registeredAddress', e.target.value)} maxLength={500} />
          </div>
          <Input label="Footer text" value={form.footerText} onChange={(e) => set('footerText', e.target.value)} maxLength={300} hint="Shown at the bottom of the public pages." />
        </Card>

        <Card padding="md" className="space-y-4">
          <h2 className="text-lg font-semibold text-ink">Sign-in panel</h2>
          <Input label="Badge" value={form.authBadge} onChange={(e) => set('authBadge', e.target.value)} maxLength={120} />
          <Input label="Headline" value={form.authHeadline} onChange={(e) => set('authHeadline', e.target.value)} maxLength={200} hint="Put *asterisks* around the words to show them in orange, e.g. Stay ahead of every *statutory duty*." />
          <Textarea label="Intro" value={form.authIntro} onChange={(e) => set('authIntro', e.target.value)} maxLength={400} rows={3} />
          <div className="space-y-3">
            <p className="text-sm font-medium text-ink">Highlights (up to three)</p>
            {form.authHighlights.map((h, i) => (
              <Input key={i} label={`Highlight ${i + 1}`} value={h} onChange={(e) => setHighlight(i, e.target.value)} maxLength={200} />
            ))}
          </div>
          <Input label="Bottom line" value={form.authFooterLine} onChange={(e) => set('authFooterLine', e.target.value)} maxLength={300} />
        </Card>

        <Card padding="md" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-ink">Contact form</h2>
              <p className="mt-1 text-sm text-ink-muted">The topics visitors can choose from. Their messages appear in the contact inbox.</p>
            </div>
            <Link href="/admin/contact-messages" className="focus-ring inline-flex min-h-[40px] items-center rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">
              Open contact inbox
            </Link>
          </div>
          <Textarea
            label="Topics"
            value={form.contactTopicsText}
            onChange={(e) => set('contactTopicsText', e.target.value)}
            rows={6}
            hint="One topic per line, up to ten. Each line can be up to 120 characters."
          />
        </Card>

        <div className="flex justify-end">
          <Button type="submit" isLoading={saving}>Save company, sign-in and contact details</Button>
        </div>
      </form>

      <Card padding="md" className="space-y-4">
        <h2 className="text-lg font-semibold text-ink">Logo</h2>
        <p className="text-sm text-ink-muted">PNG or WebP, 5 MB or smaller. {data.site.hasLogo ? 'A logo is set.' : 'No logo is set yet.'}</p>
        {data.site.logoUrl && (
          // The uploaded logo is shown as a plain image.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.site.logoUrl} alt="Current logo" className="h-12 w-auto" />
        )}
        {logoError && <Alert tone="error" title="Logo not saved">{logoError}</Alert>}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="file"
            accept="image/png,image/webp"
            onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)}
            className="text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-table-head file:px-3 file:py-2 file:font-semibold"
          />
          <Button type="button" variant="secondary" disabled={!logoFile} isLoading={saving} onClick={() => void uploadLogo()}>
            Upload logo
          </Button>
        </div>
      </Card>

      {LEGAL_SLUGS.map((slug) => {
        const page = pages[slug];
        return (
          <Card key={slug} padding="md" className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">{page.title}</h2>
            <Input
              label="Page title"
              value={page.title}
              maxLength={200}
              onChange={(e) => setPages((p) => (p ? { ...p, [slug]: { ...page, title: e.target.value } } : p))}
            />
            <Textarea
              label="Page text"
              value={page.body}
              maxLength={20000}
              rows={10}
              hint="Plain text. Leave a blank line between paragraphs. The sample notice is removed automatically once the text is approved."
              onChange={(e) => setPages((p) => (p ? { ...p, [slug]: { ...page, body: e.target.value } } : p))}
            />
            <div className="flex justify-end">
              <Button type="button" variant="secondary" isLoading={saving} onClick={() => void savePage(slug)}>
                Save {page.title.toLowerCase()}
              </Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
