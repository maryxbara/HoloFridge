/**
 * Login Screen
 * Authentication options: Apple, Google, Email — over the looping kitchen
 * video (see LoginVideoBackground). No guest option.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  Platform,
  ActivityIndicator,
  ScrollView,
  TouchableOpacity,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LoginVideoBackground } from './LoginVideoBackground';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { holoAlert } from '@/store/useHoloPromptStore';
import { TurnstileGate } from '@/components/auth/TurnstileGate';
import { isCaptchaError, type CaptchaHandle } from '@/services/captcha/turnstile';

// IMPORTANT: Use ONLY React Native's native ScrollView on this screen
// react-native-gesture-handler's ScrollView blocks TextInput focus on Android
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { useAuthStore } from '@/store/useAuthStore';
import { supabase } from '@/services/supabase';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { spacing, layout, textStyles } from '@/theme';
import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import Constants from 'expo-constants';

WebBrowser.maybeCompleteAuthSession();

// The same wordmark the Logo component shows, but the trimmed cut (also used
// for the launch screen): IMG_3197.png is a square with the lockup in its
// middle third, so `contain` rendered it small with transparent padding above.
// This asset is the lockup plus 6 % breathing room, aspect 1280:587.
const WORDMARK_SOURCE = require('../../../assets/splash-icon.png');

// Expo Go is not this app: it runs under its own bundle identifier
// (host.exp.Exponent) and contains only the native modules Expo ships. Both
// consequences break native federated sign-in and neither is fixable from JS:
//   - Apple issues its identity token with aud=host.exp.Exponent, which the
//     Supabase Apple provider rejects ("Unacceptable audience in id_token").
//   - RNGoogleSignin is absent, so requiring the module throws an Invariant
//     Violation that surfaces as a global fatal.
// Apple/Google therefore require a development build; email/password is
// unaffected and remains the way to sign in under Expo Go.
const isExpoGo =
  Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient';

// Native Google Sign-In configuration. When these client IDs are present the
// app uses the native Google account picker (shows "Holo Fridge", works on all
// devices) via signInWithIdToken. When absent, it falls back to the browser
// OAuth flow. The module is loaded lazily so web builds don't pull in native code.
const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || '';
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || '';
const isNativeGoogleConfigured =
  Platform.OS !== 'web' && !isExpoGo && GOOGLE_WEB_CLIENT_ID.length > 0;

let googleSignInConfigured = false;
// Returns the native module, or null if it isn't present in the running binary
// (e.g. an old build made before the library was added). Never throws, so a
// missing module cleanly falls back to the browser OAuth flow instead of
// crashing with "RNGoogleSignin could not be found".
const getNativeGoogleSignin = (): any | null => {
  try {
    const mod = require('@react-native-google-signin/google-signin');
    if (!mod?.GoogleSignin) return null;
    if (!googleSignInConfigured) {
      mod.GoogleSignin.configure({
        webClientId: GOOGLE_WEB_CLIENT_ID,
        iosClientId: GOOGLE_IOS_CLIENT_ID || undefined,
        scopes: ['email', 'profile'],
      });
      googleSignInConfigured = true;
    }
    return mod;
  } catch (_) {
    return null;
  }
};

// Rejects what a signup form realistically gets wrong: stray whitespace, a
// missing or repeated @, a domain with no dot, a one-letter TLD, and dots in
// illegal positions. Deliberately not an RFC 5322 parser — the confirmation
// email is what actually proves the address exists.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[a-zA-Z]{2,}$/;

const isValidEmail = (value: string): boolean => {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return false;
  if (trimmed.includes('..')) return false;
  const localPart = trimmed.split('@')[0];
  if (localPart.startsWith('.') || localPart.endsWith('.')) return false;
  return EMAIL_PATTERN.test(trimmed);
};

export const LoginScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  const { setUser, setSession } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingProvider, setLoadingProvider] = useState<'apple' | 'google' | 'email' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [isResendingConfirmation, setIsResendingConfirmation] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isAppleAvailable, setIsAppleAvailable] = useState(Platform.OS === 'ios');
  const [focusedField, setFocusedField] = useState<'email' | 'password' | null>(null);
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();
  const insets = useSafeAreaInsets();
  const captchaRef = useRef<CaptchaHandle>(null);

  // Each email request spends its own token: Turnstile tokens are single-use.
  // A widget that fails sends the request without one rather than blocking it:
  // Supabase is the gate, and answers captcha_failed only once its CAPTCHA
  // protection is on.
  const captchaToken = async (): Promise<string | undefined> => {
    try {
      return (await captchaRef.current?.getToken()) ?? undefined;
    } catch (error) {
      console.warn('[captcha] no token, sending without one:', (error as { code?: string })?.code);
      return undefined;
    }
  };

  // The hero handles the top inset itself so the wordmark can sit a little
  // inside it. Notch / Dynamic Island phones (inset >= 44) have room below the
  // cutout; a plain status bar (20–30pt) keeps its full inset so the wordmark
  // never touches the clock.
  const heroTopInset = insets.top >= 44 ? insets.top - spacing.sm : insets.top;

  useEffect(() => {
    if (Platform.OS === 'ios') {
      AppleAuthentication.isAvailableAsync().then(setIsAppleAvailable).catch(() => setIsAppleAvailable(false));
    }
  }, []);

  // Neither provider can succeed under Expo Go, so say so instead of letting
  // Apple fail on an audience mismatch or Google throw on a missing module.
  const notifyProviderNeedsDevBuild = (providerLabel: string) => {
    const message = t(
      'auth.providerNeedsDevBuild',
      'This only works in a development build of Holo Fridge, not in Expo Go. Sign in with email and password instead.',
    );
    setErrorMessage(message);
    holoAlert(providerLabel, message, [{ text: t('auth.ok') }]);
  };


  /**
   * Get redirect URL based on platform
   * 
   * Supabase Configuration Required:
   * - Site URL: https://holofridge.com
   * - Redirect URLs (add all):
   *   1. https://holofridge.com/auth/callback (for web production)
   *   2. holo-fridge://auth/callback (for native iOS/Android)
   *   3. http://localhost:8081/auth/callback (for local development web)
   * 
   * OAuth Providers:
   * - Enable Apple and Google in Supabase Dashboard > Authentication > Providers
   * - Configure client IDs and secrets for each provider
   */
  const getRedirectUrl = () => {
    if (Platform.OS === 'web') {
      // For web, use the current origin (works for both production and local dev)
      if (typeof window !== 'undefined' && window.location?.origin) {
        return `${window.location.origin}/auth/callback`;
      }
      return undefined;
    }
    // For native, use deep linking with app scheme
    // Format: holo-fridge://auth/callback (matches app.config.ts scheme)
    return 'holo-fridge://auth/callback';
  };

  /**
   * Email confirmation redirect. Always an HTTPS URL so the link opens a
   * hosted bridge page (backend /auth/callback) that:
   *  1) hands tokens to the app via holo-fridge://auth/callback (auto-login)
   *  2) shows a clear fallback if the app is not installed
   *
   * Must be listed in Supabase Auth → URL Configuration → Redirect URLs.
   */
  const getEmailRedirectUrl = () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.location?.origin) {
        return `${window.location.origin}/auth/callback`;
      }
    }
    return 'https://api.holofridge.com/auth/callback';
  };

  /**
   * Password reset redirect. Uses the same hosted bridge as confirmation, on a
   * separate path, so the app is handed the recovery session at
   * holo-fridge://auth/reset and can open the "set new password" screen instead
   * of signing the user straight in.
   *
   * Must be listed in Supabase Auth → URL Configuration → Redirect URLs.
   */
  const getPasswordResetRedirectUrl = () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.location?.origin) {
        return `${window.location.origin}/auth/reset`;
      }
    }
    return 'https://api.holofridge.com/auth/reset';
  };

  const handleResendConfirmation = async () => {
    if (!unconfirmedEmail || isResendingConfirmation) return;

    setIsResendingConfirmation(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: unconfirmedEmail,
        options: {
          emailRedirectTo: getEmailRedirectUrl(),
          captchaToken: await captchaToken(),
        },
      });

      if (error) throw error;

      holoAlert(
        t('auth.emailSentTitle'),
        t('auth.confirmationResentMessage'),
        [{ text: t('auth.ok') }]
      );
    } catch (error: any) {
      console.error('Resend confirmation error:', error);
      const isRateLimited = error?.code === 'over_email_send_rate_limit' || error?.status === 429;
      holoAlert(
        t('auth.errorTitle'),
        isCaptchaError(error) ? t('auth.captchaFailed') : isRateLimited ? t('auth.resendRateLimited') : t('auth.resendConfirmationError'),
        [{ text: t('auth.ok') }]
      );
    } finally {
      setIsResendingConfirmation(false);
    }
  };

  const handleEmailAuth = async () => {
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !password) {
      setErrorMessage(t('auth.enterBothFields'));
      return;
    }

    if (!isValidEmail(trimmedEmail)) {
      setErrorMessage(t('auth.invalidEmail'));
      return;
    }

    if (password.length < 6) {
      setErrorMessage(t('auth.passwordMinLength'));
      return;
    }

    setIsLoading(true);
    setLoadingProvider('email');
    setErrorMessage(null);
    setUnconfirmedEmail(null);

    try {
      if (isSignUp) {
        // Sign up
        // Note: If email confirmation is enabled in Supabase, users will need to confirm email
        // To disable: Go to Supabase Dashboard > Authentication > Settings > Disable "Enable email confirmations"
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            // Bridge page at this URL opens the app and establishes the session.
            emailRedirectTo: getEmailRedirectUrl(),
            captchaToken: await captchaToken(),
          },
        });

        if (error) throw error;

        if (data?.user) {
          // A session at this point only happens when "Confirm email" is off in
          // Supabase. An address nobody has proven they own must not get in.
          if (data.session && data.user.email_confirmed_at) {
            setSession(data.session);
            setUser(data.user);
            navigation.reset({ index: 0, routes: [{ name: 'Main' as never }] });
          } else {
            if (data.session) {
              await supabase.auth.signOut();
            }
            setUnconfirmedEmail(trimmedEmail);
            holoAlert(
              t('auth.accountCreatedTitle'),
              t('auth.accountCreatedMessage'),
              [
                { 
                  text: t('auth.ok'), 
                  onPress: () => {
                    setIsSignUp(false);
                    setPassword('');
                  }
                }
              ]
            );
          }
        }
      } else {
        // Sign in
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
          options: { captchaToken: await captchaToken() },
        });

        if (error) throw error;

        if (data?.user && data?.session) {
          if (!data.user.email_confirmed_at) {
            await supabase.auth.signOut();
            setUnconfirmedEmail(trimmedEmail);
            setErrorMessage(t('auth.emailNotConfirmed'));
            return;
          }
          setSession(data.session);
          setUser(data.user);
          navigation.reset({ index: 0, routes: [{ name: 'Main' as never }] });
        }
      }
    } catch (error: any) {
      console.error('Auth error:', error);

      // Read the code before the message: Supabase sends both, and the raw
      // message is untranslated English.
      const errorCode = error?.code || error?.error_code;
      const rawMessage: string = error?.message || '';
      const isUnconfirmed = errorCode === 'email_not_confirmed' || /not confirmed/i.test(rawMessage);

      let errorMsg = t('auth.genericError');

      if (isUnconfirmed) {
        errorMsg = t('auth.emailNotConfirmed');
        setUnconfirmedEmail(trimmedEmail);
      } else if (isCaptchaError(error)) {
        errorMsg = t('auth.captchaFailed');
      } else {
        switch (errorCode) {
          case 'invalid_credentials':
            errorMsg = t('auth.invalidCredentials');
            break;
          case 'user_not_found':
            errorMsg = t('auth.userNotFound');
            break;
          case 'email_address_not_authorized':
            errorMsg = t('auth.emailNotAuthorized');
            break;
          default:
            errorMsg = rawMessage || t('auth.genericError');
        }
      }

      setErrorMessage(errorMsg);

      // The unconfirmed case has its own inline state with a resend action, so
      // a modal on top of it would just be in the way.
      if (!isUnconfirmed) {
        holoAlert(
          isSignUp ? t('auth.signUpFailed') : t('auth.signInFailed'),
          errorMsg,
          [{ text: t('auth.ok') }]
        );
      }
    } finally {
      setIsLoading(false); setLoadingProvider(null);
    }
  };

  const handleAppleLogin = async () => {
    setErrorMessage(null);

    if (isExpoGo) {
      notifyProviderNeedsDevBuild(t('auth.appleSignInFailed'));
      return;
    }

    try {
      if (Platform.OS === 'ios') {
        setIsLoading(true);
        setLoadingProvider('apple');

        const rawNonce = Crypto.randomUUID();
        const hashedNonce = await Crypto.digestStringAsync(
          Crypto.CryptoDigestAlgorithm.SHA256,
          rawNonce,
        );

        const credential = await AppleAuthentication.signInAsync({
          requestedScopes: [
            AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
            AppleAuthentication.AppleAuthenticationScope.EMAIL,
          ],
          nonce: hashedNonce,
        });

        if (!credential.identityToken) {
          throw new Error('No identity token returned from Apple.');
        }

        const { data, error } = await supabase.auth.signInWithIdToken({
          provider: 'apple',
          token: credential.identityToken,
          nonce: rawNonce,
        });

        if (error) throw error;

        if (data?.session) {
          setSession(data.session);
          setUser(data.session.user);
          navigation.reset({ index: 0, routes: [{ name: 'Main' as never }] });
        }
      } else {
        setIsLoading(true);
        setLoadingProvider('apple');

        try { await WebBrowser.dismissBrowser(); } catch (_) { /* no browser open */ }
        const redirectUrl = getRedirectUrl();
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'apple',
          options: {
            redirectTo: redirectUrl,
            skipBrowserRedirect: Platform.OS !== 'web',
          },
        });

        if (error) throw error;

        if (Platform.OS === 'web' && data?.url) {
          window.location.href = data.url;
          return;
        } else if (data?.url) {
          setIsLoading(false); setLoadingProvider(null);

          const result = await WebBrowser.openAuthSessionAsync(
            data.url,
            redirectUrl,
          );

          if (result.type === 'success' && result.url) {
            setIsLoading(true); setLoadingProvider('apple');

            // Android (PKCE): exchange the returned auth code for a session.
            const code = extractCodeFromUrl(result.url);
            if (code) {
              const { data: exchangeData, error: exchangeError } =
                await supabase.auth.exchangeCodeForSession(code);
              if (exchangeError) throw exchangeError;
              if (exchangeData?.session) {
                setSession(exchangeData.session);
                setUser(exchangeData.session.user);
                navigation.reset({ index: 0, routes: [{ name: 'Main' as never }] });
              }
              return;
            }

            const tokens = extractSessionFromUrl(result.url);
            if (tokens) {
              const { data: sessionData, error: sessionError } =
                await supabase.auth.setSession(tokens);
              if (sessionError) throw sessionError;

              if (sessionData?.session) {
                setSession(sessionData.session);
                setUser(sessionData.session.user);
                navigation.reset({ index: 0, routes: [{ name: 'Main' as never }] });
              }
            }
          }
        }
      }
    } catch (error: any) {
      if (error?.code === 'ERR_REQUEST_CANCELED') {
        setIsLoading(false); setLoadingProvider(null);
        return;
      }

      console.error('Apple login error:', error);
      let errorMsg = t('auth.appleSignInError');
      const errorMessage = error?.message || '';
      const errorCode = error?.code || error?.error_code || '';
      // "Unacceptable audience" is also a 400, so a blanket status check here
      // reported a trusted-client-ID problem as "provider not configured" and
      // sent us looking in the wrong half of the dashboard. Only claim the
      // provider is unconfigured when Supabase actually says so.
      if (
        errorCode === 'validation_failed' ||
        errorMessage.includes('not configured') ||
        errorMessage.includes('not available') ||
        errorMessage.includes('Unsupported provider') ||
        errorMessage.includes('provider is not available')
      ) {
        errorMsg = t('auth.appleNotConfigured');
      } else if (errorMessage.includes('Unacceptable audience')) {
        errorMsg = t(
          'auth.appleAudienceRejected',
          'This build\'s bundle ID is not one of the Apple client IDs trusted by Supabase. Add it under Authentication → Providers → Apple.',
        );
      } else if (errorMessage) {
        errorMsg = errorMessage;
      }

      setErrorMessage(errorMsg);
      holoAlert(
        t('auth.appleSignInFailed'),
        errorMsg,
        [{ text: t('auth.ok') }]
      );
    } finally {
      setIsLoading(false); setLoadingProvider(null);
    }
  };

  // Reads session tokens from either the hash (iOS/implicit) or the query
  // string (bridge page rewrites hash → query so Android custom schemes keep them).
  const extractSessionFromUrl = (url: string) => {
    try {
      const readTokens = (raw: string) => {
        const params = new URLSearchParams(raw);
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');
        if (accessToken && refreshToken) {
          return { access_token: accessToken, refresh_token: refreshToken };
        }
        return null;
      };

      const hashIndex = url.indexOf('#');
      if (hashIndex !== -1) {
        const fromHash = readTokens(url.substring(hashIndex + 1));
        if (fromHash) return fromHash;
      }

      const queryIndex = url.indexOf('?');
      if (queryIndex !== -1) {
        const hashEnd = hashIndex > queryIndex ? hashIndex : undefined;
        return readTokens(url.substring(queryIndex + 1, hashEnd));
      }

      return null;
    } catch {
      return null;
    }
  };

  // Android uses the PKCE flow, which returns an auth code as a `?code=` query
  // param. Extract it so we can exchange it for a session.
  const extractCodeFromUrl = (url: string): string | null => {
    try {
      const queryIndex = url.indexOf('?');
      if (queryIndex === -1) return null;
      // Strip any fragment before parsing the query string.
      const hashIndex = url.indexOf('#');
      const query = url.substring(
        queryIndex + 1,
        hashIndex > queryIndex ? hashIndex : undefined,
      );
      const params = new URLSearchParams(query);
      return params.get('code');
    } catch {
      return null;
    }
  };

  // Supabase reports a refused link (expired, or already used) by redirecting
  // with an `error` param instead of tokens. It can land in either the hash or
  // the query, so both are checked.
  const extractErrorFromUrl = (url: string): string | null => {
    try {
      const read = (raw: string) => {
        const params = new URLSearchParams(raw);
        return params.get('error_code') || params.get('error');
      };

      const hashIndex = url.indexOf('#');
      if (hashIndex !== -1) {
        const fromHash = read(url.substring(hashIndex + 1));
        if (fromHash) return fromHash;
      }

      const queryIndex = url.indexOf('?');
      if (queryIndex !== -1) {
        const hashEnd = hashIndex > queryIndex ? hashIndex : undefined;
        return read(url.substring(queryIndex + 1, hashEnd));
      }

      return null;
    } catch {
      return null;
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage(null);

    // The browser fallback is no use here either: its redirect target is the
    // app's own `holo-fridge://` scheme, which Expo Go does not answer to.
    if (isExpoGo) {
      notifyProviderNeedsDevBuild(t('auth.googleSignInUnavailable'));
      return;
    }

    setIsLoading(true);
    setLoadingProvider('google');

    // Preferred path: native Google Sign-In. Uses the OS account picker (shows
    // "Holo Fridge", no supabase.co domain) and exchanges the Google ID token
    // for a Supabase session. Reliable across iOS and Android devices.
    // If the native module isn't in the running binary (old build), `google`
    // is null and we fall through to the browser OAuth flow below.
    const google = isNativeGoogleConfigured ? getNativeGoogleSignin() : null;
    if (google?.GoogleSignin) {
      const { GoogleSignin, statusCodes } = google;
      try {
        if (Platform.OS === 'android') {
          await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        }

        // Sign out of the Google session first so the account picker always
        // appears (equivalent to prompt: 'select_account' in the web flow).
        try { await GoogleSignin.signOut(); } catch (_) { /* no session */ }

        const response = await GoogleSignin.signIn();

        // v13+ returns { type, data }; older shapes expose fields directly.
        if (response?.type === 'cancelled') {
          setIsLoading(false); setLoadingProvider(null);
          return;
        }
        const idToken = response?.data?.idToken ?? response?.idToken;
        if (!idToken) {
          throw new Error('No ID token returned from Google.');
        }

        const { data, error } = await supabase.auth.signInWithIdToken({
          provider: 'google',
          token: idToken,
        });
        if (error) throw error;

        if (data?.session) {
          setSession(data.session);
          setUser(data.session.user);
          navigation.reset({ index: 0, routes: [{ name: 'Main' as never }] });
        }
        return;
      } catch (error: any) {
        // User dismissed the picker -- treat as a silent cancel.
        if (
          error?.code === statusCodes?.SIGN_IN_CANCELLED ||
          error?.code === 'SIGN_IN_CANCELLED' ||
          error?.code === '-5'
        ) {
          setIsLoading(false); setLoadingProvider(null);
          return;
        }

        console.error('Native Google login error:', error);
        let errorMsg = t('auth.googleSignInError');
        if (error?.code === statusCodes?.PLAY_SERVICES_NOT_AVAILABLE) {
          errorMsg = t('auth.googleNotConfigured');
        } else if (error?.message) {
          errorMsg = error.message;
        }

        setErrorMessage(errorMsg);
        holoAlert(
          t('auth.googleSignInUnavailable'),
          errorMsg + '\n\n' + t('auth.useEmailInstead'),
          [{ text: t('auth.ok') }]
        );
        setIsLoading(false); setLoadingProvider(null);
        return;
      }
    }

    try {
      try { await WebBrowser.dismissBrowser(); } catch (_) { /* no browser open */ }
      const redirectUrl = getRedirectUrl();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: Platform.OS !== 'web',
          queryParams: { prompt: 'select_account' },
        },
      });

      if (error) {
        const errorMsg = error.message || '';
        const errorCode = (error as any).code || (error as any).error_code || '';
        
        if (
          error.status === 400 || 
          errorCode === 400 || 
          errorCode === 'validation_failed' ||
          errorMsg.includes('provider is not available') ||
          errorMsg.includes('Unsupported provider')
        ) {
          throw new Error(t('auth.googleNotConfigured'));
        }
        throw error;
      }

      if (Platform.OS === 'web' && data?.url) {
        window.location.href = data.url;
        return;
      } else if (Platform.OS !== 'web' && data?.url) {
        setIsLoading(false); setLoadingProvider(null);

        const result = await WebBrowser.openAuthSessionAsync(
          data.url,
          redirectUrl,
        );

        if (result.type === 'success' && result.url) {
          setIsLoading(true); setLoadingProvider('google');

          // Android (PKCE): exchange the returned auth code for a session.
          const code = extractCodeFromUrl(result.url);
          if (code) {
            const { data: exchangeData, error: exchangeError } =
              await supabase.auth.exchangeCodeForSession(code);
            if (exchangeError) throw exchangeError;
            if (exchangeData?.session) {
              setSession(exchangeData.session);
              setUser(exchangeData.session.user);
              navigation.reset({ index: 0, routes: [{ name: 'Main' as never }] });
            }
            return;
          }

          // iOS/web (implicit): parse tokens from the URL fragment.
          const tokens = extractSessionFromUrl(result.url);
          if (tokens) {
            const { data: sessionData, error: sessionError } =
              await supabase.auth.setSession(tokens);
            if (sessionError) throw sessionError;

            if (sessionData?.session) {
              setSession(sessionData.session);
              setUser(sessionData.session.user);
              navigation.reset({ index: 0, routes: [{ name: 'Main' as never }] });
            }
          }
        }
      }
    } catch (error: any) {
      console.error('Google login error:', error);
      
      let errorMsg = t('auth.googleSignInError');
      const errorMessage = error?.message || error?.msg || '';
      const errorCode = error?.code || error?.error_code || '';
      // Same trap as the Apple path: an audience/client-ID rejection is a 400
      // and must not be reported as an unconfigured provider.
      if (
        errorCode === 'validation_failed' ||
        errorMessage.includes('not configured') ||
        errorMessage.includes('not available') ||
        errorMessage.includes('Unsupported provider') ||
        errorMessage.includes('provider is not available')
      ) {
        errorMsg = t('auth.googleNotConfigured');
      } else if (errorMessage.includes('Unacceptable audience')) {
        errorMsg = t(
          'auth.googleAudienceRejected',
          'This build\'s Google client ID is not trusted by Supabase. Add it under Authentication → Providers → Google.',
        );
      } else if (errorMessage) {
        errorMsg = errorMessage;
      }
      
      setErrorMessage(errorMsg);
      holoAlert(
        t('auth.googleSignInUnavailable'), 
        errorMsg + '\n\n' + t('auth.useEmailInstead'),
        [{ text: t('auth.ok') }]
      );
    } finally {
      setIsLoading(false); setLoadingProvider(null);
    }
  };

  const handleCreateAccount = () => {
    setIsSignUp(true);
    setShowEmailForm(true);
    setErrorMessage(null);
    setUnconfirmedEmail(null);
  };

  const handlePrivacyPolicy = () => {
    navigation.navigate('PrivacyPolicyDetail' as never);
  };

  const handleTermsOfUse = () => {
    navigation.navigate('PrivacyPolicyDetail' as never);
  };

  const handleForgotPassword = async () => {
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      holoAlert(t('auth.emailRequiredTitle'), t('auth.emailRequiredMessage'));
      return;
    }

    if (!isValidEmail(trimmedEmail)) {
      holoAlert(t('auth.invalidEmailTitle'), t('auth.invalidEmail'));
      return;
    }

    setIsLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: getPasswordResetRedirectUrl(),
        captchaToken: await captchaToken(),
      });

      if (error) throw error;

      holoAlert(
        t('auth.emailSentTitle'),
        t('auth.emailSentMessage'),
        [{ text: t('auth.ok') }]
      );
    } catch (error: any) {
      console.error('Forgot password error:', error);
      const errorMsg = isCaptchaError(error) ? t('auth.captchaFailed') : error?.message || t('auth.resetEmailError');
      holoAlert(t('auth.errorTitle'), errorMsg, [{ text: t('auth.ok') }]);
    } finally {
      setIsLoading(false); setLoadingProvider(null);
    }
  };


  // Email confirmation, password reset + OAuth deep links → exchange
  // tokens/code for a session, then land on the screen the link was for.
  useEffect(() => {
    if (Platform.OS !== 'web') {
      const handleDeepLink = async (url: string | null) => {
        if (!url) return;
        
        if (url.includes('#access_token=') || url.includes('?access_token=') || url.includes('?code=') || url.includes('/auth/callback') || url.includes('/auth/reset')) {
          // A recovery link proves the address, not the person's intent to be
          // signed in: it has to end on the screen that asks for a new
          // password, never on Main.
          const isRecovery = url.includes('/auth/reset') || /[?#&]type=recovery/.test(url);
          const destination = isRecovery ? 'SetNewPassword' : 'Main';

          // This path is shared with the OAuth callback, so a failure here is
          // only certainly an expired link when the link was a recovery one.
          const failed = () => {
            setIsLoading(false); setLoadingProvider(null);
            holoAlert(
              isRecovery ? t('auth.linkProblemTitle') : t('auth.errorTitle'),
              isRecovery ? t('auth.resetLinkInvalid') : t('auth.signInLinkFailed'),
              [{ text: t('auth.ok') }]
            );
          };

          const land = (session: any) => {
            setSession(session);
            setUser(session.user);
            setIsLoading(false); setLoadingProvider(null);
            navigation.navigate(destination as never);
          };

          if (extractErrorFromUrl(url)) {
            failed();
            return;
          }

          try {
            // Android (PKCE): exchange the auth code for a session.
            const code = extractCodeFromUrl(url);
            if (code) {
              const { data: exchangeData, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
              if (exchangeError) throw exchangeError;
              if (exchangeData?.session) {
                land(exchangeData.session);
              } else {
                failed();
              }
              return;
            }

            const tokens = extractSessionFromUrl(url);
            if (tokens) {
              const { data: setData, error: setError } = await supabase.auth.setSession(tokens);
              if (setError) throw setError;
              if (setData?.session) {
                land(setData.session);
              } else {
                failed();
              }
              return;
            }

            // Fallback: try existing session
            const { data: getData, error: getError } = await supabase.auth.getSession();
            if (getError) throw getError;
            if (getData?.session) {
              land(getData.session);
            } else if (isRecovery) {
              failed();
            }
          } catch (error) {
            console.error('Auth callback error:', error);
            failed();
          }
        }
      };

      Linking.getInitialURL().then(handleDeepLink).catch((error) => {
        console.warn('Error getting initial URL:', error);
      });

      const subscription = Linking.addEventListener('url', (event) => {
        handleDeepLink(event.url);
      });

      return () => {
        subscription.remove();
      };
    }
  }, [navigation, setSession, setUser, t]);

  const openEmailForm = () => {
    setIsSignUp(false);
    setShowEmailForm(true);
    setErrorMessage(null);
  };

  const renderLegalLinks = (
    linkColor: string,
    dotColor: string,
    containerStyle?: StyleProp<ViewStyle>,
  ) => (
    <View style={[styles.legalLinks, containerStyle]}>
      <TouchableOpacity onPress={handlePrivacyPolicy}>
        <Text style={[styles.legalLink, { color: linkColor }]}>
          {t('privacy.privacyPolicy')}
        </Text>
      </TouchableOpacity>
      <View style={[styles.legalLinkDot, { backgroundColor: dotColor }]} />
      <TouchableOpacity onPress={handleTermsOfUse}>
        <Text style={[styles.legalLink, { color: linkColor }]}>
          {t('privacy.termsOfUse')}
        </Text>
      </TouchableOpacity>
    </View>
  );

  const closeEmailForm = () => {
    setShowEmailForm(false);
    setErrorMessage(null);
    setUnconfirmedEmail(null);
    setIsSignUp(false);
    setFocusedField(null);
  };

  const inputBorderColor = (field: 'email' | 'password', empty: boolean) => {
    if (errorMessage && empty) return FORM_ERROR_COLOR;
    if (focusedField === field) return colors.deepTurquoise;
    return FORM_INPUT_BORDER_COLOR;
  };

  // Shared by both paths. A still turquoise shadow that follows the wordmark
  // (the look before 3daa70ca), without animating shadowRadius on the JS
  // thread. No PulseGlow here: its radial image read as a round halo.
  const wordmark = (
    <View style={styles.logoGlow}>
      <Image
        source={WORDMARK_SOURCE}
        style={styles.wordmark}
        resizeMode="contain"
        accessibilityRole="image"
        accessibilityLabel="Holo"
      />
    </View>
  );

  return (
    <ScreenBackground>
      {/* Login-only exception to the ScreenBackground rule: the loop covers
          the orbs by design, the orbs stay underneath as the fallback. */}
      <LoginVideoBackground />
      <SafeAreaView style={styles.safeArea} edges={['right', 'bottom', 'left']}>
          <KeyboardAwareScrollView
            ref={scrollRef}
            style={styles.scrollView}
            contentContainerStyle={[styles.heroContent, { paddingTop: heroTopInset }]}
            showsVerticalScrollIndicator={false}
            bounces={Platform.OS === 'ios'}
            overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
            scrollEnabled={true}
            nestedScrollEnabled={true}
            keyboardShouldPersistTaps="always"
            keyboardDismissMode="on-drag"
            {...scrollProps}
          >
        {!showEmailForm ? (
          <View style={styles.hero}>
            <View style={styles.heroIntro}>
              <Text style={[styles.heroEyebrow, { color: colors.deepTurquoise }]}>
                {t('auth.heroEyebrow')}
              </Text>
              <Text style={styles.heroTitle}>{t('auth.heroTitle')}</Text>
            </View>
            <View style={styles.heroSpacer} />
            {isAppleAvailable && (
              <HeroButton
                variant="primary"
                icon="logo-apple"
                label={t('auth.signInWithApple')}
                onPress={handleAppleLogin}
                disabled={isLoading}
                loading={loadingProvider === 'apple'}
              />
            )}
            <View style={styles.heroRow}>
              <HeroButton
                variant="secondary"
                icon="logo-google"
                label={t('auth.providerGoogle')}
                onPress={handleGoogleLogin}
                disabled={isLoading}
                loading={loadingProvider === 'google'}
                style={styles.heroRowButton}
              />
              <HeroButton
                variant="secondary"
                icon="mail-outline"
                label={t('auth.providerEmail')}
                onPress={openEmailForm}
                disabled={isLoading}
                style={styles.heroRowButton}
              />
            </View>
            {renderLegalLinks(HERO_LEGAL_COLOR, HERO_LEGAL_DOT_COLOR, styles.heroLegalLinks)}
          </View>
        ) : (
          <View style={styles.hero}>
            {wordmark}
            <View style={styles.heroSpacer} />
            <Text style={styles.formTitle}>
              {isSignUp ? t('auth.createAccount') : t('auth.welcomeBack')}
            </Text>

            {errorMessage && (
              <Text style={styles.errorText}>{errorMessage}</Text>
            )}

            {unconfirmedEmail && (
              <Pressable
                onPress={handleResendConfirmation}
                disabled={isLoading || isResendingConfirmation}
                style={styles.resendRow}
              >
                <Text style={[styles.linkText, { color: colors.deepTurquoise }]}>
                  {isResendingConfirmation
                    ? t('auth.resendingConfirmation')
                    : t('auth.resendConfirmation')}
                </Text>
              </Pressable>
            )}

            <TextInput
              style={[styles.input, { borderColor: inputBorderColor('email', !email) }]}
              placeholder={t('auth.email')}
              placeholderTextColor={FORM_PLACEHOLDER_COLOR}
              selectionColor={colors.deepTurquoise}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                setErrorMessage(null);
                setUnconfirmedEmail(null);
              }}
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField((f) => (f === 'email' ? null : f))}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={Platform.OS === 'android' ? 'email' : 'off'}
              editable={!isLoading}
              returnKeyType="next"
              blurOnSubmit={false}
              textContentType="emailAddress"
              importantForAutofill="yes"
            />
            <View style={styles.passwordContainer}>
              <TextInput
                style={[
                  styles.input,
                  styles.passwordInput,
                  { borderColor: inputBorderColor('password', !password) },
                ]}
                placeholder={t('auth.password')}
                placeholderTextColor={FORM_PLACEHOLDER_COLOR}
                selectionColor={colors.deepTurquoise}
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  setErrorMessage(null);
                }}
                onFocus={() => setFocusedField('password')}
                onBlur={() => setFocusedField((f) => (f === 'password' ? null : f))}
                secureTextEntry={!showPassword}
                editable={!isLoading}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={Platform.OS === 'android' ? 'password' : 'off'}
                returnKeyType="done"
                textContentType="password"
                onSubmitEditing={handleEmailAuth}
                importantForAutofill="yes"
              />
              <Pressable
                style={styles.passwordToggle}
                onPress={() => setShowPassword(!showPassword)}
                disabled={isLoading}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? t('auth.hidePassword', 'Hide password') : t('auth.showPassword', 'Show password')}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={22}
                  color={FORM_PLACEHOLDER_COLOR}
                />
              </Pressable>
            </View>

            <HeroButton
              variant="accent"
              label={
                isLoading
                  ? (isSignUp ? t('auth.creatingAccount') : t('auth.signingIn'))
                  : (isSignUp ? t('auth.createAccount') : t('auth.signIn'))
              }
              onPress={handleEmailAuth}
              disabled={isLoading}
              loading={loadingProvider === 'email'}
            />

            <View style={styles.formLinks}>
              {!isSignUp ? (
                <>
                  <Pressable onPress={handleCreateAccount} disabled={isLoading}>
                    <Text style={[styles.formLink, { color: colors.deepTurquoise }]}>
                      {t('auth.createAccount')}
                    </Text>
                  </Pressable>
                  <Pressable onPress={handleForgotPassword} disabled={isLoading}>
                    <Text style={[styles.formLink, { color: HERO_TEXT_COLOR }]}>
                      {t('auth.forgotPassword')}
                    </Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  onPress={() => {
                    setIsSignUp(false);
                    setErrorMessage(null);
                  }}
                  disabled={isLoading}
                >
                  <Text style={[styles.formLink, { color: colors.deepTurquoise }]}>
                    {t('auth.alreadyHaveAccount')}
                  </Text>
                </Pressable>
              )}
            </View>
            {renderLegalLinks(HERO_LEGAL_COLOR, HERO_LEGAL_DOT_COLOR, styles.formLegalLinks)}
          </View>
        )}
          </KeyboardAwareScrollView>
        {showEmailForm && (
          <TouchableOpacity
            onPress={closeEmailForm}
            disabled={isLoading}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            hitSlop={8}
            style={[styles.backButton, { top: heroTopInset + styles.wordmark.marginTop + (styles.wordmark.height - BACK_BUTTON_SIZE) / 2 }]}
          >
            <Ionicons name="chevron-back" size={20} color={HERO_TEXT_COLOR} />
          </TouchableOpacity>
        )}
        <ScrollArrows {...arrowProps} />
      </SafeAreaView>
      <TurnstileGate ref={captchaRef} />
    </ScreenBackground>
  );
};

