/**
 * First-run flow after language and privacy (docs/mockups/introduction):
 * three intro slides with Skip, then the three-step setup and the ready screen.
 *
 * One route, eight steps ("What's in your kitchen?" joined the setup on 25 Nov 2026). The intro slides share a 1–3 progress bar with Skip;
 * the setup steps share a fresh 1–3 bar with a back chevron. Skip on the intro
 * jumps to setup, not past it: the setup answers are what Holo plans with.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Platform, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { OnboardingProgress } from '@/components/onboarding/OnboardingProgress';
import { OnboardingCta, OnboardingFooter } from '@/components/onboarding/OnboardingCta';
import { IntroKnowsKitchen, IntroMeetHolo, IntroNotJust } from '@/components/onboarding/IntroSteps';
import { SETUP_TOTAL, SetupDiet, SetupGoals, SetupHousehold, SetupKitchen, SetupReady } from '@/components/onboarding/SetupSteps';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { getStorage } from '@/utils/storage';
import { STORAGE_KEYS } from '@/config/constants';
import { useUserStore } from '@/store/useUserStore';
import { selectAnswers, useOnboardingStore } from '@/onboarding/useOnboardingStore';
import { canContinue, toUserSettings, type FillAction } from '@/onboarding/setup';
import { askTrackingOnce } from '@/analytics/attribution';

const STEPS = ['meet', 'kitchen', 'does', 'household', 'diet', 'goals', 'pantry', 'ready'] as const;
type Step = (typeof STEPS)[number];

const INTRO_COUNT = 3;
const FIRST_SETUP = STEPS.indexOf('household');

export const OnboardingScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const reduceMotion = useReduceMotion();
  const [index, setIndex] = useState(0);
  const step: Step = STEPS[index];

  const answers = useOnboardingStore(selectAnswers);
  const { setHousehold, setDiet, toggleAvoid, toggleGoal, complete, toggleKitchen } = useOnboardingStore();
  const kitchen = useOnboardingStore((s) => s.kitchen);

  // Each step fades and slides in; the previous one is simply replaced.
  const enter = useRef(new Animated.Value(1)).current;
  const direction = useRef(1);
  useEffect(() => {
    if (reduceMotion) {
      enter.setValue(1);
      return;
    }
    enter.setValue(0);
    Animated.timing(enter, { toValue: 1, duration: 240, useNativeDriver: true }).start();
  }, [index, enter, reduceMotion]);

  const go = useCallback((next: number) => {
    direction.current = next > index ? 1 : -1;
    setIndex(next);
  }, [index]);

  // A fill action opens the plan page first (every one of them is a Premium
  // feature); the page hands over to Login. "Scan your fridge" runs on the
  // welcome allowance, so it and "I'll do it later" go straight to Login.
  // The answers reach the server from Home once there is a session
  // (useOnboardingHandoff); here they are applied locally.
  const finish = useCallback(
    async (fill: FillAction | null) => {
      complete(fill);
      useUserStore.getState().updateSettings(toUserSettings(answers));
      await getStorage().setItem(STORAGE_KEYS.ONBOARDING_COMPLETE, 'true');
      // Asked here so the answer exists before the plan page can open.
      await askTrackingOnce();
      if (fill && fill !== 'fridge') {
        (navigation as any).navigate('Pricing', { source: 'onboarding' });
      } else {
        navigation.navigate('Login' as never);
      }
    },
    [answers, complete, navigation],
  );

  // The setup chevron walks back one step; from the first setup step it
  // returns to the last intro slide. Intro slides have no back of their own.
  // 26 Nov 2026 (Mariia: "not letting back to the beginning"): every step but the
  // first walks back one, intro slides and the last page included.
  const back = useCallback(() => {
    if (index > 0) {
      go(index - 1);
      return true;
    }
    return false;
  }, [index, go]);

  // Android hardware back walks the setup steps instead of leaving the flow.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back]);

  const isIntro = index < INTRO_COUNT;
  const isSetup = index >= FIRST_SETUP && step !== 'ready';

  const continueEnabled = useMemo(() => {
    if (step === 'household' || step === 'diet' || step === 'goals') return canContinue(step, answers);
    return true;
  }, [step, answers]);

  const animatedStyle = {
    opacity: enter,
    transform: [{ translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [24 * direction.current, 0] }) }],
  };

  return (
    <ScreenBackground variant="hero">
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
        {isIntro ? (
          <OnboardingProgress current={index + 1} total={INTRO_COUNT} skipLabel={t('common.skip')} onSkip={() => go(FIRST_SETUP)} onBack={index > 0 ? back : undefined} backLabel={t('common.back')} />
        ) : isSetup ? (
          <OnboardingProgress current={index - FIRST_SETUP + 1} total={SETUP_TOTAL} onBack={back} backLabel={t('common.back')} />
        ) : step === 'ready' ? (
          <OnboardingProgress current={SETUP_TOTAL} total={SETUP_TOTAL} onBack={back} backLabel={t('common.back')} />
        ) : null /* ready: the 44pt header gap is the ScrollView's own padding, so the orb's glow has room */}

        <Animated.View style={[styles.body, animatedStyle]} key={step}>
          {step === 'meet' && <IntroMeetHolo />}
          {step === 'kitchen' && <IntroKnowsKitchen />}
          {step === 'does' && <IntroNotJust />}
          {step === 'household' && <SetupHousehold value={answers.household} onChange={setHousehold} />}
          {step === 'diet' && <SetupDiet diet={answers.diet} avoid={answers.avoid} onDiet={setDiet} onToggleAvoid={toggleAvoid} />}
          {step === 'goals' && <SetupGoals goals={answers.goals} onToggle={toggleGoal} />}
          {step === 'pantry' && <SetupKitchen picked={kitchen} onToggle={toggleKitchen} />}
          {step === 'ready' && <SetupReady answers={answers} picked={kitchen.length} onOpen={() => finish(null)} />}
        </Animated.View>

        {step !== 'ready' ? (
          <OnboardingFooter>
            <OnboardingCta
              title={t('common.continue')}
              onPress={() => go(index + 1)}
              disabled={!continueEnabled}
              testID="onb-continue"
            />
          </OnboardingFooter>
        ) : null}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
});
