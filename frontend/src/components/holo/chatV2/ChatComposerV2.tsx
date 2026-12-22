/**
 * Chat v2 composer: camera · field · mic · turquoise arrow, in one dark pill
 * (mockups `chat-00-main`, `holochat-C-topic`). Camera and mic render only when
 * the screen gives them something to do, so no button on this row is ever dead.
 *
 * Prop-driven like `HoloChatComposer`: recording, sending and focus belong to
 * the parent. Hides the global ✓ keyboard bar while focused, as that one does.
 */
import React from 'react';
import { Image, StyleSheet, Text, TextInput, TouchableOpacity, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useHideKeyboardBar } from '@/components/ui/KeyboardBar';
import { TourAnchor } from '@/features/tour';
import { borderRadius, spacing } from '@/theme';
import { chatV2Palette } from './palette';

export interface ChatComposerV2Props {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  placeholder: string;
  inputRef?: React.RefObject<TextInput | null>;
  isSending: boolean;
  sendDisabled: boolean;
  onFocus?: () => void;
  /** Offers take / choose a photo to attach to the question. Absent = no camera button. */
  onCameraPress?: () => void;
  /**
   * The photo waiting to go with the next message. Takes the camera button's
   * slot as a round thumbnail; tapping it removes the photo.
   */
  attachment?: { uri: string; onRemove: () => void } | null;
  /** Starts / stops voice input. Absent = no mic. */
  onVoicePress?: () => void;
  isRecording?: boolean;
  recordingDuration?: number;
  tourAnchorId?: string;
  style?: StyleProp<ViewStyle>;
  /** Overrides for the text field itself (type size). */
  inputStyle?: StyleProp<TextStyle>;
  testID?: string;
}

export const ChatComposerV2: React.FC<ChatComposerV2Props> = ({
  value,
  onChangeText,
  onSend,
  placeholder,
  inputRef,
  isSending,
  sendDisabled,
  onFocus,
  onCameraPress,
  attachment,
  onVoicePress,
  isRecording = false,
  recordingDuration = 0,
  tourAnchorId,
  style,
  inputStyle,
  testID = 'chat-composer',
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const p = chatV2Palette(colors);

  const [focused, setFocused] = React.useState(false);
  useHideKeyboardBar(focused);
  const handleFocus = React.useCallback(() => {
    setFocused(true);
    onFocus?.();
  }, [onFocus]);
  const handleBlur = React.useCallback(() => setFocused(false), []);

  return (
    <View style={[styles.pill, { backgroundColor: p.composer, borderColor: p.composerBorder }, style]} testID={testID}>
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
      {attachment ? (
        <TouchableOpacity
          onPress={attachment.onRemove}
          disabled={isSending}
          style={[styles.iconButton, { backgroundColor: p.rowSurface }]}
          accessibilityRole="button"
          accessibilityLabel={t('holoChatV2.photo.remove')}
          testID={`${testID}-attachment`}
        >
          <Image source={{ uri: attachment.uri }} style={styles.attachmentThumb} />
          <View style={[styles.attachmentRemove, { backgroundColor: p.primary }]}>
            <Ionicons name="close" size={10} color={p.onPrimary} />
          </View>
        </TouchableOpacity>
      ) : onCameraPress ? (
        <TouchableOpacity
          onPress={onCameraPress}
          disabled={isSending}
          style={[styles.iconButton, { backgroundColor: p.rowSurface }]}
          accessibilityRole="button"
          accessibilityLabel={t('holoChatV2.photo.attachTitle')}
          testID={`${testID}-camera`}
        >
          <Ionicons name="camera-outline" size={20} color={p.text} />
        </TouchableOpacity>
      ) : null}
      <TextInput
        ref={inputRef}
        style={[styles.input, { color: p.text }, inputStyle]}
        placeholder={placeholder}
        placeholderTextColor={p.muted}
        value={value}
        onChangeText={onChangeText}
        onFocus={handleFocus}
        onBlur={handleBlur}
        multiline
        autoCorrect
        autoCapitalize="sentences"
        editable={!isSending}
        testID={`${testID}-input`}
      />
      {onVoicePress ? (
        <TouchableOpacity
          onPress={onVoicePress}
          disabled={isSending}
          style={[styles.iconButton, { backgroundColor: isRecording ? p.primary : p.rowSurface }]}
          accessibilityRole="button"
          testID={`${testID}-mic`}
        >
          {isRecording ? (
            <View style={styles.recording}>
              <View style={[styles.recordingDot, { backgroundColor: p.onPrimary }]} />
              <Text style={[styles.recordingTime, { color: p.onPrimary }]}>
                {Math.floor(recordingDuration / 60)}:{(recordingDuration % 60).toString().padStart(2, '0')}
              </Text>
            </View>
          ) : (
            <Ionicons name="mic-outline" size={20} color={p.text} />
          )}
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity
        onPress={onSend}
        disabled={sendDisabled}
        style={[styles.sendButton, { backgroundColor: p.primary, opacity: sendDisabled ? 0.45 : 1 }]}
        accessibilityRole="button"
        testID={`${testID}-send`}
      >
        <Ionicons name="arrow-forward" size={20} color={p.onPrimary} />
      </TouchableOpacity>
    </View>
  );
};

/**
 * Half the pill's single-line height: 40 (input minHeight) + 2 × spacing.sm
 * vertical padding + 2 × 1 border = 58. At one line this is the same full pill
 * `borderRadius.round` drew. Once the field grows to several lines, `round`
 * made iOS curve each corner by half the new height, and the 40pt camera and
 * send circles — pinned to the bottom corners by `alignItems: 'flex-end'` —
 * sat outside that curve. A fixed radius keeps the corners concentric with
 * the buttons at any height.
 */
const COMPOSER_PILL_RADIUS = 29;

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: COMPOSER_PILL_RADIUS,
    borderWidth: 1,
    paddingLeft: spacing.sm,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  // The attached photo fills the camera button's own circle; the small turquoise
  // dot in its corner is the only thing added to the row.
  attachmentThumb: { width: 40, height: 40, borderRadius: 20 },
  attachmentRemove: { position: 'absolute', top: -2, right: -2, width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    fontSize: 16, // same as the Recipes search and Shopping add inputs
    minHeight: 40,
    maxHeight: 120,
    paddingVertical: 10,
    paddingHorizontal: spacing.xs,
    textAlignVertical: 'top',
  },
  sendButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  recording: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  recordingDot: { width: 7, height: 7, borderRadius: 4 },
  recordingTime: { fontSize: 11, fontWeight: '700' },
});
