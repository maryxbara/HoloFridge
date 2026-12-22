/**
 * Feedback Email Service
 *
 * Delivers in-app user feedback (post-action ratings + the monthly UX
 * questionnaire) to the Holo Fridge Gmail inbox.
 *
 * Transport: Gmail SMTP via nodemailer. Credentials are read from env:
 *   - FEEDBACK_GMAIL_USER          (the Gmail address that sends the mail)
 *   - FEEDBACK_GMAIL_APP_PASSWORD  (a Gmail "App Password", NOT the account password)
 *   - FEEDBACK_EMAIL_TO            (optional recipient override)
 *
 * If credentials are missing the service degrades gracefully: it logs the
 * feedback (so it is never silently lost) and reports that mail was skipped,
 * instead of throwing. This keeps the client UX working even before SMTP is
 * configured in the deployment environment.
 */

import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

/** Default inbox — the project Gmail. */
const DEFAULT_FEEDBACK_EMAIL = 'fridgeholo@gmail.com';

export interface FeedbackAnswer {
  /** The questionnaire question text (already localized on the client). */
  question: string;
  /** Rating 1-5 (optional for free-text-only answers). */
  rating?: number | null;
  /** Optional free-text answer. */
  text?: string | null;
}

export interface FeedbackPayload {
  /** Which flow triggered the feedback. */
  type:
    | 'scan'
    | 'pricing'
    | 'holo_help'
    | 'recipe'
    | 'monthly_survey'
    | string;
  /** Human-readable title/prompt shown to the user (localized). */
  prompt?: string | null;
  /** Star rating 1-5 for single-question feedback forms. */
  rating?: number | null;
  /** Optional free-text comment. */
  comment?: string | null;
  /** Structured answers for multi-question surveys (monthly questionnaire). */
  answers?: FeedbackAnswer[];
  /** Two-letter app language the user was using. */
  language?: string | null;
  /** Client metadata for triage. */
  meta?: {
    appVersion?: string;
    platform?: string;
    userId?: string | null;
    isGuest?: boolean;
    /** free / standard / premium, for a verified account. */
    plan?: string;
    /** Whole days since the account was created, for a verified account. */
    accountAgeDays?: number;
  } | null;
}

let cachedTransporter: Transporter | null = null;
let transporterUnavailable = false;

/** Also used by the welcome email (welcomeEmailService). */
export function getFeedbackTransporter(): Transporter | null {
  return getTransporter();
}

/** "Holo Fridge <address>" for letters to members. */
export function feedbackFromAddress(): string {
  return `Holo Fridge <${env.FEEDBACK_GMAIL_USER ?? DEFAULT_FEEDBACK_EMAIL}>`;
}

function getTransporter(): Transporter | null {
  if (transporterUnavailable) return null;
  if (cachedTransporter) return cachedTransporter;

  const user = env.FEEDBACK_GMAIL_USER;
  const pass = env.FEEDBACK_GMAIL_APP_PASSWORD;

  if (!user || !pass) {
    transporterUnavailable = true;
    return null;
  }

  cachedTransporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass: pass.replace(/\s+/g, '') }, // App passwords are shown with spaces; strip them.
  });
  return cachedTransporter;
}

const TYPE_LABELS: Record<string, string> = {
  scan: 'Product scan / detection',
  pricing: 'Shopping list pricing',
  holo_help: 'Holo assistant help',
  recipe: 'Recipe',
  monthly_survey: 'Monthly UX questionnaire',
};

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stars(rating?: number | null): string {
  if (!rating || rating < 1) return '—';
  const full = Math.max(0, Math.min(5, Math.round(rating)));
  return `${'★'.repeat(full)}${'☆'.repeat(5 - full)} (${full}/5)`;
}

function buildSubject(payload: FeedbackPayload): string {
  const label = TYPE_LABELS[payload.type] ?? payload.type;
  if (payload.type === 'monthly_survey') {
    return `[Holo Feedback] Monthly UX questionnaire`;
  }
  const ratingPart = payload.rating ? ` — ${payload.rating}/5` : '';
  return `[Holo Feedback] ${label}${ratingPart}`;
}

