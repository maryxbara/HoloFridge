/**
 * Photos and PDFs on the trainer thread (Dec 2026).
 *
 * Pick → (photos: resize to 2000 px JPEG) → one-time upload target from the
 * backend → straight upload to the private `trainer-chat` bucket. The thread
 * send then carries the paths; the backend checks they are this user's own.
 */
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { apiClient } from '@/services/api';
import { supabase } from '@/services/supabase';
import { useAuthStore } from '@/store/useAuthStore';

const token = () => useAuthStore.getState().session?.access_token;
const LONG_EDGE = 2000;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_FILES = 6;

export type LocalAttachment = {
  key: string;
  uri: string;
  kind: 'image' | 'pdf';
  name: string;
  mime: 'image/jpeg' | 'application/pdf';
  size: number;
  width?: number | null;
  height?: number | null;
};

export type SentAttachment = { path: string; name: string; mime: string; size: number; width?: number | null; height?: number | null };

/** The PDF picker is a native module new in this build; an older binary simply has no PDF option. */
type DocPicker = { getDocumentAsync: (o: { type: string | string[]; copyToCacheDirectory?: boolean; multiple?: boolean }) => Promise<{ canceled: boolean; assets?: { uri: string; name: string; size?: number; mimeType?: string }[] | null }> };
let docPicker: DocPicker | null | undefined;
export function pdfPickerAvailable(): boolean {
  if (docPicker === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      docPicker = require('expo-document-picker') as DocPicker;
      if (typeof docPicker?.getDocumentAsync !== 'function') docPicker = null;
    } catch { docPicker = null; }
  }
  return docPicker != null;
}

const key = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

async function sizeOf(uri: string): Promise<number> {
  try { const info = await FileSystem.getInfoAsync(uri); return info.exists && 'size' in info ? Number(info.size) || 0 : 0; } catch { return 0; }
}

async function toJpeg(asset: { uri: string; width?: number; height?: number }): Promise<LocalAttachment> {
  const landscape = !asset.width || !asset.height || asset.width >= asset.height;
  const big = Math.max(asset.width ?? 0, asset.height ?? 0) > LONG_EDGE;
  const r = await ImageManipulator.manipulateAsync(asset.uri, big ? [{ resize: landscape ? { width: LONG_EDGE } : { height: LONG_EDGE } }] : [], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG });
  return { key: key(), uri: r.uri, kind: 'image', name: `photo-${new Date().toISOString().slice(0, 10)}.jpg`, mime: 'image/jpeg', size: await sizeOf(r.uri), width: r.width, height: r.height };
}

export async function pickPhotos(fromCamera: boolean, room: number): Promise<LocalAttachment[] | 'denied'> {
  const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return 'denied';
  const res = fromCamera
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: Math.max(1, room) });
  if (res.canceled || !res.assets?.length) return [];
  const out: LocalAttachment[] = [];
  for (const a of res.assets.slice(0, room)) out.push(await toJpeg(a));
  return out;
}

export async function pickPdfs(room: number): Promise<LocalAttachment[]> {
  if (!pdfPickerAvailable()) return [];
  const res = await docPicker!.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: room > 1 });
  if (res.canceled || !res.assets?.length) return [];
  const out: LocalAttachment[] = [];
  for (const a of res.assets.slice(0, room)) {
    out.push({ key: key(), uri: a.uri, kind: 'pdf', name: a.name || 'document.pdf', mime: 'application/pdf', size: a.size ?? (await sizeOf(a.uri)) });
  }
  return out;
}

async function bytesOf(uri: string): Promise<Blob | Uint8Array> {
  if (Platform.OS === 'web') return (await fetch(uri)).blob();
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Uploads one file; null when it did not go (the caller keeps it to retry). */
export async function uploadAttachment(a: LocalAttachment): Promise<SentAttachment | null> {
  if (a.size > MAX_FILE_BYTES) return null;
  const target = await apiClient.post<{ bucket: string; path: string; token: string }>('/api/bridge/thread/upload-url', { mime: a.mime, size: Math.max(1, a.size) }, token(), 15000, { userAction: true });
  if (!target.success || !target.data) return null;
  try {
    const body = await bytesOf(a.uri);
    const { error } = await supabase.storage.from(target.data.bucket).uploadToSignedUrl(target.data.path, target.data.token, body, { contentType: a.mime, upsert: false });
    if (error) return null;
    return { path: target.data.path, name: a.name, mime: a.mime, size: Math.max(1, a.size || (body as Uint8Array).length || 1), width: a.width ?? null, height: a.height ?? null };
  } catch {
    return null;
  }
}

export const fmtBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
