/**
 * "What's in your fridge?" (H2, the first minute, 7 Dec 2026): a calm
 * four-column grid of everyday products, tapped instead of typed, then
 * "Fill my fridge · N items" saves them and lands on Home with the fridge full
 * and a quiet confirmation. No model call: the products are the manual-add
 * catalog, the save is the inventory store's `addItem`, and every expiry date is
 * the store's shelf-life estimate (`estimateExpiryDate`), labelled as estimated.
 *
 * Opened by the first run in front of the plan page (`then`, onboarding/wow.ts),
 * which follows once the user is on Home, by Home's empty-fridge card and its
 * one-time first-session open (no `then`), and by the fridge's Add sheet
 * (`from: 'fridge'`: usuals first, back to the fridge after).
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import type { RootStackParamList } from '@/navigation/types';
import { useInventoryLimitGate } from '@/features/subscription/useInventoryLimitGate';
import { productDisplayName } from '@/services/productSearchService';
import { LinearGradient } from 'expo-linear-gradient';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useUserStore } from '@/store/useUserStore';
import { isInventoryLimitError } from '@/features/subscription/inventoryLimit';
import { holoToast } from '@/store/useHoloToastStore';
import { requestStoreReview } from '@/store/useFeedbackStore';
import { refreshForYou } from '@/recipes/rotation';
import { createQuickFridgeSaver, quickFridgeProducts } from '@/onboarding/quickFridge';
import { leaveQuickFridge } from '@/onboarding/wow';
import { LuxScreen, Pill, RoundButton, useLux } from '@/components/lux/kit';
import { useUsualProducts, usualInventoryItem } from '@/components/inventory/UsualsCard';
import { KitchenSection, KitchenTile, KitchenTitle, kitchenStyles, kitchenTileWidth } from '@/components/lux/KitchenPicker';

const HOLO_IMG = require('@/assets/holo/holo.png');
const HOLO_WINTER_IMG = require('@/assets/holo/holo_winter.png');


export const QuickFridgeScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'QuickFridge'>>();
  const then = route.params?.then;
  // From the fridge's Add sheet (27 Nov 2026): the person's usuals first, then everyday products; back to the fridge after.
  const fromFridge = route.params?.from === 'fridge';
  const fridgeItems = useInventoryStore((st) => st.items);
  const inFridgeNames = useMemo(() => fridgeItems.map((it) => it.name).filter(Boolean) as string[], [fridgeItems]);
  const { usuals } = useUsualProducts(inFridgeNames);
  const lux = useLux();
  const insets = useSafeAreaInsets();
  const handleInventoryLimit = useInventoryLimitGate();
  const { width: screenWidth } = useWindowDimensions();
  const tileWidth = kitchenTileWidth(Math.min(screenWidth, 560) - PAD * 2);

  const products = useMemo(() => quickFridgeProducts(), []);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const saverRef = useRef<ReturnType<typeof createQuickFridgeSaver> | null>(null);
  if (!saverRef.current) {
    saverRef.current = createQuickFridgeSaver((item, opts) => useInventoryStore.getState().addItem(item, opts));
  }
  const busy = useRef(false);
  const left = useRef(false);

  const toggle = useCallback((id: string) => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const leave = useCallback(
    (tab: 'Home' | 'Recipes') => {
      if (left.current) return;
      left.current = true;
      leaveQuickFridge(navigation, tab, then);
    },
    [navigation, then],
  );

  const handleAdd = useCallback(async () => {
    if (busy.current || selected.length === 0) return;
    busy.current = true;
    setSaving(true);
    try {
      const ids = products.map((product) => product.id).filter((id) => selected.includes(id));
      for (const u of usuals.filter((x) => selected.includes(`u:${x.key}`))) {
        try {
          await useInventoryStore.getState().addItem(usualInventoryItem(u), { locationSource: 'auto' });
        } catch (e) {
          if (isInventoryLimitError(e)) { handleInventoryLimit(e); return; }
        }
      }
      const result = ids.length ? await saverRef.current!(ids) : { limitError: null as any };
      if (result.limitError) {
        handleInventoryLimit(result.limitError);
        return;
      }
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // The fridge changed: the For-you pool is read again in the background.
      void refreshForYou();
      if (fromFridge) {
        holoToast.success(t('onboarding.quickFridge.added', { count: selected.length }));
        navigation.goBack();
        return;
      }
      // H2: straight to Home with the fridge full and one quiet line; the plan
      // page still follows when the grid stood in front of one (`then`).
      // "Dates are estimated" only while the shelf-life estimate is on (Settings).
      const estimated = useUserStore.getState().settings?.expiryEstimatesEnabled ?? true;
      // 14 Dec 2026: a tap on the line opens tonight's first dish from what was just added.
      holoToast.success(t(estimated ? 'onboarding.quickFridge.hero.done' : 'onboarding.quickFridge.added', { count: selected.length }), {
        onPress: () => navigation.navigate('CookNow'),
      });
      leave('Home');
      // A good moment for the App Store / Google Play rating (throttled inside the store).
      requestStoreReview();
    } catch {
      holoToast.error(t('holoToast.inventory.failed', "Holo couldn't add to your fridge"), {
        title: t('holoToast.title.error', 'Oops'),
      });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [selected, products, usuals, fromFridge, navigation, handleInventoryLimit, leave, t]);

  const count = selected.length;

  return (
    <View style={{ flex: 1 }} testID="quick-fridge">
      <LuxScreen bottomInset={200}>
        <View style={styles.topBar}>
          <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="quick-fridge-back" />
        </View>
        <View style={styles.pad}>
          {fromFridge ? (
            <KitchenTitle gold eyebrow={t('onboarding.quickFridge.eyebrow')} top={t('onboarding.quickFridge.fill_top')} accent={t('onboarding.quickFridge.fill_accent')} subtitle={t('onboarding.quickFridge.fill_sub')} holo={HOLO_WINTER_IMG} testID="quick-fridge-title" />
          ) : (
            <View style={styles.hero} testID="quick-fridge-title">
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={[styles.heroEyebrow, { color: lux.tealSoft }]}>{t('onboarding.quickFridge.eyebrow').toUpperCase()}</Text>
                <Text style={[styles.heroTitle, { color: lux.ink }]}>{t('onboarding.quickFridge.title')}</Text>
                <Text style={[styles.heroSub, { color: lux.muted }]}>{t('onboarding.quickFridge.hero.sub')}</Text>
              </View>
              <Image source={HOLO_IMG} style={styles.heroHolo} resizeMode="contain" accessibilityIgnoresInvertColors />
            </View>
          )}
          {usuals.length > 0 ? (
            <>
              <KitchenSection text={t('usuals.eyebrow')} />
              <View style={kitchenStyles.grid}>
                {usuals.map((u) => {
                  const id = `u:${u.key}`;
                  return <KitchenTile key={id} width={tileWidth} label={u.name} emoji={u.emoji} name={u.name} selected={selected.includes(id)} onPress={() => toggle(id)} disabled={saving} testID={`quick-fridge-usual-${u.key}`} />;
                })}
              </View>
              <KitchenSection text={t('onboarding.quickFridge.everyday')} />
            </>
          ) : (
            <View style={{ height: 26 }} />
          )}
          <View style={kitchenStyles.grid}>
            {products.map((product) => (
              <KitchenTile
                key={product.id}
                width={tileWidth}
                label={productDisplayName(product, t)}
                emoji={product.emoji}
                name={product.defaultName}
                selected={selected.includes(product.id)}
                onPress={() => toggle(product.id)}
                disabled={saving}
                testID={`quick-fridge-tile-${product.id}`}
              />
            ))}
          </View>
        </View>
        {/* The photo scans stay on the fridge's own picker; the first minute is tap-only, no AI. */}
        {fromFridge ? (
          <View style={styles.scanRow}>
            <Pill kind="ghost" label={t('onboarding.quickFridge.scanReceipt')} onPress={() => navigation.navigate('AddItem', { mode: 'receipt' })} style={{ flex: 1 }} testID="quick-fridge-receipt" />
            <Pill kind="ghost" label={t('onboarding.quickFridge.scanFridge')} onPress={() => navigation.navigate('AddItem', { mode: 'multi' })} style={{ flex: 1 }} testID="quick-fridge-scan" />
          </View>
        ) : null}
      </LuxScreen>
      <LinearGradient colors={lux.dark ? ['rgba(6,6,6,0)', '#060606'] : ['rgba(247,245,240,0)', lux.bg]} locations={[0, 0.35]} style={[styles.footer, { paddingBottom: insets.bottom + 18 }]} pointerEvents="box-none">
        {fromFridge ? (
          <Text style={[styles.count, { color: lux.muted }]} testID="quick-fridge-count">
            {count > 0 ? t('onboarding.setup.kitchen.picked', { count }) : ' '}
          </Text>
        ) : null}
        <Pill
          label={
            fromFridge
              ? count > 0
                ? t('onboarding.quickFridge.add_fridge', { count })
                : t('onboarding.quickFridge.addNone')
              : count > 0
                ? t('onboarding.quickFridge.hero.fill', { count })
                : t('onboarding.quickFridge.hero.fillNone')
          }
          onPress={handleAdd}
          disabled={count === 0 || saving}
          testID="quick-fridge-add"
        />
        {fromFridge ? (
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" style={styles.skip} testID="quick-fridge-skip" disabled={saving}>
            <Text style={[styles.skipText, { color: lux.muted }]}>{t('onboarding.quickFridge.not_now')}</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.links}>
            <QuietLink label={t('onboarding.quickFridge.hero.search')} onPress={() => navigation.navigate('AddManualSelect')} disabled={saving} color={lux.muted} testID="quick-fridge-search" />
            <Text style={[styles.dot, { color: lux.muted }]}>·</Text>
            {/* Plan gate unchanged: AddItem's barcode mode checks 'scan.barcode' and offers the plan page when it is not included. */}
            <QuietLink label={t('onboarding.quickFridge.hero.barcode')} onPress={() => navigation.navigate('AddItem', { mode: 'barcode' })} disabled={saving} color={lux.muted} testID="quick-fridge-barcode" />
            <Text style={[styles.dot, { color: lux.muted }]}>·</Text>
            <QuietLink label={t('onboarding.quickFridge.hero.later')} onPress={() => leave('Home')} disabled={saving} color={lux.muted} testID="quick-fridge-skip" />
          </View>
        )}
      </LinearGradient>
    </View>
  );
};

