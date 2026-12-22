/**
 * The Chef's Table entry on Recipes (17 Nov 2026, mockup G): one large photo
 * card with a PREMIUM tag and a glass "Open the collection".
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { CHEF_PHOTOS } from '@/recipes/chefsTable';

export const CHAMPAGNE = '#D9C08A';
export const CHAMPAGNE_EDGE = 'rgba(217,192,138,0.45)';

export function PremiumTag({ testID }: { testID?: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.tag} testID={testID}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
      <Text style={styles.tagText}>{t('chefs.premium').toUpperCase()}</Text>
    </View>
  );
}

export function ChefsTableCard({ compact }: { compact?: boolean } = {}) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  return (
    <Pressable
      onPress={() => navigation.navigate('ChefsTable')}
      style={[styles.card, compact && { height: 300 }]}
      accessibilityRole="button"
      accessibilityLabel={`${t('chefs.title')} ${t('chefs.card_title')} ${t('chefs.open')}`}
      testID="chefs-table-card"
    >
      <Image source={CHEF_PHOTOS['duck-cherry']} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
      <LinearGradient colors={['rgba(11,12,12,0.05)', 'rgba(11,12,12,0.94)']} locations={[0.25, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.tagAt}>
        <PremiumTag />
      </View>
      <View style={styles.text}>
        <Text style={styles.eyebrow}>{t('chefs.title').toUpperCase()}</Text>
        <Text style={styles.title}>{t('chefs.card_title')}</Text>
        <Text style={styles.line}>{t('chefs.card_line')}</Text>
        <View style={styles.row}>
          <View style={styles.glass}>
            <BlurView intensity={24} tint="dark" style={StyleSheet.absoluteFill} />
            <Text style={styles.glassText}>{t('chefs.open')}</Text>
          </View>
          <Text style={styles.count}>{t('chefs.count', { count: 12 })}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { height: 380, borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(217,192,138,0.28)', marginBottom: 18, backgroundColor: '#121616' },
  tagAt: { position: 'absolute', left: 22, top: 20 },
  tag: { height: 26, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: CHAMPAGNE_EDGE, backgroundColor: 'rgba(11,12,12,0.45)', justifyContent: 'center', overflow: 'hidden' },
  tagText: { fontSize: 11, letterSpacing: 2, fontWeight: '600', color: CHAMPAGNE },
  text: { position: 'absolute', left: 22, right: 22, bottom: 22 },
  eyebrow: { fontSize: 11, letterSpacing: 3, fontWeight: '600', color: CHAMPAGNE },
  title: { fontSize: 26, fontWeight: '600', letterSpacing: -0.3, color: '#F4F2EC', marginTop: 6 },
  line: { fontSize: 14, color: '#C9C6BD', marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  glass: { height: 44, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', backgroundColor: 'rgba(255,255,255,0.10)', justifyContent: 'center', overflow: 'hidden' },
  glassText: { fontSize: 15, fontWeight: '600', color: '#F4F2EC' },
  count: { fontSize: 13, color: '#8E8B83' },
});
