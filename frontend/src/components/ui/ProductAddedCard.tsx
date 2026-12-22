/**
 * ProductAddedCard — premium, Holo-guided "product added" confirmation.
 *
 * A single minimal glass card anchored to the bottom of the screen, shown after
 * a product is added by ANY method (manual, scan, shopping list, Holo, …).
 *
 *  - Single add:   "Cucumber added" · "Fridge → Vegetables & Fruits"  [View] [Undo]
 *  - Grouped add:  "7 products added" · "Fridge: 4 · Freezer: 1 · Pantry: 2"  [Review]
 *
 * In Family Mode it also shows who added the product (name + avatar).
 * Mount once near the app root (see App.tsx). Driven by `useJustAddedStore`.
 */

import React, { useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Animated,
  Easing,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { MemberBadge } from '@/components/family/MemberBadge';
import { getProductIcon } from '@/utils/productIcons';
import { navigationRef, popTo } from '@/navigation/navigationRef';
import { openInventory } from '@/widgets/links';
import { getSectionNameKey } from '@/utils/sectionPlacement';
import { useInventoryStore } from '@/store/useInventoryStore';
import {
  useJustAddedStore,
  CONFIRMATION_DURATION_MS,
  CONFIRMATION_DURATION_LONG_MS,
  type AddConfirmation,
  type JustAddedItem,
  type StorageLocation,
} from '@/store/useJustAddedStore';

/* ---------- storage / section label maps (reuse existing i18n keys) ---------- */

const LOCATION_NAME_KEY: Record<string, string> = {
  fridge: 'home.storage.fridge',
  freezer: 'home.storage.freezer',
  pantry: 'home.storage.pantry',
  longTerm: 'home.storage.longTerm',
};

const LOCATION_FALLBACK: Record<string, string> = {
  fridge: 'Fridge',
  freezer: 'Freezer',
  pantry: 'Pantry',
  longTerm: 'Long-term storage',
};

const LOCATION_ORDER: StorageLocation[] = ['fridge', 'freezer', 'pantry', 'longTerm'];

/* ---------- component ---------- */

export const ProductAddedCard: React.FC = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();

  const confirmation = useJustAddedStore((s) => s.confirmation);
  const dismiss = useJustAddedStore((s) => s.dismiss);
  const requestFocus = useJustAddedStore((s) => s.requestFocus);

  const { getTranslatedName } = useProductTranslation(
    confirmation?.items.map((i) => i.name) ?? [],
  );

  const [rendered, setRendered] = React.useState<AddConfirmation | null>(null);
  const translateY = useRef(new Animated.Value(200)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRevision = useRef<number>(-1);

  const locationLabel = useCallback(
    (loc: string) =>
      t(LOCATION_NAME_KEY[loc] ?? '', { defaultValue: LOCATION_FALLBACK[loc] ?? loc }),
    [t],
  );

  const sectionLabel = useCallback(
    (sectionKey: string) => {
      const key = getSectionNameKey(sectionKey);
      return key ? t(key, { defaultValue: sectionKey }) : sectionKey;
    },
    [t],
  );

  const animateOut = useCallback(
    (onDone?: () => void) => {
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: 200,
          duration: 220,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
      ]).start(({ finished }) => finished && onDone?.());
    },
    [translateY, opacity],
  );

  useEffect(() => {
    if (confirmation) {
      const isNew = confirmation.revision !== lastRevision.current;
      lastRevision.current = confirmation.revision;
      setRendered(confirmation);

      if (Platform.OS !== 'web' && isNew) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }

      translateY.setValue(200);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, tension: 80, friction: 12 }),
        Animated.timing(opacity, { toValue: 1, duration: 240, useNativeDriver: true }),
      ]).start();

      // Keep the card up longer when a product landed outside the Fridge, so
      // it's unmistakable where it went.
      const hasNonFridge = confirmation.items.some((i) => i.location !== 'fridge');
      const duration = hasNonFridge ? CONFIRMATION_DURATION_LONG_MS : CONFIRMATION_DURATION_MS;
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
      dismissTimer.current = setTimeout(() => dismiss(), duration);
    } else if (rendered) {
      if (dismissTimer.current) clearTimeout(dismissTimer.current);
      animateOut(() => setRendered(null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmation?.revision, confirmation]);

  useEffect(() => () => { if (dismissTimer.current) clearTimeout(dismissTimer.current); }, []);

  const handleView = useCallback(
    (item: JustAddedItem) => {
      dismiss();
      requestFocus(item.location);
      if (navigationRef.isReady()) {
        navigationRef.navigate('CategoryItems', {
          category: item.sectionKey,
          location: item.location,
        });
      }
    },
    [dismiss, requestFocus],
  );

  const handleReview = useCallback(
    (items: JustAddedItem[]) => {
      dismiss();
      // Focus the storage tab that received the most products.
      const counts: Record<string, number> = {};
      items.forEach((i) => { counts[i.location] = (counts[i.location] ?? 0) + 1; });
      const dominant = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ??
        'fridge') as StorageLocation;
      requestFocus(dominant);
      if (navigationRef.isReady()) {
        openInventory({ navigate: (...args: unknown[]) => (navigationRef.navigate as (...a: unknown[]) => void)(...args), popTo } as never);
      }
    },
    [dismiss, requestFocus],
  );

  const handleUndo = useCallback(
    async (item: JustAddedItem) => {
      dismiss();
      if (!item.itemId) return;
      try {
        const store = useInventoryStore.getState();
        if (item.merged && item.previousQuantity > 0) {
          await store.updateItem(item.itemId, { quantity: item.previousQuantity });
        } else {
          await store.deleteItem(item.itemId);
        }
      } catch {
        // Non-fatal: leave the item in place if undo fails.
      }
    },
    [dismiss],
  );

  if (!rendered) return null;

  const items = rendered.items;
  const isGrouped = items.length > 1;
  const accent = colors.deepTurquoise;
  const titleColor = isLight ? '#1A2634' : '#FFFFFF';
  const subColor = isLight ? '#5A6B7A' : 'rgba(255,255,255,0.7)';
  const first = items[0];

  // Grouped breakdown: "Fridge: 4 · Freezer: 1 · Pantry: 2"
  const groupCounts: Record<string, number> = {};
  items.forEach((i) => { groupCounts[i.location] = (groupCounts[i.location] ?? 0) + 1; });
  const breakdown = LOCATION_ORDER.filter((l) => groupCounts[l])
    .map((l) => `${locationLabel(l)}: ${groupCounts[l]}`)
    .join('  ·  ');

  const title = isGrouped
    ? t('justAdded.grouped.title', {
        count: items.length,
        defaultValue: '{{count}} products added',
      })
    : t('justAdded.single.title', {
        name: getTranslatedName(first.name),
        defaultValue: '{{name}} added',
      });

  const subtitle = isGrouped
    ? breakdown
    : `${locationLabel(first.location)}  →  ${sectionLabel(first.sectionKey)}`;

  const iconEmoji = !isGrouped
    ? first.emoji || getProductIcon(first.name, first.category)
    : undefined;

  const addedBy = rendered.addedBy;

  const content = (
    <View style={styles.body}>
      <View style={styles.topRow}>
        {/* Leading visual: product icon (single) or stacked badge (grouped) */}
        {isGrouped ? (
          <View style={[styles.groupIcon, { backgroundColor: accent + (isLight ? '18' : '2A') }]}>
            <Text style={[styles.groupIconText, { color: accent }]}>{items.length}</Text>
          </View>
        ) : (
          <View style={[styles.iconWrap, { backgroundColor: accent + (isLight ? '14' : '22') }]}>
            <HoloEmoji emoji={iconEmoji} name={first.emoji ? undefined : first.name} size={34} />
          </View>
        )}

        <View style={styles.textWrap}>
          <Text style={[styles.title, { color: titleColor }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.subtitle, { color: subColor }]} numberOfLines={1}>
            {subtitle}
          </Text>
          {!!addedBy && (
            <View style={styles.addedByRow}>
              <MemberBadge name={addedBy.name} avatarUrl={addedBy.avatarUrl} size={16} />
              <FitText style={[styles.addedByText, { color: subColor }]} numberOfLines={1}>
                {t('justAdded.addedBy', { name: addedBy.name, defaultValue: 'Added by {{name}}' })}
              </FitText>
            </View>
          )}
        </View>

        <TouchableOpacity
          onPress={dismiss}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.closeBtn}
        >
          <Text style={[styles.closeText, { color: subColor }]}>✕</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.actionsRow}>
        {isGrouped ? (
          <TouchableOpacity
            onPress={() => handleReview(items)}
            style={[styles.primaryBtn, { backgroundColor: accent }]}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnText}>
              {t('justAdded.review', 'Review')}
            </Text>
          </TouchableOpacity>
        ) : (
          <>
            <TouchableOpacity
              onPress={() => handleView(first)}
              style={[styles.primaryBtn, { backgroundColor: accent }]}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryBtnText}>{t('justAdded.view', 'View')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => handleUndo(first)}
              style={[styles.secondaryBtn, { borderColor: isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.18)' }]}
              activeOpacity={0.7}
            >
              <Text style={[styles.secondaryBtnText, { color: titleColor }]}>
                {t('common.undo', 'Undo')}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.container,
        { bottom: insets.bottom + 88, opacity, transform: [{ translateY }] },
      ]}
    >
      <View style={[styles.card, { borderColor: accent + (isLight ? '44' : '3A') }]}>
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={72}
            tint={isLight ? 'systemChromeMaterialLight' : 'systemChromeMaterialDark'}
            style={styles.blur}
          >
            <View
              style={[
                styles.glass,
                { backgroundColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(26,30,36,0.66)' },
              ]}
            >
              {content}
            </View>
          </BlurView>
        ) : (
          <View
            style={[
              styles.androidCard,
              { backgroundColor: isLight ? 'rgba(255,255,255,0.99)' : 'rgba(28,32,38,0.99)' },
            ]}
          >
            {content}
          </View>
        )}
        <View style={[styles.accentBar, { backgroundColor: accent }]} pointerEvents="none" />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 9998,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 460,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 22,
    elevation: 12,
  },
  blur: { width: '100%' },
  glass: { width: '100%' },
  androidCard: { width: '100%' },
  accentBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    borderTopLeftRadius: 22,
    borderBottomLeftRadius: 22,
  },
  body: {
    paddingVertical: 14,
    paddingLeft: 14,
    paddingRight: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupIconText: {
    fontSize: 19,
    fontWeight: '800',
  },
  textWrap: {
    flex: 1,
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
  },
  addedByRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
    gap: 5,
  },
  addedByText: {
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  closeBtn: {
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  closeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  primaryBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  secondaryBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});

export default ProductAddedCard;
