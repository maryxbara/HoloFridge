/**
 * Update inventory: take what was used out of the fridge. The Add Item method
 * cards with three options, each ending in the Used Ingredients preview —
 * Manually opens its product picker, Voice is Add Item's voice engine and Photo
 * is Multi-Scan, both told the products are what was used. Voice and Photo keep
 * Add Item's Premium gate.
 */

import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useUserStore } from '@/store/useUserStore';
import { useTheme } from '@/hooks/useTheme';
import { spacing, layout, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';

type Method = 'manual' | 'voice' | 'photo';

export const UpdateInventoryScreen: React.FC = () => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const { isPremium } = useUserStore();

  const openPhoto = async () => {
    if (Platform.OS === 'web') {
      holoAlert(t('inventory.camera.notAvailableTitle', 'Not Available'), t('inventory.camera.photoOnlyMobile', 'Multi-scanning is only available on mobile devices'));
      return;
    }
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      holoAlert(t('inventory.camera.permissionTitle', 'Permission Required'), t('inventory.camera.photoPermission', 'Please grant camera access to scan photos'));
      return;
    }
    navigation.navigate('Scan', { mode: 'multi', target: 'consume' });
  };

  const handleMethodSelect = (method: Method) => {
    if (method !== 'manual' && !isPremium) {
      (navigation as any).navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: method === 'voice' ? 'voice.add_items' : 'scan.multi_scan',
        requiredPlan: 'premium',
        returnRoute: 'UpdateInventory',
      });
      return;
    }
    // Add Item's own picker, showing the fridge; Save lands in Used Ingredients.
    if (method === 'manual') navigation.navigate('AddManualSelect', { mode: 'consume' });
    else if (method === 'voice') navigation.navigate('HoloVoice', { mode: 'consume' });
    else void openPhoto();
  };

  const methods = [
    {
      id: 'manual' as const,
      icon: 'create-outline',
      title: t('inventory.methodSelection.manualTitle'),
      description: t('updateInventory.manualDescription'),
      color: colors.deepTurquoise,
    },
    {
      id: 'voice' as const,
      icon: 'mic-outline',
      title: t('inventory.methodSelection.voiceTitle'),
      description: t('updateInventory.voiceDescription'),
      color: colors.glowTurquoise,
    },
    {
      id: 'photo' as const,
      icon: 'grid-outline',
      title: t('updateInventory.photoTitle'),
      description: t('updateInventory.photoDescription'),
      color: colors.glowTurquoise,
    },
  ];

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.closeButton} accessibilityLabel={t('common.close', 'Close')}>
            <Ionicons name="close" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>{t('updateInventory.title')}</Text>
          <View style={styles.placeholder} />
        </View>

        <ScrollView style={styles.scrollView} contentContainerStyle={styles.selectionContent} showsVerticalScrollIndicator bounces>
          <View style={styles.methodsContainer}>
            {methods.map((method) => (
              <TouchableOpacity
                key={method.id}
                activeOpacity={0.8}
                onPress={() => handleMethodSelect(method.id)}
                style={styles.methodCardWrapper}
                testID={`update-inventory-${method.id}`}
              >
                <Card style={styles.methodCard} padding={spacing.lg}>
                  <View style={styles.methodCardContent}>
                    <View style={[styles.methodIconContainer, { backgroundColor: method.color + '20' }]}>
                      <Ionicons name={method.icon as any} size={24} color={method.color} />
                    </View>
                    <View style={styles.methodTextContainer}>
                      <Text style={[styles.methodTitle, { color: colors.text }]}>{method.title}</Text>
                      <Text style={[styles.methodDescription, { color: colors.textSecondary }]}>{method.description}</Text>
                    </View>
                    <View style={styles.methodArrow}>
                      <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
                    </View>
                  </View>
                </Card>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

// The Add Item method selection styles, unchanged.
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    zIndex: 10,
  },
  closeButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...textStyles.h2,
    fontSize: 22,
  },
  placeholder: {
    width: 40,
  },
  scrollView: {
    flex: 1,
  },
  selectionContent: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
    paddingBottom: 200,
  },
  methodsContainer: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  methodCardWrapper: {
    marginBottom: 0,
  },
  methodCard: {
    position: 'relative',
    minHeight: 88,
  },
  methodCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  methodIconContainer: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  methodTextContainer: {
    flex: 1,
    gap: spacing.xs,
  },
  methodTitle: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 0,
  },
  methodDescription: {
    ...textStyles.caption,
    fontSize: 12,
    marginTop: 0,
  },
  methodArrow: {
    flexShrink: 0,
    marginLeft: spacing.xs,
  },
});
