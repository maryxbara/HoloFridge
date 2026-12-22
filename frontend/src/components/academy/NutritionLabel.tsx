/**
 * A real-looking food label for the label questions (25 Nov 2026, Mariia:
 * "show examples where it's written what"). Three looks, all drawn — no photos:
 *  - traffic: the UK-style front-of-pack strip (green / amber / red, per 100 g)
 *  - table:   the back-of-pack table with per 100 g, per serving and per pack
 *  - claim:   a front "light" badge next to the back table it has to match
 * Values are the examples the question talks about, so the picture and the
 * question always agree.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

type Level = 'low' | 'medium' | 'high';
const LIGHT: Record<Level, string> = { low: '#7CC68D', medium: '#F2C14E', high: '#E2715B' };

/** UK FSA per-100 g thresholds for food (sugar, fat, saturates, salt). */
export function level(nutrient: 'fat' | 'saturates' | 'sugars' | 'salt', g: number): Level {
  const t = { fat: [3, 17.5], saturates: [1.5, 5], sugars: [5, 22.5], salt: [0.3, 1.5] }[nutrient];
  return g <= t[0] ? 'low' : g > t[1] ? 'high' : 'medium';
}

type Row = { key: 'energy' | 'fat' | 'saturates' | 'sugars' | 'salt'; per100: number; unit: 'kcal' | 'g' };
export type LabelSpec =
  | { kind: 'traffic'; rows: Row[]; focus?: Row['key'] }
  | { kind: 'table'; rows: Row[]; serving: number; pack: number }
  | { kind: 'claim'; rows: Row[]; claimPct: number; focus?: Row['key'] };

/** The pictures for the three label cards; question index → picture. */
export const LABELS: Record<string, Partial<Record<number, LabelSpec>>> = {
  'sn-label-check': {
    0: { kind: 'traffic', focus: 'sugars', rows: [{ key: 'energy', per100: 412, unit: 'kcal' }, { key: 'fat', per100: 14, unit: 'g' }, { key: 'saturates', per100: 6.2, unit: 'g' }, { key: 'sugars', per100: 24, unit: 'g' }, { key: 'salt', per100: 0.4, unit: 'g' }] },
    2: { kind: 'traffic', focus: 'salt', rows: [{ key: 'energy', per100: 520, unit: 'kcal' }, { key: 'fat', per100: 31, unit: 'g' }, { key: 'saturates', per100: 3.1, unit: 'g' }, { key: 'sugars', per100: 1.2, unit: 'g' }, { key: 'salt', per100: 1.8, unit: 'g' }] },
  },
  'hc-label-pack': {
    0: { kind: 'table', serving: 30, pack: 375, rows: [{ key: 'energy', per100: 380, unit: 'kcal' }, { key: 'fat', per100: 6, unit: 'g' }, { key: 'sugars', per100: 18, unit: 'g' }, { key: 'salt', per100: 0.6, unit: 'g' }] },
    1: { kind: 'table', serving: 30, pack: 375, rows: [{ key: 'energy', per100: 380, unit: 'kcal' }, { key: 'sugars', per100: 18, unit: 'g' }] },
  },
  'hc-light-claims': {
    0: { kind: 'claim', claimPct: 30, focus: 'fat', rows: [{ key: 'energy', per100: 245, unit: 'kcal' }, { key: 'fat', per100: 14, unit: 'g' }, { key: 'sugars', per100: 4, unit: 'g' }] },
    1: { kind: 'claim', claimPct: 30, focus: 'energy', rows: [{ key: 'energy', per100: 380, unit: 'kcal' }, { key: 'fat', per100: 3, unit: 'g' }, { key: 'sugars', per100: 34, unit: 'g' }] },
  },
};

const fmt = (n: number, lang: string) => (Math.round(n * 10) / 10).toLocaleString(lang === 'ua' ? 'uk' : lang);

