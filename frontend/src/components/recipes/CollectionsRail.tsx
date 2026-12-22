/**
 * Collections on Recipes (18 Nov 2026, Mariia: the Christmas and Chef's Table
 * cards sat low and looked short next to the recipe cards). Right under Holo's
 * pick: one swipeable row of tall portrait cards — the winter table (gold,
 * Holo in his scarf, a one-line countdown) and the Chef's Table (photo,
 * PREMIUM). Each card peeks the next so the row reads as a row.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  Animated,
  Dimensions,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
  christmasPhase,
  countChristmasRecipes,
  type ChristmasPhase,
} from "@/recipes/christmas";
import { CHEF_PHOTOS } from "@/recipes/chefsTable";
import { COLLECTIONS, collectionCoverUrl, fetchCollection, inSeason, type CollectionKey } from "@/recipes/collections";
import { fetchFastHealthy, roundedCount } from "@/recipes/fastHealthy";
import { PremiumTag } from "./ChefsTableCard";
import { GoldTree, VELVET, VelvetBackdrop } from "./FestiveWinter";
import { CollectionCover, pickCovers } from "./CollectionCover";
import { useTheme } from "@/hooks/useTheme";
import { appLanguage } from "@/i18n/appLanguage";

const GOLD = "#D9C08A";
const ART = require("@/assets/holo/holo_winter.png");
const CARD_W = Math.min(300, Math.round(Dimensions.get("window").width * 0.74));
const CARD_H = Math.round(CARD_W * 1.22);
const SEEN_KEY = "holo.collections.seen.v1";
type Key = "christmas" | "chef" | "fast";

/** "New" until the collection is opened once (kept on this phone). */
function useSeen() {
  const [seen, setSeen] = useState<Record<Key, boolean> | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(SEEN_KEY)
      .then((raw) =>
        setSeen({
          christmas: false,
          chef: false,
          fast: false,
          ...(raw ? JSON.parse(raw) : {}),
        }),
      )
      .catch(() => setSeen({ christmas: false, chef: false, fast: false }));
  }, []);
  const mark = useCallback((k: Key) => {
    setSeen((prev) => {
      const next = {
        christmas: false,
        chef: false,
        fast: false,
        ...(prev ?? {}),
        [k]: true,
      };
      AsyncStorage.setItem(SEEN_KEY, JSON.stringify(next)).catch(
        () => undefined,
      );
      return next;
    });
  }, []);
  return { seen, mark };
}

const NewDot: React.FC<{ label: string }> = ({ label }) => (
  <View style={styles.newDot} testID="collections-new">
    <View style={styles.newDotCore} />
    <Text style={styles.newText}>{label}</Text>
  </View>
);

