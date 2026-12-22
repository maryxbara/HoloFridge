/**
 * HoloToast — global, Holo-branded notification host.
 *
 * Renders a single floating glass toast anchored to the top of the screen with
 * the Holo mascot. Supports `loading | success | error | info` states and is
 * driven by `useHoloToastStore` / the imperative `holoToast` API.
 *
 * Mount once near the app root (see App.tsx).
 */

import React, { useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Animated,
  Easing,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { Ionicons } from '@expo/vector-icons';
import {
  useHoloToastStore,
  type HoloToastItem,
  type HoloToastStatus,
} from '@/store/useHoloToastStore';

/* ---------- animated typing dots (loading) ---------- */

const LoadingDots: React.FC<{ color: string }> = ({ color }) => {
  const dots = [useRef(new Animated.Value(0.3)).current, useRef(new Animated.Value(0.3)).current, useRef(new Animated.Value(0.3)).current];
  const reduceMotion = useReduceMotion();

  // Under Reduce Motion the dots rest at their first frame.
  useEffect(() => {
    if (reduceMotion) return;
    const animations = dots.map((dot, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 160),
          Animated.timing(dot, { toValue: 1, duration: 320, easing: Easing.out(Easing.ease), useNativeDriver: true }),
          Animated.timing(dot, { toValue: 0.3, duration: 320, easing: Easing.in(Easing.ease), useNativeDriver: true }),
          Animated.delay((dots.length - 1 - i) * 160),
        ]),
      ),
    );
    animations.forEach((a) => a.start());
    return () => animations.forEach((a) => a.stop());
  }, [reduceMotion]);

  useEffect(() => {
    if (reduceMotion) dots.forEach((d) => d.setValue(0.3));
  }, [reduceMotion]);

  return (
    <View style={styles.dotsRow}>
      {dots.map((dot, i) => (
        <Animated.View
          key={i}
          style={[styles.dot, { backgroundColor: color, opacity: dot, transform: [{ scale: dot }] }]}
        />
      ))}
    </View>
  );
};

export const HoloToast: React.FC = () => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();

  const current = useHoloToastStore((s) => s.current);
  const hide = useHoloToastStore((s) => s.hide);

  // Keep the last item around during the exit animation so it doesn't pop out.
  const [rendered, setRendered] = React.useState<HoloToastItem | null>(null);
  const translateY = useRef(new Animated.Value(-160)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRevision = useRef<number>(-1);
  const lastHaptic = useRef<string>('');

  const animateOut = useCallback(
    (onDone?: () => void) => {
      Animated.parallel([
        Animated.timing(translateY, { toValue: -160, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished) onDone?.();
      });
    },
    [translateY, opacity],
  );

  // React to store changes: show, swap, or hide.
  useEffect(() => {
    if (current) {
      const isNewRevision = current.revision !== lastRevision.current;
      lastRevision.current = current.revision;
      setRendered(current);

      // Fire haptics once per revision for terminal states.
      if (Platform.OS !== 'web' && isNewRevision && current.id + current.revision !== lastHaptic.current) {
        lastHaptic.current = current.id + current.revision;
        if (current.status === 'success') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } else if (current.status === 'error') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        } else if (current.status === 'loading') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      }

      // Entry / replay animation.
      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, tension: 90, friction: 13 }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start();

      // Schedule auto-dismiss for non-loading toasts.
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
      if (current.duration != null) {
        dismissTimer.current = setTimeout(() => hide(current.id), current.duration);
      }
    } else if (rendered) {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
      animateOut(() => setRendered(null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, current?.revision, current?.duration]);

  useEffect(() => () => { if (dismissTimer.current) clearTimeout(dismissTimer.current); }, []);

  const handleDismiss = useCallback(() => {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    hide();
  }, [hide]);

  const handlePress = useCallback(() => {
    const action = rendered?.onPress;
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    hide();
    action?.();
  }, [rendered, hide]);

  if (!rendered) return null;

  // Polish pass (17 Nov, "three kinds of toast"): turquoise for done and
  // working, coral for a failure; one quiet card, no edge bar.
  const accent =
    rendered.status === 'success'
      ? '#2EC4B6'
      : rendered.status === 'error'
        ? '#E8786E'
        : rendered.status === 'info'
          ? '#5ED6CB'
          : '#2EC4B6';

  const titleColor = isLight ? '#141615' : '#F4F2EC';
  const messageColor = isLight ? '#5A6B7A' : '#8E8B83';

  const content = (
    <View style={styles.row}>
      {rendered.status === 'loading' ? (
        <View style={[styles.statusCircle, { borderWidth: 2, borderColor: accent + '55', borderTopColor: accent }]} testID="toast-status-loading" />
      ) : (
        <View style={[styles.statusCircle, { backgroundColor: accent }]} testID={`toast-status-${rendered.status}`}>
          <Ionicons name={rendered.status === 'error' ? 'close' : rendered.status === 'info' ? 'information' : 'checkmark'} size={20} color={rendered.status === 'error' ? '#2A0E0B' : '#062523'} />
        </View>
      )}

      <View style={styles.textWrap}>
        {!!rendered.title && (
          <Text style={[styles.title, { color: titleColor }]} numberOfLines={1}>
            {rendered.title}
          </Text>
        )}
        <View style={styles.messageRow}>
          <Text
            style={[styles.message, { color: rendered.title ? messageColor : titleColor, fontWeight: rendered.title ? '500' : '600' }]}
            numberOfLines={2}
          >
            {rendered.message}
          </Text>
          {rendered.status === 'loading' && <LoadingDots color={accent} />}
        </View>
      </View>
    </View>
  );

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.container, { top: insets.top + 8, opacity, transform: [{ translateY }] }]}
    >
      <TouchableOpacity activeOpacity={0.92} onPress={rendered.onPress ? handlePress : handleDismiss} style={[styles.card, { borderColor: isLight ? 'rgba(0,0,0,0.08)' : '#262828' }]}>
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={70}
            tint={isLight ? 'systemChromeMaterialLight' : 'systemChromeMaterialDark'}
            style={styles.blur}
          >
            <View style={[styles.glass, { backgroundColor: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(20,23,22,0.82)' }]}>
              {content}
            </View>
          </BlurView>
        ) : (
          <View style={[styles.androidCard, { backgroundColor: isLight ? 'rgba(255,255,255,0.98)' : '#141716' }]}>
            {content}
          </View>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 9999,
    alignItems: 'center',
  },
  statusCircle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  card: {
    width: '100%',
    maxWidth: 460,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 10,
  },
  blur: {
    width: '100%',
  },
  glass: {
    width: '100%',
  },
  androidCard: {
    width: '100%',
  },
  accentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingLeft: 12,
    paddingRight: 16,
    gap: 13,
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    position: 'absolute',
    right: -4,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  statusBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 14,
  },
  textWrap: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 3,
    letterSpacing: 0.1,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  message: {
    fontSize: 14,
    lineHeight: 19,
    flexShrink: 1,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 6,
    gap: 3,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
});

export default HoloToast;