export function NutritionLabel({ spec, ink, soft, border, surface }: { spec: LabelSpec; ink: string; soft: string; border: string; surface: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const name = (k: Row['key']) => t(`academy.label.${k}`);
  const val = (r: Row, mult = 1) => `${fmt(r.per100 * mult, lang)}${r.unit === 'kcal' ? ' kcal' : ' g'}`;

  if (spec.kind === 'traffic') {
    return (
      <View style={[styles.wrap, { backgroundColor: surface, borderColor: border }]} testID="nutrition-label-traffic">
        <Text style={[styles.caption, { color: soft }]}>{t('academy.label.per100')}</Text>
        <View style={styles.strip}>
          {spec.rows.map((r) => {
            const lv = r.key === 'energy' ? null : level(r.key, r.per100);
            const focus = spec.focus === r.key;
            return (
              <View key={r.key} style={[styles.drop, { backgroundColor: lv ? LIGHT[lv] : surface, borderColor: focus ? ink : lv ? 'transparent' : border, borderWidth: focus ? 2 : 1 }]}>
                <Text style={[styles.dropName, { color: lv ? '#1B1B1B' : ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {name(r.key)}
                </Text>
                <Text style={[styles.dropVal, { color: lv ? '#1B1B1B' : ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {val(r)}
                </Text>
                {lv ? <Text style={styles.dropLevel}>{t(`academy.label.level.${lv}`)}</Text> : null}
              </View>
            );
          })}
        </View>
      </View>
    );
  }

  const table = (rows: Row[], cols: { head: string; mult: number }[], focus?: Row['key']) => (
    <View style={[styles.table, { borderColor: ink }]}>
      <View style={[styles.tr, styles.thead, { borderBottomColor: ink }]}>
        <Text style={[styles.th, styles.first, { color: ink }]}>{t('academy.label.title')}</Text>
        {cols.map((c) => (
          <Text key={c.head} style={[styles.th, { color: ink }]} numberOfLines={2}>
            {c.head}
          </Text>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.key} style={[styles.tr, { borderBottomColor: border }, focus === r.key && { backgroundColor: 'rgba(50,192,181,0.16)' }]}>
          <Text style={[styles.td, styles.first, { color: ink }]}>{name(r.key)}</Text>
          {cols.map((c) => (
            <Text key={c.head} style={[styles.td, { color: ink }]}>
              {val(r, c.mult)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );

  if (spec.kind === 'table') {
    return (
      <View style={[styles.wrap, { backgroundColor: surface, borderColor: border }]} testID="nutrition-label-table">
        {table(spec.rows, [
          { head: t('academy.label.per100'), mult: 1 },
          { head: t('academy.label.per_serving', { g: spec.serving }), mult: spec.serving / 100 },
          { head: t('academy.label.per_pack', { g: spec.pack }), mult: spec.pack / 100 },
        ])}
      </View>
    );
  }

  return (
    <View style={[styles.wrap, styles.claimRow, { backgroundColor: surface, borderColor: border }]} testID="nutrition-label-claim">
      <View style={[styles.badge, { borderColor: ink }]}>
        <Text style={[styles.badgeBig, { color: ink }]}>{t('academy.label.light')}</Text>
        <Text style={[styles.badgeSmall, { color: soft }]}>{t('academy.label.less', { pct: spec.claimPct })}</Text>
      </View>
      <View style={styles.flex}>{table(spec.rows, [{ head: t('academy.label.per100'), mult: 1 }], spec.focus)}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { borderWidth: 1, borderRadius: 18, padding: 12, marginBottom: 14 },
  caption: { fontSize: 11, fontWeight: '600', letterSpacing: 1.6, marginBottom: 8, textTransform: 'uppercase' },
  strip: { flexDirection: 'row', gap: 6 },
  drop: { flex: 1, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center' },
  dropName: { fontSize: 10.5, fontWeight: '600' },
  dropVal: { fontSize: 13, fontWeight: '700', marginTop: 3 },
  dropLevel: { fontSize: 9, fontWeight: '700', color: '#1B1B1B', marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.6 },
  table: { borderWidth: 1.5, borderRadius: 6, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, paddingVertical: 6 },
  thead: { borderBottomWidth: 1.5 },
  th: { flex: 1, fontSize: 10.5, fontWeight: '700', textAlign: 'right' },
  td: { flex: 1, fontSize: 12.5, textAlign: 'right' },
  first: { flex: 1.3, textAlign: 'left' },
  claimRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { width: 82, height: 82, borderRadius: 41, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  badgeBig: { fontSize: 17, fontWeight: '800', letterSpacing: 0.5 },
  badgeSmall: { fontSize: 10, textAlign: 'center', marginTop: 2, paddingHorizontal: 6 },
});
