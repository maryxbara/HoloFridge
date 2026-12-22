/**
 * The only thing the app is allowed to say about a permission, and only once the
 * system dialog can no longer be shown (`canAskAgain === false`).
 *
 * There is deliberately no Allow and no Continue: by the time this renders,
 * asking again is a no-op and Settings is the only place the answer can still
 * change. That is what separates it from the card App Review 5.1.1(iv) rejected
 * in build 104 — that one stood in front of a prompt the user had never seen and
 * offered a Cancel that skipped it. "Not now" here dismisses a dead end, never a
 * pending prompt.
 *
 * One sentence per kind, no exclamation marks: a permission the user turned off
 * is a decision to respect, not a problem to react to.
 */

import React from 'react';
import { Linking, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

export type PermissionKind = 'camera' | 'microphone' | 'photos' | 'notifications';

const ICONS: Record<PermissionKind, React.ComponentProps<typeof Ionicons>['name']> = {
  camera: 'camera-outline',
  microphone: 'mic-outline',
  photos: 'images-outline',
  notifications: 'notifications-outline',
};

interface PermissionDeniedProps {
  kind: PermissionKind;
  /** Leaves the feature. Never a way to reach it without the permission. */
  onClose: () => void;
}

export const PermissionDenied: React.FC<PermissionDeniedProps> = React.memo(({ kind, onClose }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;

  const openSettings = () => {
    // Some Android builds reject rather than no-op, and a failed hand-off is
    // not worth an error on top of the sentence already on screen.
    Promise.resolve(Linking.openSettings()).catch(() => {});
  };

  return (
    <Card style={styles.card} padding={spacing['2xl']}>
      <Ionicons name={ICONS[kind]} size={64} color={colors.deepTurquoise} />
      <Text style={[styles.message, { color: colors.text }]}>{t(`permissions.${kind}`)}</Text>
      <Button
        title={t('permissions.openSettings')}
        onPress={openSettings}
        variant="primary"
        size="medium"
        style={styles.primary}
      />
      <Button
        title={t('permissions.notNow')}
        onPress={onClose}
        variant="ghost"
        size="medium"
        style={styles.ghost}
      />
    </Card>
  );
});

PermissionDenied.displayName = 'PermissionDenied';

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
  },
  message: {
    ...textStyles.body,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  primary: {
    marginTop: spacing.lg,
  },
  ghost: {
    marginTop: spacing.md,
  },
});
