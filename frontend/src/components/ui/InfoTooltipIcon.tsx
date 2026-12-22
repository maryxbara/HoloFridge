/**
 * Info Tooltip Icon
 * Small round (i) badge that opens a glass tooltip bubble anchored to the icon.
 * Mirrors the "Estimated total" info affordance on the Shopping list screen.
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  Animated,
  Modal,
  Pressable,
  Dimensions,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme';

interface InfoTooltipIconProps {
  text: string;
  accessibilityLabel?: string;
}

export const InfoTooltipIcon: React.FC<InfoTooltipIconProps> = ({ text, accessibilityLabel }) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const [visible, setVisible] = React.useState(false);
  const [anchor, setAnchor] = React.useState<{ offset: number; showAbove: boolean } | null>(null);
  const opacity = React.useRef(new Animated.Value(0)).current;
  const iconRef = React.useRef<View>(null);

  const open = React.useCallback(() => {
    const show = (offset: number, showAbove: boolean) => {
      setAnchor({ offset, showAbove });
      setVisible(true);
      opacity.setValue(0);
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    };
    const windowHeight = Dimensions.get('window').height;
    if (iconRef.current?.measureInWindow) {
      iconRef.current.measureInWindow((_x, y, _w, h) => {
        const showAbove = y > windowHeight * 0.5;
        show(showAbove ? windowHeight - y + 8 : y + h + 8, showAbove);
      });
    } else {
      show(windowHeight * 0.4, false);
    }
  }, [opacity]);

  const close = React.useCallback(() => {
    Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(() => {
      setVisible(false);
    });
  }, [opacity]);

  const body = <Text style={[styles.infoText, { color: colors.textSecondary }]}>{text}</Text>;

  return (
    <>
      <Pressable
        ref={iconRef}
        onPress={open}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? text}
      >
        <View
          style={[
            styles.infoIcon,
            { borderColor: isLight ? 'rgba(50,192,181,0.5)' : 'rgba(50,192,181,0.45)' },
          ]}
        >
          <Text style={[styles.infoIconText, { color: colors.deepTurquoise }]}>i</Text>
        </View>
      </Pressable>

      <Modal visible={visible} transparent={true} animationType="none" onRequestClose={close}>
        <Pressable style={styles.infoOverlay} onPress={close}>
          <Animated.View
            style={[
              styles.infoTooltip,
              anchor?.showAbove ? { bottom: anchor.offset } : { top: anchor?.offset ?? 0 },
              { opacity },
            ]}
          >
            <View style={styles.infoClip}>
              {Platform.OS === 'ios' ? (
                <BlurView intensity={50} tint={isLight ? 'light' : 'dark'}>
                  <View style={[styles.infoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(18,18,18,0.55)' }]}>
                    {body}
                  </View>
                </BlurView>
              ) : (
                <View style={[styles.infoInner, { backgroundColor: isLight ? 'rgba(255,255,255,0.97)' : 'rgba(24,26,28,0.97)' }]}>
                  {body}
                </View>
              )}
            </View>
          </Animated.View>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  infoOverlay: {
    flex: 1,
  },
  infoIcon: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoIconText: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '600',
    fontStyle: 'italic',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  infoTooltip: {
    position: 'absolute',
    left: spacing.lg,
    maxWidth: 320,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.35)',
    shadowColor: '#32C0B5',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  infoClip: {
    borderRadius: 15,
    overflow: 'hidden',
  },
  infoInner: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  infoText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
  },
});