export function CollectionsRail({ now }: { now?: Date }) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  // 20 Nov (Mariia): in light the winter card is white glass with turquoise, like holofridge.com — no gold, no dark box.
  const lt = colors.scheme === "light";
  // 24 Nov 2026 (Mariia picked A1): the winter card is pine velvet in both themes.
  const fc = VELVET;
  const [phase, setPhase] = useState<ChristmasPhase>(() => christmasPhase(now));
  const [count, setCount] = useState<number | null>(null);
  const { seen, mark } = useSeen();
  const reduceMotion = useReduceMotion();
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (now) return;
    const id = setInterval(() => setPhase(christmasPhase()), 30_000);
    return () => clearInterval(id);
  }, [now]);
  useEffect(() => {
    let alive = true;
    countChristmasRecipes()
      .then((n) => alive && setCount(n))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const xmasOn = phase.kind !== "off";
  const xmasOpen = phase.kind === "open";
  // In season (1 Dec – 6 Jan) the winter table leads the row and breathes a slow gold glow.
  useEffect(() => {
    if (!xmasOpen || reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [xmasOpen, reduceMotion, glow]);
  const countdown =
    phase.kind === "soon"
      ? `${phase.days} ${t("christmas.days", { count: phase.days })} · ${String(phase.hours).padStart(2, "0")} ${t("christmas.hours", { count: phase.hours })} · ${String(phase.minutes).padStart(2, "0")} ${t("christmas.minutes", { count: phase.minutes })}`
      : "";

  const xmasCard = xmasOn ? (
    <Pressable
      onPress={() => {
        // 24 Nov 2026 (Mariia): open before December too — a preview of the table, recipes locked until 1 Dec.
        mark("christmas");
        navigation.navigate("ChristmasRecipes");
      }}
      style={[styles.card, { borderColor: fc.border }]}
      accessibilityRole="button"
      accessibilityLabel={
        xmasOpen
          ? t("christmas.open_a11y")
          : t("christmas.soon_a11y", {
              count: phase.kind === "soon" ? phase.days : 0,
            })
      }
      testID="collections-christmas"
    >
      <VelvetBackdrop height={CARD_H} glow={{ left: CARD_W * 0.06, top: CARD_H * 0.26, size: CARD_W * 0.74 }} />
      <GoldTree size={CARD_W * 0.5} style={{ left: CARD_W * 0.11, top: CARD_H * 0.3 }} />
      {xmasOpen ? (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.glow, { opacity: glow }]}
        />
      ) : null}
      <Image
        source={ART}
        style={styles.art}
        contentFit="contain"
        accessibilityIgnoresInvertColors
      />
      {xmasOpen && seen && !seen.christmas ? (
        <View style={styles.newAt}>
          <NewDot label={t("recipeV3.new")} />
        </View>
      ) : null}
      <View style={styles.textTop}>
        <Text style={[styles.eyebrow, { color: fc.accent }]}>
          {t("christmas.eyebrow").toUpperCase()}
        </Text>
        <Text style={[styles.title, { color: fc.ink }]}>{t("christmas.title")}</Text>
        <Text style={[styles.line, { color: fc.muted }]}>
          {count != null && count > 0
            ? t("christmas.recipes", { count })
            : t("christmas.sub")}
        </Text>
      </View>
      <View style={styles.foot}>
        {xmasOpen ? (
          <View style={[styles.goldBtn, { backgroundColor: fc.accent }]}>
            <Text style={[styles.goldBtnText, { color: "#1A1610" }]}>{t("christmas.open")}</Text>
          </View>
        ) : (
          <View style={[styles.countPill, { borderColor: fc.pillBorder, backgroundColor: fc.pillBg }]} testID="collections-countdown">
            <Text style={[styles.countText, { color: fc.accentSoft }]}>{countdown}</Text>
          </View>
        )}
      </View>
    </Pressable>
  ) : null;
  // 24 Nov 2026 (Mariia): more collections after the two flagships — Holo's pick, cover = first recipe.
  const [covers, setCovers] = useState<Partial<Record<CollectionKey, { uris: string[]; count: number }>>>({});
  // 24 Nov 2026 (Mariia: the rail showed only the two flagships): fetch again on focus until the collections arrive —
  // the first fetch can run before the session is restored and come back empty.
  const [tick, setTick] = useState(0);
  const loaded = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!loaded.current) setTick((n) => n + 1);
    }, []),
  );
  useEffect(() => {
    let alive = true;
    Promise.all(
      COLLECTIONS.filter((k) => inSeason(k, now)).map((k) =>
        fetchCollection(k, appLanguage(i18n.language))
          .then((rows) => [k, rows] as const)
          .catch(() => [k, []] as const),
      ),
    ).then((all) => {
      if (!alive) return;
      const next = pickCovers(all);
      loaded.current = Object.keys(next).length > 0;
      setCovers(next);
    });
    return () => {
      alive = false;
    };
  }, [i18n.language, tick]);
  const extraCards = COLLECTIONS.filter((k) => covers[k]).map((k) => (
    <Pressable
      key={k}
      onPress={() => navigation.navigate("RecipeCollection", { collection: k })}
      style={[styles.card, lt && styles.cardPhotoLight]}
      accessibilityRole="button"
      accessibilityLabel={`${t(`collections.${k}.title`)}. ${t(`collections.${k}.line`)}`}
      testID={`collections-${k}`}
    >
      <CollectionCover own={collectionCoverUrl(k)} candidates={covers[k]!.uris} seed={k} />
      <LinearGradient
        colors={["rgba(11,12,12,0.10)", "rgba(11,12,12,0)", "rgba(11,12,12,0.92)"]}
        locations={[0, 0.32, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.textBottom}>
        <Text style={[styles.eyebrow, styles.eyebrowPhoto]} numberOfLines={1}>{t("collections.eyebrow").toUpperCase()}</Text>
        <Text style={styles.title} numberOfLines={2}>{t(`collections.${k}.title`)}</Text>
        <Text style={styles.line} numberOfLines={2}>{t(`collections.${k}.line`)}</Text>
      </View>
    </Pressable>
  ));
  // 22 Dec 2026 (Mariia): "not fast food — fast healthy food", right after the Christmas card.
  const [fast, setFast] = useState<{ count: number; uris: string[] } | null>(null);
  useEffect(() => {
    let alive = true;
    fetchFastHealthy()
      .then((rows) => alive && rows.length > 0 && setFast({ count: rows.length, uris: rows.slice(0, 8).map((r) => r.image_url).filter(Boolean) as string[] }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [tick]);
  const fastCard = fast ? (
    <Pressable
      onPress={() => {
        mark("fast");
        navigation.navigate("FastHealthy");
      }}
      style={[styles.card, lt && styles.cardPhotoLight]}
      accessibilityRole="button"
      accessibilityLabel={`${t("collections.fast.title")}. ${t("collections.fast.line", { count: roundedCount(fast.count) })}`}
      testID="collections-fast"
    >
      <CollectionCover own={collectionCoverUrl("fast")} candidates={fast.uris} seed="fast" />
      <LinearGradient
        colors={["rgba(11,12,12,0.10)", "rgba(11,12,12,0)", "rgba(11,12,12,0.92)"]}
        locations={[0, 0.32, 1]}
        style={StyleSheet.absoluteFill}
      />
      {seen && !seen.fast ? (
        <View style={styles.newAt}>
          <NewDot label={t("recipeV3.new")} />
        </View>
      ) : null}
      <View style={styles.textBottom}>
        <Text style={[styles.eyebrow, styles.eyebrowPhoto]} numberOfLines={1}>{t("collections.eyebrow").toUpperCase()}</Text>
        <Text style={styles.fastStrike} numberOfLines={1}>{t("fast.not")}</Text>
        <Text style={styles.title} numberOfLines={2}>{t("collections.fast.title")}</Text>
        <Text style={styles.line} numberOfLines={2}>{t("collections.fast.line", { count: roundedCount(fast.count) })}</Text>
      </View>
    </Pressable>
  ) : null;
  const chefCard = (
    <Pressable
      onPress={() => {
        mark("chef");
        navigation.navigate("ChefsTable");
      }}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${t("chefs.title")}. ${t("chefs.open")}`}
      testID="collections-chef"
    >
      <Image
        source={CHEF_PHOTOS["duck-cherry"]}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        accessibilityIgnoresInvertColors
      />
      <LinearGradient
        colors={[
          "rgba(11,12,12,0.15)",
          "rgba(11,12,12,0)",
          "rgba(11,12,12,0.94)",
        ]}
        locations={[0, 0.3, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.tagAt}>
        <PremiumTag />
      </View>
      {seen && !seen.chef ? (
        <View style={styles.newAt}>
          <NewDot label={t("recipeV3.new")} />
        </View>
      ) : null}
      <View style={styles.textBottom}>
        <Text style={styles.eyebrow}>{t("chefs.title").toUpperCase()}</Text>
        <Text style={styles.title}>{t("chefs.card_title")}</Text>
        <Text style={styles.line}>{t("chefs.count", { count: 12 })}</Text>
      </View>
    </Pressable>
  );

  return (
    <View style={styles.wrap} testID="collections-rail">
      {/* 24 Nov 2026 (Mariia): "COLLECTIONS ›" opens every collection on one page. */}
      <Pressable
        onPress={() => navigation.navigate("AllCollections")}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={t("collections.see_all")}
        testID="collections-see-all"
        style={styles.headRow}
      >
        <Text style={[styles.head, styles.headInRow, { color: colors.textSecondary }]}>
          {t("recipeV3.collections").toUpperCase()}
        </Text>
        <Text style={[styles.headChevron, { color: colors.textSecondary }]}>›</Text>
      </Pressable>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={CARD_W + 12}
        decelerationRate="fast"
        contentContainerStyle={styles.row}
        style={styles.scroller}
      >
        {/* 24 Nov 2026 (Mariia): the winter table always leads the row. */}
        {xmasCard}
        {fastCard}
        {chefCard}
        {extraCards}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 20 },
  fastStrike: { fontSize: 13, fontWeight: "500", color: "rgba(255,255,255,0.55)", textDecorationLine: "line-through", marginTop: 6 },
  headRow: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start" },
  headInRow: { marginBottom: 0 },
  headChevron: { fontSize: 18, marginLeft: 6, marginTop: -2, fontWeight: "300" },
  head: {
    fontSize: 11,
    letterSpacing: 2.5,
    fontWeight: "600",
    lineHeight: 32,
    marginBottom: 8,
  },
  scroller: { marginHorizontal: -24 },
  row: { paddingHorizontal: 24, gap: 12 },
  card: {
    width: CARD_W,
    height: CARD_H,
    borderRadius: 28,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(217,192,138,0.28)",
    backgroundColor: "#121616",
  },
  gold: { borderColor: "rgba(217,192,138,0.45)" },
  art: {
    position: "absolute",
    right: -6,
    bottom: 44,
    width: CARD_W * 0.58,
    height: CARD_H * 0.6,
  },
  textTop: { position: "absolute", left: 20, right: 20, top: 22 },
  textBottom: { position: "absolute", left: 20, right: 20, bottom: 22 },
  tagAt: { position: "absolute", left: 18, top: 18 },
  eyebrow: {
    fontSize: 10.5,
    letterSpacing: 2.6,
    fontWeight: "600",
    color: GOLD,
  },
  title: {
    fontSize: 24,
    fontWeight: "600",
    color: "#F4F2EC",
    marginTop: 8,
    letterSpacing: -0.4,
    lineHeight: 28,
  },
  line: { fontSize: 13, color: "#C9C6BD", marginTop: 6 },
  foot: { position: "absolute", left: 20, right: 20, bottom: 20 },
  countPill: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(217,192,138,0.45)",
    backgroundColor: "rgba(217,192,138,0.10)",
    justifyContent: "center",
  },
  countText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#EBD9B0",
    fontVariant: ["tabular-nums"],
  },
  goldBtn: {
    alignSelf: "flex-start",
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: GOLD,
    justifyContent: "center",
  },
  glow: {
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: "#EBD9B0",
    shadowColor: "#D9C08A",
    shadowOpacity: 0.9,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
  newAt: { position: "absolute", right: 16, top: 16 },
  newDot: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "rgba(11,12,12,0.55)",
    borderWidth: 1,
    borderColor: "rgba(217,192,138,0.5)",
  },
  newDotCore: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#EBD9B0",
  },
  newText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#EBD9B0",
    letterSpacing: 0.4,
  },
  goldBtnText: { fontSize: 14, fontWeight: "600", color: "#1A1610" },
  // Light (20 Nov): white glass, turquoise hairline, ink text, teal actions.
  cardLight: { borderColor: "rgba(46,196,182,0.30)", backgroundColor: "#FFFFFF" },
  eyebrowLight: { color: "#1F9E93" },
  titleLight: { color: "#141615" },
  lineLight: { color: "rgba(20,22,21,0.6)" },
  tealBtn: { backgroundColor: "#2EC4B6", borderColor: "#2EC4B6" },
  tealBtnText: { color: "#FFFFFF" },
  countPillLight: { borderColor: "rgba(46,196,182,0.45)", backgroundColor: "rgba(255,255,255,0.7)" },
  countTextLight: { color: "#1F9E93" },
  cardPhotoLight: { borderColor: "rgba(46,196,182,0.30)" },
  eyebrowPhoto: { color: "#7FE3D8" },
});
