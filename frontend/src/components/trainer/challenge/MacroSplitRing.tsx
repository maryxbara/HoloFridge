import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useLux } from '@/components/lux/kit';

/**
 * A ring split by where the day's kcal come from (protein / fat / carbs at
 * 4 / 9 / 4), or — with `progress` — how much of one target is done.
 */
export const MacroSplitRing: React.FC<{
  size: number;
  stroke?: number;
  protein?: number;
  fat?: number;
  carbs?: number;
  progress?: number;
  value: string;
  caption: string;
  testID?: string;
}> = ({ size, stroke = 10, protein = 0, fat = 0, carbs = 0, progress, value, caption, testID }) => {
  const p = useLux();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const parts = progress != null
    ? [{ share: Math.max(0, Math.min(1, progress)), color: p.teal }]
    : (() => {
        const total = Math.max(1, protein * 4 + fat * 9 + carbs * 4);
        return [
          { share: (protein * 4) / total, color: p.teal },
          { share: (fat * 9) / total, color: p.gold },
          { share: (carbs * 4) / total, color: p.faint },
        ];
      })();
  let start = 0;
  return (
    <View style={{ width: size, height: size }} testID={testID}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={p.ring} strokeWidth={stroke} fill="none" />
        {parts.map((part, i) => {
          const len = part.share * c;
          const el = (
            <Circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={part.color}
              strokeWidth={stroke}
              fill="none"
              strokeDasharray={`${Math.max(0, len - (parts.length > 1 ? 2 : 0))} ${c}`}
              strokeDashoffset={-start}
              strokeLinecap={parts.length > 1 ? 'butt' : 'round'}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          );
          start += len;
          return el;
        })}
      </Svg>
      <View style={styles.center}>
        <Text style={[styles.value, { color: p.ink }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
        <Text style={[styles.caption, { color: p.muted }]} numberOfLines={2}>{caption}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  value: { fontSize: 22, fontWeight: '600', letterSpacing: -0.4 },
  caption: { fontSize: 11, textAlign: 'center', marginTop: 1 },
});