function buildBodies(payload: FeedbackPayload): { text: string; html: string } {
  const label = TYPE_LABELS[payload.type] ?? payload.type;
  const lines: string[] = [];
  const htmlParts: string[] = [];

  htmlParts.push(
    `<h2 style="font-family:system-ui,Arial,sans-serif;color:#0D3B3C;margin:0 0 12px">Holo Fridge — user feedback</h2>`,
  );
  htmlParts.push(
    `<table style="font-family:system-ui,Arial,sans-serif;font-size:14px;color:#1a1a1a;border-collapse:collapse">`,
  );

  const row = (k: string, v: string) => {
    lines.push(`${k}: ${v}`);
    htmlParts.push(
      `<tr><td style="padding:4px 12px 4px 0;color:#6B7280;vertical-align:top">${escapeHtml(
        k,
      )}</td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`,
    );
  };

  row('Type', label);
  if (payload.prompt) row('Question', payload.prompt);
  if (payload.rating != null) row('Rating', stars(payload.rating));
  if (payload.language) row('Language', payload.language);
  if (payload.meta?.platform) row('Platform', payload.meta.platform);
  if (payload.meta?.appVersion) row('App version', payload.meta.appVersion);
  if (payload.meta?.userId) row('User ID', payload.meta.userId);
  if (payload.meta?.isGuest != null) row('Guest', payload.meta.isGuest ? 'yes' : 'no');
  if (payload.meta?.plan) row('Plan', payload.meta.plan);
  if (payload.meta?.accountAgeDays != null) {
    const days = payload.meta.accountAgeDays;
    row('Account age', `${days} ${days === 1 ? 'day' : 'days'}`);
  }
  row('Received', new Date().toISOString());

  htmlParts.push(`</table>`);

  if (payload.comment && payload.comment.trim()) {
    lines.push('', 'Comment:', payload.comment.trim());
    htmlParts.push(
      `<div style="margin-top:16px;font-family:system-ui,Arial,sans-serif"><div style="color:#6B7280;font-size:13px;margin-bottom:4px">Comment</div><blockquote style="margin:0;padding:10px 14px;background:#F5F7FA;border-left:3px solid #32C0B5;border-radius:6px;font-size:14px;color:#1a1a1a;white-space:pre-wrap">${escapeHtml(
        payload.comment.trim(),
      )}</blockquote></div>`,
    );
  }

  if (payload.answers && payload.answers.length > 0) {
    lines.push('', 'Answers:');
    htmlParts.push(
      `<div style="margin-top:16px;font-family:system-ui,Arial,sans-serif"><div style="color:#6B7280;font-size:13px;margin-bottom:6px">Answers</div>`,
    );
    for (const a of payload.answers) {
      const parts: string[] = [];
      if (a.rating != null) parts.push(stars(a.rating));
      if (a.text && a.text.trim()) parts.push(a.text.trim());
      const answerStr = parts.length ? parts.join(' — ') : '—';
      lines.push(`  • ${a.question}: ${answerStr}`);
      htmlParts.push(
        `<div style="margin-bottom:10px"><div style="font-size:14px;color:#1a1a1a;font-weight:600">${escapeHtml(
          a.question,
        )}</div><div style="font-size:14px;color:#32C0B5">${escapeHtml(answerStr)}</div></div>`,
      );
    }
    htmlParts.push(`</div>`);
  }

  return { text: lines.join('\n'), html: htmlParts.join('') };
}

export interface SendFeedbackResult {
  delivered: boolean;
  skipped?: boolean;
  reason?: string;
}

/**
 * Send a feedback payload to the Holo Fridge Gmail inbox.
 * Never throws — returns a result the route can relay to the client.
 */
export async function sendFeedbackEmail(
  payload: FeedbackPayload,
): Promise<SendFeedbackResult> {
  const to =
    env.FEEDBACK_EMAIL_TO || env.FEEDBACK_GMAIL_USER || DEFAULT_FEEDBACK_EMAIL;
  const { text, html } = buildBodies(payload);
  const subject = buildSubject(payload);

  const transporter = getTransporter();
  if (!transporter) {
    // No SMTP configured — log the feedback so it is never lost.
    logger.warn(
      { feedback: { subject, text } },
      'Feedback received but Gmail SMTP is not configured (set FEEDBACK_GMAIL_USER / FEEDBACK_GMAIL_APP_PASSWORD). Logging instead of emailing.',
    );
    return { delivered: false, skipped: true, reason: 'smtp_not_configured' };
  }

  try {
    await transporter.sendMail({
      from: `"Holo Fridge Feedback" <${env.FEEDBACK_GMAIL_USER}>`,
      to,
      subject,
      text,
      html,
    });
    logger.info({ type: payload.type }, 'Feedback email delivered');
    return { delivered: true };
  } catch (err) {
    logger.error({ err }, 'Failed to send feedback email');
    return { delivered: false, reason: 'send_failed' };
  }
}
