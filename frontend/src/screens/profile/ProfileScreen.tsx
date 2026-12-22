/**
 * Profile Screen
 * User profile and settings - perfect version
 */

import { useWinterStore, winterSeason } from '@/season/winter';
import { useActivePlan } from '@/trainings/plans';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Switch,
  Animated,
  Linking,
  Platform,
  ActivityIndicator,
  Image,
  Share,
  ScrollView as RNScrollView,
  TouchableOpacity as RNTouchableOpacity,
  useWindowDimensions,
  type LayoutRectangle,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { holoAlert } from '@/store/useHoloPromptStore';
import { HoloPrompt } from '@/components/ui/HoloPrompt';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { TextInput } from '@/components/ui/TextInput';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import { recipeTitle } from '@/utils/recipeTitle';

// Use gesture handler ScrollView on Android for better scroll handling
const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;
// Use native TouchableOpacity everywhere — gesture handler variant swallows taps on Android
const TouchableOpacity = RNTouchableOpacity;
const ModalTouchable = RNTouchableOpacity;
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect, useScrollToTop, useIsFocused } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import type { RootStackParamList } from '@/navigation/types';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Card } from '@/components/ui/Card';
import { GuideCard } from '@/components/holo/GuideCard';
import { HoloTrigger } from '@/components/holo/HoloTrigger';
import { SuggestionBubbles } from '@/components/holo/SuggestionBubbles';
import { SectionCard, SettingRow } from './ProfileRows';
import { PlanCard } from './PlanCard';
import { YourPlanCard } from './YourPlanCard';
import { StreakProfileRow } from '@/components/streak/StreakProfileRow';
import { StreakProfileSheet } from '@/components/streak/StreakProfileSheet';
import { currentCount, dayKey, useStreakStore } from '@/streak/useStreakStore';
import { PlanCardV2 } from '@/components/profile/PlanCardV2';
import { IncludedList } from '@/components/profile/IncludedList';
import { LevelCard } from '@/components/profile/LevelCard';
import { AchievementsStrip } from '@/components/profile/AchievementsStrip';
import { AppearancePicker } from '@/components/profile/AppearancePicker';
import { AllSettingsList, type SettingsGroupSpec } from '@/components/profile/AllSettingsList';
import { OptionCheck, sheetV2, useSheetFrames } from '@/components/profile/SettingsSheet';
import { GroupCard, GroupEyebrow, GroupRow } from '@/components/profile/ProfileGroup';
import { AcademyProfileRow } from '@/components/academy/AcademyProfileRow';
import { levelProgress } from '@/achievements/catalog';
import { badgeViews, nextHint } from '@/achievements/progress';
import { useSavingsCurrency } from '@/achievements/useSavingsCurrency';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { EXPIRING_WINDOW_DAYS, expiringWithin } from '@/widgets/widgets/FridgeWidget';
import { buildIncludedRows, type IncludedRowId } from './yourPlan';
import { PROFILE_DIET_KEYS } from '@/recipes/diets';
import { hasUnseen, useGuideStore } from '@/guide/store';
import { isFeatureEnabled } from '@/services/featureFlags';
import { useHealthConsentStore } from '@/store/useHealthConsentStore';
import { openHealthConnection } from '@/health/flow';
import { InfoTooltipIcon } from '@/components/ui/InfoTooltipIcon';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useTabRetap } from '@/hooks/useTabRetap';
import { Button } from '@/components/ui/Button';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useShallow } from 'zustand/react/shallow';
import { shouldRefreshOnFocus } from '@/utils/focusRefresh';
import { useAuthStore } from '@/store/useAuthStore';
import {
  useUserStore,
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_BRIEF_TIME,
  DEFAULT_MORNING_TIME,
  DEFAULT_SHOPPING_TIME,
  type UserSettings,
  type NotificationPrefs,
  type NotificationSwitch,
} from '@/store/useUserStore';
import {
  formatLocalTime,
  HOLO_RHYTHMS,
  notificationsRowValueKey,
  QUIET_FROM,
  QUIET_UNTIL,
  rhythmOf,
  type HoloRhythm,
} from '@/services/holoRhythm';
import { resolveBriefTimeChange } from './briefTimePicker';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useCancellationSurveyStore } from '@/store/useCancellationSurveyStore';
import { TourAnchor, TourScrollHost, useTourRecheck, useTourStore } from '@/features/tour';
import { holoToast } from '@/store/useHoloToastStore';
import { isPaidPlan, type PlanId } from '@/features/subscription/plans';
import { canUseFeature } from '@/features/subscription/entitlements';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { pickCodeOf, pickName, withEnglishVariants } from '@/i18n/englishVariant';
import { useHoloStore } from '@/store/useHoloStore';
import { useKcalPrefs } from '@/kcal/useKcalPrefs';
import { apiClient } from '@/services/api';
import { setAiConsent } from '@/services/aiConsentGate';
import Constants from 'expo-constants';
import { SUPPORTED_LANGUAGES, SUPPORT_EMAIL, APP_VERSION, LEGAL_URLS } from '@/config/constants';
import { useInsightsStore } from '@/store/useInsightsStore';
import { useHoloFindData } from '@/find/useHoloFind';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useRecipeNameTranslation } from '@/hooks/useRecipeNameTranslation';
import { useFamilyStore, type FamilyGroup } from '@/store/useFamilyStore';
import { convertPrice, formatPrice } from '@/utils/currencyConversion';
import { useRecipeStore } from '@/store/useRecipeStore';
import { useCookingPlanStore } from '@/store/useCookingPlanStore';
import { Image as ExpoImage } from 'expo-image';
import { getHoloChefImage } from '@/utils/holoChefImages';
// generateFallbackImageUrl removed — only Supabase Storage photos are used
import { useAchievementStore, type AchievementProgress, type XpSummary } from '@/store/useAchievementStore';
import { AchievementCard } from '@/components/achievements/AchievementCard';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useNotificationStore } from '@/store/useNotificationStore';
import { notificationsForBubbles } from '@/guide/notificationBubbles';
import {
  syncLocalNotifications,
  getNotificationPermissionStatus,
  type NotificationPermissionStatus,
} from '@/services/localNotificationService';

// Language names for display (same as LanguageSelectionScreen)
const LANGUAGE_NAMES: Record<string, string> = {
  ua: 'Українська',
  en: 'English',
  ro: 'Română',
  pl: 'Polski',
  de: 'Deutsch',
  es: 'Español',
  it: 'Italiano',
  fr: 'Français',
  ru: 'Русский',
  lt: 'Lietuvių',
  nl: 'Nederlands',
  sv: 'Svenska',
  da: 'Dansk',
  fi: 'Suomi',
  pt: 'Português',
};
import { supabase } from '@/services/supabase';
import { spacing, layout, textStyles, borderRadius } from '@/theme';
import { TTS_VOICES, TTSVoice, getVoiceForTone } from '@/utils/holoVoice';

// Currency mapping based on language/country
const CURRENCY_MAP: Record<string, { symbol: string; code: string; name: string }> = {
  ua: { symbol: '₴', code: 'UAH', name: 'Ukrainian Hryvnia' },
  en: { symbol: '$', code: 'USD', name: 'US Dollar' },
  ro: { symbol: 'lei', code: 'RON', name: 'Romanian Leu' },
  pl: { symbol: 'zł', code: 'PLN', name: 'Polish Zloty' },
  de: { symbol: '€', code: 'EUR', name: 'Euro' },
  es: { symbol: '€', code: 'EUR', name: 'Euro' },
  it: { symbol: '€', code: 'EUR', name: 'Euro' },
  fr: { symbol: '€', code: 'EUR', name: 'Euro' },
  ru: { symbol: '€', code: 'EUR', name: 'Euro' },
  lt: { symbol: '€', code: 'EUR', name: 'Euro' },
};

// Ordered currency list for selection
const CURRENCY_LIST = [
  { symbol: '€', code: 'EUR', name: 'Euro' },
  { symbol: '$', code: 'USD', name: 'US Dollar' },
  { symbol: '₴', code: 'UAH', name: 'Ukrainian Hryvnia' },
  { symbol: 'zł', code: 'PLN', name: 'Polish Zloty' },
  { symbol: 'lei', code: 'RON', name: 'Romanian Leu' },
];

// Country list with measurement system info
// Countries using imperial: US, Liberia, Myanmar
const COUNTRY_LIST = [
  { code: 'US', name: 'United States', flag: '🇺🇸', units: 'imperial' as const },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', units: 'metric' as const },
  { code: 'DE', name: 'Germany', flag: '🇩🇪', units: 'metric' as const },
  { code: 'FR', name: 'France', flag: '🇫🇷', units: 'metric' as const },
  { code: 'ES', name: 'Spain', flag: '🇪🇸', units: 'metric' as const },
  { code: 'IT', name: 'Italy', flag: '🇮🇹', units: 'metric' as const },
  { code: 'PL', name: 'Poland', flag: '🇵🇱', units: 'metric' as const },
  { code: 'UA', name: 'Ukraine', flag: '🇺🇦', units: 'metric' as const },
  { code: 'RO', name: 'Romania', flag: '🇷🇴', units: 'metric' as const },
  { code: 'LT', name: 'Lithuania', flag: '🇱🇹', units: 'metric' as const },
  { code: 'NL', name: 'Netherlands', flag: '🇳🇱', units: 'metric' as const },
  { code: 'BE', name: 'Belgium', flag: '🇧🇪', units: 'metric' as const },
  { code: 'AT', name: 'Austria', flag: '🇦🇹', units: 'metric' as const },
  { code: 'CH', name: 'Switzerland', flag: '🇨🇭', units: 'metric' as const },
  { code: 'SE', name: 'Sweden', flag: '🇸🇪', units: 'metric' as const },
  { code: 'NO', name: 'Norway', flag: '🇳🇴', units: 'metric' as const },
  { code: 'DK', name: 'Denmark', flag: '🇩🇰', units: 'metric' as const },
  { code: 'FI', name: 'Finland', flag: '🇫🇮', units: 'metric' as const },
  { code: 'PT', name: 'Portugal', flag: '🇵🇹', units: 'metric' as const },
  { code: 'GR', name: 'Greece', flag: '🇬🇷', units: 'metric' as const },
  { code: 'CZ', name: 'Czech Republic', flag: '🇨🇿', units: 'metric' as const },
  { code: 'HU', name: 'Hungary', flag: '🇭🇺', units: 'metric' as const },
  { code: 'SK', name: 'Slovakia', flag: '🇸🇰', units: 'metric' as const },
  { code: 'BG', name: 'Bulgaria', flag: '🇧🇬', units: 'metric' as const },
  { code: 'HR', name: 'Croatia', flag: '🇭🇷', units: 'metric' as const },
  { code: 'SI', name: 'Slovenia', flag: '🇸🇮', units: 'metric' as const },
  { code: 'EE', name: 'Estonia', flag: '🇪🇪', units: 'metric' as const },
  { code: 'LV', name: 'Latvia', flag: '🇱🇻', units: 'metric' as const },
  { code: 'IE', name: 'Ireland', flag: '🇮🇪', units: 'metric' as const },
  { code: 'CA', name: 'Canada', flag: '🇨🇦', units: 'metric' as const },
  { code: 'AU', name: 'Australia', flag: '🇦🇺', units: 'metric' as const },
  { code: 'NZ', name: 'New Zealand', flag: '🇳🇿', units: 'metric' as const },
  { code: 'JP', name: 'Japan', flag: '🇯🇵', units: 'metric' as const },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷', units: 'metric' as const },
  { code: 'CN', name: 'China', flag: '🇨🇳', units: 'metric' as const },
  { code: 'IN', name: 'India', flag: '🇮🇳', units: 'metric' as const },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷', units: 'metric' as const },
  { code: 'MX', name: 'Mexico', flag: '🇲🇽', units: 'metric' as const },
  { code: 'AR', name: 'Argentina', flag: '🇦🇷', units: 'metric' as const },
  { code: 'TR', name: 'Turkey', flag: '🇹🇷', units: 'metric' as const },
  { code: 'ZA', name: 'South Africa', flag: '🇿🇦', units: 'metric' as const },
  { code: 'IL', name: 'Israel', flag: '🇮🇱', units: 'metric' as const },
  { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪', units: 'metric' as const },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬', units: 'metric' as const },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾', units: 'metric' as const },
  { code: 'TH', name: 'Thailand', flag: '🇹🇭', units: 'metric' as const },
  { code: 'VN', name: 'Vietnam', flag: '🇻🇳', units: 'metric' as const },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭', units: 'metric' as const },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩', units: 'metric' as const },
  { code: 'LR', name: 'Liberia', flag: '🇱🇷', units: 'imperial' as const },
  { code: 'MM', name: 'Myanmar', flag: '🇲🇲', units: 'imperial' as const },
];

/**
 * Whether Preferences offers a way into the Trainer screen. Off while the
 * feature is held back; the screen and its routes stay registered, so flipping
 * this back to `true` is the whole of restoring it.
 */
const SHOW_TRAINER_IN_SETTINGS = false;

/** The notification rows that are scheduled, and so have a time to choose. */
type TimedNotificationRow = 'brief' | 'morning' | 'shopping' | 'checkin';
type ProfileTab = 'progress' | 'plan' | 'settings';

/** How long a notification's time picker has to settle before the value is written. */
const BRIEF_TIME_WRITE_DELAY_MS = 600;

/** Turns a stored `HH:MM` into the Date the time picker wants. */
const notificationTimeToDate = (value: string): Date => {
  const [hour, minute] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(Number.isFinite(hour) ? hour : 17, Number.isFinite(minute) ? minute : 30, 0, 0);
  return date;
};

type AppearanceMode = 'light' | 'dark' | 'system';

/**
 * One segment of the appearance picker. Its own component so the spring value,
 * effect and the two colour interpolations are created once per segment: they
 * used to live inside the `.map()` in the screen body, which rebuilt the
 * interpolation nodes (native animated nodes, never released) on every render
 * of the whole Profile tab — i.e. on every store change while the modal was
 * mounted, which is always.
 */
const AppearanceSegment: React.FC<{
  mode: AppearanceMode;
  active: boolean;
  label: string;
  isLight: boolean;
  activeColor: string;
  textColor: string;
  buttonStyle: StyleProp<ViewStyle>;
  labelStyle: StyleProp<TextStyle>;
  onSelect: (mode: AppearanceMode) => void;
}> = React.memo(({ mode, active, label, isLight, activeColor, textColor, buttonStyle, labelStyle, onSelect }) => {
  const shadowStyles = useTheme().shadows;
  const segmentAnim = React.useRef(new Animated.Value(active ? 1 : 0)).current;

  React.useEffect(() => {
    Animated.spring(segmentAnim, {
      toValue: active ? 1 : 0,
      tension: 300,
      friction: 20,
      useNativeDriver: false,
    }).start();
  }, [active, segmentAnim]);

  const inactiveText = isLight ? textColor : '#AAAAAA';
  const bgColor = React.useMemo(
    () => segmentAnim.interpolate({ inputRange: [0, 1], outputRange: ['transparent', activeColor] }),
    [segmentAnim, activeColor],
  );
  const animatedTextColor = React.useMemo(
    () => segmentAnim.interpolate({ inputRange: [0, 1], outputRange: [inactiveText, '#FFFFFF'] }),
    [segmentAnim, inactiveText],
  );

  return (
    <RNTouchableOpacity style={buttonStyle} onPress={() => onSelect(mode)} activeOpacity={0.7}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: bgColor,
            borderRadius: 999,
            zIndex: 0,
            elevation: 0,
          },
          active && shadowStyles.glowTurquoise,
        ]}
        pointerEvents="none"
      />
      {Platform.OS === 'android' ? (
        <View style={{ zIndex: 10, elevation: 10, position: 'relative', width: '100%', alignItems: 'center', justifyContent: 'center' }}>
          <FitText style={[labelStyle, { color: active ? '#FFFFFF' : inactiveText }]} numberOfLines={1}>
            {label}
          </FitText>
        </View>
      ) : (
        <Animated.Text style={[labelStyle, { color: animatedTextColor }]} numberOfLines={1} ellipsizeMode="clip">
          {label}
        </Animated.Text>
      )}
    </RNTouchableOpacity>
  );
});
AppearanceSegment.displayName = 'AppearanceSegment';