// The hero sits on the video under a near-black gradient in every theme, so
// its colours are fixed rather than taken from the light/dark palette.
const HERO_TEXT_COLOR = '#FFFFFF';
const HERO_PRIMARY_LABEL_COLOR = '#0A0A0A';
const HERO_LEGAL_COLOR = 'rgba(255, 255, 255, 0.6)';
const HERO_LEGAL_DOT_COLOR = 'rgba(255, 255, 255, 0.3)';
// Email form (reference email-D-final-compact): pill inputs on a dark
// translucent fill, turquoise border on the focused one.
const FORM_INPUT_FILL_COLOR = 'rgba(10, 10, 10, 0.55)';
const FORM_INPUT_BORDER_COLOR = 'rgba(255, 255, 255, 0.22)';
const FORM_PLACEHOLDER_COLOR = 'rgba(255, 255, 255, 0.6)';
const FORM_ERROR_COLOR = '#FF6B61';
const BACK_BUTTON_SIZE = 40;

const HERO_BUTTON_VARIANTS = {
  // White pill, dark label (Sign in with Apple).
  primary: { box: 'heroButtonPrimary', label: 'heroButtonLabelPrimary', content: HERO_PRIMARY_LABEL_COLOR, icon: 20 },
  // Dark translucent pill, white label (Google / Email).
  secondary: { box: 'heroButtonSecondary', label: 'heroButtonLabelSecondary', content: HERO_TEXT_COLOR, icon: 18 },
  // Turquoise pill, dark label (email form submit).
  accent: { box: 'heroButtonAccent', label: 'heroButtonLabelPrimary', content: HERO_PRIMARY_LABEL_COLOR, icon: 20 },
} as const;

