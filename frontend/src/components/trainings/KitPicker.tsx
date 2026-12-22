/**
 * Where you train (21 Nov 2026): Gym, Home, Travel, or Mine — the equipment
 * the person ticks themselves. Shown on the plan card in Holo's chat and in
 * the workout; the plan's moves swap to fit (trainings/kit.ts).
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useLux } from '@/components/lux/kit';
import { KIT_ITEMS, useTrainingKit, type KitMode } from '@/trainings/kit';

const MODES: KitMode[] = ['gym', 'home', 'travel', 'mine'];

export const KitPicker: React.FC<{ testID?: string; compact?: boolean }> = ({ testID = 'kit', compact }) => {
  const { t } = useTranslation();
  const p = useLux();
  const mode = useTrainingKit((s) => s.mode);
  const mine = useTrainingKit((s) => s.mine ?? []);
  const setMode = useTrainingKit((s) => s.setMode);
  const toggleItem = useTrainingKit((s) => s.toggleItem);
  const onText = p.dark ? '#062523' : '#FFFFFF';

  return (
    <View testID={testID}>
      <View style={[styles.row, { borderColor: p.line }]}>
        {MODES.map((m) => {
          const on = mode === m;
          return (
            <TouchableOpacity
              key={m}
              onPress={() => setMode(m)}
              style={[styles.seg, compact && styles.segCompact, on && { backgroundColor: p.teal }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              testID={`${testID}-${m}`}
            >
              <Text style={[styles.segText, compact && styles.segTextCompact, { color: on ? onText : p.soft }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {t(`trainings.kit.${m}`)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {mode === 'mine' ? (
        <View style={styles.mine} testID={`${testID}-items`}>
          <Text style={[styles.hint, { color: p.muted }]}>{t('trainings.kit.mine_hint')}</Text>
          <View style={styles.chips}>
            {KIT_ITEMS.map((item) => {
              const on = mine.includes(item);
              return (
                <TouchableOpacity
                  key={item}
                  onPress={() => toggleItem(item)}
                  style={[styles.chip, { borderColor: on ? p.teal : p.line, backgroundColor: on ? (p.dark ? 'rgba(46,196,182,0.16)' : 'rgba(31,168,155,0.10)') : 'transparent' }]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  testID={`${testID}-item-${item}`}
                >
                  <Text style={[styles.chipText, { color: on ? p.tealSoft : p.soft }]}>{t(`trainings.kit.item.${item}`)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', padding: 4, borderRadius: 999, borderWidth: 1 },
  seg: { flex: 1, height: 36, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segCompact: { height: 30 },
  segText: { fontSize: 14, fontWeight: '600' },
  segTextCompact: { fontSize: 12 },
  mine: { marginTop: 10 },
  hint: { fontSize: 12, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, height: 30, borderRadius: 15, borderWidth: 1, justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '500' },
});
