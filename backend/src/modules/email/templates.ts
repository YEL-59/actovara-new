/** Every email has a plain-text and an HTML version. No wording implies that a property is legally compliant. */
export interface EmailData {
  invite: { name: string; organisationName: string; url: string };
  password_reset: { name: string; url: string };
  action_external: { contactName: string; organisationName: string; reference: string; title: string; propertyName: string; message?: string; expiresOn: string; url: string };
  action_assigned: { name: string; reference: string; title: string; propertyName: string; dueDate: string; url: string; unsubscribeUrl?: string };
  action_overdue: { name: string; reference: string; title: string; propertyName: string; dueDate: string; url: string; unsubscribeUrl?: string };
  cert_expiry: { name: string; documentType: string; propertyName: string; expiryDate: string; days: number; url: string; unsubscribeUrl?: string };
}

export type EmailKind = keyof EmailData;

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

interface Content {
  subject: string;
  greeting: string;
  lines: string[];
  button: string;
  url: string;
  unsubscribeUrl?: string;
}

const CONTENT: { [K in EmailKind]: (data: EmailData[K]) => Content } = {
  invite: (d) => ({
    subject: `You have been invited to ${d.organisationName} on Actovara`,
    greeting: `Hello ${d.name},`,
    lines: [`You have been invited to join ${d.organisationName} on Actovara.`, 'The link works once and expires after 7 days.'],
    button: 'Accept invitation',
    url: d.url,
  }),
  password_reset: (d) => ({
    subject: 'Reset your Actovara password',
    greeting: `Hello ${d.name},`,
    lines: ['We received a request to reset your password.', 'The link works once and expires after 60 minutes. If you did not ask for it, you can ignore this email.'],
    button: 'Reset password',
    url: d.url,
  }),
  action_external: (d) => ({
    subject: `Action ${d.reference} from ${d.organisationName}: ${d.title}`,
    greeting: `Hello ${d.contactName},`,
    lines: [
      `${d.organisationName} has sent you an action for ${d.propertyName}.`,
      `${d.reference}: ${d.title}`,
      ...(d.message ? [`Message: ${d.message}`] : []),
      `The link is private to you and expires on ${d.expiresOn}.`,
    ],
    button: 'View action',
    url: d.url,
  }),
  action_assigned: (d) => ({
    subject: `Action ${d.reference} assigned to you`,
    unsubscribeUrl: d.unsubscribeUrl,
    greeting: `Hello ${d.name},`,
    lines: [`${d.reference}: ${d.title}`, `Property: ${d.propertyName}`, `Due: ${d.dueDate}`],
    button: 'Open action',
    url: d.url,
  }),
  action_overdue: (d) => ({
    subject: `Action ${d.reference} is overdue`,
    unsubscribeUrl: d.unsubscribeUrl,
    greeting: `Hello ${d.name},`,
    lines: [`${d.reference}: ${d.title}`, `Property: ${d.propertyName}`, `It was due on ${d.dueDate}.`],
    button: 'Open action',
    url: d.url,
  }),
  cert_expiry: (d) => ({
    subject: `${d.documentType} for ${d.propertyName} expires ${d.days === 0 ? 'today' : `in ${d.days} day${d.days === 1 ? '' : 's'}`}`,
    unsubscribeUrl: d.unsubscribeUrl,
    greeting: `Hello ${d.name},`,
    lines: [`The ${d.documentType} recorded for ${d.propertyName} expires on ${d.expiryDate}.`],
    button: 'View property',
    url: d.url,
  }),
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A line break in a subject or address could inject extra headers. */
export const singleLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

export function renderEmail<K extends EmailKind>(kind: K, data: EmailData[K]): RenderedEmail {
  const content = (CONTENT[kind] as (d: EmailData[K]) => Content)(data);
  if (!/^https?:\/\//i.test(content.url)) throw new Error('Email links must be http or https.');
  const stop = content.unsubscribeUrl;
  const footer = stop ? ['', `Stop reminder emails: ${stop}`] : [];
  const text = [content.greeting, '', ...content.lines, '', `${content.button}: ${content.url}`, '', 'Actovara', ...footer].join('\n');
  const html = [
    '<!doctype html><html lang="en"><body style="font-family:Arial,sans-serif;color:#0f223d;line-height:1.5">',
    `<p>${escapeHtml(content.greeting)}</p>`,
    ...content.lines.map((line) => `<p>${escapeHtml(line)}</p>`),
    `<p><a href="${escapeHtml(content.url)}" style="display:inline-block;padding:10px 18px;background:#0f223d;color:#ffffff;border-radius:6px;text-decoration:none">${escapeHtml(content.button)}</a></p>`,
    '<p>Actovara</p>',
    stop ? `<p style="font-size:12px"><a href="${escapeHtml(stop)}">Stop reminder emails</a></p>` : '',
    '</body></html>',
  ].join('');
  return { subject: singleLine(content.subject), text, html };
}
