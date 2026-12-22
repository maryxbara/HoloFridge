/**
 * Photos and PDFs inside a thread bubble (Dec 2026): photos as a soft rounded
 * grid that opens full screen; PDFs as a calm row that opens in the reader.
 */
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { fmtBytes } from '@/services/trainerAttachments';

export type ThreadAttachment = { kind: 'image' | 'pdf'; name: string; mime: string; size: number; url: string | null; path?: string | null; width?: number | null; height?: number | null };

export function attachmentsOf(body: Record<string, unknown>): ThreadAttachment[] {
  const a = body?.attachments;
  return Array.isArray(a) ? (a.filter((x) => x && typeof x === 'object' && (x as ThreadAttachment).kind) as ThreadAttachment[]) : [];
}

export function ThreadAttachments({ items, mine }: { items: ThreadAttachment[]; mine: boolean }) {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const { width, height } = useWindowDimensions();
  const [open, setOpen] = useState<string | null>(null);
  const photos = items.filter((a) => a.kind === 'image' && a.url);
  const pdfs = items.filter((a) => a.kind === 'pdf');
  const tile = photos.length === 1 ? 232 : 112;
  return (
    <View style={[styles.wrap, mine ? styles.end : styles.start]}>
      {photos.length > 0 ? (
        <View style={[styles.grid, { maxWidth: photos.length === 1 ? 232 : 232 }]}>
          {photos.map((p) => (
            <Pressable key={p.url!} onPress={() => setOpen(p.url)} accessibilityRole="imagebutton" accessibilityLabel={t('trainer.thread.attach.openPhoto')}>
              <Image source={{ uri: p.url! }} style={[styles.photo, { width: tile, height: photos.length === 1 ? Math.min(300, tile * ((p.height ?? 3) / (p.width ?? 4))) : tile }]} contentFit="cover" transition={200} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {pdfs.map((f, i) => (
        <TouchableOpacity
          key={`${f.name}-${i}`}
          disabled={!f.url}
          onPress={() => f.url && void WebBrowser.openBrowserAsync(f.url)}
          style={[styles.pdf, { backgroundColor: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.08)', borderColor: isLight ? 'rgba(50,192,181,0.28)' : 'rgba(94,214,203,0.30)' }]}
          accessibilityRole="button"
          accessibilityLabel={t('trainer.thread.attach.openPdf', { name: f.name })}
        >
          <View style={styles.pdfIcon}><Ionicons name="document-text" size={20} color="#1E9C93" /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[styles.pdfName, { color: colors.text }]}>{f.name}</Text>
            <Text style={[styles.pdfMeta, { color: colors.textTertiary }]}>PDF · {fmtBytes(f.size)}</Text>
          </View>
          <Ionicons name="open-outline" size={16} color={colors.textTertiary} />
        </TouchableOpacity>
      ))}
      <Modal visible={open != null} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={styles.viewer} onPress={() => setOpen(null)}>
          {open ? <Image source={{ uri: open }} style={{ width, height: height * 0.8 }} contentFit="contain" /> : null}
          <View style={styles.close}><Ionicons name="close" size={22} color="#fff" /></View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, marginBottom: 6 },
  start: { alignItems: 'flex-start' },
  end: { alignItems: 'flex-end' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  photo: { borderRadius: 18, backgroundColor: 'rgba(50,192,181,0.08)' },
  pdf: { flexDirection: 'row', alignItems: 'center', gap: 10, width: 240, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1 },
  pdfIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(50,192,181,0.12)' },
  pdfName: { fontSize: 14, fontWeight: '600' },
  pdfMeta: { fontSize: 12, marginTop: 2 },
  viewer: { flex: 1, backgroundColor: 'rgba(6,10,11,0.94)', alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', top: 56, right: 20, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
});
