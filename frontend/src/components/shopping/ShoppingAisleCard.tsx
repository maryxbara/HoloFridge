/**
 * One aisle (reference `shopping/01-main-week-card.jpg`): icon tile, aisle
 * name, item count, then the rows. Also used ungrouped for the plain list.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Card } from '@/components/ui/Card';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

export interface ShoppingAisleCardProps {
  title?: string;
  emoji?: string;
  countLabel?: string;
  children: React.ReactNode;
  testID?: string;
}

export const ShoppingAisleCard: React.FC<ShoppingAisleCardProps> = ({ title, emoji, countLabel, children, testID }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  return (
    <Card style={styles.card} padding={14}>
      <View testID={testID}>
        {title ? (
          <View style={styles.head}>
            {emoji ? (
              <View
                style={[
                  styles.tile,
                  {
                    backgroundColor: isLight ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)',
                    borderColor: isLight ? 'rgba(50, 192, 181, 0.22)' : 'rgba(64, 224, 208, 0.22)',
                  },
                ]}
              >
                {/* Bigger than the 20 pt row emoji so the aisle reads as the section (Mariia, 9 Oct). */}
                <HoloEmoji emoji={emoji} size={30} />
              </View>
            ) : null}
            <FitText style={[styles.title, { color: colors.text }]} numberOfLines={2}>
              {title}
            </FitText>
            {countLabel ? <Text style={[styles.count, { color: colors.textTertiary }]}>{countLabel}</Text> : null}
          </View>
        ) : null}
        {children}
      </View>
    </Card>
  );
};

const styles = StyleSheet.create({
  card: { marginBottom: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  tile: { width: 43, height: 43, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  // Card title / caption at the Home-widget and Profile-row scale (9 Oct).
  title: { ...textStyles.cardTitle, flex: 1 },
  count: { ...textStyles.caption, marginLeft: spacing.sm },
});
