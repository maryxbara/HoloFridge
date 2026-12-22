/**
 * A list proposal as changes (mockup `ctx-05-list-premium-diff`, 9 Oct): one
 * row per change — "Sardines → Sardines in olive oil", the reason and the
 * estimated price difference — with a switch, the total for the ones left on,
 * "Apply N changes" / "Keep my list", and the footnote that prices are
 * estimates. After applying, the small confirmation bubble with Undo
 * (`ctx-06-list-applied`).
 *
 * Nothing here touches the list: `onApply` hands the chosen items to the panel.
 */
import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { borderRadius, spacing } from '@/theme';
import { AnswerActions, AnswerLink, AnswerNote, useChatV2Palette } from './AnswerPrimitives';
import { changesTotal, signedMoney, type ListChange } from './listChanges';

export interface ListChangesCardProps {
  changes: ListChange[];
  /** Localizes a stored product name for display. */
  displayName: (name: string) => string;
  /** Formats minor units in the user's currency ("€1.20"). */
  formatMinor: (minor: number) => string;
  onApply: (enabled: ListChange[]) => void;
  onKeep: () => void;
  busy?: boolean;
  /** The footnote: "Estimated prices · calibrated with 3 shops you entered". */
  note: string;
  testID?: string;
}

function amountText(quantity: number | null | undefined, unit: string | null | undefined): string {
  if (typeof quantity !== 'number' || quantity <= 0) return '';
  const q = Number.isInteger(quantity) ? String(quantity) : String(Math.round(quantity * 10) / 10);
  return unit ? `${q} ${unit}` : q;
}

export const ListChangesCard: React.FC<ListChangesCardProps> = ({ changes, displayName, formatMinor, onApply, onKeep, busy = false, note, testID = 'list-changes' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const [enabled, setEnabled] = React.useState<Set<string>>(() => new Set(changes.map((c) => c.id)));
  const total = changesTotal(changes, enabled);

  const toggle = (id: string, on: boolean) =>
    setEnabled((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <View testID={testID}>
      <View style={styles.rows}>
        {changes.map((change, index) => {
          const before = change.before ? displayName(change.before.name) : '';
          const after = change.after ? displayName(change.after.name) : '';
          const afterAmount = change.after ? amountText(change.after.quantity, change.after.unit) : '';
          const afterLabel = change.kind === 'update' && afterAmount ? `${after} · ${afterAmount}` : after;
          const detail = [change.reason, change.deltaMinor != null ? signedMoney(change.deltaMinor, formatMinor) : ''].filter(Boolean).join(' · ');
          const on = enabled.has(change.id);
          return (
            <View key={change.id} style={[styles.row, index < changes.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.hairline }, !on && styles.rowOff]} testID={`${testID}-row-${index}`}>
              <View style={[styles.box, { backgroundColor: p.rowSurface }]}>
                <HoloEmoji name={change.after?.name ?? change.before?.name ?? ''} size={22} />
              </View>
              <View style={styles.text}>
                <Text style={[styles.title, { color: p.text }]} numberOfLines={2}>
                  {change.kind === 'remove' ? (
                    <>
                      <Text style={{ color: p.muted, textDecorationLine: 'line-through' }}>{before}</Text>
                      {` · ${t('holoChatV2.scoped.removed')}`}
                    </>
                  ) : change.kind === 'add' ? (
                    <>
                      <Text style={{ color: p.muted }}>{`${t('holoChatV2.scoped.added')} → `}</Text>
                      <Text style={styles.titleStrong}>{afterLabel}</Text>
                    </>
                  ) : (
                    <>
                      <Text style={{ color: p.muted }}>{`${before} → `}</Text>
                      <Text style={styles.titleStrong}>{afterLabel}</Text>
                    </>
                  )}
                </Text>
                {detail ? (
                  <Text style={[styles.detail, { color: p.muted }]} numberOfLines={2}>
                    {change.reason ? change.reason : null}
                    {change.reason && change.deltaMinor != null ? ' · ' : null}
                    {change.deltaMinor != null ? <Text style={{ color: change.deltaMinor > 0 ? p.warn : p.primary, fontWeight: '600' }}>{signedMoney(change.deltaMinor, formatMinor)}</Text> : null}
                  </Text>
                ) : null}
              </View>
              <Switch
                value={on}
                onValueChange={(v) => toggle(change.id, v)}
                disabled={busy}
                trackColor={{ true: p.primary, false: p.rowSurfaceStrong }}
                thumbColor="#FFFFFF"
                ios_backgroundColor={p.rowSurfaceStrong}
                testID={`${testID}-toggle-${index}`}
              />
            </View>
          );
        })}
      </View>

      <View style={[styles.totals, { borderTopColor: p.hairline }]} testID={`${testID}-total`}>
        <Text style={[styles.totalsLabel, { color: p.text }]}>{t('holoChatV2.scoped.changes_count', { count: total.count })}</Text>
        {total.deltaMinor != null ? (
          <Text style={[styles.totalsDelta, { color: total.deltaMinor > 0 ? p.warn : p.primary }]}>{signedMoney(total.deltaMinor, formatMinor)}</Text>
        ) : null}
      </View>

      <AnswerActions
        primary={{
          label: t('holoChatV2.scoped.apply_changes', { count: total.count }),
          onPress: () => onApply(changes.filter((c) => enabled.has(c.id))),
          disabled: busy || total.count === 0,
          testID: `${testID}-apply`,
        }}
        secondary={{ label: t('holoChatV2.scoped.keep_list'), onPress: onKeep, disabled: busy, testID: `${testID}-keep` }}
      />
      <AnswerNote text={note} />
    </View>
  );
};

/* ------------------------------------------------------- applied bubble */

export interface AppliedChangesBubbleProps {
  text: string;
  onUndo?: () => void;
  undone?: boolean;
  testID?: string;
}

/** "✓ 3 items updated, your list is now about €12.10.  Undo" */
export const AppliedChangesBubble: React.FC<AppliedChangesBubbleProps> = ({ text, onUndo, undone = false, testID = 'applied-changes' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  return (
    <View style={styles.applied} testID={testID}>
      <View style={[styles.check, { backgroundColor: p.disc }]}>
        <Ionicons name="checkmark" size={16} color={p.primary} />
      </View>
      <Text style={[styles.appliedText, { color: p.text }]}>{text}</Text>
      {onUndo && !undone ? <AnswerLink label={t('holoChatV2.scoped.undo')} onPress={onUndo} testID={`${testID}-undo`} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  rows: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  rowOff: { opacity: 0.55 },
  box: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, lineHeight: 20 },
  titleStrong: { fontWeight: '700' },
  detail: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  totals: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
  totalsLabel: { fontSize: 15, fontWeight: '600' },
  totalsDelta: { fontSize: 17, fontWeight: '700' },
  applied: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  check: { width: 28, height: 28, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  appliedText: { flex: 1, fontSize: 15, lineHeight: 21 },
});