export const ProfileScreen: React.FC = () => {
  const { t } = useTranslation();
  const winterMood = useWinterStore((st) => st.mood);
  const winterSnow = useWinterStore((st) => st.snow);
  const setWinterMood = useWinterStore((st) => st.setMood);
  const setWinterSnow = useWinterStore((st) => st.setSnow);
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  // Tap the active bottom-tab icon again to scroll back to top
  const scrollViewRef = React.useRef<any>(null);
  useScrollToTop(scrollViewRef);
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const insets = useSafeAreaInsets();
  const isLight = colors.scheme === 'light';
  const shadowStyles = theme.shadows;
  const accentSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';
  const avatarSurface = isLight ? '#E6F7F6' : '#1C4642';
  const segmentSurface = isLight ? '#FFFFFF' : 'rgba(0, 0, 0, 0.4)';
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insightTileWidth = Platform.OS === 'android'
    ? (windowWidth - layout.screenPaddingLarge * 2 - spacing.lg * 2 - 10) / 2
    : undefined;
  
  // Selected as shallow slices rather than whole stores: this tab never unmounts,
  // and a whole-store subscription re-rendered all of it (22 modals included)
  // on every unrelated change in any of these eight stores — an inventory load
  // on Home, a chat flag, a loading toggle — while another tab was showing.
  const { user, signOut, session } = useAuthStore(useShallow((s) => ({
    user: s.user, signOut: s.signOut, session: s.session,
  })));
  const { isPremium: isPremiumLegacy, settings, updateSettings, saveSettings, setIsPremium, profile: cachedProfile, fetchProfile: fetchCachedProfile, updateProfile: updateCachedProfile } = useUserStore(useShallow((s) => ({
    isPremium: s.isPremium, settings: s.settings, updateSettings: s.updateSettings, saveSettings: s.saveSettings, setIsPremium: s.setIsPremium,
    profile: s.profile, fetchProfile: s.fetchProfile, updateProfile: s.updateProfile,
  })));
  const planId = useSubscriptionStore((s) => s.planId);
  const isPaidUser = planId !== 'free';
  const isPremium = isPremiumLegacy || planId === 'premium';
  // Standard plan can join an existing family group, but only Premium can create one
  const canAccessFamily = isPremium || planId === 'standard';
  const canCreateFamilyGroup = canAccessFamily;
  // Only the count is shown here, so only the count is subscribed to: the items
  // array gets a new identity on every fridge load, the number rarely changes.
  const expiringNow = useInventoryStore((s) => expiringWithin(s.items, EXPIRING_WINDOW_DAYS).length);
  const { language, englishVariant, setLanguage } = useLanguageStore(useShallow((s) => ({ language: s.language, englishVariant: s.englishVariant, setLanguage: s.setLanguage })));
  // English shows as its variant: English (UK) / (US) / (Australia).
  const languagePick = pickCodeOf(language, englishVariant);
  const languageLabel = pickName(languagePick, LANGUAGE_NAMES) || 'English';
  const setPersonality = useHoloStore((s) => s.setPersonality);
  const { summary: insights, isLoading: insightsLoading, fetchInsights } = useInsightsStore(useShallow((s) => ({
    summary: s.summary, isLoading: s.isLoading, fetchInsights: s.fetchInsights,
  })));
  const { getTranslatedName } = useProductTranslation(
    React.useMemo(() => insights.topProducts.map(p => p.product_name), [insights.topProducts]),
  );
  const { getTranslatedRecipeName } = useRecipeNameTranslation(
    React.useMemo(() => insights.topRecipes.map(r => r.recipe_id), [insights.topRecipes]),
  );
  const customRecipes = useRecipeStore((s) => s.customRecipes);
  const fetchCustomRecipes = useRecipeStore((s) => s.fetchCustomRecipes);
  const deleteCustomRecipe = useRecipeStore((s) => s.deleteCustomRecipe);
  const { achievements, progress: achievementProgress, xpSummary, fetchAchievements, fetchProgress: fetchAchievementProgress, evaluate: evaluateAchievements } = useAchievementStore(useShallow((s) => ({
    achievements: s.achievements, progress: s.progress, xpSummary: s.xpSummary,
    fetchAchievements: s.fetchAchievements, fetchProgress: s.fetchProgress, evaluate: s.evaluate,
  })));
  const notificationUnread = useNotificationStore((s) => s.unreadCount);
  const fetchNotifications = useNotificationStore((s) => s.fetchNotifications);
  const { 
    myGroups, members: familyMembers, pendingInvites,
    fetchMyGroups, fetchMembers, fetchPendingInvites,
    createGroup, joinGroupByCode, acceptInvite, declineInvite,
    removeMember, leaveGroup, deleteGroup, inviteMemberByEmail,
    setGroupDeletePermission,
    isLoading: familyLoading, error: familyError,
  } = useFamilyStore(useShallow((s) => ({
    myGroups: s.myGroups, members: s.members, pendingInvites: s.pendingInvites,
    fetchMyGroups: s.fetchMyGroups, fetchMembers: s.fetchMembers, fetchPendingInvites: s.fetchPendingInvites,
    createGroup: s.createGroup, joinGroupByCode: s.joinGroupByCode, acceptInvite: s.acceptInvite, declineInvite: s.declineInvite,
    removeMember: s.removeMember, leaveGroup: s.leaveGroup, deleteGroup: s.deleteGroup, inviteMemberByEmail: s.inviteMemberByEmail,
    setGroupDeletePermission: s.setGroupDeletePermission,
    isLoading: s.isLoading, error: s.error,
  })));
  
  // Get currency based on language, fallback to EUR
  const defaultCurrency = CURRENCY_MAP[language] || CURRENCY_MAP['en'];
  const selectedCurrency = settings?.currency || defaultCurrency;
  
  // Initialize local state from cached profile for instant display
  const [isPublic, setIsPublic] = React.useState(cachedProfile?.isPublic ?? false);
  const [username, setUsername] = React.useState<string>(cachedProfile?.username ?? '');
  const [bio, setBio] = React.useState<string>(cachedProfile?.bio ?? '');
  const [fullName, setFullName] = React.useState<string>(
    cachedProfile?.fullName ?? user?.user_metadata?.full_name ?? user?.email?.split('@')[0] ?? ''
  );
  const [avatarUrl, setAvatarUrl] = React.useState<string | null>(cachedProfile?.avatarUrl ?? null);
  const [isAvatarLoading, setIsAvatarLoading] = React.useState(false);
  const [isEditingName, setIsEditingName] = React.useState(false);
  const [isEditingUsername, setIsEditingUsername] = React.useState(false);
  const [usernameInput, setUsernameInput] = React.useState<string>('');
  const [usernameError, setUsernameError] = React.useState<string>('');
  const [usernameStatus, setUsernameStatus] = React.useState<'idle' | 'checking' | 'available'>('idle');
  const [isChangingPassword, setIsChangingPassword] = React.useState(false);
  const [newPassword, setNewPassword] = React.useState<string>('');
  const [confirmNewPassword, setConfirmNewPassword] = React.useState<string>('');
  const [passwordError, setPasswordError] = React.useState<string>('');
  const [showPasswordText, setShowPasswordText] = React.useState(false);
  const [isSavingPassword, setIsSavingPassword] = React.useState(false);
  // Only show loading if we have no cached data at all
  const [isLoading, setIsLoading] = React.useState(!cachedProfile);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = React.useState(false);
  const [showDietTypeModal, setShowDietTypeModal] = React.useState(false);
  const [showAllergiesModal, setShowAllergiesModal] = React.useState(false);
  const [showHoloToneModal, setShowHoloToneModal] = React.useState(false);
  const [showHoloVoiceModal, setShowHoloVoiceModal] = React.useState(false);
  const [showLanguageModal, setShowLanguageModal] = React.useState(false);
  const [showCountryModal, setShowCountryModal] = React.useState(false);
  const [showCurrencyModal, setShowCurrencyModal] = React.useState(false);
  const [showAutoCleanupDaysModal, setShowAutoCleanupDaysModal] = React.useState(false);
  const [showMealPlanDayModal, setShowMealPlanDayModal] = React.useState(false);
  const [showDefaultServingsModal, setShowDefaultServingsModal] = React.useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = React.useState(false);
  const [showExpiryEstimateModal, setShowExpiryEstimateModal] = React.useState(false);
  const [showShoppingListModal, setShowShoppingListModal] = React.useState(false);
  const [showAppearanceModal, setShowAppearanceModal] = React.useState(false);
  const [selectedAllergies, setSelectedAllergies] = React.useState<string[]>([]);
  // Achievement detail modal moved to AchievementsScreen
  
  // Family access state
  const [showFamilyModal, setShowFamilyModal] = React.useState(false);
  const [showCreateGroupModal, setShowCreateGroupModal] = React.useState(false);
  const [showJoinGroupModal, setShowJoinGroupModal] = React.useState(false);
  const [showGroupDetailModal, setShowGroupDetailModal] = React.useState(false);
  const [showInviteModal, setShowInviteModal] = React.useState(false);
  const [newGroupName, setNewGroupName] = React.useState('');
  const [joinCode, setJoinCode] = React.useState('');
  const [inviteEmail, setInviteEmail] = React.useState('');
  const [selectedGroup, setSelectedGroup] = React.useState<FamilyGroup | null>(null);
  const [familyActionError, setFamilyActionError] = React.useState('');
  
  // "None" plus every Recipes diet goal, spelled the way `diet_type` stores it
  // (recipes/diets.ts), so Profile and the Recipes chips offer the same list.
  const dietTypeKeys = PROFILE_DIET_KEYS;
  const dietTypes = dietTypeKeys.map(key => t(`profile.dietTypes.${key}`));
  const holoToneKeys = ['happy', 'caring', 'funny', 'serious', 'inspired'] as const;
  const holoTones: Array<{ value: 'happy' | 'caring' | 'funny' | 'serious' | 'inspired'; label: string }> = holoToneKeys.map(key => ({
    value: key,
    label: t(`profile.holoTones.${key}`),
  }));
  
  // Get current voice display name
  const getCurrentVoiceName = () => {
    const currentVoice = settings?.holoVoice as TTSVoice | undefined;
    if (currentVoice && TTS_VOICES.some(v => v.value === currentVoice)) {
      return TTS_VOICES.find(v => v.value === currentVoice)?.label || t('profile.voiceModal.auto');
    }
    // If no custom voice, show "Auto" (uses personality-based voice)
    return 'Auto';
  };
  // Keys are what `user_settings.allergies` stores; the server's allergen gate
  // (backend utils/allergenFilter.ts) knows every one of them. Order: the EU-14
  // / US-9 regulated allergens first, then other foods, then intolerances.
  const allergyKeys = [
    'peanuts', 'treeNuts', 'dairy', 'eggs', 'soy', 'wheat', 'gluten', 'fish', 'shellfish', 'crustaceans', 'molluscs',
    'sesame', 'mustard', 'sulfites', 'celery', 'lupin',
    'corn', 'buckwheat', 'oats', 'rice', 'legumes', 'seeds',
    'nightshades', 'tomatoes', 'alliums', 'mushrooms',
    'citrus', 'strawberries', 'kiwi', 'bananas', 'avocado', 'mango', 'pineapple', 'stoneFruit', 'apples', 'melon', 'coconut',
    'chocolate', 'caffeine', 'yeast', 'gelatin', 'honey', 'alcohol',
    'pork', 'redMeat', 'poultry',
    'lactose', 'histamine',
  ] as const;
  const commonAllergies = allergyKeys.map(key => t(`profile.allergiesList.${key}`));

  // Mapping from old English values to keys (for backwards compatibility)
  const dietTypeEnglishToKey: Record<string, string> = {
    'None': 'none',
    'Vegetarian': 'vegetarian',
    'Vegan': 'vegan',
    'Gluten-free': 'glutenFree',
    'Sugar-free': 'sugarFree',
    'Paleo': 'paleo',
    'Keto': 'keto',
    'Pescatarian': 'pescatarian',
  };

  const allergyEnglishToKey: Record<string, string> = {
    'Peanuts': 'peanuts',
    'Tree Nuts': 'treeNuts',
    'Dairy': 'dairy',
    'Eggs': 'eggs',
    'Soy': 'soy',
    'Wheat': 'wheat',
    'Gluten': 'gluten',
    'Fish': 'fish',
    'Shellfish': 'shellfish',
    'Sesame': 'sesame',
    'Sulfites': 'sulfites',
    'Mustard': 'mustard',
  };

  // Helper to get the key from a value (handles both keys and old English values)
  const getDietTypeKey = (value: string | undefined): string | undefined => {
    if (!value) return undefined;
    // Check if value is already a valid key
    if (dietTypeKeys.includes(value as typeof dietTypeKeys[number])) {
      return value;
    }
    // Try to map from old English value to key
    return dietTypeEnglishToKey[value] || undefined;
  };

  const getAllergyKey = (value: string): string | undefined => {
    // Check if value is already a valid key
    if (allergyKeys.includes(value as typeof allergyKeys[number])) {
      return value;
    }
    // Try to map from old English value to key
    return allergyEnglishToKey[value] || undefined;
  };

  // Helper to get translated diet type (handles both keys and old English values)
  const getTranslatedDietType = (value: string | undefined): string => {
    if (!value) return t('profile.dietTypes.none');
    const key = getDietTypeKey(value);
    if (key) {
      return t(`profile.dietTypes.${key}`);
    }
    // Fallback: return the value as-is
    return value;
  };

  // Helper to get translated allergy (handles both keys and old English values)
  const getTranslatedAllergy = (value: string): string => {
    const key = getAllergyKey(value);
    if (key) {
      return t(`profile.allergiesList.${key}`);
    }
    // Fallback: return the value as-is
    return value;
  };

  // Sync notifications with store
  const notificationsEnabled = settings?.notificationsEnabled ?? true;
  const daysBeforeExpiry = settings?.daysBeforeExpiry ?? 2;
  // Merged over the defaults so a preference stored before a type existed still
  // resolves that type instead of rendering an undefined switch.
  const notificationPrefs: NotificationPrefs = {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(settings?.notificationPrefs ?? {}),
  };
  const briefTime = settings?.briefTime || DEFAULT_BRIEF_TIME;
  const morningTime = settings?.morningTime || DEFAULT_MORNING_TIME;
  const shoppingTime = settings?.shoppingTime || DEFAULT_SHOPPING_TIME;
  // Which row's time picker is on screen, if any. One value rather than a flag
  // per row: the spinner is mounted inline, so two open at once would stack.
  const [openTimePicker, setOpenTimePicker] = React.useState<TimedNotificationRow | null>(null);
  // Whether the OS is willing to show notifications at all. Checked on focus so
  // the hint disappears as soon as the user comes back from device settings.
  const [permissionStatus, setPermissionStatus] =
    React.useState<NotificationPermissionStatus>('granted');
  useFocusEffect(
    React.useCallback(() => {
      let active = true;
      getNotificationPermissionStatus().then((status) => {
        if (active) setPermissionStatus(status);
      });
      return () => {
        active = false;
      };
    }, []),
  );
  const showPermissionHint = notificationsEnabled && permissionStatus === 'denied';

  // Calculate profile stats from insights + inventory
  const calculateStats = React.useMemo(() => {
    const currency = settings?.currency || defaultCurrency;
    const currencyCode = currency.code || 'USD';
    
    // Money saved from insights (convert from USD base to user currency)
    const moneySavedLocal = convertPrice(insights.moneySavedMonth, currencyCode);
    // An estimate (country averages), so it always carries ≈; the jar holds the user's own prices.
    const moneySavedFormatted = insights.moneySavedMonth > 0 ? t('common.approx', { amount: formatPrice(moneySavedLocal, currencyCode) }) : formatPrice(moneySavedLocal, currencyCode);

    // Waste rescued from insights
    const rescuedKg = Math.round(insights.rescuedKgMonth * 10) / 10;
    
    return {
      moneySaved: moneySavedFormatted,
      wasteSaved: rescuedKg > 0 ? t('profile.stats.wasteSavedValue', { value: rescuedKg }) : t('profile.stats.wasteSavedValue', { value: 0 }),
    };
  }, [insights, settings, defaultCurrency, t]);

  // Reset screen to initial state on focus
  useFocusEffect(
    React.useCallback(() => {
      // Close all modals when screen is focused
      setShowDietTypeModal(false);
      setShowAllergiesModal(false);
      setShowHoloToneModal(false);
      setShowHoloVoiceModal(false);
      setShowCountryModal(false);
      setShowCurrencyModal(false);
      setIsEditingName(false);
      setIsEditingUsername(false);
      setUsernameError('');
      
      // Reset loading states
      setIsSaving(false);
      setIsUploadingPhoto(false);

      // Fetch insights data when profile screen is focused. Deferred until the
      // tab transition has settled and dropped if the user leaves first, so
      // flicking through the tabs never kicks off this whole batch.
      if (!user?.id) return;

      const idleId = requestIdleCallback(() => {
        // Once per refresh window. Several of these have no staleness check of
        // their own (progress, the evaluate POST, family, custom recipes), so
        // every return to the tab used to send the whole batch again, and each
        // reply re-rendered this screen and the others.
        if (!shouldRefreshOnFocus(`profile:${user.id}`)) return;
        fetchInsights(user.id, settings?.country);
        fetchAchievements();
        fetchAchievementProgress();
        evaluateAchievements();
        fetchNotifications();
        fetchMyGroups();
        fetchPendingInvites();
        fetchCustomRecipes();
      });
      return () => cancelIdleCallback(idleId);
    }, [user?.id, settings?.country])
  );

  // Cache key for avatar URL
  const getAvatarCacheKey = () => `avatar_url_${user?.id || 'guest'}`;

  // Load cached avatar URL immediately on mount
  React.useEffect(() => {
    const loadCachedAvatar = async () => {
      if (!user?.id) return;
      try {
        const cachedAvatarUrl = await AsyncStorage.getItem(getAvatarCacheKey());
        if (cachedAvatarUrl) {
          setAvatarUrl(cachedAvatarUrl);
        }
      } catch (error) {
        // Ignore cache errors
      }
    };
    loadCachedAvatar();
  }, [user?.id]);

  // Sync local state with cached profile when it updates (background refresh)
  React.useEffect(() => {
    if (cachedProfile) {
      // Update local state from cache, but only if not currently editing
      if (!isEditingName && cachedProfile.fullName) {
        setFullName(cachedProfile.fullName);
      }
      if (!isEditingUsername && cachedProfile.username !== undefined) {
        setUsername(cachedProfile.username);
      }
      if (cachedProfile.bio !== undefined) {
        setBio(cachedProfile.bio);
      }
      if (cachedProfile.isPublic !== undefined) {
        setIsPublic(cachedProfile.isPublic);
      }
      // Update avatar URL only if different (avoid flicker)
      if (cachedProfile.avatarUrl !== avatarUrl) {
        setAvatarUrl(cachedProfile.avatarUrl);
      }
    }
  }, [cachedProfile, isEditingName, isEditingUsername]);

  // Initialize user data from auth user immediately when available (fallback if no cache)
  React.useEffect(() => {
    if (user && !user.is_anonymous && !cachedProfile) {
      // Set name immediately from auth user so it shows right away
      const emailName = user.email ? user.email.split('@')[0] : '';
      const initialFullName = user.user_metadata?.full_name || emailName || t('common.user');
      const initialUsername = user.user_metadata?.username || '';
      
      // Set immediately so UI shows name while API call is in progress
      setFullName(initialFullName);
      if (initialUsername) {
        setUsername(initialUsername);
      }
    } else if (!user || user.is_anonymous) {
      // Reset to empty if no user
      setFullName('');
      setUsername('');
      setAvatarUrl(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.email, user?.user_metadata?.full_name, cachedProfile]);

  // Fast avatar fetch - loads avatar URL separately and immediately
  const fetchAvatarUrl = React.useCallback(async () => {
    if (!user?.id || !session) return;
    
    try {
      setIsAvatarLoading(true);
      // Fetch only avatar_url first for faster loading
      const { data, error } = await supabase
        .from('users')
        .select('avatar_url')
        .eq('id', user.id)
        .single();
      
      if (!error && data?.avatar_url) {
        setAvatarUrl(data.avatar_url);
        // Cache the avatar URL
        try {
          await AsyncStorage.setItem(getAvatarCacheKey(), data.avatar_url);
        } catch (cacheError) {
          // Ignore cache errors
        }
      } else if (!error && !data?.avatar_url) {
        // No avatar, clear cache
        try {
          await AsyncStorage.removeItem(getAvatarCacheKey());
        } catch (cacheError) {
          // Ignore cache errors
        }
      }
    } catch (error) {
      console.warn('Failed to fetch avatar URL:', error);
    } finally {
      setIsAvatarLoading(false);
    }
  }, [user?.id, session]);

  // Fetch avatar URL immediately when user is available
  React.useEffect(() => {
    if (user && !user.is_anonymous && session?.access_token) {
      fetchAvatarUrl();
    }
  }, [user?.id, session?.access_token, fetchAvatarUrl]);

  // Fetch user profile and settings on mount (background refresh with stale-while-revalidate)
  React.useEffect(() => {
    if (user && !user.is_anonymous && session?.access_token) {
      // If we have cached data, refresh silently in background
      // If no cached data, show loading briefly
      const hasCachedData = !!cachedProfile;
      
      if (!hasCachedData) {
        setIsLoading(true);
      }
      
      // Fetch profile (will update cache, which triggers local state update via useEffect)
      fetchProfile().finally(() => {
        setIsLoading(false);
      });
      fetchUserSettings();
      
      // Also trigger the store's background fetch for cache refresh
      fetchCachedProfile(
        user.id,
        user.email || undefined,
        user.user_metadata as { full_name?: string; username?: string } | undefined
      );
    }
    // Keyed on having a session, not on the token: a refresh issues a new token
    // every hour, and re-reading settings each time is not a reason to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, !!session?.access_token]);

  const fetchProfile = async () => {
    try {
      // Only show loading if we don't have cached data
      if (!cachedProfile) {
        setIsLoading(true);
      }
      
      if (!user || !session) {
        setIsLoading(false);
        return;
      }
      
      // Try to fetch profile, but handle missing column gracefully
      // First try with all columns, if that fails with PGRST204, try without is_public
      let profileData: any = null;
      let profileError: any = null;
      let hasIsPublicColumn = true;
      
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', user.id)
        .single();
      
      profileData = data;
      profileError = error;
      
      // If error is due to missing column, try again without is_public
      if (error && error.code === 'PGRST204') {
        hasIsPublicColumn = false;
        const { data: dataWithoutPublic, error: errorWithoutPublic } = await supabase
          .from('users')
          .select('id, email, full_name, avatar_url, username, bio, created_at, updated_at')
          .eq('id', user.id)
          .single();
        
        profileData = dataWithoutPublic;
        profileError = errorWithoutPublic;
      }
      
      if (profileError && profileError.code !== 'PGRST116') {
        // PGRST116 = no rows returned, which is okay - we'll create it
        console.warn('Failed to fetch profile:', profileError);
      }
      
      if (profileData) {
        // Only set is_public if column exists
        const isPublicValue = hasIsPublicColumn ? (profileData.is_public || false) : false;
        setIsPublic(isPublicValue);
        setUsername(profileData.username || '');
        setBio(profileData.bio || '');
        const profileName = profileData.full_name?.trim();
        const finalFullName = profileName || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'User';
        setFullName(finalFullName);
        // Update avatar URL if it changed, and cache it
        if (profileData.avatar_url !== avatarUrl) {
          setAvatarUrl(profileData.avatar_url || null);
          try {
            if (profileData.avatar_url) {
              await AsyncStorage.setItem(getAvatarCacheKey(), profileData.avatar_url);
            } else {
              await AsyncStorage.removeItem(getAvatarCacheKey());
            }
          } catch (cacheError) {
            // Ignore cache errors
          }
        }
        // Update store cache for future instant loading
        updateCachedProfile({
          fullName: finalFullName,
          username: profileData.username || '',
          email: profileData.email || user?.email || '',
          avatarUrl: profileData.avatar_url || null,
          bio: profileData.bio || '',
          isPublic: isPublicValue,
        });
      } else {
        // Profile doesn't exist yet, create it with default values
        const defaultName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'User';
        const insertData: any = {
          id: user.id,
          email: user.email || '',
          full_name: defaultName,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        
        // Only include is_public if column exists
        if (hasIsPublicColumn) {
          insertData.is_public = false;
        }
        
        const { data: newProfile, error: createError } = await supabase
          .from('users')
          .insert(insertData)
          .select()
          .single();
        
        if (createError) {
          // If error is due to missing column, try without is_public
          if (createError.code === 'PGRST204' && hasIsPublicColumn) {
            const { data: newProfileWithoutPublic, error: createErrorWithoutPublic } = await supabase
              .from('users')
              .insert({
                id: user.id,
                email: user.email || '',
                full_name: defaultName,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              })
              .select()
              .single();
            
            if (createErrorWithoutPublic) {
              console.warn('Failed to create profile:', createErrorWithoutPublic);
              setFullName(defaultName);
            } else if (newProfileWithoutPublic) {
              setIsPublic(false); // Default to private
              setUsername(newProfileWithoutPublic.username || '');
              setBio(newProfileWithoutPublic.bio || '');
              const newFullName = newProfileWithoutPublic.full_name || defaultName;
              setFullName(newFullName);
              if (newProfileWithoutPublic.avatar_url !== avatarUrl) {
                setAvatarUrl(newProfileWithoutPublic.avatar_url || null);
                try {
                  if (newProfileWithoutPublic.avatar_url) {
                    await AsyncStorage.setItem(getAvatarCacheKey(), newProfileWithoutPublic.avatar_url);
                  } else {
                    await AsyncStorage.removeItem(getAvatarCacheKey());
                  }
                } catch (cacheError) {
                  // Ignore cache errors
                }
              }
              // Update store cache
              updateCachedProfile({
                fullName: newFullName,
                username: newProfileWithoutPublic.username || '',
                email: newProfileWithoutPublic.email || user?.email || '',
                avatarUrl: newProfileWithoutPublic.avatar_url || null,
                bio: newProfileWithoutPublic.bio || '',
                isPublic: false,
              });
            }
          } else {
            console.warn('Failed to create profile:', createError);
            setFullName(defaultName);
          }
        } else if (newProfile) {
          const newIsPublic = hasIsPublicColumn ? (newProfile.is_public || false) : false;
          setIsPublic(newIsPublic);
          setUsername(newProfile.username || '');
          setBio(newProfile.bio || '');
          const newFullName = newProfile.full_name || defaultName;
          setFullName(newFullName);
          if (newProfile.avatar_url !== avatarUrl) {
            setAvatarUrl(newProfile.avatar_url || null);
            try {
              if (newProfile.avatar_url) {
                await AsyncStorage.setItem(getAvatarCacheKey(), newProfile.avatar_url);
              } else {
                await AsyncStorage.removeItem(getAvatarCacheKey());
              }
            } catch (cacheError) {
              // Ignore cache errors
            }
          }
          // Update store cache
          updateCachedProfile({
            fullName: newFullName,
            username: newProfile.username || '',
            email: newProfile.email || user?.email || '',
            avatarUrl: newProfile.avatar_url || null,
            bio: newProfile.bio || '',
            isPublic: newIsPublic,
          });
        }
      }
      
      // Fallback to auth user data if profile fetch failed and creation also failed
      if (!profileData && profileError && profileError.code === 'PGRST116') {
        // Profile doesn't exist and creation failed, use auth data
        const fallbackName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';
        setFullName(fallbackName);
        setUsername(user.user_metadata?.username || '');
        setIsPublic(false); // Default to private
        // Update store cache with fallback data
        updateCachedProfile({
          fullName: fallbackName,
          username: user.user_metadata?.username || '',
          email: user.email || '',
          avatarUrl: null,
          bio: '',
          isPublic: false,
        });
      }
    } catch (error) {
      console.error('Failed to fetch profile:', error);
      // Fallback to auth user data if everything fails
      if (user) {
        const fallbackName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';
        setFullName(fallbackName);
        setUsername(user.user_metadata?.username || '');
        setIsPublic(false); // Default to private
        // Update store cache with fallback data
        updateCachedProfile({
          fullName: fallbackName,
          username: user.user_metadata?.username || '',
          email: user.email || '',
          avatarUrl: null,
          bio: '',
          isPublic: false,
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const fetchUserSettings = async () => {
    try {
      const token = session?.access_token;
      if (!token) return;
      
      const response = await apiClient.get<any>('/api/users/settings', token);
      
      if (response.success && response.data) {
        // Map backend settings to frontend format
        const backendSettings = response.data;
        // Currency falls back to the language the app is actually showing, not
        // the backend's copy of it. Reading `backendSettings.language` here fed
        // the server value straight back into updateSettings below, which made
        // this "read" a writer of the very column it was reading.
        const currencyFromLanguage = CURRENCY_MAP[language] || CURRENCY_MAP['en'];
        
        const mappedSettings: Partial<UserSettings> = {
          dietType: backendSettings.diet_type ?? undefined,
          allergies: backendSettings.allergies || [],
          dislikedIngredients: backendSettings.disliked_ingredients || [],
          weeklyBudget: backendSettings.weekly_budget ? parseFloat(backendSettings.weekly_budget) : undefined,
          // Never clobber the user's chosen currency from a backend fetch that
          // has no currency stored — the local choice wins (same rule as
          // appearance below). Otherwise the displayed "saved" amount visibly
          // jumps (e.g. €→$) on every load because the backend language default
          // ('en') would force USD over a saved EUR.
          currency: backendSettings.currency 
            ? (CURRENCY_LIST.find(c => c.code === backendSettings.currency) || currencyFromLanguage)
            : (settings?.currency || currencyFromLanguage),
          units: backendSettings.units === 'imperial' ? 'imperial' : 'metric',
          country: backendSettings.country,
          holoTone: (backendSettings.holo_tone || 'caring') as UserSettings['holoTone'],
          holoVoice: backendSettings.holo_voice,
          notificationsEnabled: backendSettings.notifications_enabled !== undefined 
            ? backendSettings.notifications_enabled 
            : true,
          daysBeforeExpiry: backendSettings.days_before_expiry || 2,
          // Merged over the defaults so a row written before a new type existed
          // still resolves that type instead of reading undefined.
          notificationPrefs: {
            ...DEFAULT_NOTIFICATION_PREFS,
            ...(backendSettings.notification_prefs || {}),
          },
          briefTime: backendSettings.brief_time || DEFAULT_BRIEF_TIME,
          morningTime: backendSettings.morning_time || DEFAULT_MORNING_TIME,
          shoppingTime: backendSettings.shopping_time || DEFAULT_SHOPPING_TIME,
          productSizes: backendSettings.product_sizes || {},
          // Appearance is read by useUserStore.fetchSettings, with the rest of
          // the account sync; this screen only writes it.
        };

        // A change this phone has not sent yet is newer than the server's copy.
        for (const key of Object.keys(useUserStore.getState().pendingSync)) {
          delete mappedSettings[key as keyof UserSettings];
        }

        // Update the user store with fetched settings
        updateSettings(mappedSettings);
      }
    } catch (error) {
      console.error('Failed to fetch user settings:', error);
      // Settings will use defaults from store if fetch fails
    }
  };

  const handlePrivacyToggle = async (value: boolean) => {
    try {
      setIsSaving(true);
      
      if (!user || !session) {
        holoAlert(t('errors.generic'), t('profile.alerts.loginRequired'));
        return;
      }

      // Ensure user record exists in users table before updating
      const { data: existingUser, error: fetchError } = await supabase
        .from('users')
        .select('id, username')
        .eq('id', user.id)
        .single();

      // Check if error is due to missing column
      if (fetchError && fetchError.code === 'PGRST204') {
        holoAlert(
          'Database Migration Required',
          'The privacy feature requires a database migration to be run.\n\nPlease run the migration:\nsupabase/migrations/003_privacy_and_social.sql\n\nOr contact your administrator.'
        );
        setIsSaving(false);
        return;
      }

      // If user doesn't exist, create it first
      if (!existingUser) {
        const defaultName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'User';
        const { data: newUser, error: createError } = await supabase
          .from('users')
          .insert({
            id: user.id,
            email: user.email || '',
            full_name: defaultName,
            is_public: value,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .select()
          .single();

        if (createError) {
          // Handle missing column error
          if (createError.code === 'PGRST204') {
            holoAlert(
              'Database Migration Required',
              'The privacy feature requires a database migration to be run.\n\nPlease run the migration:\nsupabase/migrations/003_privacy_and_social.sql\n\nOr contact your administrator.'
            );
            setIsSaving(false);
            return;
          }
          throw createError;
        }
        
        // Update local state immediately
        if (newUser) {
          setIsPublic(newUser.is_public || false);
          if (newUser.username) {
            setUsername(newUser.username);
          }
        }
      } else {
        // Update the users table directly with Supabase
        const { error: dbError } = await supabase
          .from('users')
          .update({ 
            is_public: value,
            updated_at: new Date().toISOString()
          })
          .eq('id', user.id);

        if (dbError) {
          // Handle missing column error
          if (dbError.code === 'PGRST204') {
            holoAlert(
              'Database Migration Required',
              'The privacy feature requires a database migration to be run.\n\nPlease run the migration:\nsupabase/migrations/003_privacy_and_social.sql\n\nOr contact your administrator.'
            );
            setIsSaving(false);
            return;
          }
          throw dbError;
        }
        
        // Update local state immediately
        setIsPublic(value);
      }

      // Refresh profile data to get updated username if it was generated (only if user existed before)
      if (existingUser) {
        const { data: updatedUser } = await supabase
          .from('users')
          .select('username, is_public, bio, avatar_url, full_name')
          .eq('id', user.id)
          .single();

        if (updatedUser) {
          setIsPublic(updatedUser.is_public || false);
          if (updatedUser.username) {
            setUsername(updatedUser.username);
          }
          if (updatedUser.bio !== undefined) {
            setBio(updatedUser.bio);
          }
          if (updatedUser.avatar_url !== undefined) {
            setAvatarUrl(updatedUser.avatar_url);
          }
          if (updatedUser.full_name) {
            setFullName(updatedUser.full_name);
          }
          // Update store cache
          updateCachedProfile({
            isPublic: updatedUser.is_public || false,
            ...(updatedUser.username && { username: updatedUser.username }),
            ...(updatedUser.bio !== undefined && { bio: updatedUser.bio }),
            ...(updatedUser.avatar_url !== undefined && { avatarUrl: updatedUser.avatar_url }),
            ...(updatedUser.full_name && { fullName: updatedUser.full_name }),
          });
        }
      }
      
      // Show success message
      holoAlert(
        t('alerts.success'),
        value
          ? t('profile.privacyMessages.nowPublic')
          : t('profile.privacyMessages.nowPrivate')
      );
    } catch (error: any) {
      console.error('Failed to update privacy:', error);
      
      // Handle specific error codes
      if (error?.code === 'PGRST204') {
        holoAlert(
          'Database Migration Required',
          'The privacy feature requires a database migration to be run.\n\nPlease run the migration:\nsupabase/migrations/003_privacy_and_social.sql\n\nOr contact your administrator.'
        );
      } else {
        holoAlert(
          t('errors.generic') || 'Error',
          error?.message || 'Failed to update privacy settings. Please try again.'
        );
      }
      
      // Revert the toggle on error
      setIsPublic(!value);
    } finally {
      setIsSaving(false);
    }
  };

  const handleNotificationsToggle = async (value: boolean) => {
    try {
      setIsSaving(true);
      saveSettings({ notificationsEnabled: value });

      // Cancels every scheduled reminder, or queues them all up again.
      await syncLocalNotifications({ requestPermission: value });
      setPermissionStatus(await getNotificationPermissionStatus());
    } catch (error) {
      console.error('Failed to update notifications:', error);
      holoAlert(t('errors.generic'), t('profile.alerts.notificationsFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * One notification type on or off. Optimistic: the switch answers immediately,
   * the device queue is rebuilt from the new preference, and the write follows.
   */
  const handleNotificationPrefToggle = (key: NotificationSwitch, value: boolean) => {
    // A row that is switched off no longer has a time to set, so its picker
    // must not be left on screen with nothing to apply to.
    if (!value && openTimePicker === key) setOpenTimePicker(null);

    const next = { ...notificationPrefs, [key]: value };
    saveSettings({ notificationPrefs: next });
    syncLocalNotifications();
  };

  /** Holo's rhythm, written and rescheduled the same way as a switch. */
  const handleRhythmSelect = (rhythm: HoloRhythm) => {
    if (rhythm === rhythmOf(notificationPrefs)) return;
    saveSettings({ notificationPrefs: { ...notificationPrefs, rhythm } });
    syncLocalNotifications();
  };

  /**
   * The iOS spinner reports a value per scroll tick, so the store is updated on
   * every tick (the row has to follow the wheel) while the write and the reschedule
   * wait for the wheel to stop.
   */
  const notificationTimeWriteTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => {
    if (notificationTimeWriteTimer.current) clearTimeout(notificationTimeWriteTimer.current);
  }, []);

  /**
   * What each timed row currently reads, and what its time is called in the
   * store and in the settings API. Every value is stored on its own, so moving
   * one row's time never moves another's.
   */
  const timedRows: Record<
    TimedNotificationRow,
    {
      current: string;
      toSettings: (value: string) => Partial<UserSettings>;
    }
  > = {
    brief: {
      current: briefTime,
      toSettings: (value) => ({ briefTime: value }),
    },
    morning: {
      current: morningTime,
      toSettings: (value) => ({ morningTime: value }),
    },
    shopping: {
      current: shoppingTime,
      toSettings: (value) => ({ shoppingTime: value }),
    },
    checkin: {
      current: notificationPrefs.checkinTime,
      toSettings: (value) => ({ notificationPrefs: { ...notificationPrefs, checkinTime: value } }),
    },
  };

  /**
   * Every timed row behaves identically, so they share this. `row` decides
   * which value the wheel is editing.
   */
  const handleNotificationTimeChange = (
    row: TimedNotificationRow,
    event: { type?: string },
    date?: Date,
  ) => {
    const field = timedRows[row];
    const { closePicker, nextTime } = resolveBriefTimeChange(event, date, field.current);
    if (closePicker) setOpenTimePicker(null);
    if (!nextTime) return;

    // Neither the write nor the reschedule is worth a frozen settings screen.
    try {
      updateSettings(field.toSettings(nextTime));
    } catch (err) {
      console.warn('[Notifications] Failed to store notification time:', err);
      return;
    }

    if (notificationTimeWriteTimer.current) clearTimeout(notificationTimeWriteTimer.current);
    notificationTimeWriteTimer.current = setTimeout(() => {
      try {
        syncLocalNotifications();
        saveSettings(field.toSettings(nextTime));
      } catch (err) {
        console.warn('[Notifications] Failed to reschedule notifications:', err);
      }
    }, BRIEF_TIME_WRITE_DELAY_MS);
  };

  const handleAutoCleanupToggle = (value: boolean) => {
    updateSettings({ autoCleanupEnabled: value });
  };

  const handleEstimatedPricesToggle = (value: boolean) => {
    updateSettings({ showEstimatedPrices: value });
  };

  /**
   * The same consent the AI consent screen writes, from the other direction.
   * Goes through `setAiConsent` rather than `updateSettings` so that turning it
   * off here is recorded exactly as declining on the screen is — one column, one
   * server timestamp.
   */
  const aiConsentAccepted = settings?.aiConsentAccepted === true;
  const showHoloGrade = useKcalPrefs((s) => s.showGrade);
  const setShowHoloGrade = useKcalPrefs((s) => s.setShowGrade);
  // Holo upgrade S11: the four-group Profile (B5.10) renders only once Mariia
  // approves the mockup (Q18); until then the body below is unchanged.
  const fourGroups = isFeatureEnabled('profile_four_groups');
  const healthAccepted = useHealthConsentStore((s) => s.accepted);
  const healthConnected = useHealthConsentStore((s) => s.connected);

  // S20 Profile v2 (C8). Signed-in users only.
  const profileV2Active = isFeatureEnabled('profile_v2') && !!session;
  const [showAllSettings, setShowAllSettings] = React.useState(false);
  const [settingsQuery, setSettingsQuery] = React.useState('');
  // Re-tapping the Profile tab while on "All settings" goes back to the main
  // Profile page, same as its back button; useScrollToTop then handles the scroll.
  useTabRetap(() => {
    if (showAllSettings) { setShowAllSettings(false); setSettingsQuery(''); }
  });
  // v2 shows every legacy destination on the "All settings" page instead of appending the legacy groups inline.
  const showLegacy = !profileV2Active;
  // Sheets: same JSX, Profile v2 StyleSheet + frames when the flag is on (SettingsSheet.tsx).
  const ms = React.useMemo(() => (profileV2Active ? { ...styles, ...sheetV2 } : styles), [profileV2Active]);
  const { sheetFrame, listFrame, optionFrame } = useSheetFrames(profileV2Active);
  // Plain View when the flag is off (layout-neutral), a ScrollView under v2.
  const DietSheetBody: React.ComponentType<any> = profileV2Active ? RNScrollView : View;
  const streakLastDay = useStreakStore((s) => s.lastDay);
  const streakStored = useStreakStore((s) => s.count);
  const streakUnlocked = useStreakStore((s) => s.unlocked);
  const streakBest = useStreakStore((s) => s.best);
  const streakDays = useStreakStore((s) => s.days);
  const streakRestWeek = useStreakStore((s) => s.restWeek);
  const streakCount = currentCount({ lastDay: streakLastDay, count: streakStored, restWeek: streakRestWeek }, dayKey(new Date()));
  // 9 Oct redesign: Progress · Plan · Settings tabs, the streak sheet from the
  // level card's flame, and the server's ranks / XP / badges summary.
  const favoriteCount = useRecipeStore((s) => s.favoriteRecipeIds?.size ?? 0);
  const savedTrainings = useActivePlan((st) => (st.saved?.length ?? 0) + (st.plan ? 1 : 0));
  const [profileTab, setProfileTab] = React.useState<ProfileTab>('progress');
  useTourRecheck('profile', `${profileTab}-${showAllSettings}`);
  const [showStreakSheet, setShowStreakSheet] = React.useState(false);
  const achievementsV2 = useAchievementsV2((s) => s.data);
  const fetchAchievementsV2 = useAchievementsV2((s) => s.fetch);
  const levelV2 = React.useMemo(() => levelProgress(achievementsV2?.summary.totalXp ?? 0), [achievementsV2?.summary.totalXp]);
  const savingsCurrency = useSavingsCurrency();
  const badgeViewsV2 = React.useMemo(() => badgeViews(achievementsV2, streakBest, savingsCurrency), [achievementsV2, streakBest, savingsCurrency]);
  const levelHint = React.useMemo(() => {
    const h = nextHint(levelV2, expiringNow);
    if (!h) return null;
    return t(`achievementsV2.hints.${h.source}`, { count: h.count, xp: h.xp });
  }, [levelV2, expiringNow, t]);
  useFocusEffect(
    React.useCallback(() => {
      if (profileV2Active) void fetchAchievementsV2();
    }, [profileV2Active, fetchAchievementsV2])
  );
  const familySeats = useSubscriptionStore((s) => s.familySeats);
  const renewsAt = useSubscriptionStore((s) => s.renewsAt);
  const subscriptionStatus = useSubscriptionStore((s) => s.subscriptionStatus);
  const surveySubscriptionActive = useCancellationSurveyStore((s) => s.subscription?.active === true);
  const refreshSurveySubscription = useCancellationSurveyStore((s) => s.refresh);
  const startManageSubscription = useCancellationSurveyStore((s) => s.startManageSubscription);
  // Only someone paying through a store has a subscription page to open; a
  // family member's Premium is the owner's.
  const showManageSubscription = isPaidUser && (subscriptionStatus === 'active' || surveySubscriptionActive);
  const guideEnabled = useGuideStore((s) => s.enabled);
  const setGuideEnabled = useGuideStore((s) => s.setEnabled);
  const revokeHealth = useHealthConsentStore((s) => s.revoke);
  const includedRows = React.useMemo(
    () =>
      buildIncludedRows(planId, {
        guideEnabled,
        healthConnected: healthAccepted && healthConnected,
        widgetDetails: settings?.widgetShowDetails !== false,
        platform: Platform.OS,
      }),
    [planId, guideEnabled, healthAccepted, healthConnected, settings?.widgetShowDetails]
  );
  const onIncludedToggle = React.useCallback(
    (id: IncludedRowId, next: boolean) => {
      if (id === 'holo_suggestions') setGuideEnabled(next);
      else if (id === 'widgets') updateSettings({ widgetShowDetails: next });
      else if (id === 'activity') {
        if (next) openHealthConnection(navigation as any);
        else
          holoAlert(t('profileV2.included.revoke_title'), t('profileV2.included.revoke_body'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('profileV2.included.revoke_confirm'), style: 'destructive', onPress: () => void revokeHealth() },
          ]);
      }
    },
    [setGuideEnabled, updateSettings, navigation, revokeHealth, t]
  );
  const onIncludedOpen = React.useCallback(
    (id: IncludedRowId) => {
      if (id === 'photo_meals') navigation.navigate('PhotoMeal' as any);
      else if (id === 'substitutions') navigation.popTo('Main' as any, { screen: 'Recipes' });
    },
    [navigation]
  );

  const handleAiFeaturesToggle = (value: boolean) => {
    setAiConsent(value).catch((err) =>
      console.warn('[Profile] Failed to update AI consent:', err),
    );
  };

  const handleAutoClearMealPlanToggle = (value: boolean) => {
    updateSettings({ autoClearMealPlan: value });
    // When turning it on, mark the current week as accounted for so we don't
    // immediately wipe a plan the user is already working on.
    if (value) {
      try {
        useCookingPlanStore.getState().resetAutoClearCheckpoint();
      } catch {
        // ignore
      }
    }
  };

  const autoClearMealPlan = settings?.autoClearMealPlan ?? true;
  const autoClearMealPlanDay = settings?.autoClearMealPlanDay ?? 'sun';

  const mealPlanDayOptions: Array<{ day: 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun' }> = [
    { day: 'mon' },
    { day: 'tue' },
    { day: 'wed' },
    { day: 'thu' },
    { day: 'fri' },
    { day: 'sat' },
    { day: 'sun' },
  ];

  const getMealPlanDayLabel = (day: string) => t(`profile.mealPlanAutoClear.days.${day}`);

  const handleAutoClearMealPlanDaySelect = (day: 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun') => {
    updateSettings({ autoClearMealPlanDay: day });
    setShowMealPlanDayModal(false);
    // Re-anchor the checkpoint to the newly chosen day so we don't wipe the current plan early.
    try {
      useCookingPlanStore.getState().resetAutoClearCheckpoint();
    } catch {
      // ignore
    }
  };

  const showEstimatedPrices = settings?.showEstimatedPrices ?? true;

  const handleAutoCleanupDaysSelect = (days: number) => {
    updateSettings({ autoCleanupDays: days });
    setShowAutoCleanupDaysModal(false);
  };

  const autoCleanupEnabled = settings?.autoCleanupEnabled ?? true;
  const autoCleanupDays = settings?.autoCleanupDays ?? 30;

  const autoCleanupOptions = [
    { days: 1, label: t('profile.autoCleanup.days1') },
    { days: 3, label: t('profile.autoCleanup.days3') },
    { days: 7, label: t('profile.autoCleanup.days7') },
    { days: 14, label: t('profile.autoCleanup.days14') },
    { days: 30, label: t('profile.autoCleanup.days30') },
  ];

  const getAutoCleanupLabel = () => {
    const option = autoCleanupOptions.find(o => o.days === autoCleanupDays);
    return option ? option.label : `${autoCleanupDays} ${t('profile.autoCleanup.daysUnit')}`;
  };

  // Adjustment applied to automatic expiry-date estimates. Auto = 0, and users
  // nudge it in whole-day steps (+1 keeps items longer, -1 shorter).
  const EXPIRY_ADJUSTMENT_MIN = -3;
  const EXPIRY_ADJUSTMENT_MAX = 3;
  const expiryEstimateAdjustment = settings?.expiryEstimateAdjustment ?? 0;
  const expiryEstimatesEnabled = settings?.expiryEstimatesEnabled ?? true;

  const handleExpiryEstimatesToggle = (value: boolean) => {
    updateSettings({ expiryEstimatesEnabled: value });
  };

  const handleExpiryAdjustmentChange = (delta: number) => {
    const next = Math.max(
      EXPIRY_ADJUSTMENT_MIN,
      Math.min(EXPIRY_ADJUSTMENT_MAX, expiryEstimateAdjustment + delta),
    );
    if (next === expiryEstimateAdjustment) return;
    updateSettings({ expiryEstimateAdjustment: next });
  };

  const getExpiryAdjustmentLabel = () => {
    if (expiryEstimateAdjustment === 0) return t('profile.expiryEstimate.auto');
    const sign = expiryEstimateAdjustment > 0 ? '+' : '';
    return `${sign}${expiryEstimateAdjustment}`;
  };

  const defaultServings = settings?.defaultServings;

  const defaultServingsOptions = [
    { value: undefined as number | undefined, label: t('profile.defaultServings.useRecipeDefault') },
    { value: 1, label: t('profile.defaultServings.servings', { count: 1 }) },
    { value: 2, label: t('profile.defaultServings.servings', { count: 2 }) },
    { value: 3, label: t('profile.defaultServings.servings', { count: 3 }) },
    { value: 4, label: t('profile.defaultServings.servings', { count: 4 }) },
    { value: 5, label: t('profile.defaultServings.servings', { count: 5 }) },
    { value: 6, label: t('profile.defaultServings.servings', { count: 6 }) },
    { value: 8, label: t('profile.defaultServings.servings', { count: 8 }) },
    { value: 10, label: t('profile.defaultServings.servings', { count: 10 }) },
    { value: 12, label: t('profile.defaultServings.servings', { count: 12 }) },
  ];

  const handleDefaultServingsSelect = (value: number | undefined) => {
    updateSettings({ defaultServings: value });
    setShowDefaultServingsModal(false);
  };

  const getDefaultServingsLabel = () => {
    if (!defaultServings) return t('profile.defaultServings.useRecipeDefault');
    return t('profile.defaultServings.servings', { count: defaultServings });
  };

  // Preferences rows carry no controls: the value text is the only state the
  // top level shows, and every switch/picker lives in the row's detail sheet.
  const offLabel = t('profile.rowValue.off');

  const getNotificationsRowValue = () => {
    const key = notificationsRowValueKey(notificationsEnabled, notificationPrefs);
    return key ? t(key) : offLabel;
  };

  const getExpiryEstimateRowValue = () =>
    expiryEstimatesEnabled ? getExpiryAdjustmentLabel() : offLabel;

  const getAutoCleanupRowValue = () => (autoCleanupEnabled ? getAutoCleanupLabel() : offLabel);

  const getMealPlanRowValue = () =>
    autoClearMealPlan
      ? `${t('profile.mealPlanAutoClear.clearsPrefix')} · ${getMealPlanDayLabel(autoClearMealPlanDay)}`
      : offLabel;

  const getShoppingListRowValue = () =>
    showEstimatedPrices
      ? t('profile.shoppingList.pricesOn')
      : t('profile.shoppingList.pricesOff');

  const getAppearanceRowValue = () => t(`profile.${settings?.appearance || 'dark'}`);

  const handleLogout = async () => {
    holoAlert(
      t('profile.logout'),
      t('profile.alerts.logoutConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('profile.logout'),
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut();
              navigation.navigate('Login' as never);
            } catch (error) {
              console.error('Logout error:', error);
              holoAlert(t('errors.generic'), t('profile.alerts.logoutFailed'));
            }
          },
        },
      ]
    );
  };

  const handleSettingPress = (setting: string) => {
    if (setting === 'dietType') {
      // v2: the sheet also holds the allergy chips, so they start from the saved value.
      if (profileV2Active) setSelectedAllergies(settings?.allergies || []);
      setShowDietTypeModal(true);
    } else if (setting === 'allergies') {
      // Initialize selected allergies from settings
      setSelectedAllergies(settings?.allergies || []);
      setShowAllergiesModal(true);
    } else if (setting === 'tone') {
      setShowHoloToneModal(true);
    } else if (setting === 'voice') {
      setShowHoloVoiceModal(true);
    } else {
      holoAlert(
        t('profile.settings'),
        `${t('profile.settings')} - ${setting} feature coming soon!`,
        [{ text: 'OK' }]
      );
    }
  };

  const handleDietTypeSelect = async (dietTypeKey: string) => {
    try {
      setIsSaving(true);
      const selectedDietType = dietTypeKey === 'none' ? undefined : dietTypeKey;
      // "None" is sent as an explicit null (see toServerBody).
      saveSettings({ dietType: selectedDietType });

      // v2: the sheet stays open so the allergies below can still be set.
      if (!profileV2Active) setShowDietTypeModal(false);
    } catch (error) {
      console.error('Failed to update diet type:', error);
      holoAlert(t('errors.generic'), t('profile.alerts.dietFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleAllergyToggle = (allergyKey: string) => {
    setSelectedAllergies((prev) => {
      // Check if already selected (by key or old English value)
      const isAlreadySelected = prev.some(a => getAllergyKey(a) === allergyKey);
      
      if (isAlreadySelected) {
        // Remove any value that maps to this key (handles old English values)
        return prev.filter((a) => getAllergyKey(a) !== allergyKey);
      } else {
        // Add the key (not the translated value)
        return [...prev, allergyKey];
      }
    });
  };

  const handleAllergiesSave = async () => {
    try {
      setIsSaving(true);
      // Keep an empty selection as an empty array rather than `undefined`, so it
      // is both persisted locally and sent to the server instead of being
      // dropped by JSON.stringify.
      const allergiesToSave = [...selectedAllergies];
      saveSettings({ allergies: allergiesToSave });

      setShowAllergiesModal(false);
      if (profileV2Active) setShowDietTypeModal(false);
    } catch (error) {
      console.error('Failed to update allergies:', error);
      holoAlert(t('errors.generic'), t('profile.alerts.allergiesFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleHoloToneSelect = async (tone: 'happy' | 'caring' | 'funny' | 'serious' | 'inspired') => {
    try {
      setIsSaving(true);
      saveSettings({ holoTone: tone });
      // Update HoloStore personality immediately so it affects current session
      setPersonality(tone);

      setShowHoloToneModal(false);
    } catch (error) {
      console.error('Failed to update Holo tone:', error);
      holoAlert(t('errors.generic'), t('profile.alerts.toneFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleHoloVoiceSelect = async (voice: TTSVoice | 'auto') => {
    try {
      setIsSaving(true);
      const voiceToSave = voice === 'auto' ? undefined : voice;
      // "Auto" is sent as an explicit null, so the old voice cannot come back.
      saveSettings({ holoVoice: voiceToSave });

      setShowHoloVoiceModal(false);
    } catch (error) {
      console.error('Failed to update Holo voice:', error);
      holoAlert(t('errors.generic'), t('profile.alerts.voiceFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleAppearanceSelect = (mode: 'light' | 'dark' | 'system') => {
    try {
      saveSettings({ appearance: mode });
    } catch (error) {
      console.error('Failed to update appearance:', error);
    }
  };

  const handleCurrencySelect = (currency: { symbol: string; code: string; name: string }) => {
    updateSettings({ currency });
  };

  const handleCountrySelect = async (country: typeof COUNTRY_LIST[number]) => {
    try {
      setIsSaving(true);
      // Update both country and units based on the selected country
      saveSettings({
        country: country.code,
        units: country.units
      });

      setShowCountryModal(false);
    } catch (error) {
      console.error('Failed to update country:', error);
      holoAlert(t('errors.generic'), t('profile.alerts.countryFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  // Get current country display info
  const getCurrentCountryInfo = () => {
    const countryCode = settings?.country;
    if (!countryCode) return null;
    return COUNTRY_LIST.find(c => c.code === countryCode) || null;
  };

  const handlePrivacyPolicy = () => {
    navigation.navigate('PrivacyPolicyDetail' as never);
  };

  const handleSupport = async () => {
    // Subject carries the build and platform so a reply does not start by asking
    // for them. Body is left empty — anything we prefill is text the user has to
    // delete first.
    const subject = `Holo Fridge support — ${Platform.OS} ${APP_VERSION}`;
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
    try {
      await Linking.openURL(url);
    } catch {
      // A simulator, an iPad with Mail removed, or a web build with no handler
      // all land here. Showing the address keeps this from being a dead row,
      // which is exactly what App Review taps for under Guideline 1.5.
      holoAlert(t('profile.support'), SUPPORT_EMAIL);
    }
  };

  const handleSelectPhoto = async () => {
    // Only allow photo upload for authenticated users
    if (!user || !session) {
      holoAlert(
        t('errors.generic') || 'Authentication Required',
        'Please log in to update your profile photo.'
      );
      return;
    }

    try {
      // iOS: the system picker needs no photo-library access, and asking for it
      // aborts any build whose Info.plist lacks NSPhotoLibraryUsageDescription.
      if (Platform.OS !== 'ios') {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          holoAlert(
            t('errors.generic') || 'Permission Required',
            'Please grant photo library access to select a profile photo.'
          );
          return;
        }
      }

      // Launch image picker
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset) return;

      // Show local file immediately for instant feedback (expo-image handles file:// URIs)
      setAvatarUrl(asset.uri);
      setIsUploadingPhoto(true);

      try {
        // Prepare file for upload
        let fileData: Blob | Uint8Array;
        let fileName: string;
        
        // Handle web platform differently
        if (Platform.OS === 'web') {
          // For web, use fetch to get blob
          const response = await fetch(asset.uri);
          fileData = await response.blob();
          fileName = `avatar-${user.id}-${Date.now()}.jpg`;
        } else {
          // For native platforms, read file as base64 and convert to blob
          const base64data = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          // Convert base64 to Uint8Array
          const binaryString = atob(base64data);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          fileData = bytes;
          fileName = `avatar-${user.id}-${Date.now()}.jpg`;
        }

        // Upload to Supabase Storage
        const filePath = `avatars/${user.id}/${fileName}`;
        
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(filePath, fileData, {
            contentType: 'image/jpeg',
            upsert: true, // Replace if exists
          });

        if (uploadError) {
          // If bucket doesn't exist, try creating it or use public URL fallback
          console.warn('Storage upload error, trying alternative:', uploadError);
          
          // Fallback: Use base64 data URL directly in database
          let base64data: string;
          if (Platform.OS === 'web') {
            const response = await fetch(asset.uri);
            const blob = await response.blob();
            base64data = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => {
                const result = reader.result as string;
                resolve(result);
              };
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
          } else {
            const base64 = await FileSystem.readAsStringAsync(asset.uri, {
              encoding: FileSystem.EncodingType.Base64,
            });
            base64data = `data:image/jpeg;base64,${base64}`;
          }

          // Update users table directly with base64 data URL
          const { error: dbError } = await supabase
            .from('users')
            .update({ 
              avatar_url: base64data,
              updated_at: new Date().toISOString()
            })
            .eq('id', user.id);

          if (dbError) {
            throw dbError;
          }

          setAvatarUrl(base64data);
          // Do NOT cache base64 to AsyncStorage - it's too large and will be
          // re-fetched from the database on next session. Clear any stale cache.
          try {
            await AsyncStorage.removeItem(getAvatarCacheKey());
          } catch (cacheError) {
            // Ignore cache errors
          }
        // Update store cache (needed for session, but not persisted to disk)
        updateCachedProfile({ avatarUrl: base64data });
        holoAlert(t('profile.alerts.successTitle'), t('profile.alerts.photoUpdated'));
        return;
      }

        // Get public URL for the uploaded file
        const { data: urlData } = supabase.storage
          .from('avatars')
          .getPublicUrl(filePath);

        const newAvatarUrl = urlData.publicUrl;

        // Update users table with the storage URL
        const { error: dbError } = await supabase
          .from('users')
          .update({ 
            avatar_url: newAvatarUrl,
            updated_at: new Date().toISOString()
          })
          .eq('id', user.id);

        if (dbError) {
          throw dbError;
        }

        setAvatarUrl(newAvatarUrl);
        // Cache the new avatar URL
        try {
          await AsyncStorage.setItem(getAvatarCacheKey(), newAvatarUrl);
        } catch (cacheError) {
          // Ignore cache errors
        }
        // Update store cache
        updateCachedProfile({ avatarUrl: newAvatarUrl });
        holoAlert(t('profile.alerts.successTitle'), t('profile.alerts.photoUpdated'));
      } catch (error: any) {
        console.error('Failed to upload photo:', error);
        holoAlert(
          t('errors.generic') || 'Error',
          error.message || 'Failed to update profile photo. Please try again.'
        );
      } finally {
        setIsUploadingPhoto(false);
      }
    } catch (error: any) {
      console.error('Error selecting photo:', error);
      holoAlert(
        t('errors.generic') || 'Error',
        error.message || 'Failed to select photo. Please try again.'
      );
      setIsUploadingPhoto(false);
    }
  };

  const closePasswordModal = () => {
    setIsChangingPassword(false);
    setNewPassword('');
    setConfirmNewPassword('');
    setPasswordError('');
    setShowPasswordText(false);
  };

  const handleSavePassword = async () => {
    if (!newPassword || !confirmNewPassword) {
      setPasswordError(t('auth.enterBothPasswords'));
      return;
    }

    if (newPassword.length < 6) {
      setPasswordError(t('auth.passwordMinLength'));
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordError(t('auth.passwordsDoNotMatch'));
      return;
    }

    try {
      setIsSavingPassword(true);
      setPasswordError('');

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      closePasswordModal();
      holoAlert(t('auth.passwordUpdatedTitle'), t('profile.alerts.passwordUpdated'));
    } catch (error: any) {
      console.error('Failed to change password:', error);
      const errorCode = error?.code || error?.error_code;
      if (errorCode === 'same_password') {
        setPasswordError(t('auth.samePassword'));
      } else if (errorCode === 'weak_password') {
        setPasswordError(t('auth.passwordMinLength'));
      } else {
        setPasswordError(t('auth.updatePasswordError'));
      }
    } finally {
      setIsSavingPassword(false);
    }
  };

  /** Closes the v2 name sheet and puts the shown name back, the way the legacy "×" does. */
  const cancelNameEdit = () => {
    setIsEditingName(false);
    setFullName(cachedProfile?.fullName || user?.user_metadata?.full_name || user?.email?.split('@')[0] || '');
  };

  const handleSaveName = async () => {
    try {
      setIsSaving(true);
      
      if (!user || !session) {
        holoAlert(t('errors.generic'), t('profile.alerts.loginRequiredName'));
        setIsEditingName(false);
        return;
      }

      const trimmedName = fullName.trim();
      if (!trimmedName) {
        holoAlert(t('errors.generic'), t('profile.alerts.nameEmpty'));
        return;
      }

      // Update user metadata in Supabase Auth
      const { data: authData, error: authError } = await supabase.auth.updateUser({
        data: { full_name: trimmedName }
      });

      if (authError) {
        throw authError;
      }

      // Also update the users table directly (for consistency)
      const { error: dbError } = await supabase
        .from('users')
        .update({ 
          full_name: trimmedName,
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id);

      // If users table doesn't exist or update fails, that's okay - auth metadata is updated
      if (dbError) {
        console.warn('Failed to update users table (non-critical):', dbError);
      }

      // Update local auth store with new user data
      if (authData?.user) {
        useAuthStore.getState().setUser(authData.user);
      }

      // Update store cache
      updateCachedProfile({ fullName: trimmedName });

      setIsEditingName(false);
      holoAlert(t('profile.alerts.successTitle'), t('profile.alerts.nameUpdated'));
    } catch (error: any) {
      console.error('Failed to update name:', error);
      holoAlert(t('errors.generic'), error.message || t('errors.generic'));
    } finally {
      setIsSaving(false);
    }
  };

  // Case-insensitive "is this username free?" lookup.
  //
  // Prefers the is_username_available RPC, because the users RLS policy only
  // exposes your own row plus public profiles — a plain SELECT reports a
  // username held by a private account as free. Falls back to that SELECT when
  // the RPC is not deployed yet, in which case the unique index is what
  // actually stops the collision at save time.
  const isUsernameTaken = async (normalizedUsername: string): Promise<boolean> => {
    const { data, error } = await supabase.rpc('is_username_available', {
      p_username: normalizedUsername,
    });

    if (!error) {
      return data === false;
    }

    // 42883 = function does not exist, PGRST202 = not found in the schema cache
    const rpcMissing = error.code === '42883' || error.code === 'PGRST202';
    if (!rpcMissing) {
      throw error;
    }

    const { data: rows, error: selectError } = await supabase
      .from('users')
      .select('id, username')
      .ilike('username', normalizedUsername.replace(/[%_]/g, '\\$&'))
      .neq('id', user?.id || '');

    if (selectError && selectError.code !== 'PGRST116') {
      throw selectError;
    }

    return !!rows && rows.length > 0;
  };

  const checkUsernameAvailability = async (usernameToCheck: string): Promise<boolean> => {
    try {
      if (!usernameToCheck || usernameToCheck.trim().length === 0) {
        return false;
      }

      const trimmedUsername = usernameToCheck.trim().toLowerCase();
      
      // Validate username format (alphanumeric, underscore, hyphen, 3-30 chars)
      if (!/^[a-z0-9_-]{3,30}$/.test(trimmedUsername)) {
        setUsernameError(t('profile.usernameInvalid') || 'Username must be 3-30 characters and contain only letters, numbers, underscores, and hyphens');
        return false;
      }

      if (await isUsernameTaken(trimmedUsername)) {
        setUsernameError(t('profile.usernameTaken') || 'This username is already taken');
        return false;
      }

      setUsernameError('');
      return true;
    } catch (error: any) {
      console.error('Failed to check username availability:', error);
      setUsernameError(t('errors.generic') || 'Failed to check username availability');
      return false;
    }
  };

  // Live availability feedback while the username modal is open. Debounced so a
  // burst of keystrokes costs one lookup, and cancelled on change so a slow
  // earlier response cannot overwrite a newer one.
  React.useEffect(() => {
    if (!isEditingUsername) {
      setUsernameStatus('idle');
      return;
    }

    const candidate = usernameInput.trim().toLowerCase();

    if (!candidate || candidate === username.trim().toLowerCase()) {
      setUsernameStatus('idle');
      setUsernameError('');
      return;
    }

    if (!/^[a-z0-9_-]{3,30}$/.test(candidate)) {
      setUsernameStatus('idle');
      // Stay quiet below 3 characters so nobody is told their username is
      // invalid while they are still typing the first letters.
      setUsernameError(
        candidate.length >= 3
          ? t('profile.usernameInvalid') || 'Username must be 3-30 characters and contain only letters, numbers, underscores, and hyphens'
          : ''
      );
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');

    const timer = setTimeout(async () => {
      try {
        const taken = await isUsernameTaken(candidate);
        if (cancelled) return;
        setUsernameStatus(taken ? 'idle' : 'available');
        setUsernameError(taken ? (t('profile.usernameTaken') || 'This username is already taken') : '');
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to check username availability:', error);
        setUsernameStatus('idle');
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [usernameInput, isEditingUsername, username, t]);

  const handleSaveUsername = async () => {
    try {
      setIsSaving(true);
      setUsernameError('');

      if (!user || !session) {
        holoAlert(t('errors.generic'), t('profile.alerts.loginRequiredUsername'));
        setIsEditingUsername(false);
        return;
      }

      const trimmedUsername = usernameInput.trim().toLowerCase();
      
      if (!trimmedUsername) {
        // Allow clearing username
        const { error: dbError } = await supabase
          .from('users')
          .update({ 
            username: null,
            updated_at: new Date().toISOString()
          })
          .eq('id', user.id);

        if (dbError) {
          throw dbError;
        }

        setUsername('');
        setIsEditingUsername(false);
        // Update store cache
        updateCachedProfile({ username: '' });
        holoAlert(t('profile.alerts.successTitle'), t('profile.alerts.usernameRemoved'));
        return;
      }

      // Check username availability
      const isAvailable = await checkUsernameAvailability(trimmedUsername);
      if (!isAvailable) {
        setIsSaving(false);
        return;
      }

      // Update username in database
      const { error: dbError } = await supabase
        .from('users')
        .update({ 
          username: trimmedUsername,
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id);

      if (dbError) {
        // Two people can pass the availability check and still collide here.
        // The unique index rejects the loser, which is a taken username — not a
        // failure worth an error dialog.
        const message = dbError.message || '';
        if (dbError.code === '23505' || /unique|duplicate/i.test(message)) {
          setUsernameStatus('idle');
          setUsernameError(t('profile.usernameTaken') || 'This username is already taken');
          setIsSaving(false);
          return;
        }
        throw dbError;
      }

      setUsername(trimmedUsername);
      setUsernameStatus('idle');
      setIsEditingUsername(false);
      setUsernameInput('');
      // Update store cache
      updateCachedProfile({ username: trimmedUsername });
      holoAlert(t('profile.alerts.successTitle'), t('profile.alerts.usernameUpdated'));
    } catch (error: any) {
      console.error('Failed to update username:', error);
      holoAlert(t('errors.generic'), error.message || t('errors.generic'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteData = () => {
    holoAlert(
      t('profile.deleteMyData'),
      t('profile.alerts.deleteDataConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              setIsSaving(true);
              const token = session?.access_token;
              if (!token) {
                holoAlert(t('errors.generic'), t('profile.alerts.loginRequiredDelete'));
                return;
              }
              
              const response = await apiClient.delete('/api/users/data', token);
              
              if (response.success) {
                holoAlert(t('profile.alerts.successTitle'), t('profile.alerts.dataDeleted'));
                await signOut();
                navigation.navigate('Login' as never);
              } else {
                throw new Error(response.message || 'Failed to delete data');
              }
            } catch (error) {
              console.error('Failed to delete data:', error);
              holoAlert(
                t('errors.generic'),
                error instanceof Error ? error.message : 'Failed to delete your data'
              );
            } finally {
              setIsSaving(false);
            }
          },
        },
      ]
    );
  };

  /**
   * Permanently delete the user's account. Required by Apple App Store
   * (Guideline 5.1.1(v)) and Google Play Data Deletion policy.
   *
   * Two-step confirmation: a destructive Alert prompts the user, then a second
   * Alert with the literal app name as the typed-confirmation phrase. We do
   * NOT collect a password here — Supabase doesn't accept arbitrary password
   * re-auth on the client without a token roundtrip; the user is already
   * authenticated with a recently-issued access token, which is the standard
   * proof of identity for a destructive admin action.
   */
  const handleDeleteAccount = () => {
    holoAlert(
      t('profile.deleteAccount', 'Delete Account'),
      t(
        'profile.alerts.deleteAccountConfirm',
        'This will permanently delete your Holo account and all your data. This cannot be undone. It does not cancel an Apple subscription — cancel that separately in your Apple ID subscription settings.'
      ),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('profile.deleteAccountContinue', 'Continue'),
          style: 'destructive',
          onPress: () => {
            holoAlert(
              t('profile.deleteAccountFinalTitle', 'Are you absolutely sure?'),
              t(
                'profile.alerts.deleteAccountFinalConfirm',
                'Your account and all data will be deleted forever. There is no recovery.'
              ),
              [
                { text: t('common.cancel'), style: 'cancel' },
                {
                  text: t('profile.deleteAccountFinalAction', 'Delete forever'),
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      setIsSaving(true);
                      const token = session?.access_token;
                      if (!token) {
                        holoAlert(t('errors.generic'), t('profile.alerts.loginRequiredDelete'));
                        return;
                      }

                      const response = await apiClient.delete('/api/users/me', token);

                      // A refused token is the end of the session either way: it
                      // has expired, or the account is already gone and the token
                      // no longer resolves to a user — which is what happens if a
                      // delete succeeded on the server and the app failed to read
                      // the reply. Neither is fixable from this screen, and both
                      // end signed out on the sign-in screen, so the session is
                      // cleared instead of leaving the user on a dead account
                      // behind an error they can only dismiss.
                      if (!response.success && response.code === 'UNAUTHORIZED') {
                        try { await signOut(); } catch { /* already unusable */ }
                        navigation.reset({ index: 0, routes: [{ name: 'Login' as never }] });
                        holoAlert(t('errors.generic'), t('profile.alerts.loginRequiredDelete'));
                        return;
                      }

                      // Success carries no body to read — the status is the whole
                      // answer — so anything not a failure is a deletion.
                      if (response.success) {
                        try { await signOut(); } catch { /* ignore */ }
                        navigation.reset({ index: 0, routes: [{ name: 'Login' as never }] });
                      } else {
                        throw new Error(response.message || 'Failed to delete account');
                      }
                    } catch (error) {
                      console.error('Failed to delete account:', error);
                      holoAlert(
                        t('errors.generic'),
                        error instanceof Error ? error.message : 'Failed to delete your account'
                      );
                    } finally {
                      setIsSaving(false);
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
  };

  // --- Family access handlers ---
  // The shared fridge/shopping logic only supports a single family group, so a
  // user already in one must leave it before creating or joining another.
  const isInAnyGroup = myGroups.length > 0;

  const notifyAlreadyInGroup = () => {
    holoAlert(t('profile.family.title'), t('profile.family.alreadyInGroup'));
  };

  const getFamilyRowValue = () => {
    const group = myGroups[0];
    if (!group) return t('profile.family.notInGroup');
    const role = group.created_by === user?.id
      ? t('profile.family.owner')
      : t('profile.family.member');
    return `${group.name} · ${role}`;
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) {
      setFamilyActionError(t('profile.family.enterGroupName'));
      return;
    }
    setFamilyActionError('');
    const group = await createGroup(newGroupName.trim());
    if (group) {
      setNewGroupName('');
      setShowCreateGroupModal(false);
      setSelectedGroup(group);
      await fetchMembers(group.id);
      setShowGroupDetailModal(true);
    } else {
      setFamilyActionError(familyError || t('errors.generic'));
    }
  };

  const handleJoinGroup = async () => {
    if (!joinCode.trim()) {
      setFamilyActionError(t('profile.family.enterCode'));
      return;
    }
    setFamilyActionError('');
    const success = await joinGroupByCode(joinCode.trim());
    if (success) {
      setJoinCode('');
      setShowJoinGroupModal(false);
      holoAlert(t('profile.family.joinedTitle'), t('profile.family.joinedMessage'));
    } else {
      setFamilyActionError(familyError || t('profile.family.invalidCode'));
    }
  };

  const handleInviteMember = async () => {
    if (!inviteEmail.trim() || !selectedGroup) {
      setFamilyActionError(t('profile.family.enterEmail'));
      return;
    }
    setFamilyActionError('');
    const success = await inviteMemberByEmail(selectedGroup.id, inviteEmail.trim());
    if (success) {
      setInviteEmail('');
      setShowInviteModal(false);
      await fetchMembers(selectedGroup.id);
    } else {
      setFamilyActionError(familyError || t('errors.generic'));
    }
  };

  const handleOpenGroup = async (group: FamilyGroup) => {
    setSelectedGroup(group);
    await fetchMembers(group.id);
    setShowGroupDetailModal(true);
  };

  const handleLeaveGroup = (group: FamilyGroup) => {
    const isOwner = group.created_by === user?.id;
    holoAlert(
      isOwner ? t('profile.family.deleteGroupTitle') : t('profile.family.leaveGroupTitle'),
      isOwner ? t('profile.family.deleteGroupMessage') : t('profile.family.leaveGroupMessage'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: isOwner ? t('common.delete') : t('profile.family.leave'),
          style: 'destructive',
          onPress: async () => {
            const succeeded = isOwner
              ? await deleteGroup(group.id)
              : await leaveGroup(group.id);

            if (succeeded) {
              setShowGroupDetailModal(false);
              setSelectedGroup(null);
              return;
            }

            // Keep the modal open on failure so its nested prompt host can
            // present this. Firing it after the modal closes would leave it
            // stranded while the modal is still dismissing.
            holoAlert(
              t('profile.alerts.errorTitle'),
              isOwner
                ? t('profile.family.deleteGroupFailed')
                : t('profile.family.leaveGroupFailed'),
            );
          },
        },
      ]
    );
  };

  const handleRemoveMember = (memberId: string, memberName: string) => {
    holoAlert(
      t('profile.family.removeMemberTitle'),
      t('profile.family.removeMemberMessage', { name: memberName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            await removeMember(memberId);
            if (selectedGroup) {
              await fetchMembers(selectedGroup.id);
            }
          },
        },
      ]
    );
  };

  const handleToggleDeletePermission = async (enabled: boolean) => {
    if (!selectedGroup) return;
    // Optimistically reflect the change in the open modal, then persist.
    setSelectedGroup({ ...selectedGroup, members_can_delete_products: enabled });
    const ok = await setGroupDeletePermission(selectedGroup.id, enabled);
    if (!ok) {
      setSelectedGroup({ ...selectedGroup, members_can_delete_products: !enabled });
    }
  };

  // Calculate display name with proper fallback chain
  const userName = React.useMemo(() => {
    if (fullName && fullName.trim()) return fullName.trim();
    if (user?.user_metadata?.full_name) return user.user_metadata.full_name;
    if (user?.email) return user.email.split('@')[0];
    return 'User';
  }, [fullName, user?.user_metadata?.full_name, user?.email]);
  
  // Animation values
  const avatarScale = React.useRef(new Animated.Value(1)).current;
  const cardOpacity = React.useRef(new Animated.Value(0)).current;
  const cardTranslateY = React.useRef(new Animated.Value(20)).current;
  
  // Stop animations when screen is blurred (tab screens stay mounted forever)
  const isFocused = useIsFocused();
  const reduceMotion = useReduceMotion();
  const finds = useHoloFindData(isFocused);
  const findsSaved = finds.tips && finds.saved ? finds.tips.filter((tip) => finds.saved!.includes(tip.id)).length : 0;

  React.useEffect(() => {
    if (isFocused && session && isPaidUser && profileTab === 'settings') void refreshSurveySubscription();
  }, [isFocused, session, isPaidUser, profileTab, refreshSurveySubscription]);

  // Holo's Profile suggestions in the app-wide bubble style (Mariia, 9 Oct: "the
  // same bubble style ... how in all app"): with guide v2 on, the header Holo
  // carries the red dot and opens the suggestion bubbles, the same way the Kcal
  // page and the Home widgets do; the inline card stays for guide v1 only.
  const guideOn = isFeatureEnabled('holo_guide') && isFeatureEnabled('holo_guide_v2');
  const loadGuide = useGuideStore((s) => s.load);
  const profileCards = useGuideStore((s) => s.cards.profile);
  const profileUnseen = useGuideStore((s) => hasUnseen(s, 'profile'));
  const [profileBubbles, setProfileBubbles] = React.useState<LayoutRectangle | null>(null);
  React.useEffect(() => {
    if (isFocused && guideOn) void loadGuide('profile');
  }, [isFocused, guideOn, loadGuide]);
  // 9 Oct (Mariia): the bell is gone; in-app notifications ride the same Holo
  // bubbles as the suggestions. Signed-in users only.
  const notificationsAsBubbles = !!session;
  const notificationList = useNotificationStore((s) => s.notifications);
  const profileNotifications = React.useMemo(
    () => (notificationsAsBubbles ? notificationsForBubbles(notificationList) : []),
    [notificationsAsBubbles, notificationList],
  );

  // Intro animation - runs once on mount
  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(cardOpacity, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }),
      Animated.spring(cardTranslateY, {
        toValue: 0,
        tension: 50,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  // Avatar pulse animation - gated on focus; under Reduce Motion the avatar rests at 1.
  React.useEffect(() => {
    if (!isFocused || reduceMotion) {
      return;
    }

    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(avatarScale, {
          toValue: 1.05,
          duration: 2000,
          useNativeDriver: true,
        }),
        Animated.timing(avatarScale, {
          toValue: 1,
          duration: 2000,
          useNativeDriver: true,
        }),
      ])
    );
    pulseAnimation.start();
    
    return () => pulseAnimation.stop();
  }, [isFocused, reduceMotion]);

  React.useEffect(() => {
    if (reduceMotion) avatarScale.setValue(1);
  }, [reduceMotion]);

  // The allergy chips, shared by the legacy Allergies sheet and (v2) the Diet &
  // allergies sheet; same keys, same `selectedAllergies`, same toggle.
  const renderAllergyOptions = () =>
    allergyKeys.map((allergyKey) => {
          const translatedLabel = t(`profile.allergiesList.${allergyKey}`);
          // Check if selected by comparing keys (handles old English values too)
          const isSelected = selectedAllergies.some(a => getAllergyKey(a) === allergyKey);
          
          return (
            <ModalTouchable
              key={allergyKey}
              style={[
                ms.allergyOption,
                {
                  ...optionFrame(isSelected),
                },
              ]}
              onPress={() => handleAllergyToggle(allergyKey)}
              disabled={isSaving}
            >
              <View style={ms.allergyOptionContent}>
                <View
                  style={[
                    ms.checkbox,
                    {
                      backgroundColor: isSelected ? colors.deepTurquoise : 'transparent',
                      borderColor: isSelected ? colors.deepTurquoise : colors.divider,
                    },
                  ]}
                >
                  {isSelected && (
                    <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                  )}
                </View>
                <Text
                  style={[
                    ms.allergyOptionText,
                    {
                      color: isSelected ? colors.deepTurquoise : colors.text,
                      fontWeight: isSelected ? '600' : '400',
                    },
                  ]}
                >
                  {translatedLabel}
                </Text>
              </View>
            </ModalTouchable>
          );
        });

  // "All settings" page (profile-v3-04-all-settings): every legacy destination,
  // grouped. Kitchen · Plans & lists · Account as on the mockup, then the rest.
  // Each row calls the same handler or opens the same modal as the legacy row.
  const allSettingsGroups: SettingsGroupSpec[] = (() => {
    const signedIn = !!session;
    const country = getCurrentCountryInfo();
    const toggleAmounts = () => {
      const newStyle = settings?.amountDisplayStyle === 'exact' ? 'simple' : 'exact';
      saveSettings({ amountDisplayStyle: newStyle });
    };
    const groups: SettingsGroupSpec[] = [
      // 26 Nov 2026 (Mariia): Preferences opens the page; the most used settings first.
      {
        key: 'preferences',
        label: t('profileV2.allSettings.groups.preferences'),
        rows: [
          { id: 'diet', label: t('profileV2.rows.diet'), value: getTranslatedDietType(settings?.dietType), icon: 'leaf-outline', onPress: () => handleSettingPress('dietType'), keywords: [t('profile.dietType'), t('profile.allergies')] },
          { id: 'notifications', label: t('profile.notifications'), value: getNotificationsRowValue(), icon: 'notifications-outline', onPress: () => setShowNotificationsModal(true) },
          { id: 'language', label: t('profile.language'), value: languageLabel, icon: 'globe-outline', onPress: () => setShowLanguageModal(true) },
          { id: 'appearance', label: t('profile.appearance'), value: getAppearanceRowValue(), icon: 'contrast-outline', onPress: () => setShowAppearanceModal(true) },
          { id: 'holo_suggestions', label: t('profileV2.included.holo_suggestions'), icon: 'sparkles-outline', switchValue: guideEnabled, onSwitch: setGuideEnabled },
          { id: 'holo_grade', label: t('kcal.grade'), icon: 'ribbon-outline', switchValue: showHoloGrade, onSwitch: setShowHoloGrade, keywords: [t('kcal.grade_on')] },
        ],
      },
      {
        key: 'kitchen',
        label: t('profileV2.allSettings.groups.kitchen'),
        rows: [
          { id: 'country', label: t('profileV2.allSettings.rows.country'), value: country?.name ?? t('profile.rowValue.off'), icon: 'globe-outline', onPress: () => setShowCountryModal(true), keywords: [t('profile.country')] },
          { id: 'currency', label: t('profileV2.allSettings.rows.currency'), value: selectedCurrency.code, icon: 'cash-outline', onPress: () => setShowCurrencyModal(true), keywords: [t('profile.budgetModal.currency'), selectedCurrency.symbol] },
          { id: 'expiry', label: t('profileV2.allSettings.rows.expiry'), value: getExpiryEstimateRowValue(), icon: 'hourglass-outline', onPress: () => setShowExpiryEstimateModal(true), keywords: [t('profile.expiryEstimate.title')] },
          { id: 'product_rules', label: t('profileV2.allSettings.rows.product_rules'), icon: 'cube-outline', onPress: () => navigation.navigate('ProductSizes'), keywords: [t('productSizes.title')] },
          { id: 'auto_cleanup', label: t('profile.autoCleanup.title'), value: getAutoCleanupRowValue(), icon: 'trash-outline', onPress: () => setShowAutoCleanupDaysModal(true) },
          { id: 'default_servings', label: t('profile.defaultServings.title'), value: getDefaultServingsLabel(), icon: 'people-circle-outline', onPress: () => setShowDefaultServingsModal(true) },
          { id: 'amounts', label: t('profile.amountDisplay.title'), value: settings?.amountDisplayStyle === 'exact' ? t('profile.amountDisplay.exact') : t('profile.amountDisplay.simple'), icon: 'options-outline', onPress: toggleAmounts },
        ],
      },
      {
        key: 'plans_lists',
        label: t('profileV2.allSettings.groups.plans_lists'),
        rows: [
          { id: 'meal_plan', label: t('profileV2.allSettings.rows.meal_plan'), value: getMealPlanRowValue(), icon: 'calendar-outline', onPress: () => setShowMealPlanDayModal(true), keywords: [t('profile.mealPlanAutoClear.title')] },
          { id: 'shopping_list', label: t('profileV2.allSettings.rows.shopping_list'), value: getShoppingListRowValue(), icon: 'cart-outline', onPress: () => setShowShoppingListModal(true), keywords: [t('profile.shoppingList.title')] },
          { id: 'home_details', label: t('profileV2.allSettings.rows.home_details'), icon: 'phone-portrait-outline', switchValue: settings?.widgetShowDetails !== false, onSwitch: (value) => updateSettings({ widgetShowDetails: value }), keywords: [t('settings.widget_details')] },
        ],
      },
      {
        key: 'account',
        label: t('profileV2.allSettings.groups.account'),
        rows: [
          // 26 Nov 2026: the plan card left the Profile page; the plan lives here.
          { id: 'subscription', label: t('profileV2.rows.manage_subscription'), icon: 'card-outline', onPress: () => navigation.navigate('Pricing' as any, { source: 'profile' }), keywords: [t('pricing.title', { defaultValue: 'Plans' })] },
          ...(signedIn
            ? [
                { id: 'password', label: t('profileV2.allSettings.rows.password'), icon: 'key-outline' as const, onPress: () => { setPasswordError(''); setIsChangingPassword(true); }, keywords: [t('profile.changePassword')] },
              ]
            : []),
          { id: 'ai_features', label: t('aiConsent.settingsLabel'), icon: 'sparkles-outline', switchValue: aiConsentAccepted, onSwitch: handleAiFeaturesToggle },
          ...(signedIn
            ? [
                { id: 'username', label: t('profile.username'), value: username ? `@${username}` : t('profile.setUsername'), icon: 'at-outline' as const, onPress: () => { setUsernameInput(username); setUsernameError(''); setIsEditingUsername(true); } },
              ]
            : []),
        ],
      },
      {
        key: 'privacy_help',
        label: t('profileV2.allSettings.groups.privacy_help'),
        rows: [
          { id: 'privacy_data', label: t('profile.privacyData.title'), icon: 'shield-checkmark-outline', onPress: () => navigation.navigate('PrivacyData' as any) },
          { id: 'privacy_policy', label: t('profile.viewPrivacyPolicy'), icon: 'document-text-outline', onPress: handlePrivacyPolicy },
          { id: 'terms', label: t('profileV2.footer.terms'), icon: 'reader-outline', onPress: () => Linking.openURL(LEGAL_URLS.termsOfService) },
          { id: 'about', label: t('aboutScreen.title'), icon: 'information-circle-outline', onPress: () => navigation.navigate('About' as any) },
          { id: 'support', label: t('profile.support'), icon: 'help-buoy-outline', onPress: handleSupport },
          { id: 'restart_tour', label: t('tour.restartRow'), icon: 'compass-outline', onPress: () => { useTourStore.getState().restartCurrentPlan(); holoToast.info(t('tour.restartRowDone')); } },
        ],
      },
    ];
    if (signedIn) {
      groups.push({
        key: 'danger',
        label: t('profileV2.allSettings.groups.danger'),
        rows: [
          { id: 'delete_data', label: t('profile.deleteMyData'), icon: 'trash-bin-outline', onPress: handleDeleteData },
          { id: 'delete_account', label: t('profile.deleteAccount'), icon: 'person-remove-outline', onPress: handleDeleteAccount },
        ],
      });
    }
    return groups;
  })();

  return (
    <AnimatedTabScreen>
      <ScreenBackground>
        {/* Same as Home (8 Oct): the scroll view starts at the screen top and carries the status-bar
            inset itself, so the header Holo's glow has room above it instead of being cut by the scroll
            view's edge. "All settings" has no Holo and keeps the SafeAreaView top edge. */}
        <SafeAreaView style={styles.safeArea} edges={profileV2Active && showAllSettings ? undefined : ['bottom', 'left', 'right']}>
          {/* Lets the guided tour auto-scroll off-screen targets into view. */}
          <TourScrollHost pageId="profile" scrollRef={scrollViewRef} />
          {/* "All settings" (profile-v3-04-all-settings) opens in place of the page, inside the
              tab; the editors below stay mounted so every row opens the same modal as before. */}
          {profileV2Active && showAllSettings ? (
            <AllSettingsList
              groups={allSettingsGroups}
              query={settingsQuery}
              onQuery={setSettingsQuery}
              onBack={() => { setShowAllSettings(false); setSettingsQuery(''); }}
              scrollRef={scrollViewRef}
              footer={
                <View style={styles.actions}>
                  <Button
                    title={t('profile.logout')}
                    onPress={handleLogout}
                    variant="ghost"
                    size="medium"
                    style={{ ...styles.actionButton, borderWidth: 1, borderColor: colors.scheme === 'dark' ? 'rgba(255, 107, 107, 0.4)' : 'rgba(255, 107, 107, 0.5)' }}
                    textStyle={{ color: colors.critical }}
                  />
                </View>
              }
            />
          ) : (
          <KeyboardAwareScrollView
            ref={(node) => {
              (scrollViewRef as any).current = node;
              (scrollRef as any).current = node;
            }}
            style={styles.scrollView}
            contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md }]}
            showsVerticalScrollIndicator={false}
            bounces={Platform.OS === 'ios'}
            overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            nestedScrollEnabled={true}
            {...scrollProps}
          >
            <View style={[styles.header, profileV2Active && [styles.headerFloat, { top: insets.top + spacing.md, right: layout.screenPaddingLarge }], profileV2Active && profileTab === 'settings' && { display: 'none' }]}>
              <View>
                {profileV2Active ? (
                  // H1 (17 Nov): no page title; the level card names the person.
                  <Text accessibilityRole="header" style={profileV2Styles.srOnly}>
                    {t('profile.title')}
                  </Text>
                ) : (
                  <>
                <Text style={[styles.kicker, { color: colors.mintTeal }]}>
                  {t('profile.kicker') || 'You, curated'}
                </Text>
                <Text style={[styles.title, { color: colors.text }]}>
                  {t('profile.title')}
                </Text>
                  </>
                )}
              </View>
              <View style={profileV2Styles.headerRight}>
              {/* 9 Oct (Mariia): no bell. The header Holo carries the in-app
                  notifications too — same red dot, same bubbles as its suggestions. */}
              {(guideOn || notificationsAsBubbles) && (
                <HoloTrigger
                  size={40}
                  hasNew={profileUnseen || notificationUnread > 0}
                  onPress={setProfileBubbles}
                  accessibilityLabel={t('guide.trigger_a11y')}
                  testID="profile-holo"
                />
              )}
              </View>
            </View>

            {/* Holo upgrade S9: one guide card per load, behind `holo_guide` (Q18).
                Below the page title, not above it (Mariia, 8 Oct: it cut the page top).
                With guide v2 the suggestions live behind the header Holo (bubbles). */}
            {isFeatureEnabled('holo_guide') && !guideOn ? <GuideCard page="profile" /> : null}

            {/* S20 Profile v2 (C8): header, plan card, "Included in", six settings
                rows. Every legacy destination stays reachable under "All settings",
                which shows the legacy groups below. Flag off = legacy / S11 only. */}
            {profileV2Active && (
              <>
                {/* 9 Oct redesign (docs/mockups/profile/profile-tabs-*): the level
                    card, then Progress · Plan · Settings. */}
                <LevelCard
                  name={userName}
                  progress={levelV2}
                  rankName={t(`achievementsV2.ranks.${levelV2.rank.key}.name`)}
                  nextRankName={levelV2.nextRank ? t(`achievementsV2.ranks.${levelV2.nextRank.key}.name`) : null}
                  streak={streakCount}
                  hint={levelHint}
                  onPress={() => navigation.navigate('Achievements' as any)}
                  onStreakPress={() => setShowStreakSheet(true)}
                  avatarUri={avatarUrl}
                  avatarBusy={isUploadingPhoto}
                  onAvatarPress={handleSelectPhoto}
                  onAvatarError={() => setAvatarUrl(null)}
                  onNamePress={() => setIsEditingName(true)}
                  tourAnchorId="profile.levelCard"
                />
                {/* H1 (17 Nov): one calm page, no tabs. Settings opens as its own
                    page (board S-Settings) from the row at the bottom. */}
                <TourAnchor id="profile.tabs" />

                {profileTab !== 'settings' && (
                  <>
                    {/* 26 Nov 2026 (Mariia): the page shows the level, the achievements and your
                        things; the plan, Included and every setting live in Settings. */}
                    <AchievementsStrip
                      views={badgeViewsV2}
                      onSeeAll={() => navigation.navigate('Achievements' as any)}
                      onBadge={() => navigation.navigate('Achievements' as any)}
                      currency={savingsCurrency}
                      tourAnchorId="profile.awards"
                    />
                    {streakCount > 0 || streakUnlocked.length > 0 ? (
                      <StreakProfileRow count={streakCount} unlocked={streakUnlocked} onPress={() => navigation.navigate('StreakRecipes' as any)} tourAnchorId="profile.streakRow" />
                    ) : null}
                    <GroupEyebrow label={t('profileV2.groups.kitchen')} />
                    <GroupCard testID="profile-v2-kitchen">
                      {/* 26 Nov 2026 (Mariia): Family and Connected health stay on the Profile page. */}
                      <GroupRow
                        label={t('profile.family.title')}
                        value={
                          !canAccessFamily
                            ? t('subscription.upgrade')
                            : pendingInvites.length > 0
                            ? t('profile.family.pendingInvites')
                            : myGroups[0]
                            ? t('profileV2.rows.members', { count: (familyMembers[myGroups[0].id] || []).length || 1 })
                            : t('profile.family.notInGroup')
                        }
                        valueColor={canAccessFamily && pendingInvites.length > 0 ? colors.deepTurquoise : undefined}
                        icon="people-outline"
                        first
                        onPress={() => (canAccessFamily ? setShowFamilyModal(true) : navigation.navigate('Pricing' as any, { source: 'locked_feature', sourceFeature: 'family.access', requiredPlan: 'standard' }))}
                        testID="profile-v2-kitchen-family"
                        tourAnchorId="profile.familyRow"
                      />
                      <GroupRow
                        label={t('profile.connectedHealth')}
                        value={healthAccepted && healthConnected ? t('profile.rowValue.on') : offLabel}
                        icon="pulse-outline"
                        onPress={() => (healthAccepted && healthConnected ? onIncludedToggle('activity', false) : openHealthConnection(navigation as any))}
                        testID="profile-v2-kitchen-health"
                      />
                      {/* H1 (17 Nov): "Saved recipes" holds favourites and the person's own (D5). */}
                      <GroupRow
                        label={t('savedV2.row')}
                        value={String(favoriteCount + customRecipes.length)}
                        icon="bookmark-outline"
                        onPress={() => navigation.navigate('SavedRecipes' as any)}
                        testID="profile-v2-my-recipes"
                        tourAnchorId="profile.myRecipesRow"
                      />
                      <GroupRow
                        label={t('holoTopics.chips.trainings')}
                        value={savedTrainings > 0 ? String(savedTrainings) : undefined}
                        icon="barbell-outline"
                        onPress={() => navigation.navigate('Trainings' as any)}
                        testID="profile-v2-trainings"
                      />
                      {/* 18 Dec 2026 (Mariia): Your coach sits right after Trainings. */}
                      <GroupRow
                        label={t('trainer.title')}
                        icon="fitness-outline"
                        onPress={() => (navigation as any).navigate('Trainer')}
                        testID="profile-v2-coach"
                      />
                      <GroupRow
                        label={t('profileV2.rows.saved_money')}
                        value={insights.moneySavedMonth > 0 ? calculateStats.moneySaved : undefined}
                        icon="stats-chart-outline"
                        onPress={() => navigation.navigate('HolosJar' as any)}
                        testID="profile-v2-insights"
                        tourAnchorId="profile.insightsRow"
                      />
                      {finds.tips && finds.tips.length > 0 ? (
                        <GroupRow
                          label={t('profileV2.rows.finds')}
                          value={String(findsSaved)}
                          icon="bulb-outline"
                          onPress={() => navigation.navigate('HolosFind' as any)}
                          testID="profile-v2-finds"
                        />
                      ) : null}
                      <GroupRow
                        label={t('analytics.title')}
                        icon="pie-chart-outline"
                        onPress={() => navigation.navigate('Analytics' as any)}
                        testID="profile-v2-analytics"
                        tourAnchorId="profile.analyticsRow"
                      />
                      <AcademyProfileRow />
                    </GroupCard>
                    <GroupCard testID="profile-v2-settings-card">
                      <GroupRow label={t('profileV2.settings_row.title')} subtitle={t('profileV2.settings_row.subtitle')} icon="settings-outline" first tourAnchorId="profile.allSettingsRow" onPress={() => setShowAllSettings(true)} testID="profile-v2-open-settings" />
                    </GroupCard>
                  </>
                )}

                {profileTab === 'settings' && (
                  <>
                    <View style={profileV2Styles.settingsHead}>
                      <TouchableOpacity onPress={() => setProfileTab('progress')} accessibilityRole="button" accessibilityLabel={t('common.back')} style={[profileV2Styles.settingsBack, { borderColor: colors.scheme === 'light' ? 'rgba(0,0,0,0.08)' : '#262828' }]} testID="profile-v2-settings-back">
                        <Ionicons name="chevron-back" size={20} color={colors.text} />
                      </TouchableOpacity>
                      <Text style={[profileV2Styles.settingsTitle, { color: colors.text }]}>{t('profileV2.settings_row.title')}</Text>
                      <View style={profileV2Styles.settingsBackSpace} />
                    </View>
                    <GroupEyebrow label={t('profileV2.groups.you')} />
                    <GroupCard testID="profile-v2-you">
                      <GroupRow
                        label={t('profile.family.title')}
                        value={
                          !canAccessFamily
                            ? t('subscription.upgrade')
                            : pendingInvites.length > 0
                            ? t('profile.family.pendingInvites')
                            : myGroups[0]
                            ? t('profileV2.rows.members', { count: (familyMembers[myGroups[0].id] || []).length || 1 })
                            : t('profile.family.notInGroup')
                        }
                        valueColor={canAccessFamily && pendingInvites.length > 0 ? colors.deepTurquoise : undefined}
                        icon="people-outline"
                        first
                        onPress={() => {
                          if (!canAccessFamily) {
                            navigation.navigate('Pricing' as any, { source: 'locked_feature', sourceFeature: 'family.access', requiredPlan: 'standard' });
                            return;
                          }
                          setShowFamilyModal(true);
                        }}
                        testID="profile-v2-family"
                        tourAnchorId="profile.familyRow"
                      />
                      <GroupRow label={t('profileV2.rows.diet')} value={getTranslatedDietType(settings?.dietType)} icon="leaf-outline" onPress={() => handleSettingPress('dietType')} testID="profile-v2-diet" tourAnchorId="profile.dietRow" />
                      <GroupRow label={t('profile.notifications')} value={getNotificationsRowValue()} icon="notifications-outline" onPress={() => setShowNotificationsModal(true)} testID="profile-v2-notifications" tourAnchorId="profile.notificationsRow" />
                      <GroupRow
                        label={t('profile.connectedHealth')}
                        value={healthAccepted && healthConnected ? t('profile.rowValue.on') : offLabel}
                        icon="pulse-outline"
                        onPress={() => (healthAccepted && healthConnected ? onIncludedToggle('activity', false) : openHealthConnection(navigation as any))}
                        testID="profile-v2-health"
                      />
                    </GroupCard>

                    <GroupEyebrow label={t('profile.appearance')} />
                    <GroupCard testID="profile-v2-appearance">
                      <AppearancePicker value={(settings?.appearance as 'dark' | 'light' | 'system' | undefined) || 'dark'} onChange={handleAppearanceSelect} />
                      <TourAnchor id="profile.appearance" />
                    </GroupCard>

                    <GroupEyebrow label={t('profileV2.groups.app')} />
                    <GroupCard testID="profile-v2-app">
                      <GroupRow label={t('profile.language')} value={languageLabel} icon="globe-outline" first onPress={() => setShowLanguageModal(true)} testID="profile-v2-language" />
                      <GroupRow label={t('profile.privacyData.title')} icon="lock-closed-outline" onPress={() => navigation.navigate('PrivacyData' as any)} testID="profile-v2-privacy" />
                      {showManageSubscription && (
                        <GroupRow label={t('profileV2.rows.manage_subscription')} icon="card-outline" onPress={() => void startManageSubscription()} testID="profile-v2-manage-subscription" />
                      )}
                      <GroupRow label={t('tour.restartRow')} icon="compass-outline" onPress={() => { useTourStore.getState().restartCurrentPlan(); holoToast.info(t('tour.restartRowDone')); }} testID="profile-v2-restart-guide" tourAnchorId="profile.restartGuideRow" />
                      <GroupRow label={t('profileV2.rows.all_settings')} icon="settings-outline" onPress={() => setShowAllSettings(true)} testID="profile-v2-all-settings" />
                    </GroupCard>

                    {!showAllSettings && (
                      <View style={styles.actions}>
                        <Button
                          title={t('profile.logout')}
                          onPress={handleLogout}
                          variant="ghost"
                          size="medium"
                          style={{
                            ...styles.actionButton,
                            borderWidth: 1,
                            borderColor: colors.scheme === 'dark'
                              ? 'rgba(255, 107, 107, 0.4)'
                              : 'rgba(255, 107, 107, 0.5)',
                          }}
                          textStyle={{
                            color: colors.critical,
                          }}
                        />
                        <View style={profileV2Styles.footer}>
                          <TouchableOpacity onPress={() => navigation.navigate('About' as any)} accessibilityRole="link" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} testID="profile-v2-about">
                            <Text style={[profileV2Styles.footerText, { color: colors.textTertiary }]}>{t('profileV2.footer.version', { version: Constants.expoConfig?.version ?? APP_VERSION })}</Text>
                          </TouchableOpacity>
                        </View>
                        {/* 26 Nov 2026: version on its own line, Terms · Privacy under it, so long languages never run off screen. */}
                        <View style={[profileV2Styles.footer, { marginTop: spacing.sm }]}>
                          <TouchableOpacity onPress={() => Linking.openURL(LEGAL_URLS.termsOfService)} accessibilityRole="link" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} testID="profile-v2-terms">
                            <Text style={[profileV2Styles.footerText, { color: colors.textTertiary }]}>{t('profileV2.footer.terms')}</Text>
                          </TouchableOpacity>
                          <Text style={[profileV2Styles.footerText, { color: colors.textTertiary }]}> · </Text>
                          <TouchableOpacity onPress={() => navigation.navigate('PrivacyPolicyDetail' as any)} accessibilityRole="link" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} testID="profile-v2-privacy-link">
                            <Text style={[profileV2Styles.footerText, { color: colors.textTertiary }]}>{t('profileV2.footer.privacy')}</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    )}
                  </>
                )}

                <StreakProfileSheet
                  visible={showStreakSheet}
                  count={streakCount}
                  best={streakBest}
                  days={streakDays}
                  unlocked={streakUnlocked}
                  today={dayKey(new Date())}
                  onOpenRecipes={() => {
                    setShowStreakSheet(false);
                    navigation.navigate('StreakRecipes' as any);
                  }}
                  onClose={() => setShowStreakSheet(false)}
                />
              </>
            )}

            {showLegacy && (<>
            {/* Profile v2 already shows the identity and plan up top; "All
                settings" adds only the settings groups below. */}
            {!profileV2Active && (<>
            <Animated.View
              style={[
                { opacity: cardOpacity, transform: [{ translateY: cardTranslateY }] },
              ]}
            >
              {isLoading ? (
                <Card style={[styles.profileCard, shadowStyles.level2]} padding={spacing.lg}>
                  <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={colors.deepTurquoise} />
                  </View>
                </Card>
              ) : (
                <Card style={[styles.profileCard, shadowStyles.level2]} padding={spacing.lg}>
                  <View style={styles.profileHeaderContent}>
                    <TouchableOpacity
                      onPress={handleSelectPhoto}
                      disabled={isUploadingPhoto || !session || !user}
                      activeOpacity={0.7}
                      style={styles.avatarContainer}
                    >
                      <Animated.View
                        style={[
                          styles.avatarShell,
                          { 
                            backgroundColor: avatarSurface,
                            transform: [{ scale: avatarScale }],
                          },
                          isLight ? shadowStyles.level2 : shadowStyles.level1,
                        ]}
                      >
                        {avatarUrl ? (
                          <ExpoImage
                            source={{ uri: avatarUrl }}
                            style={[styles.avatarImage, { width: 120, height: 120 }]}
                            contentFit="cover"
                            cachePolicy="memory-disk"
                            recyclingKey={`avatar-${user?.id}-${avatarUrl}`}
                            onLoadStart={() => setIsAvatarLoading(true)}
                            onLoad={() => setIsAvatarLoading(false)}
                            onError={() => {
                              setIsAvatarLoading(false);
                              setAvatarUrl(null);
                            }}
                            transition={150}
                          />
                        ) : (
                          <View style={styles.avatarPlaceholder}>
                            {isAvatarLoading ? (
                              <ActivityIndicator size="small" color={colors.deepTurquoise} />
                            ) : (
                              <Ionicons name="person" size={56} color={colors.deepTurquoise} />
                            )}
                          </View>
                        )}
                        {session && (
                          <View style={styles.avatarEditBadge}>
                            {isUploadingPhoto ? (
                              <ActivityIndicator size="small" color={colors.deepTurquoise} />
                            ) : (
                              <Ionicons name="camera" size={16} color={colors.deepTurquoise} />
                            )}
                          </View>
                        )}
                      </Animated.View>
                    </TouchableOpacity>
                    {isEditingName ? (
                      <View style={styles.nameEditContainer}>
                        <TextInput
                          style={[styles.nameInput, { color: colors.text, borderColor: colors.divider }]}
                          value={fullName}
                          onChangeText={setFullName}
                          placeholder={t('profile.placeholders.enterName')}
                          placeholderTextColor={colors.textSecondary}
                          autoFocus
                          maxLength={50}
                        />
                        <View style={styles.nameEditActions}>
                          <TouchableOpacity
                            onPress={() => {
                              setIsEditingName(false);
                              setFullName(user?.user_metadata?.full_name || user?.email?.split('@')[0] || '');
                            }}
                            style={[styles.nameEditButton, { backgroundColor: accentSurface }]}
                          >
                            <Ionicons name="close" size={20} color={colors.textSecondary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={handleSaveName}
                            disabled={isSaving}
                            style={[styles.nameEditButton, { backgroundColor: accentSurface }]}
                          >
                            {isSaving ? (
                              <ActivityIndicator size="small" color={colors.deepTurquoise} />
                            ) : (
                              <Ionicons name="checkmark" size={20} color={colors.deepTurquoise} />
                            )}
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <TouchableOpacity
                        onPress={() => session && setIsEditingName(true)}
                        disabled={!session}
                        activeOpacity={session ? 0.7 : 1}
                        style={styles.nameContainer}
                      >
                        <Text style={[styles.name, { color: colors.text }]}>
                          {userName || t('common.user')}
                        </Text>
                        {session && (
                          <Ionicons name="pencil" size={16} color={colors.textSecondary} style={styles.editIcon} />
                        )}
                      </TouchableOpacity>
                    )}
                    {(user?.email || session) && (
                      <Text style={[styles.email, { color: colors.textSecondary }]}>
                        {user?.email || t('common.loggedIn')}
                      </Text>
                    )}
                  </View>
                  <View style={styles.profileStats}>
                    {isPremium && <TourAnchor id="profile.stats" />}
                    {canUseFeature(planId, 'analytics.saved_money_kg').allowed ? (
                      <>
                        <View style={styles.statItem}>
                          <Text style={[styles.statValue, { color: colors.deepTurquoise }]}>
                            {calculateStats.moneySaved}
                          </Text>
                          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                            {t('profile.stats.moneySavedLabel')}
                          </Text>
                        </View>
                        <View style={[styles.statDivider, { backgroundColor: colors.divider }]} />
                        <View style={styles.statItem}>
                          <Text style={[styles.statValue, { color: colors.deepTurquoise }]}>
                            {calculateStats.wasteSaved}
                          </Text>
                          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                            {t('profile.stats.wasteSavedLabel')}
                          </Text>
                        </View>
                      </>
                    ) : (
                      <TouchableOpacity activeOpacity={0.8} onPress={() => navigation.navigate('Pricing' as any, { source: 'locked_feature', sourceFeature: 'profile.stats', requiredPlan: 'standard' })} style={{ alignItems: 'center', justifyContent: 'center', flex: 1, paddingVertical: spacing.xs }}>
                        <HoloHologram size={36} intensity={0.7} interactive={false} animationState="idle" />
                        <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 12, marginTop: 4 }}>{t('pricing.upgradePlan', 'Покращити план!')}</Text>
                        <View style={{ flexDirection: 'row', marginTop: 6, gap: spacing.xl }}>
                          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                            {t('profile.stats.moneySavedLabel')}
                          </Text>
                          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                            {t('profile.stats.wasteSavedLabel')}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    )}
                  </View>
                </Card>
              )}
            </Animated.View>

            {session && fourGroups && (
              <>
                <PlanCard foodSaved={calculateStats.moneySaved} />
                <YourPlanCard />
              </>
            )}

            {session && !fourGroups && (() => {
              const currentPlanId = useSubscriptionStore.getState().planId;
              const planLabel = t(`subscription.planName.${currentPlanId}`);
              const showUpgrade = currentPlanId !== 'premium';
              return (
                <SectionCard title={t('subscription.currentPlan')}>
                  <View style={[
                    styles.premiumCard,
                    {
                      backgroundColor: isLight ? 'rgba(50, 192, 181, 0.06)' : 'rgba(50, 192, 181, 0.12)',
                      borderColor: isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(50, 192, 181, 0.25)',
                    },
                  ]}>
                    <View style={styles.premiumHeader}>
                      <HoloHologram size={40} intensity={0.8} interactive={false} animationState="idle" />
                      <View style={{ flex: 1, marginLeft: spacing.base }}>
                        <Text style={[styles.premiumTitle, { color: colors.text }]}>
                          {planLabel}
                        </Text>
                        <Text style={[styles.premiumDescription, { color: colors.textSecondary }]}>
                          {isPaidPlan(currentPlanId) ? t('subscription.activePlan') : t('subscription.freePlanDesc')}
                        </Text>
                      </View>
                    </View>
                    {showUpgrade && (
                      <View style={{ alignItems: 'center', marginTop: spacing.sm }}>
                        <Button
                          title={t('subscription.upgrade')}
                          onPress={() => navigation.navigate('Pricing', { source: 'profile' })}
                          variant="primary"
                          size="medium"
                          style={{ minWidth: 160 }}
                        />
                      </View>
                    )}
                    {currentPlanId === 'premium' && (
                      <View style={{ alignItems: 'center', marginTop: spacing.sm }}>
                        <Button
                          title={t('subscription.managePlan')}
                          onPress={() => navigation.navigate('Pricing', { source: 'profile' })}
                          variant="secondary"
                          size="medium"
                          style={{ minWidth: 160 }}
                        />
                      </View>
                    )}
                  </View>
                </SectionCard>
              );
            })()}
            </>)}

            {/* Insights Section - Auto-calculated metrics */}
            {!fourGroups && (<>
            {session && (
              !isPremium ? (
              <SectionCard title={t('profile.insights.title')}>
                <TouchableOpacity activeOpacity={0.8} onPress={() => navigation.navigate('Pricing' as any, { source: 'locked_feature', sourceFeature: 'analytics.full_insights', requiredPlan: 'premium' })} style={{ alignItems: 'center', paddingVertical: spacing.lg }}>
                  <HoloHologram size={60} intensity={0.7} interactive={false} animationState="idle" />
                  <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 15, marginTop: spacing.sm }}>{t('pricing.upgradePlan', 'Upgrade my Plan!')}</Text>
                </TouchableOpacity>
              </SectionCard>
              ) : (
              <SectionCard title={t('profile.insights.title')}>
                <TourAnchor id="profile.insights" />
                {/* Top row: Money Saved + Waste Avoided */}
                <View style={styles.insightsRow}>
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={() => navigation.navigate('InsightDetail', { type: 'moneySaved' })}
                    style={[
                      styles.insightTile,
                      {
                        backgroundColor: isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(255, 255, 255, 0.05)',
                        borderColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                      },
                      insightTileWidth != null && { width: insightTileWidth },
                    ]}
                  >
                    <View style={styles.insightTileTop}>
                      <View style={[styles.insightIconCircle, { backgroundColor: isLight ? 'rgba(50, 192, 181, 0.10)' : 'rgba(50, 192, 181, 0.18)' }]}>
                        <Ionicons name="wallet-outline" size={15} color={colors.deepTurquoise} />
                      </View>
                      {insights.moneySavedConfidence < 80 && insights.hasData && (
                        <View style={[styles.estimateBadge, { backgroundColor: isLight ? 'rgba(255, 152, 0, 0.08)' : 'rgba(255, 152, 0, 0.14)' }]}>
                          <Text style={styles.estimateBadgeText}>{t('profile.insights.estimated')}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.insightValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                      {calculateStats.moneySaved}
                    </Text>
                    <Text style={[styles.insightLabel, { color: colors.textSecondary }]}>
                      {t('profile.insights.moneySaved')}
                    </Text>
                    {insights.moneySavedAvg3m > 0 && (
                      <FitText style={[styles.insightMeta, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>
                        {t('profile.insights.avgPerMonth', { 
                          value: t('common.approx', { amount: formatPrice(convertPrice(insights.moneySavedAvg3m, selectedCurrency.code), selectedCurrency.code) })
                        })}
                      </FitText>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={() => navigation.navigate('InsightDetail', { type: 'wasteAvoided' })}
                    style={[
                      styles.insightTile,
                      {
                        backgroundColor: isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(255, 255, 255, 0.05)',
                        borderColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                      },
                      insightTileWidth != null && { width: insightTileWidth },
                    ]}
                  >
                    <View style={styles.insightTileTop}>
                      <View style={[styles.insightIconCircle, { backgroundColor: isLight ? 'rgba(76, 175, 80, 0.08)' : 'rgba(76, 175, 80, 0.16)' }]}>
                        <Ionicons name="leaf-outline" size={15} color="#4CAF50" />
                      </View>
                      {insights.wasteConfidence < 80 && insights.hasData && (
                        <View style={[styles.estimateBadge, { backgroundColor: isLight ? 'rgba(255, 152, 0, 0.08)' : 'rgba(255, 152, 0, 0.14)' }]}>
                          <Text style={styles.estimateBadgeText}>{t('profile.insights.estimated')}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.insightValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                      {insights.rescuedKgMonth > 0 
                        ? `${Math.round(insights.rescuedKgMonth * 10) / 10} ${t('common.kg')}`
                        : `0 ${t('common.kg')}`}
                    </Text>
                    <Text style={[styles.insightLabel, { color: colors.textSecondary }]}>
                      {t('profile.insights.wasteAvoided')}
                    </Text>
                    {Math.round(insights.co2SavedKgMonth * 10) / 10 > 0 && (
                      <FitText style={[styles.insightMeta, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                        {t('profile.insights.co2Saved', { value: Math.round(insights.co2SavedKgMonth * 10) / 10 })}
                      </FitText>
                    )}
                  </TouchableOpacity>
                </View>

                {/* Bottom row: Calories + Top Items */}
                <View style={styles.insightsRow}>
                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={() => navigation.navigate('InsightDetail', { type: 'calories' })}
                    style={[
                      styles.insightTile,
                      {
                        backgroundColor: isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(255, 255, 255, 0.05)',
                        borderColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                      },
                      insightTileWidth != null && { width: insightTileWidth },
                    ]}
                  >
                    <View style={styles.insightTileTop}>
                      <View style={[styles.insightIconCircle, { backgroundColor: isLight ? 'rgba(255, 152, 0, 0.08)' : 'rgba(255, 152, 0, 0.16)' }]}>
                        <Ionicons name="flame-outline" size={15} color="#FF9800" />
                      </View>
                      <Text style={[styles.insightTileLabel, { color: colors.textSecondary }]}>
                        {t('profile.insights.calories')}
                      </Text>
                    </View>
                    <View style={styles.streakRow}>
                      <View style={styles.streakItem}>
                        <Text style={[styles.streakNumber, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                          {Math.round(insights.kcalToday).toLocaleString()}
                        </Text>
                        <FitText style={[styles.streakLabel, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                          {t('profile.insights.kcalToday')}
                        </FitText>
                      </View>
                      <View style={[styles.streakDivider, { backgroundColor: colors.divider }]} />
                      <View style={styles.streakItem}>
                        <Text style={[styles.streakNumber, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                          {Math.round(insights.kcalMonthlyAvg).toLocaleString()}
                        </Text>
                        <FitText style={[styles.streakLabel, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                          {t('profile.insights.kcalAvgDay')}
                        </FitText>
                      </View>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.78}
                    onPress={() => navigation.navigate('InsightDetail', { type: 'topItems' })}
                    style={[
                      styles.insightTile,
                      {
                        backgroundColor: isLight ? 'rgba(255, 255, 255, 0.92)' : 'rgba(255, 255, 255, 0.05)',
                        borderColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                      },
                      insightTileWidth != null && { width: insightTileWidth },
                    ]}
                  >
                    <View style={styles.insightTileTop}>
                      <View style={[styles.insightIconCircle, { backgroundColor: isLight ? 'rgba(103, 58, 183, 0.08)' : 'rgba(103, 58, 183, 0.16)' }]}>
                        <Ionicons name="star-outline" size={15} color="#673AB7" />
                      </View>
                      <FitText style={[styles.insightTileLabel, { color: colors.textSecondary, fontSize: 12 }]} numberOfLines={2}>
                        {t('profile.insights.topItemsShort')}
                      </FitText>
                    </View>
                    {insights.topProducts.length > 0 || insights.topRecipes.length > 0 ? (
                      <View style={styles.topItemsList}>
                        {insights.topProducts.slice(0, 3).map((p, i) => (
                          <Text key={`prod-${i}`} style={[styles.topItemText, { color: colors.text }]} numberOfLines={1}>
                            {getTranslatedName(p.product_name)}
                          </Text>
                        ))}
                        {insights.topRecipes.slice(0, 2).map((r, i) => (
                          <Text key={`rec-${i}`} style={[styles.topItemText, { color: colors.textSecondary, opacity: 0.6 }]} numberOfLines={1}>
                            {recipeTitle(getTranslatedRecipeName(r.recipe_id, r.recipe_name))}
                          </Text>
                        ))}
                      </View>
                    ) : (
                      <View style={styles.topItemsEmpty}>
                        <Ionicons name="leaf-outline" size={18} color={colors.textSecondary} style={{ opacity: 0.25, marginBottom: 4 }} />
                        <Text style={[styles.topItemsEmptyText, { color: colors.textSecondary }]}>
                          {t('profile.insights.noDataYet')}
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </View>

                {!insights.hasData && (
                  <View style={[
                    styles.insightsEmptyHint,
                    {
                      backgroundColor: isLight ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.03)',
                      borderColor: isLight ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.06)',
                    },
                  ]}>
                    <Ionicons name="sparkles-outline" size={14} color={colors.deepTurquoise} style={{ opacity: 0.5 }} />
                    <Text style={[styles.insightsEmptyText, { color: colors.textSecondary }]}>
                      {t('profile.insights.emptyHint')}
                    </Text>
                  </View>
                )}
              </SectionCard>
              )
            )}

            {/* Achievements Section - Compact Widget */}
            {session && (() => {

              const isAchievementUnlocked = (ap: AchievementProgress) => {
                if (ap.kind === 'discovery' || ap.kind === 'secret') return !!ap.unlocked;
                return ap.tiers?.some(ti => ti.unlocked) ?? false;
              };

              const sorted = [...achievementProgress].sort((a, b) => {
                const aHidden = a.kind === 'secret' && a.hidden;
                const bHidden = b.kind === 'secret' && b.hidden;
                if (aHidden !== bHidden) return aHidden ? 1 : -1;
                const aU = isAchievementUnlocked(a);
                const bU = isAchievementUnlocked(b);
                if (aU !== bU) return aU ? -1 : 1;
                return b.currentValue - a.currentValue;
              });
              const top4 = sorted.slice(0, 4);

              return (
                <SectionCard title={t('achievements.title', 'Achievements')} onPress={() => navigation.navigate('Achievements' as any)}>
                  <TourAnchor id="profile.awards" />
                  {/* Chef Rank + XP */}
                  {xpSummary && xpSummary.level > 0 && (
                    <View style={achievementStyles.xpContainer}>
                      <View style={achievementStyles.xpHeader}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <View style={{ width: 32, height: 32 }}>
                            <HoloHologram size={32} intensity={0.8} animationState="idle" interactive={false} />
                          </View>
                          <Text style={[achievementStyles.xpLevelText, { color: isLight ? '#1A2634' : '#FFFFFF' }]}>
                            {t(`achievements.ranks.${xpSummary.level}`, xpSummary.rankName)}
                          </Text>
                        </View>
                        <Text style={[achievementStyles.xpValueText, { color: isLight ? '#F59E0B' : '#FFD700' }]}>
                          {xpSummary.totalXp} XP
                        </Text>
                      </View>
                      <View style={[achievementStyles.xpBarBg, { backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)' }]}>
                        <View style={[achievementStyles.xpBarFill, {
                          width: `${xpSummary.nextLevelXp > 0 ? Math.min(xpSummary.currentLevelXp / xpSummary.nextLevelXp, 1) * 100 : 100}%`,
                        }]} />
                      </View>
                      <Text style={[achievementStyles.xpSubtext, { color: colors.textSecondary }]}>
                        {xpSummary.nextLevelXp > 0
                          ? t('achievements.xpToNext', '{{current}} / {{needed}} XP to next level', { current: xpSummary.currentLevelXp, needed: xpSummary.nextLevelXp })
                          : t('achievements.maxLevel', 'Max level reached!')}
                      </Text>
                    </View>
                  )}

                  {achievementProgress.length === 0 ? (
                    <Text style={[achievementStyles.emptyText, { color: colors.textSecondary }]}>
                      {t('achievements.empty', 'Start cooking to unlock achievements!')}
                    </Text>
                  ) : (
                    <View style={achievementStyles.list}>
                      {top4.map((ap) => (
                        <AchievementCard key={ap.type} achievement={ap} compact />
                      ))}
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => navigation.navigate('Achievements' as any)}
                        style={achievementStyles.showMoreBtn}
                      >
                        <Text style={[achievementStyles.showMoreText, { color: isLight ? '#32C0B5' : '#5DD9D0' }]}>
                          {t('achievements.viewAll', 'View All Achievements')} ({sorted.length})
                        </Text>
                        <Ionicons name="chevron-forward" size={16} color={isLight ? '#32C0B5' : '#5DD9D0'} />
                      </TouchableOpacity>
                    </View>
                  )}
                </SectionCard>
              );
            })()}

            {/* My Recipes Section */}
            {session && !isPremium && (
              <SectionCard title={t('profile.myRecipes')}>
                <TouchableOpacity activeOpacity={0.8} onPress={() => navigation.navigate('Pricing' as any, { source: 'locked_feature', sourceFeature: 'recipes.my_recipes', requiredPlan: 'premium' })} style={{ alignItems: 'center', paddingVertical: spacing.lg }}>
                  <HoloHologram size={60} intensity={0.7} interactive={false} animationState="idle" />
                  <Text style={{ color: colors.deepTurquoise, fontWeight: '700', fontSize: 15, marginTop: spacing.sm }}>{t('pricing.upgradePlan', 'Upgrade my Plan!')}</Text>
                </TouchableOpacity>
              </SectionCard>
            )}
            {session && isPremium && (
              <SectionCard title={t('profile.myRecipes')} onPress={() => navigation.navigate('MyRecipes')}>
                {customRecipes.length === 0 ? (
                  <View style={profileStyles.myRecipesEmpty}>
                    <Ionicons name="book-outline" size={36} color={colors.textSecondary} />
                    <Text style={[profileStyles.myRecipesEmptyTitle, { color: colors.textSecondary }]}>
                      {t('profile.myRecipesEmpty')}
                    </Text>
                    <Text style={[profileStyles.myRecipesEmptyHint, { color: colors.textSecondary }]}>
                      {t('profile.myRecipesEmptyHint')}
                    </Text>
                  </View>
                ) : (
                  <RNScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={profileStyles.myRecipesScroll}>
                    {customRecipes.slice(0, 10).map((recipe) => {
                      return (
                        <TouchableOpacity
                          key={recipe.id}
                          style={[profileStyles.myRecipeCard, { backgroundColor: isLight ? '#FFFFFF' : 'rgba(255,255,255,0.08)' }]}
                          activeOpacity={0.7}
                          onPress={() => {
                            navigation.navigate('RecipeDetail', {
                              recipeId: recipe.id,
                              isCustomRecipe: true,
                              customRecipeData: recipe,
                            });
                          }}
                          onLongPress={() => {
                            holoAlert(
                              t('recipeDetail.deleteCustomRecipe'),
                              t('recipeDetail.confirmDeleteCustomRecipe'),
                              [
                                { text: t('common.cancel'), style: 'cancel' },
                                {
                                  text: t('common.delete'),
                                  style: 'destructive',
                                  onPress: () => deleteCustomRecipe(recipe.id),
                                },
                              ]
                            );
                          }}
                        >
                          <Image
                            source={recipe.image_url ? { uri: recipe.image_url } : getHoloChefImage(recipe.id)}
                            style={profileStyles.myRecipeImage}
                            resizeMode="cover"
                          />
                          <View style={profileStyles.myRecipeInfo}>
                            <FitText style={[profileStyles.myRecipeTitle, { color: colors.text }]} numberOfLines={2}>
                              {recipeTitle(recipe.title)}
                            </FitText>
                            <Text style={[profileStyles.myRecipeMeta, { color: colors.textSecondary }]}>
                              {recipe.ingredients?.length || 0} {t('recipeDetailScreen.ingredients').toLowerCase()}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </RNScrollView>
                )}
              </SectionCard>
            )}

            </>)}

            <SectionCard title={t('profile.settings')}>
              {fourGroups && session && (
                <>
                  <TouchableOpacity
                    onPress={() => isPremium ? navigation.navigate('InsightDetail', { type: 'moneySaved' }) : navigation.navigate('Pricing' as any, { source: 'locked_feature', sourceFeature: 'analytics.full_insights', requiredPlan: 'premium' })}
                    activeOpacity={0.7}
                  >
                    <SettingRow label={t('profile.insights.title')} value={isPremium ? undefined : t('subscription.planName.premium')} icon="stats-chart-outline" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => navigation.navigate('Analytics' as any)} activeOpacity={0.7} testID="profile-analytics">
                    <SettingRow label={t('analytics.title')} icon="pie-chart-outline" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => navigation.navigate('Achievements' as any)} activeOpacity={0.7}>
                    <SettingRow label={t('achievements.title', 'Achievements')} icon="trophy-outline" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => isPremium ? navigation.navigate('MyRecipes') : navigation.navigate('Pricing' as any, { source: 'locked_feature', sourceFeature: 'recipes.my_recipes', requiredPlan: 'premium' })}
                    activeOpacity={0.7}
                  >
                    <SettingRow label={t('profile.myRecipes')} value={isPremium ? undefined : t('subscription.planName.premium')} icon="book-outline" />
                  </TouchableOpacity>
                </>
              )}
              {!profileV2Active && (
                <TouchableOpacity 
                  onPress={() => handleSettingPress('dietType')}
                  activeOpacity={0.7}
                >
                  <SettingRow
                    label={t('profile.dietType')}
                    value={getTranslatedDietType(settings?.dietType)}
                    icon="leaf"
                  />
                </TouchableOpacity>
              )}
              <TouchableOpacity 
                onPress={() => handleSettingPress('allergies')}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.allergies')}
                  value={
                    settings?.allergies && settings.allergies.length > 0
                      ? settings.allergies.length === 1
                        ? getTranslatedAllergy(settings.allergies[0])
                        : `${settings.allergies.length} ${t('profile.selected')}`
                      : t('profile.dietTypes.none')
                  }
                  icon="alert-circle"
                />
              </TouchableOpacity>
              {!profileV2Active && (
                <TouchableOpacity 
                  onPress={() => setShowLanguageModal(true)}
                  activeOpacity={0.7}
                >
                  <SettingRow
                    label={t('profile.language')}
                    value={languageLabel}
                    icon="language"
                  />
                </TouchableOpacity>
              )}
              <TouchableOpacity 
                onPress={() => setShowCountryModal(true)}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.country')}
                  value={getCurrentCountryInfo() 
                    ? `${t(`profile.countries.${getCurrentCountryInfo()?.code}`) !== `profile.countries.${getCurrentCountryInfo()?.code}` ? t(`profile.countries.${getCurrentCountryInfo()?.code}`) : getCurrentCountryInfo()?.name}`
                    : t('profile.selectCountry')}
                  icon="globe"
                />
              </TouchableOpacity>
              <TouchableOpacity 
                onPress={() => setShowCurrencyModal(true)}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.budgetModal.currency')}
                  value={`${selectedCurrency.symbol} ${selectedCurrency.code}`}
                  icon="cash"
                />
              </TouchableOpacity>
              <TouchableOpacity 
                onPress={() => {
                  const newStyle = settings?.amountDisplayStyle === 'exact' ? 'simple' : 'exact';
                  saveSettings({ amountDisplayStyle: newStyle });
                }}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.amountDisplay.title')}
                  value={settings?.amountDisplayStyle === 'exact' 
                    ? t('profile.amountDisplay.exact')
                    : t('profile.amountDisplay.simple')}
                  icon="speedometer"
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => navigation.navigate('ProductSizes')}
                activeOpacity={0.7}
              >
                <TourAnchor id="profile.productSizesRow" />
                <SettingRow
                  label={t('productSizes.title')}
                  icon="cube-outline"
                  info={<InfoTooltipIcon text={t('productSizes.info')} />}
                />
              </TouchableOpacity>
              {/* Restart the guided tour — resets seen flags for the current plan only */}
              <TouchableOpacity
                onPress={() => {
                  useTourStore.getState().restartCurrentPlan();
                  holoToast.info(t('tour.restartRowDone'));
                }}
                activeOpacity={0.7}
              >
                <TourAnchor id="profile.restartGuideRow" />
                <SettingRow
                  label={t('tour.restartRow')}
                  icon="compass"
                  info={<InfoTooltipIcon text={t('tour.restartRowInfo')} />}
                />
              </TouchableOpacity>
            </SectionCard>

            {/* 25 Nov 2026: Holidays — the winter mood and its snow, only in the season (1 Dec – 14 Jan). */}
            {winterSeason() ? (
              <SectionCard title={t('winter.profile_title')}>
                <SettingRow
                  label={t('winter.mood_label')}
                  value={t('winter.mood_hint')}
                  icon="sparkles-outline"
                  info={
                  <Switch
                    value={winterMood}
                    onValueChange={setWinterMood}
                    thumbColor={winterMood ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                    trackColor={{
                      false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                      true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
                    }}
                    ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                    testID="winter-mood-switch"
                  />
                  }
                />
                {winterMood ? (
                  <SettingRow
                    label={t('winter.snow_label')}
                    value={t('winter.snow_hint')}
                    icon="snow-outline"
                    info={
                    <Switch
                    value={winterSnow}
                    onValueChange={setWinterSnow}
                    thumbColor={winterSnow ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                    trackColor={{
                      false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                      true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
                    }}
                    ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                    testID="winter-snow-switch"
                  />
                    }
                  />
                ) : null}
              </SectionCard>
            ) : null}
            <SectionCard title={t('profile.preferences')}>
              {!profileV2Active && (
                <TouchableOpacity
                  onPress={() => setShowNotificationsModal(true)}
                  activeOpacity={0.7}
                >
                  <SettingRow
                    label={t('profile.notifications')}
                    value={getNotificationsRowValue()}
                    icon="notifications-outline"
                  />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={() => setShowExpiryEstimateModal(true)}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.expiryEstimate.title')}
                  value={getExpiryEstimateRowValue()}
                  icon="hourglass-outline"
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowAutoCleanupDaysModal(true)}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.autoCleanup.title')}
                  value={getAutoCleanupRowValue()}
                  icon="timer-outline"
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowMealPlanDayModal(true)}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.mealPlanAutoClear.title')}
                  value={getMealPlanRowValue()}
                  icon="calendar-outline"
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowShoppingListModal(true)}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.shoppingList.title')}
                  value={getShoppingListRowValue()}
                  icon="cart-outline"
                />
              </TouchableOpacity>
              {/* Holo upgrade S12 (B5.15): phone Home Screen widgets show item names
                  only while this is on; off means counts only. Device-local. */}
              <SettingRow
                label={t('settings.widget_details')}
                icon="phone-portrait-outline"
                info={
                  <Switch
                    value={settings?.widgetShowDetails !== false}
                    onValueChange={(value) => updateSettings({ widgetShowDetails: value })}
                    thumbColor={settings?.widgetShowDetails !== false ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                    trackColor={{
                      false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                      true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
                    }}
                    ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                  />
                }
              />
              <TouchableOpacity
                onPress={() => setShowDefaultServingsModal(true)}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.defaultServings.title')}
                  value={getDefaultServingsLabel()}
                  icon="restaurant-outline"
                />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowAppearanceModal(true)}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.appearance')}
                  value={getAppearanceRowValue()}
                  icon="contrast-outline"
                />
              </TouchableOpacity>
              {SHOW_TRAINER_IN_SETTINGS && (
                <TouchableOpacity
                  onPress={() => (navigation as any).navigate('Trainer')}
                  activeOpacity={0.7}
                >
                  <SettingRow
                    label={t('trainer.title')}
                    icon="person-outline"
                  />
                </TouchableOpacity>
              )}
              {/* Holo upgrade S11 (B5.10 Settings → Connected health). Opens the
                  consent → rationale → OS prompt flow, or Profile stays put when
                  already connected (revoke lives in Privacy & data). */}
              {session && (
                <TouchableOpacity
                  onPress={() => (healthAccepted && healthConnected ? navigation.navigate('PrivacyData' as any) : openHealthConnection(navigation as any))}
                  activeOpacity={0.7}
                  testID="profile-connected-health"
                >
                  <SettingRow
                    label={t('profile.connectedHealth')}
                    value={healthAccepted && healthConnected ? t('health.connected') : t('health.disconnected')}
                    valueColor={healthAccepted && healthConnected ? colors.deepTurquoise : undefined}
                    icon="pulse-outline"
                  />
                </TouchableOpacity>
              )}
            </SectionCard>

            <SectionCard title={t('profile.account')}>
              {session && (
                <TouchableOpacity
                  onPress={() => {
                    setUsernameInput(username);
                    setUsernameError('');
                    setIsEditingUsername(true);
                  }}
                  activeOpacity={0.7}
                >
                  <SettingRow
                    label={t('profile.username')}
                    value={username ? `@${username}` : t('profile.setUsername')}
                    icon="at"
                  />
                </TouchableOpacity>
              )}
              {session && (
                <TouchableOpacity
                  onPress={() => {
                    setPasswordError('');
                    setIsChangingPassword(true);
                  }}
                  activeOpacity={0.7}
                >
                  <SettingRow
                    label={t('profile.changePassword')}
                    icon="key-outline"
                  />
                </TouchableOpacity>
              )}
              {/* Holo upgrade S11: consents, export and delete in one place (B5.10). */}
              {!profileV2Active && (
                <TouchableOpacity onPress={() => navigation.navigate('PrivacyData' as any)} activeOpacity={0.7} testID="profile-privacy-data">
                  <SettingRow label={t('profile.privacyData.title')} icon="shield-checkmark-outline" />
                </TouchableOpacity>
              )}
              {/* Sits with the privacy rows rather than the preferences above:
                  this is not a preference about how a feature behaves, it is
                  permission for it to run at all. */}
              <SettingRow
                label={t('aiConsent.settingsLabel')}
                icon="sparkles-outline"
                info={
                  <Switch
                    value={aiConsentAccepted}
                    onValueChange={handleAiFeaturesToggle}
                    thumbColor={aiConsentAccepted ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                    trackColor={{
                      false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                      true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
                    }}
                    ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                  />
                }
              />
              <TouchableOpacity 
                onPress={handlePrivacyPolicy}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.viewPrivacyPolicy')}
                  icon="document-text"
                />
              </TouchableOpacity>
              {/* Holo upgrade S11: Terms, Privacy, Version, attribution (B5.10 group 4). */}
              {!profileV2Active && (
                <TouchableOpacity onPress={() => navigation.navigate('About' as any)} activeOpacity={0.7} testID="profile-about">
                  <SettingRow label={t('aboutScreen.title')} icon="information-circle-outline" />
                </TouchableOpacity>
              )}
              {/* Guideline 1.5 wants a way to reach us from inside the binary,
                  not only from the App Store listing. Sits next to the privacy
                  policy because both are "reach the company", and above the
                  danger zone so a mis-tap never lands on a delete row. */}
              <TouchableOpacity
                onPress={handleSupport}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.support')}
                  icon="mail"
                />
              </TouchableOpacity>
              {!profileV2Active && session && (
                  <TouchableOpacity
                    onPress={() => {
                      if (!canAccessFamily) {
                        navigation.navigate('Pricing' as any, { source: 'locked_feature', sourceFeature: 'family.access', requiredPlan: 'standard' });
                        return;
                      }
                      setShowFamilyModal(true);
                    }}
                    activeOpacity={0.7}
                  >
                    <TourAnchor id="profile.family" />
                    {/* A waiting invite outranks the group name here — it is the
                        only family state that needs the user to act. */}
                    <SettingRow
                      label={t('profile.family.title')}
                      value={
                        !canAccessFamily
                          ? t('subscription.upgrade')
                          : pendingInvites.length > 0
                          ? t('profile.family.pendingInvites')
                          : getFamilyRowValue()
                      }
                      valueColor={canAccessFamily && pendingInvites.length > 0 ? colors.deepTurquoise : undefined}
                      icon="people"
                    />
                  </TouchableOpacity>
              )}
              <TouchableOpacity 
                onPress={handleDeleteData}
                activeOpacity={0.7}
              >
                <SettingRow
                  label={t('profile.deleteMyData')}
                  icon="trash"
                  value={t('profile.privacySection.dangerZone')}
                  valueColor="#FF6B6B"
                />
              </TouchableOpacity>
              {/* Required by Apple (Guideline 5.1.1(v)) and Google Play Data Deletion policy. */}
              {session && (
                <TouchableOpacity
                  onPress={handleDeleteAccount}
                  activeOpacity={0.7}
                >
                  <SettingRow
                    label={t('profile.deleteAccount', 'Delete Account')}
                    icon="person-remove"
                    value={t('profile.privacySection.dangerZone')}
                    valueColor="#FF3B30"
                  />
                </TouchableOpacity>
              )}
            </SectionCard>

            <View style={styles.actions}>
              <Button
                title={t('profile.logout')}
                onPress={handleLogout}
                variant="ghost"
                size="medium"
                style={{
                  ...styles.actionButton,
                  borderWidth: 1,
                  borderColor: colors.scheme === 'dark'
                    ? 'rgba(255, 107, 107, 0.4)'
                    : 'rgba(255, 107, 107, 0.5)',
                }}
                textStyle={{
                  color: colors.critical,
                }}
              />
            </View>
            </>)}
          </KeyboardAwareScrollView>
          )}

          {!profileV2Active && <ScrollArrows {...arrowProps} />}

          {guideOn ? (
            <SuggestionBubbles visible={profileBubbles != null} anchor={profileBubbles} cards={profileCards} notifications={profileNotifications} onClose={() => setProfileBubbles(null)} testID="profile-bubbles" />
          ) : null}

          {/* Auto-Cleanup Days Selection Modal */}
          <Modal
            visible={showAutoCleanupDaysModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowAutoCleanupDaysModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowAutoCleanupDaysModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.autoCleanup.title')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowAutoCleanupDaysModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <View style={ms.rowWithSwitch}>
                  <View style={{ flex: 1, marginRight: spacing.base }}>
                    <Text style={[ms.rowLabel, { color: colors.text }]}>
                      {t('profile.autoCleanup.label')}
                    </Text>
                    <Text style={[ms.rowSubLabel, { color: colors.textSecondary }]}>
                      {t('profile.autoCleanup.description')}
                    </Text>
                  </View>
                  <Switch
                    value={autoCleanupEnabled}
                    onValueChange={handleAutoCleanupToggle}
                    thumbColor={autoCleanupEnabled ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                    trackColor={{ 
                      false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)', 
                      true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)' 
                    }}
                    ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                  />
                </View>

                {autoCleanupEnabled && (
                <Text style={[ms.sheetGroupLabel, { color: colors.textSecondary }]}>
                  {t('profile.autoCleanup.deleteAfter')}
                </Text>
                )}
                {autoCleanupEnabled && (
                <View style={[ms.dietTypeList, listFrame]}>
                  {autoCleanupOptions.map((option) => {
                    const isSelected = autoCleanupDays === option.days;
                    
                    return (
                      <ModalTouchable
                        key={option.days}
                        style={[
                          ms.dietTypeOption,
                          {
                            ...optionFrame(isSelected),
                          },
                        ]}
                        onPress={() => handleAutoCleanupDaysSelect(option.days)}
                      >
                        <Text
                          style={[
                            ms.dietTypeOptionText,
                            {
                              color: isSelected ? colors.deepTurquoise : colors.text,
                              fontWeight: isSelected ? '600' : '400',
                            },
                          ]}
                        >
                          {option.label}
                        </Text>
                        <OptionCheck selected={isSelected} v2={profileV2Active} size={20} />
                      </ModalTouchable>
                    );
                  })}
                </View>
                )}
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Meal Plan Auto-Clear Day Selection Modal */}
          <Modal
            visible={showMealPlanDayModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowMealPlanDayModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowMealPlanDayModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.mealPlanAutoClear.title')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowMealPlanDayModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <View style={ms.rowWithSwitch}>
                  <View style={{ flex: 1, marginRight: spacing.base }}>
                    <Text style={[ms.rowLabel, { color: colors.text }]}>
                      {t('profile.mealPlanAutoClear.label')}
                    </Text>
                    <Text style={[ms.rowSubLabel, { color: colors.textSecondary }]}>
                      {t('profile.mealPlanAutoClear.description')}
                    </Text>
                  </View>
                  <Switch
                    value={autoClearMealPlan}
                    onValueChange={handleAutoClearMealPlanToggle}
                    thumbColor={autoClearMealPlan ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                    trackColor={{ 
                      false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)', 
                      true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)' 
                    }}
                    ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                  />
                </View>

                {autoClearMealPlan && (
                <Text style={[ms.sheetGroupLabel, { color: colors.textSecondary }]}>
                  {t('profile.mealPlanAutoClear.clearOn')}
                </Text>
                )}
                {autoClearMealPlan && (
                <View style={[ms.dietTypeList, listFrame]}>
                  {mealPlanDayOptions.map((option) => {
                    const isSelected = autoClearMealPlanDay === option.day;

                    return (
                      <ModalTouchable
                        key={option.day}
                        style={[
                          ms.dietTypeOption,
                          {
                            ...optionFrame(isSelected),
                          },
                        ]}
                        onPress={() => handleAutoClearMealPlanDaySelect(option.day)}
                      >
                        <Text
                          style={[
                            ms.dietTypeOptionText,
                            {
                              color: isSelected ? colors.deepTurquoise : colors.text,
                              fontWeight: isSelected ? '600' : '400',
                            },
                          ]}
                        >
                          {getMealPlanDayLabel(option.day)}
                        </Text>
                        <OptionCheck selected={isSelected} v2={profileV2Active} size={20} />
                      </ModalTouchable>
                    );
                  })}
                </View>
                )}
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Default Servings Selection Modal */}
          <Modal
            visible={showDefaultServingsModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowDefaultServingsModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowDefaultServingsModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.defaultServings.title')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowDefaultServingsModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <Text style={[ms.sheetDescription, { color: colors.textSecondary }]}>
                  {t('profile.defaultServings.description')}
                </Text>

                <View style={[ms.dietTypeList, listFrame]}>
                  {defaultServingsOptions.map((option, index) => {
                    const isSelected = defaultServings === option.value;
                    
                    return (
                      <ModalTouchable
                        key={option.value ?? 'default'}
                        style={[
                          ms.dietTypeOption,
                          {
                            ...optionFrame(isSelected),
                          },
                        ]}
                        onPress={() => handleDefaultServingsSelect(option.value)}
                      >
                        <Text
                          style={[
                            ms.dietTypeOptionText,
                            {
                              color: isSelected ? colors.deepTurquoise : colors.text,
                              fontWeight: isSelected ? '600' : '400',
                            },
                          ]}
                        >
                          {option.label}
                        </Text>
                        <OptionCheck selected={isSelected} v2={profileV2Active} size={20} />
                      </ModalTouchable>
                    );
                  })}
                </View>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Notifications Modal */}
          <Modal
            visible={showNotificationsModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowNotificationsModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowNotificationsModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                // Anywhere in the sheet that is not the wheel itself puts the
                // wheel away: on iOS it is mounted inline and has no dismiss of
                // its own, so without this there is no way back out of it.
                onPress={() => setOpenTimePicker(null)}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.notifications')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowNotificationsModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <RNScrollView style={{ maxHeight: windowHeight * 0.7 }} showsVerticalScrollIndicator={false}>
                <View style={ms.notificationRow}>
                  <View style={ms.notificationRowHead}>
                    <FitText
                      style={[ms.rowLabel, ms.notificationRowTitle, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {t('profile.notifications')}
                    </FitText>
                  {isSaving ? (
                    <ActivityIndicator size="small" color={colors.deepTurquoise} />
                  ) : (
                    <Switch
                      value={notificationsEnabled}
                      onValueChange={handleNotificationsToggle}
                      disabled={isSaving}
                      // Fixed rather than derived from the value: iOS ignores
                      // thumbColor until the switch is touched, so a colour that
                      // changes with the value leaves a row the user has flipped
                      // looking unlike the rows they have not.
                      thumbColor={isLight ? '#f4f3f4' : '#666'}
                      trackColor={{ 
                        false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)', 
                        true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)' 
                      }}
                      ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                    />
                  )}
                  </View>
                  <View style={ms.notificationRowBody}>
                    <Text
                      style={[ms.rowSubLabel, ms.notificationRowSubtitle, { color: colors.textSecondary }]}
                    >
                      {t('profile.daysBeforeExpiry')} · {t('common.daysCount', { count: daysBeforeExpiry })}
                    </Text>
                  </View>
                </View>

                {showPermissionHint && (
                  <Text style={[ms.rowSubLabel, { color: colors.textSecondary }]}>
                    {t('profile.notificationTypes.permissionDenied')}
                  </Text>
                )}

                {/* Holo's rhythm decides how many of the switched-on types below
                    speak up; the Always rows are the limits no rhythm moves. */}
                <View
                  style={{ opacity: notificationsEnabled ? 1 : 0.4 }}
                  pointerEvents={notificationsEnabled ? 'auto' : 'none'}
                >
                  <Text style={[ms.rowLabel, { color: colors.text }]}>{t('profile.rhythm.title')}</Text>
                  <Text style={[ms.sheetDescription, { color: colors.textSecondary }]}>
                    {t('profile.rhythm.subtitle')}
                  </Text>
                  <View style={[ms.dietTypeList, listFrame]}>
                    {HOLO_RHYTHMS.map((rhythm) => {
                      const isSelected = rhythm === rhythmOf(notificationPrefs);
                      return (
                        <ModalTouchable
                          key={rhythm}
                          style={[ms.dietTypeOption, { ...optionFrame(isSelected) }]}
                          onPress={() => handleRhythmSelect(rhythm)}
                          disabled={!notificationsEnabled}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: isSelected }}
                          testID={`profile-rhythm-${rhythm}`}
                        >
                          <View style={ms.rhythmOptionText}>
                            <Text
                              style={[
                                ms.dietTypeOptionText,
                                {
                                  color: isSelected ? colors.deepTurquoise : colors.text,
                                  fontWeight: isSelected ? '600' : '400',
                                },
                              ]}
                            >
                              {t(`profile.rhythm.options.${rhythm}.title`)}
                            </Text>
                            <Text style={[ms.rowSubLabel, { color: colors.textSecondary }]}>
                              {t(`profile.rhythm.options.${rhythm}.body`)}
                            </Text>
                          </View>
                          <OptionCheck selected={isSelected} v2={profileV2Active} size={20} />
                        </ModalTouchable>
                      );
                    })}
                  </View>

                  <Text style={[ms.sheetGroupLabel, { color: colors.textTertiary, marginTop: spacing.xl }]}>
                    {t('profile.rhythm.always')}
                  </Text>
                  <GroupCard>
                    <GroupRow first label={t('profile.rhythm.onePerDay')} value={t('profile.rowValue.on')} />
                    <GroupRow
                      label={t('profile.rhythm.quietHours')}
                      value={t('profile.rhythm.quietHoursValue', {
                        from: formatLocalTime(QUIET_FROM),
                        until: formatLocalTime(QUIET_UNTIL),
                      })}
                    />
                    <GroupRow
                      label={t('profile.rhythm.checkinTime')}
                      value={notificationPrefs.checkinTime}
                      onPress={() => setOpenTimePicker((open) => (open === 'checkin' ? null : 'checkin'))}
                      testID="profile-rhythm-checkin-time"
                    />
                  </GroupCard>
                  {openTimePicker === 'checkin' && (
                    <DateTimePicker
                      value={notificationTimeToDate(timedRows.checkin.current)}
                      mode="time"
                      display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                      onChange={(event, date) => handleNotificationTimeChange('checkin', event, date)}
                      {...(Platform.OS === 'ios' ? { textColor: colors.text } : {})}
                    />
                  )}
                </View>

                <Text style={[ms.sheetGroupLabel, { color: colors.textTertiary }]}>
                  {t('profile.rhythm.types')}
                </Text>

                {/* One row per notification type. The master switch above decides
                    whether any of them are sent, so they dim out when it is off. */}
                {([
                  {
                    key: 'brief' as const,
                    label: t('profile.notificationTypes.eveningBrief'),
                    subtitle: t('profile.notifications.subtitle.brief'),
                  },
                  {
                    key: 'morning' as const,
                    label: t('profile.notificationTypes.goodMorning'),
                    subtitle: t('profile.notifications.subtitle.morning'),
                  },
                  {
                    key: 'shopping' as const,
                    label: t('profile.notificationTypes.shoppingReminder'),
                    subtitle: t('profile.notifications.subtitle.shopping'),
                  },
                  {
                    key: 'checkin' as const,
                    label: t('profile.notificationTypes.eveningCheckin'),
                    subtitle: t('profile.notifications.subtitle.checkin', { time: notificationPrefs.checkinTime }),
                  },
                  {
                    key: 'family' as const,
                    label: t('profile.notificationTypes.familyActivity'),
                    subtitle: t('profile.notifications.subtitle.family'),
                  },
                ]).map((row) => (
                  <View
                    key={row.key}
                    style={[ms.notificationRow, { opacity: notificationsEnabled ? 1 : 0.4 }]}
                  >
                    <View style={ms.notificationRowHead}>
                      <Text
                        style={[ms.rowLabel, ms.notificationRowTitle, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {row.label}
                      </Text>
                      <Switch
                        value={notificationPrefs[row.key]}
                        onValueChange={(value) => handleNotificationPrefToggle(row.key, value)}
                        disabled={!notificationsEnabled}
                        thumbColor={isLight ? '#f4f3f4' : '#666'}
                        trackColor={{ 
                          false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)', 
                          true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)' 
                        }}
                        ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                      />
                    </View>
                    <View style={ms.notificationRowBody}>
                      <Text
                        style={[ms.rowSubLabel, ms.notificationRowSubtitle, { color: colors.textSecondary }]}
                      >
                        {row.subtitle}
                      </Text>
                      {/* Family activity is the one row with no time to pick:
                          it answers what someone else did, whenever they do it.
                          A row's time only means something once it is on. The
                          check-in's time is set under Always above. */}
                      {row.key !== 'family' && row.key !== 'checkin' && notificationPrefs[row.key] && (
                        <ModalTouchable
                          onPress={() =>
                            setOpenTimePicker((open) => (open === row.key ? null : row.key))
                          }
                          disabled={!notificationsEnabled}
                        >
                          <Text style={[ms.rowValue, { color: colors.deepTurquoise }]}>
                            {timedRows[row.key].current}
                          </Text>
                        </ModalTouchable>
                      )}
                    </View>
                  </View>
                ))}

                {openTimePicker && openTimePicker !== 'checkin' && (
                  <DateTimePicker
                    value={notificationTimeToDate(timedRows[openTimePicker].current)}
                    mode="time"
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                    onChange={(event, date) =>
                      handleNotificationTimeChange(openTimePicker, event, date)
                    }
                    {...(Platform.OS === 'ios' ? { textColor: colors.text } : {})}
                  />
                )}
                </RNScrollView>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Expiry Estimates Modal */}
          <Modal
            visible={showExpiryEstimateModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowExpiryEstimateModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowExpiryEstimateModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.expiryEstimate.title')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowExpiryEstimateModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <View style={ms.rowWithSwitch}>
                  <View style={{ flex: 1, marginRight: spacing.base }}>
                    <Text style={[ms.rowLabel, { color: colors.text }]}>
                      {t('profile.expiryEstimate.toggleLabel')}
                    </Text>
                    <Text style={[ms.rowSubLabel, { color: colors.textSecondary }]}>
                      {t('profile.expiryEstimate.toggleDescription')}
                    </Text>
                  </View>
                  <Switch
                    value={expiryEstimatesEnabled}
                    onValueChange={handleExpiryEstimatesToggle}
                    thumbColor={expiryEstimatesEnabled ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                    trackColor={{ 
                      false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)', 
                      true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)' 
                    }}
                    ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                  />
                </View>
                {expiryEstimatesEnabled && (
                <View style={[ms.rowWithSwitch, { marginTop: spacing.base }]}>
                  <View style={{ flex: 1, marginRight: spacing.base }}>
                    <Text style={[ms.rowLabel, { color: colors.text }]}>
                      {t('profile.expiryEstimate.label')}
                    </Text>
                    <Text style={[ms.rowSubLabel, { color: colors.textSecondary }]}>
                      {t('profile.expiryEstimate.description')}
                    </Text>
                  </View>
                  <View style={ms.expiryStepper}>
                    <TouchableOpacity
                      onPress={() => handleExpiryAdjustmentChange(-1)}
                      disabled={expiryEstimateAdjustment <= EXPIRY_ADJUSTMENT_MIN}
                      activeOpacity={0.7}
                      style={[
                        ms.expiryStepperButton,
                        {
                          backgroundColor: segmentSurface,
                          borderColor: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                          opacity: expiryEstimateAdjustment <= EXPIRY_ADJUSTMENT_MIN ? 0.4 : 1,
                        },
                      ]}
                    >
                      <Ionicons name="remove" size={20} color={colors.text} />
                    </TouchableOpacity>
                    <Text style={[ms.expiryStepperValue, { color: colors.text }]}>
                      {getExpiryAdjustmentLabel()}
                    </Text>
                    <TouchableOpacity
                      onPress={() => handleExpiryAdjustmentChange(1)}
                      disabled={expiryEstimateAdjustment >= EXPIRY_ADJUSTMENT_MAX}
                      activeOpacity={0.7}
                      style={[
                        ms.expiryStepperButton,
                        {
                          backgroundColor: segmentSurface,
                          borderColor: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                          opacity: expiryEstimateAdjustment >= EXPIRY_ADJUSTMENT_MAX ? 0.4 : 1,
                        },
                      ]}
                    >
                      <Ionicons name="add" size={20} color={colors.text} />
                    </TouchableOpacity>
                  </View>
                </View>
                )}
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Shopping List Preferences Modal */}
          <Modal
            visible={showShoppingListModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowShoppingListModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowShoppingListModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.shoppingList.title')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowShoppingListModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <View style={ms.rowWithSwitch}>
                  <View style={{ flex: 1, marginRight: spacing.base }}>
                    <Text style={[ms.rowLabel, { color: colors.text }]}>
                      {t('profile.shoppingList.showEstimatedPrices')}
                    </Text>
                    <Text style={[ms.rowSubLabel, { color: colors.textSecondary }]}>
                      {t('profile.shoppingList.showEstimatedPricesDescription')}
                    </Text>
                  </View>
                  <Switch
                    value={showEstimatedPrices}
                    onValueChange={handleEstimatedPricesToggle}
                    thumbColor={showEstimatedPrices ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                    trackColor={{ 
                      false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)', 
                      true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)' 
                    }}
                    ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                  />
                </View>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Appearance Modal */}
          <Modal
            visible={showAppearanceModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowAppearanceModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowAppearanceModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.appearance')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowAppearanceModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <View
                  style={[
                    ms.segmentedControl,
                    { 
                      backgroundColor: segmentSurface,
                      borderColor: isLight ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.08)',
                      borderWidth: Platform.OS === 'android' ? 0 : 1,
                      ...(Platform.OS === 'android' ? {} : (isLight ? shadowStyles.level1 : shadowStyles.level2)),
                    },
                  ]}
                >
                  {(['dark', 'light', 'system'] as const).map((mode) => (
                    <AppearanceSegment
                      key={mode}
                      mode={mode}
                      active={settings?.appearance === mode}
                      label={t(`profile.${mode}`)}
                      isLight={isLight}
                      activeColor={colors.deepTurquoise}
                      textColor={colors.text}
                      buttonStyle={ms.segmentButton}
                      labelStyle={ms.segmentLabel}
                      onSelect={handleAppearanceSelect}
                    />
                  ))}
                </View>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Diet Type Selection Modal */}
          <Modal
            visible={showDietTypeModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowDietTypeModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowDietTypeModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {profileV2Active ? t('profileV2.rows.diet') : t('profile.dietType')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowDietTypeModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                
                {/* v2 (STEP 2b, 9 Oct): diet first, then "Anything to avoid" with the same
                    allergy chips and save as the Allergies sheet, so the body scrolls. */}
                <DietSheetBody {...(profileV2Active ? { style: { maxHeight: windowHeight * 0.6 }, showsVerticalScrollIndicator: false } : {})}>
                <View style={[ms.dietTypeList, listFrame]}>
                  {dietTypeKeys.map((dietTypeKey) => {
                    const translatedLabel = t(`profile.dietTypes.${dietTypeKey}`);
                    // Check if selected by comparing keys (handles old English values too)
                    const currentKey = getDietTypeKey(settings?.dietType);
                    const isSelected = (currentKey === dietTypeKey) || 
                      (dietTypeKey === 'none' && !settings?.dietType);
                    
                    return (
                      <ModalTouchable
                        key={dietTypeKey}
                        style={[
                          ms.dietTypeOption,
                          {
                            ...optionFrame(isSelected),
                          },
                        ]}
                        onPress={() => handleDietTypeSelect(dietTypeKey)}
                        disabled={isSaving}
                      >
                        <Text
                          style={[
                            ms.dietTypeOptionText,
                            {
                              color: isSelected ? colors.deepTurquoise : colors.text,
                              fontWeight: isSelected ? '600' : '400',
                            },
                          ]}
                        >
                          {translatedLabel}
                        </Text>
                        <OptionCheck selected={isSelected} v2={profileV2Active} size={20} />
                      </ModalTouchable>
                    );
                  })}
                </View>
                {profileV2Active && (
                  <>
                    <Text style={[ms.sheetGroupLabel, { color: colors.textTertiary, marginTop: spacing.xl }]} testID="diet-sheet-avoid">
                      {t('profileV2.allSettings.avoid')}
                    </Text>
                    <View style={[ms.dietTypeList, listFrame]}>{renderAllergyOptions()}</View>
                    <Text style={[ms.allergyDisclaimer, { color: colors.textSecondary, marginTop: spacing.md }]}>
                      {t('profile.allergiesModal.disclaimer')}
                    </Text>
                    <View style={ms.modalFooter}>
                      <Button title={t('common.save')} onPress={handleAllergiesSave} variant="primary" size="medium" disabled={isSaving} style={ms.saveButton} />
                    </View>
                  </>
                )}
                </DietSheetBody>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Allergies Selection Modal */}
          <Modal
            visible={showAllergiesModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowAllergiesModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowAllergiesModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.allergies')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowAllergiesModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                
                <Text style={[ms.modalSubtitle, { color: colors.textSecondary }]}>
                  {t('profile.allergiesModal.selectAllThatApply')}
                </Text>
                
                <RNScrollView 
                  style={[ms.allergiesList, listFrame]}
                  showsVerticalScrollIndicator={false}
                >
                  {renderAllergyOptions()}
                </RNScrollView>

                <Text style={[ms.allergyDisclaimer, { color: colors.textSecondary }]}>
                  {t('profile.allergiesModal.disclaimer')}
                </Text>

                <View style={ms.modalFooter}>
                  <Button
                    title={t('common.save')}
                    onPress={handleAllergiesSave}
                    variant="primary"
                    size="medium"
                    disabled={isSaving}
                    style={ms.saveButton}
                  />
                </View>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Holo Tone Selection Modal */}
          <Modal
            visible={showHoloToneModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowHoloToneModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowHoloToneModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.tone')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowHoloToneModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                
                <View style={[ms.dietTypeList, listFrame]}>
                  {holoTones.map((tone) => {
                    const isSelected = (settings?.holoTone || 'caring') === tone.value;
                    
                    return (
                      <ModalTouchable
                        key={tone.value}
                        style={[
                          ms.dietTypeOption,
                          {
                            ...optionFrame(isSelected),
                          },
                        ]}
                        onPress={() => handleHoloToneSelect(tone.value)}
                        disabled={isSaving}
                      >
                        <Text
                          style={[
                            ms.dietTypeOptionText,
                            {
                              color: isSelected ? colors.deepTurquoise : colors.text,
                              fontWeight: isSelected ? '600' : '400',
                            },
                          ]}
                        >
                          {tone.label}
                        </Text>
                        <OptionCheck selected={isSelected} v2={profileV2Active} size={20} />
                      </ModalTouchable>
                    );
                  })}
                </View>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Holo Voice Selection Modal */}
          <Modal
            visible={showHoloVoiceModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowHoloVoiceModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowHoloVoiceModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.voice')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowHoloVoiceModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                
                <Text style={[ms.modalSubtitle, { color: colors.textSecondary }]}>
                  {t('profile.voiceModal.subtitle')}
                </Text>
                
                <RNScrollView 
                  style={[ms.voiceOptionList, listFrame]}
                  showsVerticalScrollIndicator={false}
                >
                  {/* Auto option */}
                  <ModalTouchable
                    style={[
                      ms.voiceOption,
                      {
                        backgroundColor: !settings?.holoVoice ? accentSurface : 'transparent',
                        borderColor: !settings?.holoVoice ? colors.deepTurquoise : colors.divider,
                        marginBottom: spacing.md,
                      },
                    ]}
                    onPress={() => handleHoloVoiceSelect('auto')}
                    disabled={isSaving}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          ms.voiceOptionText,
                          {
                            color: !settings?.holoVoice ? colors.deepTurquoise : colors.text,
                            fontWeight: !settings?.holoVoice ? '600' : '400',
                          },
                        ]}
                      >
                        {t('profile.voiceModal.auto')}
                      </Text>
                      <Text
                        style={[
                          ms.voiceOptionDescription,
                          {
                            color: colors.textSecondary,
                          },
                        ]}
                      >
                        {t('profile.voiceModal.autoDescription', {
                          voice: getVoiceForTone(settings?.holoTone || 'caring'),
                        })}
                      </Text>
                    </View>
                    {!settings?.holoVoice && (
                      <Ionicons
                        name="checkmark"
                        size={18}
                        color={colors.deepTurquoise}
                      />
                    )}
                  </ModalTouchable>
                  
                  {/* Voice options */}
                  {TTS_VOICES.map((voice) => {
                    const isSelected = settings?.holoVoice === voice.value;
                    
                    return (
                      <ModalTouchable
                        key={voice.value}
                        style={[
                          ms.voiceOption,
                          {
                            ...optionFrame(isSelected),
                            marginBottom: spacing.md,
                          },
                        ]}
                        onPress={() => handleHoloVoiceSelect(voice.value)}
                        disabled={isSaving}
                      >
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              ms.voiceOptionText,
                              {
                                color: isSelected ? colors.deepTurquoise : colors.text,
                                fontWeight: isSelected ? '600' : '400',
                              },
                            ]}
                          >
                            {voice.label}
                          </Text>
                          <Text
                            style={[
                              ms.voiceOptionDescription,
                              {
                                color: colors.textSecondary,
                              },
                            ]}
                          >
                            {voice.description}
                          </Text>
                        </View>
                        <OptionCheck selected={isSelected} v2={profileV2Active} size={18} />
                      </ModalTouchable>
                    );
                  })}
                </RNScrollView>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Language Selection Modal */}
          <Modal
            visible={showLanguageModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowLanguageModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowLanguageModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.language')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowLanguageModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                
                <RNScrollView 
                  style={[ms.languageScrollList, listFrame]} 
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={ms.languageScrollContent}
                >
                  {withEnglishVariants(SUPPORTED_LANGUAGES).map((lang) => {
                    const isSelected = languagePick === lang;
                    
                    return (
                      <ModalTouchable
                        key={lang}
                        style={[
                          ms.languageOption,
                          {
                            ...optionFrame(isSelected),
                          },
                        ]}
                        onPress={() => {
                          // setLanguage is the single writer: it updates the
                          // store, i18n and user_settings.language. This used
                          // to also call updateSettings and PUT the settings
                          // endpoint, so one tap raced three writers.
                          setLanguage(lang);
                          setShowLanguageModal(false);
                        }}
                      >
                        <View>
                          <Text
                            style={[
                              ms.languageOptionText,
                              {
                                color: isSelected ? colors.deepTurquoise : colors.text,
                                fontWeight: isSelected ? '600' : '400',
                              },
                            ]}
                          >
                            {pickName(lang, LANGUAGE_NAMES) || lang.toUpperCase()}
                          </Text>
                          <Text
                            style={[
                              ms.languageOptionCode,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {lang.toUpperCase()}
                          </Text>
                        </View>
                        <OptionCheck selected={isSelected} v2={profileV2Active} size={18} />
                      </ModalTouchable>
                    );
                  })}
                </RNScrollView>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Country Selection Modal */}
          <Modal
            visible={showCountryModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowCountryModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowCountryModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.country')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowCountryModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                
                <Text style={[ms.modalSubtitle, { color: colors.textSecondary }]}>
                  {t('profile.countryModal.subtitle')}
                </Text>
                
                <RNScrollView 
                  style={[ms.languageScrollList, listFrame]} 
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={ms.languageScrollContent}
                >
                  {COUNTRY_LIST.map((country) => {
                    const isSelected = settings?.country === country.code;
                    const translatedName = t(`profile.countries.${country.code}`) !== `profile.countries.${country.code}` 
                      ? t(`profile.countries.${country.code}`) 
                      : country.name;
                    
                    return (
                      <ModalTouchable
                        key={country.code}
                        style={[
                          ms.languageOption,
                          {
                            ...optionFrame(isSelected),
                          },
                        ]}
                        onPress={() => handleCountrySelect(country)}
                        disabled={isSaving}
                      >
                        <View style={ms.countryOptionContent}>
                          <Text style={ms.countryFlag}>{country.flag}</Text>
                          <View style={ms.countryTextContainer}>
                            <Text
                              style={[
                                ms.languageOptionText,
                                {
                                  color: isSelected ? colors.deepTurquoise : colors.text,
                                  fontWeight: isSelected ? '600' : '400',
                                },
                              ]}
                            >
                              {translatedName}
                            </Text>
                            <Text
                              style={[
                                ms.countryUnitsText,
                                { color: colors.textSecondary },
                              ]}
                            >
                              {country.units === 'imperial' 
                                ? t('profile.measurementSystem.imperial')
                                : t('profile.measurementSystem.metric')}
                            </Text>
                          </View>
                        </View>
                        <OptionCheck selected={isSelected} v2={profileV2Active} size={18} />
                      </ModalTouchable>
                    );
                  })}
                </RNScrollView>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Currency Selection Modal */}
          <Modal
            visible={showCurrencyModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowCurrencyModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowCurrencyModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.budgetModal.currency')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowCurrencyModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                
                <RNScrollView 
                  style={[ms.languageScrollList, listFrame]} 
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={ms.languageScrollContent}
                >
                  {CURRENCY_LIST.map((curr) => {
                    const isSelected = selectedCurrency.code === curr.code;
                    return (
                      <ModalTouchable
                        key={curr.code}
                        style={[
                          ms.languageOption,
                          {
                            ...optionFrame(isSelected),
                          },
                        ]}
                        onPress={() => {
                          handleCurrencySelect(curr);
                          setShowCurrencyModal(false);
                        }}
                      >
                        <View style={ms.countryOptionContent}>
                          <Text style={[ms.countryFlag, { color: isSelected ? colors.deepTurquoise : colors.text }]}>{curr.symbol}</Text>
                          <View style={ms.countryTextContainer}>
                            <Text
                              style={[
                                ms.languageOptionText,
                                {
                                  color: isSelected ? colors.deepTurquoise : colors.text,
                                  fontWeight: isSelected ? '600' : '400',
                                },
                              ]}
                            >
                              {t(`profile.budgetModal.currencies.${curr.code}`) !== `profile.budgetModal.currencies.${curr.code}` ? t(`profile.budgetModal.currencies.${curr.code}`) : curr.name}
                            </Text>
                            <Text
                              style={[
                                ms.countryUnitsText,
                                { color: colors.textSecondary },
                              ]}
                            >
                              {curr.code}
                            </Text>
                          </View>
                        </View>
                        <OptionCheck selected={isSelected} v2={profileV2Active} size={18} />
                      </ModalTouchable>
                    );
                  })}
                </RNScrollView>
              </ModalTouchable>
            </ModalTouchable>
          </Modal>

          {/* Username Editing Modal */}
          <Modal
            visible={isEditingUsername}
            transparent={true}
            animationType="fade"
            onRequestClose={() => {
              setIsEditingUsername(false);
              setUsernameError('');
            }}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => {
                setIsEditingUsername(false);
                setUsernameError('');
              }}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.username')}
                  </Text>
                  <ModalTouchable
                    onPress={() => {
                      setIsEditingUsername(false);
                      setUsernameError('');
                    }}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                
                <Text style={[ms.modalSubtitle, { color: colors.textSecondary }]}>
                  {t('profile.usernameHint') || 'Choose a unique username (3-30 characters, letters, numbers, underscores, and hyphens only)'}
                </Text>
                
                <View style={ms.budgetInputContainer}>
                  <View style={[
                    ms.budgetInputWrapper,
                    {
                      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 255, 255, 0.1)',
                      borderColor: usernameError
                        ? colors.critical
                        : usernameStatus === 'available'
                          ? colors.fresh
                          : colors.divider,
                    },
                  ]}>
                    <View style={ms.currencySymbolWrapper}>
                      <Text style={[ms.currencySymbol, { color: colors.textSecondary }]}>
                        @
                      </Text>
                    </View>
                    <TextInput
                      style={[ms.budgetInput, { color: colors.text }]}
                      placeholder={t('profile.placeholders.username')}
                      placeholderTextColor={colors.textSecondary}
                      value={usernameInput}
                      onChangeText={(text) => {
                        // Only allow lowercase alphanumeric, underscore, and hyphen
                        const cleaned = text.toLowerCase().replace(/[^a-z0-9_-]/g, '');
                        setUsernameInput(cleaned);
                        setUsernameError('');
                      }}
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={30}
                      returnKeyType="done"
                      onSubmitEditing={handleSaveUsername}
                      textAlign="left"
                    />
                    <View style={ms.currencySymbolWrapper} />
                  </View>
                  {usernameError ? (
                    <Text style={[ms.budgetHint, { color: colors.critical, marginTop: spacing.xs }]}>
                      {usernameError}
                    </Text>
                  ) : usernameStatus === 'checking' ? (
                    <Text style={[ms.budgetHint, { color: colors.textSecondary, marginTop: spacing.xs }]}>
                      {t('profile.usernameChecking')}
                    </Text>
                  ) : usernameStatus === 'available' ? (
                    <Text style={[ms.budgetHint, { color: colors.fresh, marginTop: spacing.xs }]}>
                      {t('profile.usernameAvailable')}
                    </Text>
                  ) : (
                    <Text style={[ms.budgetHint, { color: colors.textSecondary }]}>
                      {t('profile.usernameRules') || 'Leave empty to remove username'}
                    </Text>
                  )}
                </View>

                <View style={ms.modalFooter}>
                  <Button
                    title={t('common.save')}
                    onPress={handleSaveUsername}
                    variant="primary"
                    size="medium"
                    disabled={isSaving}
                    style={ms.saveButton}
                  />
                </View>
              </ModalTouchable>
            </ModalTouchable>
            </KeyboardAvoidingView>
          </Modal>

          {/* Name editing sheet (Profile v2, 9 Oct): the level card's name opens it.
              Same frame as the username sheet; the legacy card keeps its inline input.
              Cancelling puts the name back the way the legacy "×" does. */}
          <Modal
            visible={profileV2Active && isEditingName}
            transparent={true}
            animationType="fade"
            onRequestClose={cancelNameEdit}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={cancelNameEdit}
              testID="profile-name-sheet-backdrop"
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
                testID="profile-name-sheet"
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.editName')}
                  </Text>
                  <ModalTouchable onPress={cancelNameEdit} style={ms.modalCloseButton}>
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <View style={ms.budgetInputContainer}>
                  <View style={[
                    ms.budgetInputWrapper,
                    {
                      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 255, 255, 0.1)',
                      borderColor: colors.divider,
                    },
                  ]}>
                    <View style={ms.currencySymbolWrapper}>
                      <Ionicons name="person-outline" size={18} color={colors.textSecondary} />
                    </View>
                    <TextInput
                      style={[ms.budgetInput, { color: colors.text }]}
                      placeholder={t('profile.placeholders.enterName')}
                      placeholderTextColor={colors.textSecondary}
                      value={fullName}
                      onChangeText={setFullName}
                      autoFocus
                      autoCorrect={false}
                      maxLength={50}
                      returnKeyType="done"
                      onSubmitEditing={handleSaveName}
                      textAlign="left"
                      testID="profile-name-input"
                    />
                    <View style={ms.currencySymbolWrapper} />
                  </View>
                </View>

                <View style={ms.modalFooter}>
                  <Button
                    title={t('common.save')}
                    onPress={handleSaveName}
                    variant="primary"
                    size="medium"
                    disabled={isSaving}
                    style={ms.saveButton}
                  />
                </View>
              </ModalTouchable>
            </ModalTouchable>
            </KeyboardAvoidingView>
          </Modal>

          {/* Change Password Modal — opened from the Account card's password row. */}
          <Modal
            visible={isChangingPassword}
            transparent={true}
            animationType="fade"
            onRequestClose={closePasswordModal}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={closePasswordModal}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  {
                    backgroundColor: colors.surface,
                    ...shadowStyles.level2,
                    ...sheetFrame,
                  },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.changePassword')}
                  </Text>
                  <ModalTouchable
                    onPress={closePasswordModal}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <Text style={[ms.modalSubtitle, { color: colors.textSecondary }]}>
                  {t('auth.setNewPasswordSubtitle')}
                </Text>

                <View style={ms.budgetInputContainer}>
                  <View style={[
                    ms.budgetInputWrapper,
                    {
                      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 255, 255, 0.1)',
                      borderColor: passwordError ? colors.critical : colors.divider,
                    },
                  ]}>
                    <TextInput
                      style={[ms.budgetInput, ms.passwordFieldInput, { color: colors.text }]}
                      placeholder={t('auth.newPassword')}
                      placeholderTextColor={colors.textSecondary}
                      value={newPassword}
                      onChangeText={(text) => {
                        setNewPassword(text);
                        setPasswordError('');
                      }}
                      secureTextEntry={!showPasswordText}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete={Platform.OS === 'android' ? 'password-new' : 'off'}
                      textContentType="newPassword"
                      editable={!isSavingPassword}
                      returnKeyType="next"
                      blurOnSubmit={false}
                      textAlign="left"
                    />
                    <ModalTouchable
                      style={ms.currencySymbolWrapper}
                      onPress={() => setShowPasswordText(!showPasswordText)}
                    >
                      <Ionicons
                        name={showPasswordText ? 'eye-off-outline' : 'eye-outline'}
                        size={20}
                        color={colors.textSecondary}
                      />
                    </ModalTouchable>
                  </View>

                  <View style={[
                    ms.budgetInputWrapper,
                    {
                      marginTop: spacing.md,
                      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.75)' : 'rgba(255, 255, 255, 0.1)',
                      borderColor: passwordError ? colors.critical : colors.divider,
                    },
                  ]}>
                    <TextInput
                      style={[ms.budgetInput, ms.passwordFieldInput, { color: colors.text }]}
                      placeholder={t('auth.confirmPassword')}
                      placeholderTextColor={colors.textSecondary}
                      value={confirmNewPassword}
                      onChangeText={(text) => {
                        setConfirmNewPassword(text);
                        setPasswordError('');
                      }}
                      secureTextEntry={!showPasswordText}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete={Platform.OS === 'android' ? 'password-new' : 'off'}
                      textContentType="newPassword"
                      editable={!isSavingPassword}
                      returnKeyType="done"
                      onSubmitEditing={handleSavePassword}
                      textAlign="left"
                    />
                    <ModalTouchable
                      style={ms.currencySymbolWrapper}
                      onPress={() => setShowPasswordText(!showPasswordText)}
                    >
                      <Ionicons
                        name={showPasswordText ? 'eye-off-outline' : 'eye-outline'}
                        size={20}
                        color={colors.textSecondary}
                      />
                    </ModalTouchable>
                  </View>

                  {passwordError ? (
                    <Text style={[ms.budgetHint, { color: colors.critical, marginTop: spacing.xs }]}>
                      {passwordError}
                    </Text>
                  ) : null}
                </View>

                <View style={ms.modalFooter}>
                  <Button
                    title={isSavingPassword ? t('auth.savingPassword') : t('common.save')}
                    onPress={handleSavePassword}
                    variant="primary"
                    size="medium"
                    disabled={isSavingPassword}
                    style={ms.saveButton}
                  />
                </View>
              </ModalTouchable>
            </ModalTouchable>
            </KeyboardAvoidingView>
          </Modal>

          {/* Family Modal — opened from the Account card's Family row. The
              create / join / group-detail / invite modals are mounted INSIDE
              it on purpose: on iOS a Modal presented from the root while this
              one is open is silently dropped, the same limitation that forces
              the nested HoloPrompt host below. */}
          <Modal
            visible={showFamilyModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowFamilyModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowFamilyModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  { backgroundColor: colors.surface, ...shadowStyles.level2, ...sheetFrame, maxHeight: '80%' },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.family.title')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowFamilyModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                <RNScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                  {/* Pending Invites */}
                  {pendingInvites.length > 0 && (
                    <View style={{ marginBottom: spacing.base }}>
                      <Text style={[ms.rowSubLabel, { color: colors.deepTurquoise, marginBottom: spacing.xs, fontWeight: '600' }]}>
                        {t('profile.family.pendingInvites')}
                      </Text>
                      {pendingInvites.map((invite: any) => (
                        <View
                          key={invite.id}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            backgroundColor: isLight ? 'rgba(50, 192, 181, 0.06)' : 'rgba(50, 192, 181, 0.1)',
                            borderRadius: 14,
                            paddingHorizontal: spacing.sm,
                            paddingVertical: 10,
                            marginBottom: spacing.xs,
                          }}
                        >
                          <View style={{
                            width: 36,
                            height: 36,
                            borderRadius: 18,
                            backgroundColor: accentSurface,
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginRight: spacing.sm,
                          }}>
                            <Ionicons name="mail" size={17} color={colors.deepTurquoise} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[ms.rowLabel, { color: colors.text }]} numberOfLines={1}>
                              {invite.family_groups?.name || t('common.familyGroup')}
                            </Text>
                            <FitText style={[ms.rowSubLabel, { color: colors.textSecondary, fontSize: 12 }]} numberOfLines={1}>
                              {t('profile.family.invitedBy', { name: invite.inviter?.full_name || invite.inviter?.email || '' })}
                            </FitText>
                          </View>
                          <TouchableOpacity
                            onPress={() => {
                              if (isInAnyGroup) {
                                notifyAlreadyInGroup();
                                return;
                              }
                              acceptInvite(invite.id);
                            }}
                            style={{ padding: 6, marginRight: 2 }}
                          >
                            <Ionicons name="checkmark-circle" size={26} color={colors.deepTurquoise} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => declineInvite(invite.id)}
                            style={{ padding: 6 }}
                          >
                            <Ionicons name="close-circle" size={26} color={colors.critical || '#FF6B6B'} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* My Groups */}
                  {myGroups.length > 0 ? (
                    myGroups.map((group) => (
                      <TouchableOpacity
                        key={group.id}
                        onPress={() => handleOpenGroup(group)}
                        activeOpacity={0.7}
                      >
                        <View style={ms.settingRow}>
                          <View style={[ms.settingIcon, { backgroundColor: accentSurface }]}>
                            <Ionicons name="people" size={18} color={colors.deepTurquoise} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[ms.rowLabel, { color: colors.text }]} numberOfLines={1}>
                              {group.name}
                            </Text>
                            <Text style={[ms.rowSubLabel, { color: colors.textSecondary }]}>
                              {group.created_by === user?.id
                                ? t('profile.family.owner')
                                : t('profile.family.member')}
                            </Text>
                          </View>
                          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                        </View>
                      </TouchableOpacity>
                    ))
                  ) : (
                    <View style={{ alignItems: 'center', paddingVertical: spacing.lg }}>
                      <Ionicons name="people-outline" size={36} color={colors.textSecondary} style={{ opacity: 0.3, marginBottom: spacing.sm }} />
                      <Text style={[ms.rowSubLabel, { color: colors.textSecondary, textAlign: 'center' }]}>
                        {t('profile.family.noGroups')}
                      </Text>
                    </View>
                  )}
                </RNScrollView>

                {/* Action Buttons — stacked vertically for all device sizes */}
                <View style={{ gap: 10, marginTop: spacing.base }}>
                  <TouchableOpacity
                    onPress={() => {
                      if (!canCreateFamilyGroup) {
                        setShowFamilyModal(false);
                        navigation.navigate('Pricing' as any, { source: 'locked_feature', sourceFeature: 'family.access', requiredPlan: 'standard' });
                        return;
                      }
                      if (isInAnyGroup) {
                        notifyAlreadyInGroup();
                        return;
                      }
                      setNewGroupName('');
                      setFamilyActionError('');
                      setShowCreateGroupModal(true);
                    }}
                    activeOpacity={0.7}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingVertical: 12,
                      borderRadius: 14,
                      backgroundColor: colors.deepTurquoise,
                      opacity: isInAnyGroup ? 0.45 : 1,
                    }}
                  >
                    <Ionicons name={canCreateFamilyGroup ? 'add-circle-outline' : 'lock-closed'} size={18} color="#FFFFFF" />
                    <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 14, marginLeft: 8 }}>
                      {t('profile.family.createGroup')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      if (isInAnyGroup) {
                        notifyAlreadyInGroup();
                        return;
                      }
                      setJoinCode('');
                      setFamilyActionError('');
                      setShowJoinGroupModal(true);
                    }}
                    activeOpacity={0.7}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingVertical: 12,
                      borderRadius: 14,
                      backgroundColor: isLight ? 'rgba(50, 192, 181, 0.1)' : 'rgba(50, 192, 181, 0.15)',
                      borderWidth: 1,
                      borderColor: isLight ? 'rgba(50, 192, 181, 0.25)' : 'rgba(50, 192, 181, 0.3)',
                      opacity: isInAnyGroup ? 0.45 : 1,
                    }}
                  >
                    <Ionicons name="enter-outline" size={18} color={colors.deepTurquoise} />
                    <Text style={{ color: colors.deepTurquoise, fontWeight: '600', fontSize: 14, marginLeft: 8 }}>
                      {t('profile.family.joinGroup')}
                    </Text>
                  </TouchableOpacity>
                </View>
              </ModalTouchable>
            </ModalTouchable>

            {/* Prompt host for confirmations fired from this modal (see the
                note on the group-detail host below). */}
            {showFamilyModal && <HoloPrompt nested />}

          {/* Create Family Group Modal */}
          <Modal
            visible={showCreateGroupModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowCreateGroupModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowCreateGroupModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  { backgroundColor: colors.surface, ...shadowStyles.level2, ...sheetFrame },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.family.createGroup')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowCreateGroupModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                <Text style={[ms.rowSubLabel, { color: colors.textSecondary, marginBottom: spacing.base }]}>
                  {t('profile.family.createGroupHint')}
                </Text>
                <TextInput
                  style={[ms.nameInput, { color: colors.text, borderColor: colors.divider, marginBottom: spacing.sm }]}
                  value={newGroupName}
                  onChangeText={setNewGroupName}
                  placeholder={t('profile.family.groupNamePlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                  autoFocus
                  maxLength={50}
                />
                {familyActionError ? (
                  <Text style={{ color: '#FF6B6B', fontSize: 13, marginBottom: spacing.sm }}>{familyActionError}</Text>
                ) : null}
                <View style={ms.modalFooter}>
                  <Button
                    title={t('profile.family.create')}
                    onPress={handleCreateGroup}
                    variant="primary"
                    size="medium"
                    disabled={familyLoading}
                    style={ms.saveButton}
                  />
                </View>
              </ModalTouchable>
            </ModalTouchable>
            </KeyboardAvoidingView>
          </Modal>

          {/* Join Family Group Modal */}
          <Modal
            visible={showJoinGroupModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowJoinGroupModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowJoinGroupModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  { backgroundColor: colors.surface, ...shadowStyles.level2, ...sheetFrame },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.family.joinGroup')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowJoinGroupModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                <Text style={[ms.rowSubLabel, { color: colors.textSecondary, marginBottom: spacing.base }]}>
                  {t('profile.family.joinGroupHint')}
                </Text>
                <TextInput
                  style={[ms.nameInput, { color: colors.text, borderColor: colors.divider, marginBottom: spacing.sm }]}
                  value={joinCode}
                  onChangeText={setJoinCode}
                  placeholder={t('profile.family.codePlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                  autoFocus
                  autoCapitalize="none"
                  maxLength={20}
                />
                {familyActionError ? (
                  <Text style={{ color: '#FF6B6B', fontSize: 13, marginBottom: spacing.sm }}>{familyActionError}</Text>
                ) : null}
                <View style={ms.modalFooter}>
                  <Button
                    title={t('profile.family.join')}
                    onPress={handleJoinGroup}
                    variant="primary"
                    size="medium"
                    disabled={familyLoading}
                    style={ms.saveButton}
                  />
                </View>
              </ModalTouchable>
            </ModalTouchable>
            </KeyboardAvoidingView>
          </Modal>

          {/* Group Detail Modal */}
          <Modal
            visible={showGroupDetailModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowGroupDetailModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowGroupDetailModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  { backgroundColor: colors.surface, ...shadowStyles.level2, ...sheetFrame, maxHeight: '80%' },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]} numberOfLines={1}>
                    {selectedGroup?.name || ''}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowGroupDetailModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>

                {/* Everything under the header scrolls as one. The card is
                    capped at 80% of the screen and a ScrollView is the only
                    child React Native gives a non-zero flexShrink, so a
                    members list of its own used to absorb the whole overflow
                    and collapse to two rows no matter how many members there
                    were. Scrolling the body instead keeps every member, the
                    permission toggle and both actions reachable on any screen. */}
                <RNScrollView showsVerticalScrollIndicator={false}>
                  {/* Invite Code */}
                  {selectedGroup && (
                    <View style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      backgroundColor: isLight ? 'rgba(50, 192, 181, 0.06)' : 'rgba(50, 192, 181, 0.1)',
                      borderRadius: 14,
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      marginBottom: 14,
                    }}>
                      <Ionicons name="key-outline" size={15} color={colors.deepTurquoise} />
                      <Text
                        selectable
                        style={{ flex: 1, color: colors.text, fontSize: 13, marginLeft: 8, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', letterSpacing: 0.5 }}
                      >
                        {selectedGroup.invite_code}
                      </Text>
                      <ModalTouchable
                        onPress={async () => {
                          try {
                            await Share.share({ message: selectedGroup.invite_code });
                          } catch (_) {}
                        }}
                        style={{ padding: 6 }}
                      >
                        <Ionicons name="share-outline" size={18} color={colors.deepTurquoise} />
                      </ModalTouchable>
                    </View>
                  )}

                  {/* Members List */}
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>
                    {t('profile.family.members')}
                  </Text>
                  {(selectedGroup && familyMembers[selectedGroup.id] || []).map((member: any, index: number) => {
                    const isMe = member.user_id === user?.id;
                    const memberName = member.full_name || member.email || t('common.user');
                    const roleLabel = member.role === 'owner'
                      ? t('profile.family.owner')
                      : member.status === 'pending'
                      ? t('profile.family.pending')
                      : t('profile.family.member');
                    const memberList = selectedGroup ? familyMembers[selectedGroup.id] || [] : [];
                    const isLast = index === memberList.length - 1;

                    return (
                      <View
                        key={member.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          paddingVertical: 12,
                          borderBottomWidth: isLast ? 0 : 1,
                          borderBottomColor: colors.divider,
                        }}
                      >
                        <View style={{
                          width: 42,
                          height: 42,
                          borderRadius: 21,
                          backgroundColor: accentSurface,
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginRight: 12,
                          overflow: 'hidden',
                        }}>
                          {member.avatar_url ? (
                            <Image
                              source={{ uri: member.avatar_url }}
                              style={{ width: 42, height: 42, borderRadius: 21 }}
                            />
                          ) : (
                            <Ionicons name="person" size={20} color={colors.deepTurquoise} />
                          )}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>
                            {memberName}{isMe ? ` (${t('profile.family.you')})` : ''}
                          </Text>
                          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                            {roleLabel}{member.email && !isMe ? ` · ${member.email}` : ''}
                          </Text>
                        </View>
                        {selectedGroup?.created_by === user?.id && !isMe && (
                          <ModalTouchable
                            onPress={() => handleRemoveMember(member.id, memberName)}
                            style={{ padding: 8 }}
                          >
                            <Ionicons name="remove-circle-outline" size={22} color={colors.critical || '#FF6B6B'} />
                          </ModalTouchable>
                        )}
                      </View>
                    );
                  })}

                  {/* Shared-product deletion permission (owner only) */}
                  {selectedGroup?.created_by === user?.id && (
                    <View style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      marginTop: 16,
                      paddingTop: 14,
                      borderTopWidth: 1,
                      borderTopColor: colors.divider,
                    }}>
                      <View style={{ flex: 1, marginRight: spacing.base }}>
                        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>
                          {t('profile.family.sharedDeletePermission')}
                        </Text>
                        <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                          {t('profile.family.sharedDeletePermissionHint')}
                        </Text>
                      </View>
                      <Switch
                        value={selectedGroup?.members_can_delete_products === true}
                        onValueChange={handleToggleDeletePermission}
                        thumbColor={selectedGroup?.members_can_delete_products ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                        trackColor={{
                          false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                          true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
                        }}
                        ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                      />
                    </View>
                  )}

                  {/* Actions */}
                  <View style={{ marginTop: 16, gap: 10 }}>
                    {selectedGroup?.created_by === user?.id && (
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={async () => {
                          if (!selectedGroup) return;
                          try {
                            const inviteMessage = t('profile.family.shareMessage', {
                              groupName: selectedGroup.name,
                              code: selectedGroup.invite_code,
                            });
                            await Share.share({
                              message: inviteMessage,
                            });
                          } catch (err) {
                            // User cancelled share or error
                          }
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          paddingVertical: 13,
                          borderRadius: 14,
                          backgroundColor: colors.deepTurquoise,
                        }}
                      >
                        <Ionicons name="share-outline" size={18} color="#FFFFFF" />
                        <Text style={{ color: '#FFFFFF', fontWeight: '600', fontSize: 15, marginLeft: 8 }}>
                          {t('profile.family.inviteMember')}
                        </Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => selectedGroup && handleLeaveGroup(selectedGroup)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 13,
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: isLight ? 'rgba(255, 107, 107, 0.35)' : 'rgba(255, 107, 107, 0.45)',
                      }}
                    >
                      <Ionicons
                        name={selectedGroup?.created_by === user?.id ? 'trash-outline' : 'log-out-outline'}
                        size={18}
                        color={colors.critical || '#FF6B6B'}
                      />
                      <Text style={{ color: colors.critical || '#FF6B6B', fontWeight: '600', fontSize: 15, marginLeft: 8 }}>
                        {selectedGroup?.created_by === user?.id
                          ? t('profile.family.deleteGroupTitle')
                          : t('profile.family.leaveGroupTitle')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </RNScrollView>
              </ModalTouchable>
            </ModalTouchable>

            {/* Holo prompt host — nested inside this modal because on iOS the
                root host cannot present a dialog above an already-open fullScreen
                modal, so the Delete Group / Leave Group / Remove Member
                confirmations never appeared and the taps looked dead.
                Mounted only while the modal is open: Profile is a permanently
                mounted tab, and a host left registered here would keep the root
                host idle for the whole app, stranding every later prompt.
                Prompts are therefore only ever fired while this modal is open. */}
            {showGroupDetailModal && <HoloPrompt nested />}
            </KeyboardAvoidingView>
          </Modal>

          {/* Invite Member Modal */}
          <Modal
            visible={showInviteModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowInviteModal(false)}
            statusBarTranslucent={Platform.OS === 'android'}
          >
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
            <ModalTouchable
              style={ms.modalOverlay}
              activeOpacity={1}
              onPress={() => setShowInviteModal(false)}
            >
              <ModalTouchable
                activeOpacity={1}
                onPress={() => {}}
                style={[
                  ms.modalContent,
                  { backgroundColor: colors.surface, ...shadowStyles.level2, ...sheetFrame },
                ]}
              >
                <View style={ms.modalHeader}>
                  <Text style={[ms.modalTitle, { color: colors.text }]}>
                    {t('profile.family.inviteMember')}
                  </Text>
                  <ModalTouchable
                    onPress={() => setShowInviteModal(false)}
                    style={ms.modalCloseButton}
                  >
                    <Ionicons name="close" size={24} color={colors.text} />
                  </ModalTouchable>
                </View>
                <Text style={[ms.rowSubLabel, { color: colors.textSecondary, marginBottom: spacing.base }]}>
                  {t('profile.family.inviteHint')}
                </Text>
                <TextInput
                  style={[ms.nameInput, { color: colors.text, borderColor: colors.divider, marginBottom: spacing.sm }]}
                  value={inviteEmail}
                  onChangeText={setInviteEmail}
                  placeholder={t('profile.family.emailPlaceholder')}
                  placeholderTextColor={colors.textSecondary}
                  autoFocus
                  autoCapitalize="none"
                  keyboardType="email-address"
                  maxLength={100}
                />
                {familyActionError ? (
                  <Text style={{ color: '#FF6B6B', fontSize: 13, marginBottom: spacing.sm }}>{familyActionError}</Text>
                ) : null}
                <View style={ms.modalFooter}>
                  <Button
                    title={t('profile.family.sendInvite')}
                    onPress={handleInviteMember}
                    variant="primary"
                    size="medium"
                    disabled={familyLoading}
                    style={ms.saveButton}
                  />
                </View>
              </ModalTouchable>
            </ModalTouchable>
            </KeyboardAvoidingView>
          </Modal>
          </Modal>
        </SafeAreaView>
      </ScreenBackground>
    </AnimatedTabScreen>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    // paddingTop: insets.top + spacing.md, set inline (same pixels as the former SafeAreaView top edge + md).
    paddingBottom: spacing['4xl'] + 100,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing['2xl'],
  },
  // 18 Nov 2026: v2 has no title, so Holo floats top right and the level card starts at the top.
  headerFloat: { position: 'absolute', top: 0, right: 0, marginBottom: 0, zIndex: 2 },
  kicker: {
    ...textStyles.caption,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 2.5,
    marginBottom: spacing.xs / 2,
    fontWeight: '600',
    opacity: 0.85,
  },
  title: {
    ...textStyles.h2,
    fontSize: 22,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing['4xl'],
  },
  profileCard: {
    alignItems: 'center',
    borderRadius: 24,
    marginBottom: spacing['2xl'],
    overflow: 'hidden',
  },
  profileHeaderContent: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
  },
  avatarContainer: {
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  avatarShell: {
    width: 120,
    height: 120,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(50, 192, 181, 0.2)',
    overflow: 'hidden',
    position: 'relative',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarEmoji: {
    fontSize: 52,
  },
  avatarEditBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(50, 192, 181, 0.3)',
  },
  nameContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
    marginTop: 0,
  },
  nameEditContainer: {
    width: '100%',
    marginBottom: spacing.xs,
  },
  nameInput: {
    ...textStyles.h3,
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '600',
    letterSpacing: -0.2,
    textAlign: 'center',
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderRadius: 12,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    marginBottom: spacing.sm,
  },
  nameEditActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.md,
  },
  nameEditButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editIcon: {
    marginLeft: spacing.xs,
  },
  name: {
    ...textStyles.h3,
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginBottom: spacing.xs,
  },
  email: {
    ...textStyles.body,
    fontSize: 15,
    lineHeight: 20,
    opacity: 0.8,
    marginBottom: spacing.xs,
  },
  profileStats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    width: '100%',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128, 128, 128, 0.1)',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 40,
    opacity: 0.3,
  },
  statValue: {
    ...textStyles.h3,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  statLabel: {
    ...textStyles.caption,
    fontSize: 10.5,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    marginTop: spacing.xs / 2,
    fontWeight: '500',
    textAlign: 'center',
  },
  sectionCard: {
    borderRadius: 24,
    marginBottom: spacing['2xl'],
    overflow: 'hidden',
  },
  sectionTitle: {
    ...textStyles.h2,
    fontSize: 22,
    marginBottom: spacing.xl,
    fontWeight: '600',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingVertical: spacing.xs,
  },
  settingIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.base,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    borderColor: 'rgba(50, 192, 181, 0.1)',
  },
  rowLabel: {
    ...textStyles.bodyLarge,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
  },
  rowSubLabel: {
    ...textStyles.caption,
    fontSize: 13,
    marginTop: spacing.xs / 2,
    lineHeight: 18,
  },
  rowValue: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '500',
    marginLeft: spacing.sm,
    maxWidth: 150,
  },
  rowWithSwitch: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingVertical: spacing.xs,
  },
  /**
   * A notification row is two bands rather than two columns: the title and its
   * switch on top, the description and the time underneath. That is what keeps
   * the switch level with the title however far the description wraps, and
   * puts the time directly below the switch it belongs to. Outer spacing
   * matches `rowWithSwitch` so the modal's rhythm is unchanged.
   */
  notificationRow: {
    marginBottom: spacing.lg,
    paddingVertical: spacing.xs,
  },
  notificationRowHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  notificationRowTitle: {
    flex: 1,
    marginRight: spacing.base,
  },
  notificationRowBody: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  notificationRowSubtitle: {
    flex: 1,
    marginRight: spacing.base,
  },
  expiryStepper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  expiryStepperButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expiryStepperValue: {
    ...textStyles.bodyLarge,
    fontSize: 15,
    fontWeight: '600',
    minWidth: 44,
    textAlign: 'center',
    marginHorizontal: spacing.xs,
  },
  segmentedControl: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 999,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    gap: 4,
    overflow: 'hidden',
    ...(Platform.OS === 'android' && { elevation: 0 }),
  },
  segmentButton: {
    flex: 1,
    borderRadius: 22,
    height: 44,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  segmentLabel: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 18,
    includeFontPadding: false,
  },
  actions: {
    gap: spacing.md,
    marginTop: spacing.md,
  } as any,
  actionButton: {
    width: '100%',
  },
  badge: {
    fontSize: 14,
    marginLeft: spacing.xs,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing['2xl'],
  },
  modalContent: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    padding: spacing['2xl'],
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  modalTitle: {
    ...textStyles.h2,
    fontSize: 22,
    fontWeight: '600',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  // Explanatory paragraph that used to sit under a settings card title and now
  // introduces the same setting inside its detail sheet.
  sheetDescription: {
    ...textStyles.caption,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: spacing.base,
  },
  // Caption above a picker list inside a detail sheet ("Delete after expiry").
  sheetGroupLabel: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  modalCloseButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dietTypeList: {
    gap: spacing.sm,
  },
  languageScrollList: {
    maxHeight: 350,
  },
  languageScrollContent: {
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  languageOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  languageOptionText: {
    ...textStyles.body,
    fontSize: 15,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  languageOptionCode: {
    ...textStyles.caption,
    fontSize: 12,
    marginTop: 2,
  },
  countryOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  countryFlag: {
    fontSize: 24,
    marginRight: spacing.base,
  },
  countryTextContainer: {
    flex: 1,
  },
  countryUnitsText: {
    ...textStyles.caption,
    fontSize: 12,
    marginTop: 2,
  },
  dietTypeOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.base,
    paddingHorizontal: spacing.lg,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  dietTypeOptionText: {
    ...textStyles.body,
    fontSize: 15,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  // A rhythm option's title over its one-line description, beside the check.
  rhythmOptionText: {
    flex: 1,
    marginRight: spacing.md,
  },
  voiceOptionList: {},
  voiceOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  voiceOptionText: {
    ...textStyles.body,
    fontSize: 14,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  voiceOptionDescription: {
    ...textStyles.caption,
    fontSize: 11,
    marginTop: 1,
  },
  modalSubtitle: {
    ...textStyles.caption,
    fontSize: 13,
    marginBottom: spacing.lg,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  allergiesList: {
    maxHeight: 400,
    marginBottom: spacing.md,
  },
  allergyDisclaimer: {
    ...textStyles.caption,
    fontSize: 12,
    lineHeight: 16,
    marginBottom: spacing.lg,
    opacity: 0.7,
  },
  allergyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.base,
    paddingHorizontal: spacing.lg,
    borderRadius: 16,
    borderWidth: 1.5,
    marginBottom: spacing.sm,
  },
  allergyOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.base,
  },
  allergyOptionText: {
    ...textStyles.body,
    fontSize: 15,
    flex: 1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  modalFooter: {
    marginTop: spacing.md,
  },
  saveButton: {
    width: '100%',
  },
  budgetInputContainer: {
    marginBottom: spacing.lg,
  },
  currencySelectorContainer: {
    marginBottom: spacing.lg,
  },
  currencySelectorLabel: {
    ...textStyles.caption,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  currencySelector: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingRight: spacing.lg,
  },
  currencyOption: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: 12,
    borderWidth: 1.5,
    marginRight: spacing.sm,
  },
  currencyOptionText: {
    ...textStyles.caption,
    fontSize: 13,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  budgetInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
    marginBottom: spacing.sm,
  },
  currencySymbolWrapper: {
    width: 30,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  currencySymbol: {
    ...textStyles.bodyLarge,
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 22,
  },
  budgetInput: {
    ...textStyles.bodyLarge,
    fontSize: 18,
    fontWeight: '600',
    flex: 1,
    padding: 0,
    textAlign: 'center',
    marginTop: -2,
    paddingTop: -2,
  },
  passwordFieldInput: {
    fontSize: 15,
    textAlign: 'left',
    marginTop: 0,
    paddingTop: 0,
    // lineHeight offsets the value text but not the placeholder, so the two
    // would sit at different heights; minHeight keeps the field size instead.
    lineHeight: undefined,
    minHeight: 25,
  },
  budgetHint: {
    ...textStyles.caption,
    fontSize: 12,
    marginLeft: spacing.xs,
  },
  premiumCard: {
    padding: spacing.lg,
    borderRadius: 20,
    borderWidth: 1,
  },
  premiumHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  premiumIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  premiumTitle: {
    ...textStyles.h3,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: spacing.xs / 2,
  },
  premiumDescription: {
    ...textStyles.body,
    fontSize: 13,
  },
  premiumFeatures: {
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  premiumFeature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  premiumFeatureText: {
    ...textStyles.body,
    fontSize: 14,
  },
  premiumButton: {
    width: '100%',
  },
  // ── Insights section — glassmorphism Apple 2026 ──────
  insightsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
    ...(Platform.OS === 'android' && { width: '100%' }),
  },
  insightTile: {
    flex: 1,
    padding: 14,
    borderRadius: 22,
    borderWidth: 1,
    aspectRatio: 1,
    justifyContent: 'space-between',
    overflow: 'hidden' as const,
    ...(Platform.OS === 'ios' ? {
      shadowColor: 'rgba(0,0,0,0.10)',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 1,
      shadowRadius: 12,
    } : {
      elevation: 0,
      flexShrink: 0,
      flexBasis: 0,
    }),
  },
  insightTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  insightTileLabel: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.05,
    opacity: 0.5,
    flex: 1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  insightIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  estimateBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
  },
  estimateBadgeText: {
    fontSize: 8,
    fontWeight: '700',
    color: '#C77D00',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  insightValue: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.8,
    lineHeight: 26,
    marginBottom: 4,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  insightLabel: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.05,
    lineHeight: 14,
    opacity: 0.55,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  insightMeta: {
    fontSize: 10,
    fontWeight: '400',
    marginTop: 3,
    opacity: 0.45,
    letterSpacing: 0.05,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  streakItem: {
    flex: 1,
    alignItems: 'center',
  },
  streakNumber: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
    lineHeight: 24,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  streakLabel: {
    fontSize: 9,
    fontWeight: '500',
    letterSpacing: 0.05,
    opacity: 0.5,
    marginTop: 2,
    textAlign: 'center' as const,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  streakDivider: {
    width: 0.5,
    height: 28,
    opacity: 0.2,
    marginHorizontal: 4,
  },
  topItemsList: {
    marginBottom: 4,
    gap: 1,
  },
  topItemText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
    letterSpacing: -0.1,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  topItemsEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topItemsEmptyText: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: -0.1,
    opacity: 0.35,
    textAlign: 'center',
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
  insightsEmptyHint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 0.5,
    gap: 8,
  },
  insightsEmptyText: {
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 17,
    flex: 1,
    opacity: 0.5,
    letterSpacing: 0.02,
    ...(Platform.OS === 'android' && { includeFontPadding: false }),
  },
});

// Additional styles for My Recipes (keep separate to avoid merge conflicts)
const profileStyles = StyleSheet.create({
  myRecipesEmpty: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  myRecipesEmptyTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  myRecipesEmptyHint: {
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 16,
    lineHeight: 18,
  },
  myRecipesScroll: {
    paddingVertical: 4,
    gap: 12,
  },
  myRecipeCard: {
    width: 160,
    borderRadius: 16,
    overflow: 'hidden',
  },
  myRecipeImage: {
    width: 160,
    height: 100,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  myRecipeInfo: {
    padding: 10,
  },
  myRecipeTitle: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 17,
  },
  myRecipeMeta: {
    fontSize: 11,
    marginTop: 4,
  },
});

// 9 Oct redesign (docs/mockups/profile/profile-tabs-*): the round bell, the
// tab strip and the "HOLO 1.1.0 · TERMS · PRIVACY" footer.
const profileV2Styles = StyleSheet.create({
  // The header Holo stands where the bell used to (9 Oct), the same 40 pt tall.
  headerRight: { flexDirection: 'row', alignItems: 'flex-start' },
  tabs: { marginBottom: spacing.xl },
  // S-Settings (17 Nov): round back, centred title.
  settingsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  settingsBack: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  settingsBackSpace: { width: 44 },
  settingsTitle: { fontSize: 17, fontWeight: '600' },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg },
  footerText: { ...textStyles.micro, fontWeight: '600', letterSpacing: 1.6, textTransform: 'uppercase' },
});

const achievementStyles = StyleSheet.create({
  xpContainer: {
    marginBottom: 16,
    gap: 6,
  },
  xpHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  xpLevelText: {
    fontSize: 15,
    fontWeight: '700',
  },
  xpValueText: {
    fontSize: 13,
    fontWeight: '700',
  },
  xpBarBg: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  xpBarFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#FFD700',
  },
  xpSubtext: {
    fontSize: 11,
    fontWeight: '500',
  },
  list: {
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 12,
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconText: {
    fontSize: 20,
  },
  rowContent: {
    flex: 1,
    gap: 4,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  kindTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  kindTagText: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  progressBarBg: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  rowProgress: {
    fontSize: 11,
    fontWeight: '500',
  },
  showMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
  },
  showMoreText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  modalCard: {
    width: '100%',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 12,
  },
  modalEmoji: {
    fontSize: 48,
    marginBottom: 12,
  },
  modalHoloImage: {
    width: 64,
    height: 64,
    marginBottom: 12,
  },
  modalKindBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  modalKindBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: -0.3,
  },
  modalCompliment: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  modalTiersRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    marginBottom: 24,
  },
  modalTierItem: {
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  modalTierCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTierLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  modalTierThreshold: {
    fontSize: 10,
    fontWeight: '500',
  },
  modalDiscoveryStatus: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 16,
    width: '100%',
    marginBottom: 20,
  },
  modalDiscoveryLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  modalXpBadge: {
    fontSize: 14,
    fontWeight: '700',
  },
  modalConditions: {
    width: '100%',
    gap: 8,
    marginBottom: 20,
  },
  modalConditionsTitle: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  modalConditionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalConditionLabel: {
    fontSize: 12,
    fontWeight: '500',
    width: 100,
  },
  modalConditionValue: {
    fontSize: 12,
    fontWeight: '600',
    width: 50,
    textAlign: 'right',
  },
  modalProgressSection: {
    width: '100%',
    gap: 6,
  },
  modalProgressBarBg: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  modalProgressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  modalProgressLabel: {
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
  modalChainInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    width: '100%',
  },
  modalChainText: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
});
