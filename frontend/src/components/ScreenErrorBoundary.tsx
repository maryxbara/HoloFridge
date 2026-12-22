/**
 * The error boundary around each tab and each stack screen. A crash stays on the
 * screen it happened on: Holo says so in one calm line and offers to try again,
 * while the tab bar and the other screens keep working. The error goes to Sentry
 * with the screen's name.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { StackActions } from '@react-navigation/native';

import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Button } from '@/components/ui/Button';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

function ScreenErrorFallback({ onRetry, onGoBack }: { onRetry: () => void; onGoBack?: () => void }) {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  return (
    <ScreenBackground>
      <View style={styles.center} testID="screen-error-fallback">
        <Text style={[styles.line, { color: colors.text }]} accessibilityRole="alert">
          {t('errors.screenCalm', 'Something went wrong here. The rest of Holo is fine.')}
        </Text>
        <Button title={t('errors.tryAgain', 'Try again')} onPress={onRetry} variant="primary" size="medium" style={styles.retry} />
        {onGoBack ? (
          <Button title={t('errors.goBack', 'Go back')} onPress={onGoBack} variant="ghost" size="medium" style={styles.goBack} />
        ) : null}
      </View>
    </ScreenBackground>
  );
}

/** Screens before the tabs exist: popTo('Main') from one of them would skip consent or sign-in. */
const BEFORE_THE_APP = new Set(['LanguageSelection', 'PrivacyConsent', 'Onboarding', 'Login', 'SetNewPassword']);

export type StackLayoutNavigation = {
  canGoBack: () => boolean;
  goBack: () => void;
  dispatch: (action: ReturnType<typeof StackActions.popTo>) => void;
};

/**
 * "Go back" for a crashed stack screen: back if there is somewhere to go, else to
 * the tabs. None on Main (its tabs have the tab bar), nor on a first screen
 * before the app.
 */
export function stackGoBack(name: string, navigation: StackLayoutNavigation): (() => void) | undefined {
  if (name === 'Main') return undefined;
  if (!navigation.canGoBack() && BEFORE_THE_APP.has(name)) return undefined;
  return () => (navigation.canGoBack() ? navigation.goBack() : navigation.dispatch(StackActions.popTo('Main')));
}

/** `onGoBack`: stack screens only, a way off the screen that crashed. Tabs have the tab bar. */
export function ScreenErrorBoundary({ name, onGoBack, children }: { name: string; onGoBack?: () => void; children: React.ReactNode }) {
  return (
    <ErrorBoundary name={name} renderFallback={(retry) => <ScreenErrorFallback onRetry={retry} onGoBack={onGoBack} />}>
      {children}
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing['2xl'],
  },
  line: {
    ...textStyles.body,
    textAlign: 'center',
  },
  retry: {
    marginTop: spacing.lg,
  },
  goBack: {
    marginTop: spacing.md,
  },
});
