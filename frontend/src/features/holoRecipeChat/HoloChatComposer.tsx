/**
 * HoloChatComposer — the Holo chat input row (mic + text field + send) with the
 * pulsing turquoise glow.
 *
 * Extracted verbatim from the premium Holo chat screen so the exact same
 * composer can be reused there and inline on the recipe detail screen. It is a
 * dumb, prop-driven component — all behaviour (voice, send, focus) is supplied by
 * the parent. Styling is intentionally identical — do not restyle.
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Animated as RNAnimated,
  TouchableOpacity,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { useHideKeyboardBar } from '@/components/ui/KeyboardBar';
import { TourAnchor } from '@/features/tour';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { spacing } from '@/theme';

interface HoloChatComposerProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onFocus?: () => void;
  placeholder: string;
  inputRef?: React.RefObject<TextInput | null>;
  isSending: boolean;
  sendDisabled: boolean;
  isRecording: boolean;
  recordingDuration: number;
  onVoicePress: () => void;
  voiceDisabled?: boolean;
  /** When set, renders a TourAnchor with this id (used by the premium screen). */
  tourAnchorId?: string;
  /** Overrides the outer wrapper (e.g. bottom margin) without touching the card. */
  wrapperStyle?: StyleProp<ViewStyle>;
}

export const HoloChatComposer: React.FC<HoloChatComposerProps> = ({
  value,
  onChangeText,
  onSend,
  onFocus,
  placeholder,
  inputRef,
  isSending,
  sendDisabled,
  isRecording,
  recordingDuration,
  onVoicePress,
  voiceDisabled,
  tourAnchorId,
  wrapperStyle,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const inputBackground = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.55)';
  const iconSurface = isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(50, 192, 181, 0.35)';

  // This composer already sits above the keyboard with its own send button, so
  // the global ✓ bar would stack a second, duplicate input row on top of it.
  const [isFocused, setIsFocused] = React.useState(false);
  useHideKeyboardBar(isFocused);

  const handleFocus = React.useCallback(() => {
    setIsFocused(true);
    onFocus?.();
  }, [onFocus]);

  const handleBlur = React.useCallback(() => setIsFocused(false), []);


  // Continuous pulsing glow (self-contained so both call sites animate).
  // Paused while the screen is not focused: the Holo tab never unmounts.
  // Under Reduce Motion the glow rests at its faintest.
  const screenFocused = useSafeIsFocused();
  const reduceMotion = useReduceMotion();
  const pulseAnim = React.useRef(new RNAnimated.Value(0)).current;
  React.useEffect(() => {
    if (!screenFocused || reduceMotion) return;
    const pulseAnimation = RNAnimated.loop(
      RNAnimated.sequence([
        RNAnimated.timing(pulseAnim, { toValue: 1, duration: 2000, useNativeDriver: true }),
        RNAnimated.timing(pulseAnim, { toValue: 0, duration: 2000, useNativeDriver: true }),
      ])
    );
    pulseAnimation.start();
    return () => pulseAnimation.stop();
  }, [pulseAnim, screenFocused, reduceMotion]);
  React.useEffect(() => {
    if (reduceMotion) pulseAnim.setValue(0);
  }, [pulseAnim, reduceMotion]);
  // Built once: the composer re-renders on every keystroke, and each
  // `.interpolate()` call creates a new native animated node.
  const glowOpacity = React.useMemo(
    () => pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.4] }),
    [pulseAnim],
  );

  return (
    <RNAnimated.View style={[styles.scrollableInputWrapper, wrapperStyle]}>
      <RNAnimated.View
        style={[
          styles.glowLayer,
          {
            backgroundColor: colors.deepTurquoise,
            opacity: glowOpacity,
          },
        ]}
      />
      <Card
        style={[styles.scrollableInputCard, { backgroundColor: inputBackground }]}
        padding={spacing.lg}
      >
        {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
        <TouchableOpacity
          style={[
            styles.inputIcon,
            { backgroundColor: isRecording ? colors.deepTurquoise : iconSurface },
          ]}
          onPress={onVoicePress}
          disabled={voiceDisabled || isSending}
        >
          {isRecording ? (
            <View style={styles.recordingIndicator}>
              <View style={[styles.recordingDot, { backgroundColor: '#FFFFFF' }]} />
              <Text style={[styles.recordingTime, { color: '#FFFFFF' }]}>
                {Math.floor(recordingDuration / 60)}:{(recordingDuration % 60).toString().padStart(2, '0')}
              </Text>
            </View>
          ) : (
            <Ionicons name="mic" size={20} color={colors.deepTurquoise} />
          )}
        </TouchableOpacity>
        <TextInput
          ref={inputRef}
          style={[styles.input, { color: colors.text }]}
          placeholder={placeholder}
          placeholderTextColor={colors.textSecondary}
          value={value}
          onChangeText={onChangeText}
          onFocus={handleFocus}
          onBlur={handleBlur}
          // Grows line by line up to `maxHeight`, then scrolls inside itself, so a
          // long message is never truncated. The return key inserts a newline;
          // messages are sent with the send button.
          multiline
          autoCorrect={true}
          autoCapitalize="sentences"
        />
        <TouchableOpacity
          style={[
            styles.inputIcon,
            styles.sendIcon,
            { backgroundColor: colors.deepTurquoise, opacity: sendDisabled ? 0.5 : 1 },
          ]}
          onPress={onSend}
          disabled={sendDisabled}
        >
          <Ionicons name="send" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </Card>
    </RNAnimated.View>
  );
};

const styles = StyleSheet.create({
  scrollableInputWrapper: {
    marginBottom: 100,
    position: 'relative',
  },
  glowLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 999,
  },
  scrollableInputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    position: 'relative',
    zIndex: 1,
  },
  inputIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: spacing.sm,
    minWidth: 40,
  },
  // Stays pinned to the bottom of the row as the field grows taller.
  sendIcon: {
    alignSelf: 'flex-end',
  },
  recordingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  recordingTime: {
    fontSize: 11,
    fontWeight: '600',
  },
  input: {
    flex: 1,
    fontSize: 15,
    minHeight: 20,
    // ~5 lines; past that the field scrolls instead of pushing the bar higher.
    maxHeight: 120,
    paddingVertical: 0,
    paddingHorizontal: spacing.sm,
    // Android centres multiline text vertically by default, which makes the
    // first line drift downwards as the field grows.
    textAlignVertical: 'top',
  },
});

export default HoloChatComposer;
