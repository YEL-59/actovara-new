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
  /** Short headline shown inside the email. */
  title: string;
  greeting: string;
  lines: string[];
  /** Label and value rows, shown as a table in HTML and as plain lines in text. */
  details?: Array<[string, string]>;
  /** Small note under the details, such as an expiry warning. */
  note?: string;
  button: string;
  url: string;
  unsubscribeUrl?: string;
}

const CONTENT: { [K in EmailKind]: (data: EmailData[K]) => Content } = {
  invite: (d) => ({
    subject: `You have been invited to ${d.organisationName} on Actovara`,
    title: `Join ${d.organisationName}`,
    greeting: `Hello ${d.name},`,
    lines: [`You have been invited to join ${d.organisationName} on Actovara. Accept the invitation to set your password and sign in.`],
    note: 'This link works once and expires after 7 days.',
    button: 'Accept invitation',
    url: d.url,
  }),
  password_reset: (d) => ({
    subject: 'Reset your Actovara password',
    title: 'Reset your password',
    greeting: `Hello ${d.name},`,
    lines: ['We received a request to reset your password. Choose a new password using the button below.'],
    note: 'This link works once and expires after 60 minutes. If you did not ask for it, you can ignore this email.',
    button: 'Reset password',
    url: d.url,
  }),
  action_external: (d) => ({
    subject: `Action ${d.reference} from ${d.organisationName}: ${d.title}`,
    title: 'You have an action to review',
    greeting: `Hello ${d.contactName},`,
    lines: [`${d.organisationName} has sent you an action for ${d.propertyName}.`, ...(d.message ? [`Message: ${d.message}`] : [])],
    details: [
      ['Reference', d.reference],
      ['Action', d.title],
      ['Property', d.propertyName],
    ],
    note: `This link is private to you and expires on ${d.expiresOn}.`,
    button: 'View action',
    url: d.url,
  }),
  action_assigned: (d) => ({
    subject: `Action ${d.reference} assigned to you`,
    title: 'An action has been assigned to you',
    unsubscribeUrl: d.unsubscribeUrl,
    greeting: `Hello ${d.name},`,
    lines: ['Please review the action below and update its progress.'],
    details: [
      ['Reference', d.reference],
      ['Action', d.title],
      ['Property', d.propertyName],
      ['Due', d.dueDate],
    ],
    button: 'Open action',
    url: d.url,
  }),
  action_overdue: (d) => ({
    subject: `Action ${d.reference} is overdue`,
    title: 'An action is overdue',
    unsubscribeUrl: d.unsubscribeUrl,
    greeting: `Hello ${d.name},`,
    lines: ['This action is past its due date. Please update it or ask for it to be reviewed.'],
    details: [
      ['Reference', d.reference],
      ['Action', d.title],
      ['Property', d.propertyName],
      ['Was due', d.dueDate],
    ],
    button: 'Open action',
    url: d.url,
  }),
  cert_expiry: (d) => ({
    subject: `${d.documentType} for ${d.propertyName} expires ${d.days === 0 ? 'today' : `in ${d.days} day${d.days === 1 ? '' : 's'}`}`,
    title: 'A certificate is due to expire',
    unsubscribeUrl: d.unsubscribeUrl,
    greeting: `Hello ${d.name},`,
    lines: [`A document recorded for ${d.propertyName} is due to expire. Upload a renewal before the expiry date.`],
    details: [
      ['Document', d.documentType],
      ['Property', d.propertyName],
      ['Expires', d.expiryDate],
      ['Days left', d.days === 0 ? 'Today' : String(d.days)],
    ],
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
  const details = (content.details ?? []).map(([label, value]) => `${label}: ${value}`);
  const footer = stop ? ['', `Stop reminder emails: ${stop}`] : [];
  const text = [
    content.title,
    '',
    content.greeting,
    '',
    ...content.lines,
    ...(details.length ? ['', ...details] : []),
    ...(content.note ? ['', content.note] : []),
    '',
    `${content.button}: ${content.url}`,
    '',
    'Actovara',
    'Know. Act. Prove.',
    ...footer,
  ].join('\n');
  return { subject: singleLine(content.subject), text, html: renderHtml(kind, content) };
}

const LABELS: Record<EmailKind, string> = {
  invite: 'Invitation',
  password_reset: 'Password reset',
  action_external: 'Action request',
  action_assigned: 'Action assigned',
  action_overdue: 'Overdue action',
  cert_expiry: 'Certificate expiry',
};

/**
 * Colours and logo from the web app (frontend/tailwind.config.ts and public/images/brand).
 * The logo is served from the public site, so it shows in mail apps that allow images.
 */
const C = {
  canvas: '#F7F9FC',
  surface: '#FFFFFF',
  line: '#E5E9EF',
  tableHead: '#F0F2F5',
  ink: '#0F172A',
  muted: '#5B6576',
  subtle: '#66707F',
  brand50: '#E2EDFB',
  brand600: '#1D58B0',
  brand700: '#174A94',
  warn50: '#FEF7E8',
  warn700: '#8A4B00',
};
const FONT = "Inter, 'Segoe UI', Roboto, Arial, Helvetica, sans-serif";
// Plain http until the site has HTTPS: an https image URL with no valid certificate shows as a broken image.
// Switch to https://www.actovara.com/... once the certificate is live.
const LOGO_URL = 'http://www.actovara.com/images/brand/actovara-logo-horizontal.png';

function renderHtml(kind: EmailKind, content: Content): string {
  const url = escapeHtml(content.url);
  const preheader = content.lines[0] ?? content.title;

  const details = content.details?.length
    ? [
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;border:1px solid ${C.line};border-radius:8px;border-collapse:separate;overflow:hidden">`,
        ...content.details.map(
          ([label, value], i) =>
            `<tr><td style="padding:11px 14px;width:34%;background:${C.tableHead};font-size:13px;font-weight:600;color:${C.muted};${i ? `border-top:1px solid ${C.line};` : ''}">${escapeHtml(label)}</td>` +
            `<td style="padding:11px 14px;font-size:14px;color:${C.ink};${i ? `border-top:1px solid ${C.line};` : ''}">${escapeHtml(value)}</td></tr>`,
        ),
        '</table>',
      ].join('')
    : '';

  const note = content.note
    ? `<p style="margin:0 0 20px;padding:12px 14px;border-radius:8px;background:${C.warn50};font-size:13px;line-height:1.5;color:${C.warn700}">${escapeHtml(content.note)}</p>`
    : '';

  const paragraphs = [
    `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${C.ink}">${escapeHtml(content.greeting)}</p>`,
    ...content.lines.map((line) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${C.ink}">${escapeHtml(line)}</p>`),
  ].join('');

  const stop = content.unsubscribeUrl
    ? `<p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:${C.subtle}"><a href="${escapeHtml(content.unsubscribeUrl)}" style="color:${C.subtle};text-decoration:underline">Stop reminder emails</a></p>`
    : '';

  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(content.title)}</title></head>`,
    `<body style="margin:0;padding:0;background:${C.canvas};font-family:${FONT};-webkit-font-smoothing:antialiased">`,
    // Hidden preview text shown next to the subject in the inbox.
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${escapeHtml(preheader)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.canvas}"><tr><td align="center" style="padding:32px 12px">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${C.surface};border:1px solid ${C.line};border-radius:12px;border-collapse:separate;overflow:hidden">`,

    // Brand header
    `<tr><td style="padding:24px 32px;border-bottom:1px solid ${C.line}">`,
    `<img src="${LOGO_URL}" alt="Actovara" width="180" height="35" style="display:block;border:0;outline:none;text-decoration:none;height:35px;width:180px;max-width:100%">`,
    '</td></tr>',

    // Body
    `<tr><td style="padding:32px">`,
    `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${C.brand50};font-size:12px;font-weight:600;color:${C.brand600};letter-spacing:0.2px">${escapeHtml(LABELS[kind])}</span>`,
    `<h1 style="margin:14px 0 18px;font-size:22px;line-height:1.3;font-weight:700;color:${C.ink}">${escapeHtml(content.title)}</h1>`,
    paragraphs,
    details,
    note,
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 24px"><tr><td style="border-radius:8px;background:${C.brand600}">`,
    `<a href="${url}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;line-height:1;color:#FFFFFF;text-decoration:none;border-radius:8px">${escapeHtml(content.button)}</a>`,
    '</td></tr></table>',
    `<p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:${C.subtle}">If the button does not work, copy this link into your browser:</p>`,
    `<p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all"><a href="${url}" style="color:${C.brand700}">${url}</a></p>`,
    '</td></tr>',

    // Footer
    `<tr><td style="padding:20px 32px;background:${C.canvas};border-top:1px solid ${C.line}">`,
    stop,
    `<p style="margin:0;font-size:12px;line-height:1.5;color:${C.subtle}">Actovara · Know. Act. Prove.</p>`,
    `<p style="margin:4px 0 0;font-size:12px;line-height:1.5;color:${C.subtle}">This message was sent automatically. Please do not reply to it.</p>`,
    '</td></tr>',

    '</table>',
    '</td></tr></table>',
    '</body></html>',
  ].join('');
}
