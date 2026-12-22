/**
 * Set New Password Screen
 * Reached from a password recovery deep link, once the recovery session exists.
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  ScrollView,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { Button } from '@/components/ui/Button';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Logo } from '@/components/ui/Logo';
import { PulseGlow } from '@/components/ui/PulseGlow';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/useAuthStore';
import { supabase } from '@/services/supabase';
import { spacing, layout, textStyles } from '@/theme';

const MIN_PASSWORD_LENGTH = 6;

export const SetNewPasswordScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  const { setUser, setSession } = useAuthStore();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  // A link that expired or was already used leaves no session behind, so the
  // form would fail on submit. Say so up front instead.
  const [hasRecoverySession, setHasRecoverySession] = useState(true);
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();

  useEffect(() => {
    let cancelled = false;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (cancelled) return;
        if (!data?.session) {
          setHasRecoverySession(false);
          setErrorMessage(t('auth.resetSessionExpired'));
        }
      })
      .catch(() => {
        // Offline check is not proof the link is dead — let the user try.
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const handleBackToSignIn = async () => {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.warn('Sign out after password reset failed:', error);
    }
    setSession(null);
    setUser(null);
    navigation.navigate('Login' as never);
  };

  const handleSavePassword = async () => {
    if (!hasRecoverySession) {
      handleBackToSignIn();
      return;
    }

    if (!password || !confirmPassword) {
      setErrorMessage(t('auth.enterBothPasswords'));
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setErrorMessage(t('auth.passwordMinLength'));
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage(t('auth.passwordsDoNotMatch'));
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const { data, error } = await supabase.auth.updateUser({ password });
      if (error) throw error;

      if (data?.user) {
        setUser(data.user);
      }
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session) {
        setSession(sessionData.session);
      }

      setPassword('');
      setConfirmPassword('');
      setIsDone(true);
    } catch (error: any) {
      console.error('Set new password error:', error);
      const errorCode = error?.code || error?.error_code;

      if (errorCode === 'same_password') {
        setErrorMessage(t('auth.samePassword'));
      } else if (errorCode === 'weak_password') {
        setErrorMessage(t('auth.passwordMinLength'));
      } else if (error?.status === 401 || errorCode === 'session_not_found') {
        setHasRecoverySession(false);
        setErrorMessage(t('auth.resetSessionExpired'));
      } else {
        setErrorMessage(t('auth.updatePasswordError'));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const inputColors = {
    color: colors.scheme === 'light' ? '#000000' : '#FFFFFF',
    backgroundColor: colors.scheme === 'light' ? '#FFFFFF' : colors.charcoal,
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAwareScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          bounces={Platform.OS === 'ios'}
          overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
          keyboardShouldPersistTaps="always"
          keyboardDismissMode="on-drag"
          {...scrollProps}
        >
          <View style={styles.header}>
            <PulseGlow
              glowColor="#32C0B5"
              contentWidth={200}
              contentHeight={200}
              minRadius={25}
              maxRadius={50}
              minOpacity={0.5}
              maxOpacity={0.9}
            >
              <Logo size="large" style={styles.logo} />
            </PulseGlow>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {isDone ? t('auth.passwordUpdatedMessage') : t('auth.setNewPasswordSubtitle')}
            </Text>
          </View>

          <View
            style={[
              styles.formContainer,
              {
                backgroundColor: colors.scheme === 'light'
                  ? 'rgba(255, 255, 255, 0.85)'
                  : 'rgba(255, 255, 255, 0.08)',
                borderColor: colors.scheme === 'light'
                  ? 'rgba(255, 255, 255, 0.4)'
                  : 'rgba(255, 255, 255, 0.12)',
              },
            ]}
          >
            <View style={styles.formHeader}>
              <Text style={[styles.formTitle, { color: colors.text }]}>
                {isDone ? t('auth.passwordUpdatedTitle') : t('auth.setNewPasswordTitle')}
              </Text>
            </View>

            {errorMessage && (
              <View
                style={[
                  styles.errorContainer,
                  {
                    backgroundColor: colors.scheme === 'light'
                      ? 'rgba(255, 59, 48, 0.1)'
                      : 'rgba(255, 59, 48, 0.2)',
                  },
                ]}
              >
                <Text style={[styles.errorText, { color: '#FF3B30' }]}>
                  {errorMessage}
                </Text>
              </View>
            )}

            {isDone ? (
              <Button
                title={t('auth.continueToApp')}
                onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Main' as never }] })}
                variant="primary"
                size="medium"
                style={styles.submitButton}
              />
            ) : (
              <>
                {hasRecoverySession && (
                  <>
                    <View style={styles.passwordContainer}>
                      <TextInput
                        style={[
                          styles.input,
                          styles.passwordInput,
                          {
                            ...inputColors,
                            borderColor: errorMessage && !password ? '#FF3B30' : colors.divider,
                          },
                        ]}
                        placeholder={t('auth.newPassword')}
                        placeholderTextColor={colors.textSecondary}
                        value={password}
                        onChangeText={(text) => {
                          setPassword(text);
                          setErrorMessage(null);
                        }}
                        secureTextEntry={!showPassword}
                        editable={!isLoading}
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete={Platform.OS === 'android' ? 'password-new' : 'off'}
                        returnKeyType="next"
                        blurOnSubmit={false}
                        textContentType="newPassword"
                        importantForAutofill="yes"
                      />
                      <Pressable
                        style={styles.passwordToggle}
                        onPress={() => setShowPassword(!showPassword)}
                        disabled={isLoading}
                      >
                        <Ionicons
                          name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                          size={22}
                          color={colors.textSecondary}
                        />
                      </Pressable>
                    </View>

                    <View style={styles.passwordContainer}>
                      <TextInput
                        style={[
                          styles.input,
                          styles.passwordInput,
                          {
                            ...inputColors,
                            borderColor: errorMessage && !confirmPassword ? '#FF3B30' : colors.divider,
                          },
                        ]}
                        placeholder={t('auth.confirmPassword')}
                        placeholderTextColor={colors.textSecondary}
                        value={confirmPassword}
                        onChangeText={(text) => {
                          setConfirmPassword(text);
                          setErrorMessage(null);
                        }}
                        secureTextEntry={!showPassword}
                        editable={!isLoading}
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete={Platform.OS === 'android' ? 'password-new' : 'off'}
                        returnKeyType="done"
                        textContentType="newPassword"
                        onSubmitEditing={handleSavePassword}
                        importantForAutofill="yes"
                      />
                      <Pressable
                        style={styles.passwordToggle}
                        onPress={() => setShowPassword(!showPassword)}
                        disabled={isLoading}
                      >
                        <Ionicons
                          name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                          size={22}
                          color={colors.textSecondary}
                        />
                      </Pressable>
                    </View>

                    <Button
                      title={isLoading ? t('auth.savingPassword') : t('auth.savePassword')}
                      onPress={handleSavePassword}
                      variant="primary"
                      size="medium"
                      style={styles.submitButton}
                      disabled={isLoading}
                    />
                  </>
                )}

                <View style={styles.formLinks}>
                  <Pressable onPress={handleBackToSignIn} disabled={isLoading}>
                    <Text style={[styles.linkText, { color: colors.deepTurquoise }]}>
                      {t('auth.backToSignIn')}
                    </Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAwareScrollView>
        <ScrollArrows {...arrowProps} />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing['3xl'],
    paddingBottom: spacing['3xl'],
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing['4xl'],
  },
  logo: {
    width: 200,
    height: 200,
    borderRadius: 100,
    marginBottom: spacing['2xl'],
  },
  subtitle: {
    ...textStyles.body,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  formContainer: {
    borderRadius: 28,
    padding: spacing['2xl'],
    borderWidth: 1,
  },
  formHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing['2xl'],
  },
  formTitle: {
    ...textStyles.h3,
    flex: 1,
    marginRight: spacing.md,
  },
  input: {
    borderWidth: 1,
    borderRadius: 20,
    padding: spacing.lg,
    fontSize: 16,
    marginBottom: spacing.md,
    minHeight: 52,
  },
  passwordContainer: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: 50,
  },
  passwordToggle: {
    position: 'absolute',
    right: spacing.lg,
    top: 0,
    bottom: spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
    width: 40,
    zIndex: 1,
  },
  submitButton: {
    width: '100%',
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
  formLinks: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  linkText: {
    ...textStyles.caption,
  },
  errorContainer: {
    padding: spacing.md,
    borderRadius: 12,
    marginBottom: spacing.md,
  },
  errorText: {
    ...textStyles.caption,
    fontSize: 13,
    textAlign: 'center',
  },
});
