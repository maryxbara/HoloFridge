/**
 * SearchField
 *
 * The app's one search input: a minimal glass field with a leading magnifier
 * and a clear button that appears once there is something to clear.
 *
 * Every value here is lifted verbatim from the search field the add-product
 * flows already draw (`AddManualSelectScreen`, `AddShoppingManualSelectScreen`,
 * `ShoppingRecipePreviewScreen`, `ProductSizesScreen`), so a screen adopting
 * this component looks unchanged. Those four still carry their own copy of the
 * markup; retrofitting them onto this component is a separate task.
 *
 * `overflow` is deliberately left alone: `overflow: 'hidden'` around a
 * `TextInput` swallows touches on Android, the same trap `Card` documents.
 */

import React from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Platform,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TextInput } from '@/components/ui/TextInput';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme';

interface SearchFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  /** Shown only while `value` is non-empty, as the trailing ✕. */
  onClear: () => void;
  placeholder: string;
  /** For a field that is mounted by a tap and should be ready to type into. */
  autoFocus?: boolean;
  /** Outer spacing, so the caller owns where the field sits on its page. */
  style?: StyleProp<ViewStyle>;
}

export const SearchField: React.FC<SearchFieldProps> = ({
  value,
  onChangeText,
  onClear,
  placeholder,
  autoFocus = false,
  style,
}) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.06)',
          borderColor: isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: isLight ? 0.06 : 0.25,
          shadowRadius: 12,
          elevation: 3,
        },
        style,
      ]}
    >
      <Ionicons name="search-outline" size={18} color={colors.textSecondary} style={styles.icon} />
      <TextInput
        style={[styles.input, { color: colors.text }]}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        autoFocus={autoFocus}
      />
      {value.length > 0 && (
        <TouchableOpacity onPress={onClear} style={styles.clearButton}>
          <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    paddingHorizontal: spacing.md,
    minHeight: 52,
  },
  icon: {
    marginRight: spacing.sm,
    opacity: 0.6,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: spacing.sm,
    letterSpacing: -0.2,
  },
  clearButton: {
    padding: spacing.xs,
  },
});

export default SearchField;
