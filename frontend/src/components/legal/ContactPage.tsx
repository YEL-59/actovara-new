'use client';

import { useState } from 'react';
import { CheckCircle2, Mail, MapPin, Phone, Building2 } from 'lucide-react';
import { Alert, Button, Card, Input, Select, Textarea } from '@/components/ui';
import { usePublicSiteState } from '@/lib/hooks/usePublicSite';
import { DEFAULT_CONTACT_TOPICS, DEFAULT_LEGAL_PAGES } from '@/lib/site-content';
import { bodyBlocks, LegalLoading, LegalShell } from './LegalPage';
import { contactService, isApiError } from '@/services';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Values = { name: string; email: string; company: string; topic: string; message: string; website: string };
type Errors = Partial<Record<keyof Values, string>>;
type Status = 'idle' | 'sending' | 'sent' | 'failed';

const EMPTY: Values = { name: '', email: '', company: '', topic: '', message: '', website: '' };

function validate(v: Values): Errors {
  const e: Errors = {};
  if (v.name.trim().length < 2) e.name = 'Enter your name.';
  if (!EMAIL_RE.test(v.email.trim())) e.email = 'Enter a valid email address.';
  if (!v.topic) e.topic = 'Choose the topic closest to your question.';
  if (v.message.trim().length < 10) e.message = 'Tell us a little more (at least 10 characters).';
  else if (v.message.length > 2000) e.message = 'Keep your message under 2,000 characters.';
  return e;
}

/** The Contact page: company details from the website content, and a form that sends the message to support. */
export function ContactPageView() {
  const { site, legalPages, ready } = usePublicSiteState();
  const page = legalPages.find((p) => p.slug === 'contact') ?? DEFAULT_LEGAL_PAGES.contact;
  const intro = bodyBlocks(page.body);
  const topics = site.contactTopics?.length ? site.contactTopics : DEFAULT_CONTACT_TOPICS;

  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>('idle');
  const [serverError, setServerError] = useState('');

  const details = [
    { icon: Building2, label: 'Company', value: site.companyName },
    { icon: MapPin, label: 'Address', value: site.registeredAddress },
    { icon: Mail, label: 'Email', value: site.supportEmail },
    { icon: Phone, label: 'Phone', value: site.phone },
  ].filter((d) => d.value);

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((p) => ({ ...p, [key]: value }));
    if (errors[key]) setErrors((p) => ({ ...p, [key]: undefined }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError('');
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      // Move focus to the first field that needs attention.
      const first = Object.keys(found)[0];
      document.getElementById(`contact-${first}`)?.focus();
      return;
    }
    setStatus('sending');
    try {
      await contactService.send({
        name: values.name.trim(),
        email: values.email.trim(),
        company: values.company.trim() || undefined,
        topic: values.topic,
        message: values.message.trim(),
        website: values.website,
      });
      setStatus('sent');
    } catch (err) {
      setStatus('failed');
      setServerError(
        isApiError(err) && err.statusCode < 500 && err.statusCode !== 0
          ? err.message
          : 'We could not send your message. Check your connection and try again, or email us directly.',
      );
    }
  }

  function reset() {
    setValues(EMPTY);
    setErrors({});
    setStatus('idle');
    setServerError('');
  }

  if (!ready) return <LegalLoading />;

  return (
    <LegalShell site={site} title={page.title} activeSlug="contact">
      <div className="grid gap-6 md:grid-cols-5">
        <Card padding="md" className="space-y-5 rounded-2xl border-white bg-white p-6 shadow-[0_24px_60px_-24px_rgba(15,34,61,0.35)] md:col-span-2 sm:p-7">
          <div className="space-y-3 text-[15px] leading-7 text-[#4b5b7a]">
            {intro.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          {details.length > 0 && (
            <dl className="space-y-4 border-t border-line pt-5">
              {details.map((d) => (
                <div key={d.label} className="flex gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8f0fd] text-[#1d4ed8]">
                    <d.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-meta font-semibold uppercase tracking-wide text-[#6b7b96]">{d.label}</dt>
                    <dd className="break-words text-sm font-medium text-[#00083d]">{d.value}</dd>
                  </div>
                </div>
              ))}
            </dl>
          )}
        </Card>

        <Card padding="md" className="rounded-2xl border-white bg-white p-6 shadow-[0_24px_60px_-24px_rgba(15,34,61,0.35)] md:col-span-3 sm:p-7">
          {status === 'sent' ? (
            <div role="status" className="flex flex-col items-start gap-4 py-6">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#e7f8ee] text-[#117a46]">
                <CheckCircle2 className="h-7 w-7" aria-hidden />
              </span>
              <div>
                <h2 className="text-xl font-bold text-[#00083d]">Thank you, your message has been sent</h2>
                <p className="mt-2 text-[15px] leading-7 text-[#4b5b7a]">
                  We will reply to {values.email.trim()} within two working days. Please do not send your password.
                </p>
              </div>
              <Button variant="secondary" onClick={reset}>
                Send another message
              </Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-[#00083d]">Send us a message</h2>
                <p className="mt-1 text-meta text-ink-muted">
                  Fields marked <span className="text-danger-600" aria-hidden="true">*</span> are required.
                </p>
              </div>

              {status === 'failed' && (
                <Alert tone="error" title="Message not sent" onDismiss={() => setStatus('idle')}>
                  {serverError}
                </Alert>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="contact-name"
                  label="Your name"
                  required
                  autoComplete="name"
                  value={values.name}
                  onChange={(e) => set('name', e.target.value)}
                  error={errors.name}
                  maxLength={100}
                />
                <Input
                  id="contact-email"
                  label="Work email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="name@company.co.uk"
                  value={values.email}
                  onChange={(e) => set('email', e.target.value)}
                  error={errors.email}
                />
              </div>
              <Input
                id="contact-company"
                label="Company"
                hint="Optional"
                autoComplete="organization"
                value={values.company}
                onChange={(e) => set('company', e.target.value)}
                maxLength={150}
              />
              <Select
                id="contact-topic"
                label="What is it about?"
                required
                placeholder="Choose a topic"
                options={topics.map((t) => ({ value: t, label: t }))}
                value={values.topic}
                onChange={(e) => set('topic', e.target.value)}
                error={errors.topic}
              />
              <Textarea
                id="contact-message"
                label="Message"
                required
                rows={6}
                placeholder="Tell us what happened and which page you were on. Do not include your password."
                value={values.message}
                onChange={(e) => set('message', e.target.value)}
                error={errors.message}
                hint={`${values.message.length}/2000`}
              />

              {/* Honeypot: hidden from people and screen readers. Bots that fill every field reveal themselves. */}
              <div aria-hidden="true" className="sr-only">
                <label>
                  Website
                  <input type="text" tabIndex={-1} autoComplete="off" value={values.website} onChange={(e) => set('website', e.target.value)} />
                </label>
              </div>

              <Button type="submit" size="lg" className="w-full" isLoading={status === 'sending'}>
                Send message
              </Button>
            </form>
          )}
        </Card>
      </div>
    </LegalShell>
  );
}
