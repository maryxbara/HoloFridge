/**
 * Import a recipe from a link: any recipe site, a blog, an Instagram or TikTok
 * post. The server reads the page (backend services/recipeImportService.ts) and
 * answers a draft; nothing is saved until the person taps Save, which keeps it
 * in Saved → Yours with the link it came from.
 */
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image as ExpoImage } from 'expo-image';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Eyebrow, LuxCard, Pill, RoundButton, useInsets, useLux } from '@/components/lux/kit';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useRecipeStore, type Recipe } from '@/store/useRecipeStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { holoToast } from '@/store/useHoloToastStore';
import { importedToRecipe, importErrorKey, type ImportedRecipe } from '@/recipes/importFromLink';

export default function ImportRecipeScreen() {
  const { t } = useTranslation();
  const p = useLux();
  const insets = useInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [url, setUrl] = useState<string>(route.params?.url ?? '');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ImportedRecipe | null>(null);
  const isPremium = useSubscriptionStore((s) => normalizePlanId(s.planId)) === 'premium';
  const busy = useRef(false);

  const runImport = useCallback(async () => {
    if (busy.current || !url.trim()) return;
    busy.current = true;
    Keyboard.dismiss();
    setLoading(true);
    setError(null);
    setDraft(null);
    try {
      const token = useAuthStore.getState().session?.access_token;
      const res = await apiClient.post<ImportedRecipe>('/api/recipes/import-url', { url: url.trim(), lang: useLanguageStore.getState().language }, token, 60000);
      if (res.success && res.data) setDraft(res.data);
      else setError(t(importErrorKey(res.code ?? res.errorCode)));
    } catch {
      setError(t(importErrorKey(undefined)));
    } finally {
      setLoading(false);
      busy.current = false;
    }
  }, [url, t]);

  const save = useCallback(async () => {
    if (!draft || saving) return;
    // 26 Nov 2026 (Mariia): import is free for everyone, same quality.
    setSaving(true);
    const recipe: Recipe = importedToRecipe(draft);
    const ok = await useRecipeStore
      .getState()
      .saveCustomRecipe(recipe, undefined, { imported_from: draft.source_url, method: draft.method }, useLanguageStore.getState().language, { source: 'link', url: draft.source_url, host: draft.source_host });
    setSaving(false);
    if (!ok) {
      setError(t('importRecipe.save_failed'));
      return;
    }
    const saved = useRecipeStore.getState().customRecipes[0];
    holoToast.success(t('importRecipe.saved'));
    if (saved) navigation.replace('RecipeDetail', { recipeId: saved.id, isCustomRecipe: true, customRecipeData: saved });
    else navigation.goBack();
  }, [draft, saving, isPremium, navigation, t]);

  const minutes = draft ? (draft.prep_time ?? 0) + (draft.cook_time ?? 0) : 0;

  return (
    <View style={{ flex: 1 }} testID="import-recipe">
      <ScreenBackground>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 140 + insets.bottom, paddingHorizontal: 16 }}
          showsVerticalScrollIndicator={false}
        >
          <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="import-back" />
          <View style={{ marginTop: 18, marginLeft: 8 }}>
            <Eyebrow text={t('importRecipe.eyebrow')} />
            <Text style={[styles.title, { color: p.ink }]}>{t('importRecipe.title')}</Text>
            <Text style={[styles.sub, { color: p.muted }]}>{t('importRecipe.sub')}</Text>
          </View>

          <View style={[styles.field, { borderColor: p.cardBorder, backgroundColor: p.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
            <TextInput
              value={url}
              onChangeText={setUrl}
              placeholder={t('importRecipe.placeholder')}
              placeholderTextColor={p.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="go"
              onSubmitEditing={runImport}
              style={[styles.input, { color: p.ink }]}
              testID="import-url-input"
            />
          </View>
          <Pill label={t('importRecipe.cta')} onPress={runImport} disabled={loading || !url.trim()} style={{ marginTop: 14 }} testID="import-run" />

          {loading ? (
            <View style={styles.center} testID="import-loading">
              <ActivityIndicator color={p.teal} />
              <Text style={[styles.sub, { color: p.muted, textAlign: 'center' }]}>{t('importRecipe.reading')}</Text>
            </View>
          ) : null}

          {error ? (
            <Text style={[styles.error, { color: p.muted }]} testID="import-error">
              {error}
            </Text>
          ) : null}

          {draft ? (
            <LuxCard style={{ marginTop: 22, padding: 0, overflow: 'hidden' }} testID="import-preview">
              {draft.image_url ? <ExpoImage source={{ uri: draft.image_url }} style={styles.photo} contentFit="cover" transition={150} /> : null}
              <View style={{ padding: 18 }}>
                <Eyebrow text={draft.source_host} />
                <Text style={[styles.name, { color: p.ink }]} testID="import-title">
                  {draft.title}
                </Text>
                <Text style={[styles.meta, { color: p.muted }]}>
                  {[
                    t('importRecipe.ingredients', { count: draft.ingredients.length }),
                    draft.steps.length ? t('importRecipe.steps', { count: draft.steps.length }) : null,
                    minutes > 0 ? t('itemV2.minutes', { count: minutes }) : null,
                    draft.servings ? t('importRecipe.servings', { count: draft.servings }) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <View style={{ marginTop: 14 }}>
                  {draft.ingredients.map((i, n) => (
                    <Text key={n} style={[styles.line, { color: p.ink }]}>
                      {'·  '}
                      {previewLine(i)}
                    </Text>
                  ))}
                </View>
                {draft.steps.length ? (
                  <View style={{ marginTop: 16 }}>
                    {draft.steps.map((s) => (
                      <Text key={s.number} style={[styles.line, { color: p.muted }]}>
                        {s.number}. {s.description}
                      </Text>
                    ))}
                  </View>
                ) : null}
                {draft.method === 'ai' ? <Text style={[styles.note, { color: p.muted }]}>{t('importRecipe.ai_note')}</Text> : null}
                <Pill label={t('importRecipe.save')} onPress={save} disabled={saving} style={{ marginTop: 18 }} testID="import-save" />
                <TouchableOpacity onPress={() => Linking.openURL(draft.source_url)} accessibilityRole="link" style={{ marginTop: 14, alignSelf: 'center' }} testID="import-source">
                  <Text style={[styles.meta, { color: p.teal }]}>{t('importRecipe.open_source')}</Text>
                </TouchableOpacity>
              </View>
            </LuxCard>
          ) : null}
        </ScrollView>
      </ScreenBackground>
    </View>
  );
}

/** The ingredient's name with its amount: a post's line can hold the amount alone ("1 кг"). */
export function previewLine(i: { name: string; quantity: number; unit: string; original: string }): string {
  const name = (i.name || '').trim();
  const original = (i.original || '').trim();
  if (!name) return original;
  if (original && original.toLowerCase().includes(name.toLowerCase())) return original;
  const amount = [i.quantity > 0 ? String(i.quantity) : '', (i.unit || '').trim()].filter(Boolean).join(' ');
  return amount ? `${name} (${amount})` : name;
}

const styles = StyleSheet.create({
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -0.5, marginTop: 6 },
  sub: { fontSize: 15, lineHeight: 21, marginTop: 8 },
  field: { marginTop: 24, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 18 },
  input: { fontSize: 16, paddingVertical: 16 },
  center: { marginTop: 28, alignItems: 'center', gap: 6 },
  error: { marginTop: 18, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  photo: { width: '100%', aspectRatio: 1.4 },
  name: { fontSize: 24, fontWeight: '600', letterSpacing: -0.3, marginTop: 6 },
  meta: { fontSize: 13, marginTop: 6 },
  line: { fontSize: 15, lineHeight: 22 },
  note: { fontSize: 12, marginTop: 14, lineHeight: 17 },
});