interface HeroButtonProps {
  variant: keyof typeof HERO_BUTTON_VARIANTS;
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

const HeroButton: React.FC<HeroButtonProps> = ({ variant, icon, label, onPress, disabled, loading, style }) => {
  const v = HERO_BUTTON_VARIANTS[variant];

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      style={[
        styles.heroButton,
        styles[v.box],
        { opacity: disabled && !loading ? 0.5 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.content} />
      ) : (
        icon && <Ionicons name={icon} size={v.icon} color={v.content} />
      )}
      <Text style={[styles[v.label], { color: v.content }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardAvoidingView: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  // Both paths: wordmark (email form) or tagline (sign-in) pinned to the top,
  // the rest pushed to the bottom by heroSpacer so it sits on the dark part of
  // the gradient.
  // paddingTop is set inline from the safe-area inset (see heroTopInset).
  heroContent: {
    flexGrow: 1,
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing.lg,
  },
  hero: {
    flex: 1,
  },
  heroSpacer: {
    flex: 1,
    minHeight: spacing['4xl'],
  },
  // Box matches the asset's aspect ratio so the glyphs fill it edge to edge.
  wordmark: {
    alignSelf: 'center',
    width: 110,
    height: 50,
    marginTop: spacing.md,
  },
  logoGlow: {
    alignSelf: 'center',
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 28,
    elevation: 12,
  },
  // Sign-in path has no wordmark (the loop already shows Holo); the tagline
  // takes its slot at the top so the Holo in the loop stays uncovered.
  heroIntro: {
    marginTop: spacing['4xl'],
  },
  heroEyebrow: {
    ...textStyles.caption,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 3,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
  },
  heroTitle: {
    ...textStyles.h1,
    letterSpacing: -0.3,
    color: HERO_TEXT_COLOR,
  },
  heroButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  heroButtonPrimary: {
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    marginBottom: spacing.md,
  },
  heroButtonSecondary: {
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  heroButtonAccent: {
    height: 56,
    borderRadius: 28,
    backgroundColor: '#32C0B5',
    marginTop: spacing.xs,
  },
  heroButtonLabelPrimary: {
    fontSize: 17,
    fontWeight: '600',
  },
  heroButtonLabelSecondary: {
    fontSize: 16,
    fontWeight: '600',
  },
  heroRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  heroRowButton: {
    flex: 1,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing['2xl'],
  },
  dividerLine: {
    flex: 1,
    height: 1,
    opacity: 0.5,
  },
  dividerText: {
    ...textStyles.caption,
    marginHorizontal: spacing.sm,
  },
  // Email form (reference email-D-final-compact).
  backButton: {
    position: 'absolute',
    left: layout.screenPaddingLarge,
    width: BACK_BUTTON_SIZE,
    height: BACK_BUTTON_SIZE,
    borderRadius: BACK_BUTTON_SIZE / 2,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  formTitle: {
    ...textStyles.h2,
    letterSpacing: -0.3,
    color: HERO_TEXT_COLOR,
    marginBottom: spacing.md,
  },
  input: {
    height: 56,
    borderWidth: 1,
    borderRadius: 28,
    paddingHorizontal: spacing.xl,
    fontSize: 16,
    color: HERO_TEXT_COLOR,
    backgroundColor: FORM_INPUT_FILL_COLOR,
    marginBottom: spacing.md,
  },
  inputWrapper: {
    // Kept for backwards compatibility
  },
  passwordContainer: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: 56, // Make room for the eye icon
  },
  passwordToggle: {
    position: 'absolute',
    right: spacing.md,
    top: 0,
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
    width: 40,
    zIndex: 1,
  },
  formLinks: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
  },
  formLink: {
    ...textStyles.body,
    fontSize: 15,
    fontWeight: '500',
  },
  formLegalLinks: {
    marginTop: spacing['3xl'],
  },
  resendRow: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  linkText: {
    ...textStyles.caption,
  },
  legalLinks: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing['5xl'],
  },
  heroLegalLinks: {
    marginTop: spacing['2xl'],
  },
  legalLink: {
    ...textStyles.caption,
    fontSize: 11,
  },
  legalLinkDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  errorText: {
    ...textStyles.caption,
    fontSize: 13,
    color: FORM_ERROR_COLOR,
    marginBottom: spacing.md,
  },
});

