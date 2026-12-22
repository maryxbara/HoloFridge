/**
 * Photos and PDFs on the trainer thread (Dec 2026).
 *
 * Files live in the private `trainer-chat` bucket:
 *   {userId}/out/{uuid}.{ext}   sent by the client from the app
 *   {userId}/in/{uuid}.{ext}    copied in from LEGRAM when the trainer sends one
 * The wire carries a signed link (7 days) so the other side can copy the file
 * into its own storage; the app always reads through short signed links (1 h).
 */

import { randomUUID } from 'node:crypto';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { ATTACHMENT_MIME, MAX_ATTACHMENT_BYTES, type MessageAttachment } from './contract.js';

export const CHAT_BUCKET = 'trainer-chat';
const WIRE_TTL_SEC = 7 * 24 * 3600;
const READ_TTL_SEC = 3600;
const EXT: Record<(typeof ATTACHMENT_MIME)[number], string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf',
};

export type AttachmentMime = (typeof ATTACHMENT_MIME)[number];
export const isAttachmentMime = (v: unknown): v is AttachmentMime => typeof v === 'string' && (ATTACHMENT_MIME as readonly string[]).includes(v);

const cleanName = (name: string) => name.replace(/[\u0000-\u001f\\/]+/g, ' ').trim().slice(0, 160) || 'file';

/** A one-time upload target for the app. */
export async function createUploadTarget(userId: string, mime: AttachmentMime): Promise<{ bucket: string; path: string; token: string } | null> {
  const path = `${userId}/out/${randomUUID()}.${EXT[mime]}`;
  const { data, error } = await supabase.storage.from(CHAT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    logger.error({ err: error, userId }, '[bridge] chat upload url failed');
    return null;
  }
  return { bucket: CHAT_BUCKET, path, token: data.token };
}

export type ClientAttachmentInput = { path: string; name: string; mime: string; size: number; width?: number | null; height?: number | null };

/**
 * The app's uploads, checked and signed for the wire. Only the user's own
 * `out/` files are accepted; anything else is dropped, never trusted.
 */
export async function prepareOutbound(userId: string, input: unknown): Promise<MessageAttachment[] | { error: string }> {
  if (input == null) return [];
  if (!Array.isArray(input) || input.length > 6) return { error: 'Up to 6 files per message' };
  const out: MessageAttachment[] = [];
  for (const raw of input as ClientAttachmentInput[]) {
    if (!raw || typeof raw.path !== 'string' || !raw.path.startsWith(`${userId}/out/`) || raw.path.includes('..')) return { error: 'Unknown file' };
    if (!isAttachmentMime(raw.mime)) return { error: 'Only photos and PDF files' };
    const size = Number(raw.size);
    if (!Number.isFinite(size) || size <= 0 || size > MAX_ATTACHMENT_BYTES) return { error: 'File is too large (20 MB max)' };
    const { data, error } = await supabase.storage.from(CHAT_BUCKET).createSignedUrl(raw.path, WIRE_TTL_SEC);
    if (error || !data?.signedUrl) return { error: 'The file did not upload. Try again.' };
    out.push({
      kind: raw.mime === 'application/pdf' ? 'pdf' : 'image',
      name: cleanName(String(raw.name ?? 'file')),
      mime: raw.mime,
      size: Math.round(size),
      url: data.signedUrl,
      path: raw.path,
      width: Number.isInteger(raw.width) ? raw.width : null,
      height: Number.isInteger(raw.height) ? raw.height : null,
    });
  }
  return out;
}

/**
 * A trainer's files, copied from LEGRAM's signed links into this user's `in/`
 * folder. A file that cannot be copied keeps its link (it still opens for 7 days).
 */
export async function copyInbound(userId: string, list: MessageAttachment[] | null | undefined): Promise<MessageAttachment[] | null> {
  if (!list?.length) return list ?? null;
  const out: MessageAttachment[] = [];
  for (const a of list) {
    try {
      if (!a.url || !/^https:\/\//.test(a.url)) { out.push({ ...a, path: null }); continue; }
      const res = await fetch(a.url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`fetch ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('too large');
      const path = `${userId}/in/${randomUUID()}.${EXT[a.mime]}`;
      const up = await supabase.storage.from(CHAT_BUCKET).upload(path, bytes, { contentType: a.mime, upsert: false });
      if (up.error) throw up.error;
      out.push({ ...a, path, url: null });
    } catch (err) {
      logger.warn({ err, userId }, '[bridge] could not copy a trainer attachment; keeping its link');
      out.push({ ...a, path: null });
    }
  }
  return out;
}

/** Bodies for the app: every stored file gets a fresh 1-hour link. */
export async function signBodies<T extends { body: Record<string, unknown> }>(rows: T[]): Promise<T[]> {
  const paths = rows.flatMap((r) => ((r.body?.attachments as MessageAttachment[] | null | undefined) ?? []).map((a) => a.path).filter((p): p is string => !!p));
  if (paths.length === 0) return rows;
  const { data } = await supabase.storage.from(CHAT_BUCKET).createSignedUrls([...new Set(paths)], READ_TTL_SEC);
  const url = new Map((data ?? []).filter((d) => d.path && d.signedUrl).map((d) => [d.path as string, d.signedUrl as string]));
  return rows.map((r) => {
    const atts = r.body?.attachments as MessageAttachment[] | null | undefined;
    if (!atts?.length) return r;
    return { ...r, body: { ...r.body, attachments: atts.map((a) => ({ ...a, url: (a.path && url.get(a.path)) || a.url })) } };
  });
}