const QuietLink: React.FC<{ label: string; onPress: () => void; disabled?: boolean; color: string; testID?: string }> = ({ label, onPress, disabled, color, testID }) => (
  <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }} testID={testID}>
    <Text style={[styles.linkText, { color }]}>{label}</Text>
  </TouchableOpacity>
);

const PAD = 20;

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'flex-start' },
  heroEyebrow: { fontSize: 11, letterSpacing: 3.4, fontWeight: '600', marginBottom: 12 },
  heroTitle: { fontSize: 32, lineHeight: 37, letterSpacing: -0.9, fontWeight: '600' },
  heroSub: { fontSize: 15, lineHeight: 22, marginTop: 12 },
  heroHolo: { width: 84, height: 108, marginTop: -4 },
  links: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', paddingVertical: 16, gap: 10 },
  linkText: { fontSize: 13.5, letterSpacing: 0.1 },
  dot: { fontSize: 13.5, opacity: 0.6 },
  topBar: { paddingHorizontal: 16, paddingTop: 6 },
  pad: { paddingHorizontal: PAD, paddingTop: 22, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -0.5, marginTop: 8, lineHeight: 36 },
  sub: { fontSize: 15, lineHeight: 21, marginTop: 22 },
  section: { fontSize: 12, letterSpacing: 2, fontWeight: '600', paddingHorizontal: 24, marginTop: 22 },
  cloud: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, marginTop: 14 },
  chip: { height: 36, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 13 },
  scanRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginTop: 22 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 30 },
  count: { textAlign: 'center', fontSize: 13, marginBottom: 12 },
  skip: { alignItems: 'center', paddingVertical: 16 },
  skipText: { fontSize: 14 },
});
