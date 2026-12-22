/**
 * HoloPrompt — global, Holo-branded dialog host.
 *
 * Renders questions/confirmations with the Holo hologram (matching the guided
 * tour and the "Holo picks the winner" recipe flow) in place of the native
 * `Alert.alert` dialog. Driven by `useHoloPromptStore` / the imperative
 * `holoAlert` API.
 *
 * Mount once near the app root (see App.tsx).
 */

import React, { useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Animated,
  Platform,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { HoloHologram } from '@/components/holo/HoloHologram';
import {
  useHoloPromptStore,
  type HoloPromptButton,
} from '@/store/useHoloPromptStore';

interface HoloPromptProps {
  /**
   * Set on a host mounted INSIDE a fullScreen `Modal`. On iOS a Modal is
   * presented by the view controller of the tree it is mounted in, so the
   * root host cannot present a prompt above an already-open fullScreen Modal
   * (UIKit silently rejects the presentation and the prompt never appears).
   * A nested host registers itself while mounted and takes over rendering;
   * the root host stays idle until the nested one unmounts.
   */
  nested?: boolean;
  /**
   * Nested hosts only: whether this host may show prompts. Pass the enclosing
   * modal's `visible` state. React Native keeps a dismissing Modal's children
   * mounted until its close animation finishes, so a nested host inside a
   * closing screen must not present a prompt (its view controller is being
   * torn down). While disabled the host renders nothing but STAYS registered,
   * which also keeps the root host idle — a prompt fired during the close
   * simply waits in the store until this host unmounts (i.e. the dismissal
   * has fully finished) and the root host can present it reliably.
   */
  enabled?: boolean;
}

let _hostIdCounter = 0;

export const HoloPrompt: React.FC<HoloPromptProps> = ({ nested = false, enabled = true }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const current = useHoloPromptStore((s) => s.current);
  const resolve = useHoloPromptStore((s) => s.resolve);

  // ── Host scoping (see `nested` prop) ──────────────────────────────────────
  const hostIdRef = useRef<string | null>(null);
  if (nested && hostIdRef.current === null) {
    hostIdRef.current = `holo-prompt-host-${++_hostIdCounter}`;
  }
  const registerHost = useHoloPromptStore((s) => s.registerHost);
  const unregisterHost = useHoloPromptStore((s) => s.unregisterHost);
  useEffect(() => {
    const hostId = hostIdRef.current;
    if (!nested || !hostId) return;
    registerHost(hostId);
    return () => unregisterHost(hostId);
  }, [nested, registerHost, unregisterHost]);
  const topHostId = useHoloPromptStore((s) =>
    s.hostIds.length > 0 ? s.hostIds[s.hostIds.length - 1] : null,
  );
  const isActiveHost = nested ? topHostId === hostIdRef.current : topHostId === null;

  // Whether the Modal is currently presented natively (`onShow` has fired).
  // Used to decide when the soft entrance animation must run: at `onShow` for
  // a freshly presented Modal, or immediately when a queued prompt replaces
  // the current one inside an already-presented Modal.
  const presentedRef = useRef(false);
  const shouldShow = enabled && isActiveHost && current !== null;
  useEffect(() => {
    if (!shouldShow) presentedRef.current = false;
  }, [shouldShow]);

  const bgOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.9)).current;
  const cardTranslate = useRef(new Animated.Value(40)).current;

  // Soft entrance. Runs when the dialog actually appears on screen: for a
  // fresh prompt that is on the native `onShow` (presentation can be delayed,
  // e.g. while another modal finishes dismissing — animating at enqueue time
  // would finish before anything is visible and the card would pop in hard).
  const playEntrance = useCallback(() => {
    bgOpacity.setValue(0);
    cardScale.setValue(0.9);
    cardTranslate.setValue(40);
    Animated.parallel([
      Animated.timing(bgOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.spring(cardScale, { toValue: 1, useNativeDriver: true, tension: 70, friction: 9 }),
      Animated.spring(cardTranslate, { toValue: 0, useNativeDriver: true, tension: 70, friction: 9 }),
    ]).start();
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }, [bgOpacity, cardScale, cardTranslate]);

  useEffect(() => {
    if (current) {
      if (presentedRef.current) {
        // Modal already presented (queued prompt taking over) — animate now.
        playEntrance();
      } else {
        // Not presented yet — keep the card hidden until `onShow` fires.
        bgOpacity.setValue(0);
        cardScale.setValue(0.9);
        cardTranslate.setValue(40);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const dismiss = useCallback(
    (after?: () => void) => {
      Animated.parallel([
        Animated.timing(bgOpacity, { toValue: 0, duration: 160, useNativeDriver: true }),
        Animated.timing(cardScale, { toValue: 0.92, duration: 160, useNativeDriver: true }),
        Animated.timing(cardTranslate, { toValue: 30, duration: 160, useNativeDriver: true }),
      ]).start(() => {
        resolve();
        after?.();
      });
    },
    [bgOpacity, cardScale, cardTranslate, resolve],
  );

  const handleButton = useCallback(
    (button: HoloPromptButton) => {
      if (Platform.OS !== 'web') {
        const isDestructive = button.style === 'destructive';
        (isDestructive
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
          : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        ).catch(() => {});
      }
      dismiss(() => button.onPress?.());
    },
    [dismiss],
  );

  /**
   * Back out without running any button's `onPress`. The backdrop, the Android
   * back button and the optional "✕" all end up here, so however the user left
   * the dialog it means the same thing: nothing was answered and nothing ran.
   */
  const dismissWithoutAction = useCallback(() => {
    const onDismiss = current?.onDismiss;
    dismiss(() => onDismiss?.());
  }, [current, dismiss]);

  const handleBackdrop = useCallback(() => {
    if (!current?.cancelable) return;
    dismissWithoutAction();
  }, [current, dismissWithoutAction]);

  // The "✕" is its own tap target, so it gives the same light tap a cancel
  // button does. The backdrop stays silent — it is not a control.
  const handleClose = useCallback(() => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    dismissWithoutAction();
  }, [dismissWithoutAction]);

  // `enabled` is checked directly (not only via `shouldShow`) so a closing
  // nested host stops rendering in the very same render pass, before the
  // store's host stack updates in the following effect.
  if (!enabled || !isActiveHost || !current) return null;

  // I-board "Confirm" (17 Nov): a quiet dark card, ghost Cancel, turquoise action.
  const cardBg = isLight ? 'rgba(255,255,255,0.98)' : '#141716';
  const titleColor = isLight ? '#1A2634' : '#F4F2EC';
  const messageColor = isLight ? '#5A6B7A' : '#C9C6BD';
  const accent = colors.deepTurquoise;
  const dividerColor = isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.12)';

  const { buttons } = current;
  // Native alerts lay 2 non-cancel buttons out side by side; we mirror that for
  // the common two-button case and stack otherwise.
  const sideBySide = buttons.length === 2;

  const renderButton = (button: HoloPromptButton, index: number) => {
    const isCancel = button.style === 'cancel';
    const isDestructive = button.style === 'destructive';
    const label = button.text ?? 'OK';

    const textColor = isDestructive ? (isLight ? '#C8564C' : '#F2A79F') : isCancel ? (isLight ? messageColor : '#F4F2EC') : isLight ? accent : '#062523';
    const bg = isDestructive
      ? 'rgba(232,120,110,0.10)'
      : isCancel
        ? isLight ? 'transparent' : 'rgba(255,255,255,0.06)'
        : isLight ? accent + '14' : '#2EC4B6';

    return (
      <TouchableOpacity
        key={`${label}-${index}`}
        style={[
          styles.button,
          sideBySide && styles.buttonFlex,
          { backgroundColor: bg, borderColor: isDestructive ? 'rgba(232,120,110,0.45)' : !isCancel && !isLight ? '#2EC4B6' : dividerColor },
          isCancel && isLight && styles.buttonCancel,
        ]}
        onPress={() => handleButton(button)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Text
          style={[
            styles.buttonText,
            { color: textColor, fontWeight: isCancel ? '600' : '700' },
          ]}
          numberOfLines={2}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onShow={() => {
        presentedRef.current = true;
        playEntrance();
      }}
      onRequestClose={handleBackdrop}
    >
      <View style={styles.root}>
        <TouchableOpacity
          activeOpacity={1}
          style={StyleSheet.absoluteFill}
          onPress={handleBackdrop}
        >
          <Animated.View
            style={[
              styles.backdrop,
              { opacity: bgOpacity, backgroundColor: isLight ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.6)' },
            ]}
          />
        </TouchableOpacity>

        <View style={styles.centerArea} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.card,
              {
                backgroundColor: cardBg,
                borderColor: isLight ? 'rgba(50,192,181,0.25)' : '#262828',
                transform: [{ scale: cardScale }, { translateY: cardTranslate }],
              },
            ]}
          >
            {/* Absolutely positioned so the avatar, title, message and buttons
                below keep the exact places they already had. */}
            {current.showClose && (
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={handleClose}
                hitSlop={10}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t('common.close', 'Close')}
              >
                <Text style={[styles.closeText, { color: messageColor }]}>✕</Text>
              </TouchableOpacity>
            )}

            <View style={styles.avatarWrap}>
              <HoloHologram size={72} intensity={0.95} interactive={false} animationState="talking" />
            </View>

            {!!current.title && (
              <Text style={[styles.title, { color: titleColor }]}>{current.title}</Text>
            )}
            {!!current.message && (
              <ScrollView
                style={styles.messageScroll}
                contentContainerStyle={styles.messageScrollContent}
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
                <Text style={[styles.message, { color: messageColor }]}>{current.message}</Text>
              </ScrollView>
            )}

            <View style={[styles.buttonsWrap, sideBySide && styles.buttonsRow]}>
              {buttons.map(renderButton)}
            </View>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  centerArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 28,
    borderWidth: 1.5,
    alignItems: 'center',
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 22,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.18, shadowRadius: 28 },
      android: { elevation: 14 },
    }),
  },
  closeBtn: {
    position: 'absolute',
    top: 12,
    right: 14,
    zIndex: 2,
    padding: 4,
  },
  closeText: {
    fontSize: 18,
    fontWeight: '600',
  },
  avatarWrap: {
    width: 72,
    height: 72,
    marginBottom: 12,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
    lineHeight: 25,
  },
  messageScroll: {
    alignSelf: 'stretch',
    maxHeight: 220,
    marginBottom: 18,
  },
  messageScrollContent: {
    flexGrow: 1,
  },
  message: {
    fontSize: 15,
    lineHeight: 21,
    textAlign: 'center',
  },
  buttonsWrap: {
    alignSelf: 'stretch',
    gap: 10,
  },
  buttonsRow: {
    flexDirection: 'row',
  },
  button: {
    minHeight: 50,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
  },
  buttonFlex: {
    flex: 1,
  },
  buttonCancel: {
    borderColor: 'transparent',
  },
  buttonText: {
    fontSize: 16,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
});

export default HoloPrompt;
