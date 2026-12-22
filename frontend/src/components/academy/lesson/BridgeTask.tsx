/**
 * V3 question 5, the bridge (LESSONS_SPEC.md screen 08): the lesson's cover,
 * the one action, one line from the track's teacher (Holo, or Legram for
 * nutrition and sport), or the guide's bridge line from the guide's teacher.
 * The primary button opens the real page from the allow-list, with the
 * teacher's hint waiting there (BridgeGuide); Done completes
 * the lesson, as the mission's Done does. Done does not wait for the action.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { BRIDGE_PAGE, openBridge } from '@/academy/v3/bridge';
import { isBridgeRoute } from '@/academy/v3/bridgeRoutes';
import type { Teacher } from '@/academy/poses';
import { HoloLine } from './LessonParts';
import { useCoverFallback } from '@/academy/v3/mediaFallback';

interface Props {
  route: string;
  /** The action, already in the user's language. */
  action: string;
  /** The cover's URL; null shows none. */
  cover: string | null;
  /** True once the lesson took the answer: the buttons go. */
  answered: boolean;
  onDone: () => void;
  teacher?: Teacher;
  /** The guide's bridge line; none says the default one. */
  line?: string;
  /** The lesson Holo's hint goes back to; none, and the hint only closes. */
  lessonId?: string | null;
  /** The lesson came from Preview; the hint goes back to it as one. */
  preview?: boolean;
  /** The action is done on its page: the open button goes and the action is ticked. */
  actionDone?: boolean;
}

export function BridgeTask({ route, action, cover, answered, onDone, teacher = 'holo', line, lessonId = null, preview = false, actionDone = false }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const nav = useNavigation<StackNavigationProp<RootStackParamList>>();
  const known = isBridgeRoute(route);
  const [showCover, onCoverError] = useCoverFallback(cover);

  return (
    <View style={styles.block} testID="academy-bridge">
      {showCover ? <Image source={{ uri: cover! }} style={styles.cover} contentFit="cover" accessibilityIgnoresInvertColors onError={onCoverError} testID="academy-bridge-cover" /> : null}
      <View style={styles.actionRow}>
        <Text style={[styles.action, { color: colors.text }]} accessibilityRole="header" testID="academy-bridge-action">
          {action}
        </Text>
        {actionDone ? <Ionicons name="checkmark" size={18} color={colors.deepTurquoise} accessibilityLabel={t('academy.v3.bridge.done')} testID="academy-bridge-action-done" /> : null}
      </View>
      <HoloLine text={actionDone ? t('academy.v3.bridge.done_line') : line ?? t('academy.v3.bridge.holo')} teacher={teacher} />
      {answered ? null : (
        <View style={styles.buttons}>
          {known && !actionDone ? (
            <View testID="academy-bridge-open">
              <Button title={t(`academy.v3.bridge.open.${BRIDGE_PAGE[route]}`)} onPress={() => openBridge(nav, route, { action, lessonId, who: teacher, preview })} />
            </View>
          ) : null}
          <View testID="academy-bridge-done">
            {actionDone ? (
              <Button title={t('academy.v3.bridge.done')} onPress={onDone} />
            ) : (
              <Button title={t('academy.v3.bridge.done')} variant="ghost" onPress={onDone} style={[styles.outline, { borderColor: colors.cardBorder }]} textStyle={{ color: colors.text }} />
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md },
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: borderRadius.large },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  action: { ...textStyles.bodyLarge, fontWeight: '700', flexShrink: 1 },
  buttons: { gap: spacing.md, marginTop: spacing.lg },
  outline: { borderWidth: 1 },
});
