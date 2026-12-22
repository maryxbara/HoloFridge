import React, { useCallback, useState } from 'react';
import { HOME_GAP } from '@/theme/spacing';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { borderRadius } from '@/theme/borderRadius';
import { useAuthStore } from '@/store/useAuthStore';
import { fetchTrainerThread, type ThreadMessage } from '@/services/trainerApi';
import { latestUnreadCard, parseBody } from '@/components/trainer/thread/trainerThreadFormat';

function pillCopy(
  t: (k: string, o?: Record<string, unknown>) => string,
  name: string,
  last: ThreadMessage | null,
): string {
  if (last?.kind === 'card' && last.cardType === 'meal_plan') return t('trainer.pill.plan', { name });
  if (last?.kind === 'card' && last.cardType === 'recipe') return t('trainer.pill.recipe', { name });
  return t('trainer.pill.message', { name });
}

export const TrainerHomePill: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const signedIn = useAuthStore((s) => Boolean(s.session));
  const [line, setLine] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) {
        setLine(null);
        return;
      }
      let alive = true;
      (async () => {
        const thread = await fetchTrainerThread();
        if (!alive || !thread || thread.unreadCount < 1 || !thread.link) {
          if (alive) setLine(null);
          return;
        }
        const name = thread.link.trainerName?.trim() || t('trainer.plan.yourTrainer');
        const lastTrainer = [...thread.messages].reverse().find((m) => m.sender === 'trainer' && !m.readAt) ?? null;
        const card = latestUnreadCard(thread.messages);
        const title =
          card && parseBody(card).title
            ? t('trainer.pill.tapPreview', { title: parseBody(card).title })
            : null;
        if (alive) setLine(title ?? pillCopy(t, name, lastTrainer));
      })();
      return () => {
        alive = false;
      };
    }, [signedIn, t]),
  );

  if (!line) return null;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => (navigation as any).navigate('TrainerThread')}
      accessibilityRole="button"
      accessibilityLabel={line}
      style={[
        styles.pill,
        {
          backgroundColor: isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(255, 255, 255, 0.08)',
          borderColor: isLight ? 'rgba(50, 192, 181, 0.35)' : 'rgba(50, 192, 181, 0.45)',
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: colors.deepTurquoise }]} />
      <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.deepTurquoise} />
      <Text style={[styles.text, { color: colors.text }]} numberOfLines={2}>
        {line}
      </Text>
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    padding: spacing.base,
    marginBottom: HOME_GAP,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  text: {
    flex: 1,
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semiBold,
  },
});
