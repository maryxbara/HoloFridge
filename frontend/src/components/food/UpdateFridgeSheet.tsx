/**
 * "Update fridge?" sheet (B5.6, S6a). Lists the fridge items a meal drew from
 * with current → after, a toggle per row, and a shortfall mark when the meal
 * used more than the fridge has. Save sends exactly the kept rows with the
 * versions from the preview and one Idempotency-Key; a 409 reloads the preview
 * and asks again. Skip changes nothing. Never auto-applies.
 *
 * The caller opens it with a meal id after the meal is logged (S6b photo flow,
 * or the "Update fridge" action on a meal row). The sheet renders nothing when
 * the preview has no mappable rows and tells the caller through `onDone`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { makeIdempotencyKey } from '@/kcal/mealsApi';
import { applyInventory, fetchInventoryPreview, type PreviewRow } from '@/kcal/stockApi';

export interface UpdateFridgeSheetProps {
  mealId: string | null;
  visible: boolean;
  /** `applied` true when the fridge changed, false on Skip / nothing to do */
  onDone: (result: { applied: boolean }) => void;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(n < 10 ? 2 : 1).replace(/\.?0+$/, '');
}

export const UpdateFridgeSheet: React.FC<UpdateFridgeSheetProps> = ({ mealId, visible, onDone }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';

  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const [kept, setKept] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const keyRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    if (!mealId) return;
    setLoading(true);
    setNotice(null);
    const res = await fetchInventoryPreview(mealId);
    setLoading(false);
    if (!res.ok) {
      onDone({ applied: false });
      return;
    }
    const mappable = res.data.filter((r) => r.decrement != null && r.decrement > 0);
    if (mappable.length === 0) {
      onDone({ applied: false });
      return;
    }
    setRows(res.data);
    setKept(Object.fromEntries(mappable.map((r) => [r.inventory_item_id, r.shortfall === 0])));
    keyRef.current = makeIdempotencyKey();
  }, [mealId, onDone]);

  useEffect(() => {
    if (visible && mealId) {
      setRows(null);
      void load();
    }
  }, [visible, mealId, load]);

  const selected = useMemo(() => (rows ?? []).filter((r) => r.decrement != null && r.decrement > 0 && kept[r.inventory_item_id]), [rows, kept]);

  const save = useCallback(async () => {
    if (!mealId || selected.length === 0 || saving) return;
    setSaving(true);
    setNotice(null);
    const key = keyRef.current ?? makeIdempotencyKey();
    keyRef.current = key;
    const res = await applyInventory(
      mealId,
      selected.map((r) => ({ inventory_item_id: r.inventory_item_id, version: r.version, decrement: Math.min(r.decrement!, r.current) })),
      key,
    );
    setSaving(false);
    if (res.ok) {
      onDone({ applied: true });
      return;
    }
    if (res.reason === 'conflict' || res.reason === 'negative') {
      setNotice(t('fridge.conflict'));
      keyRef.current = null;
      await load();
      return;
    }
    if (res.reason === 'invalid' || res.reason === 'not_found') keyRef.current = null;
    setNotice(res.reason === 'permission' ? t('fridge.permission') : res.reason === 'provider' ? t('error.provider') : t('fridge.save_failed'));
  }, [mealId, selected, saving, onDone, load, t]);

  if (!visible || !mealId || (!loading && rows === null)) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => onDone({ applied: false })}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => onDone({ applied: false })} accessibilityLabel={t('common.skip')} />
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
          <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
          <Text style={[styles.title, { color: colors.text }]}>{t('fridge.update_title')}</Text>
          <Text style={[styles.body, { color: colors.textSecondary }]}>{t('fridge.update_body')}</Text>

          {loading && !rows ? (
            <ActivityIndicator style={styles.spinner} color={colors.deepTurquoise} />
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
              {(rows ?? []).map((row) => {
                const mappable = row.decrement != null && row.decrement > 0;
                const on = mappable && !!kept[row.inventory_item_id];
                const after = mappable ? Math.max(0, row.current - row.decrement!) : row.current;
                return (
                  <View key={row.inventory_item_id} style={[styles.row, { borderBottomColor: colors.cardBorder }]}>
                    <View style={styles.rowText}>
                      <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                        {row.name}
                      </Text>
                      <Text style={[styles.rowMeta, { color: colors.textTertiary }]} numberOfLines={1}>
                        {mappable
                          ? `${fmt(row.current)} → ${fmt(after)} ${row.unit}`
                          : t('fridge.no_unit', { unit: row.unit })}
                        {row.shortfall > 0 ? ` · ${t('fridge.shortfall', { amount: fmt(row.shortfall), unit: row.unit })}` : ''}
                      </Text>
                    </View>
                    <Switch
                      value={on}
                      disabled={!mappable || saving}
                      onValueChange={(v) => setKept((k) => ({ ...k, [row.inventory_item_id]: v }))}
                      thumbColor={on ? colors.deepTurquoise : isLight ? '#f4f3f4' : '#666'}
                      trackColor={{ false: isLight ? '#D0D0D0' : 'rgba(255, 255, 255, 0.1)', true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)' }}
                      ios_backgroundColor={isLight ? '#D0D0D0' : undefined}
                      accessibilityLabel={row.name}
                      testID={`fridge-toggle-${row.inventory_item_id}`}
                    />
                  </View>
                );
              })}
            </ScrollView>
          )}

          {notice ? <Text style={[styles.notice, { color: colors.textSecondary }]}>{notice}</Text> : null}

          <View style={styles.actions}>
            <Button title={t('common.skip')} variant="secondary" onPress={() => onDone({ applied: false })} disabled={saving} style={styles.action} />
            <Button title={t('common.save')} onPress={save} loading={saving} disabled={saving || loading || selected.length === 0} style={styles.action} />
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing['2xl'],
    maxHeight: '80%',
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: borderRadius.round, opacity: 0.4, marginBottom: spacing.md },
  title: { ...textStyles.h3, fontWeight: '600' },
  body: { ...textStyles.body, marginTop: spacing.xs },
  spinner: { marginVertical: spacing.xl },
  list: { marginTop: spacing.md },
  listContent: { paddingBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
  rowText: { flex: 1, minWidth: 0, marginRight: spacing.md },
  rowName: { ...textStyles.body, fontWeight: '600' },
  rowMeta: { ...textStyles.caption, marginTop: 2 },
  notice: { ...textStyles.caption, marginTop: spacing.md, textAlign: 'center' },
  actions: { flexDirection: 'row', marginTop: spacing.lg },
  action: { flex: 1, marginHorizontal: spacing.xs },
});
