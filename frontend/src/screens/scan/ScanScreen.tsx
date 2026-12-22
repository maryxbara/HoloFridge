/**
 * Unified Scan Screen
 * Barcode scanning, product photo scanning, and receipt parsing
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Animated,
  ImageBackground,
} from 'react-native';
import { holoAlert } from '@/store/useHoloPromptStore';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useIsFocused, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { PermissionDenied } from '@/components/ui/PermissionDenied';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useSystemPermission } from '@/hooks/useSystemPermission';
import { spacing as spacingImport, layout as layoutImport, textStyles as textStylesImport } from '@/theme';

// Defensive fallbacks for theme values to prevent crashes during module initialization
const spacing = spacingImport ?? {
  xs: 4, sm: 8, md: 12, base: 16, lg: 20, xl: 24, '2xl': 32, '3xl': 40, '4xl': 48, '5xl': 64
};
const layout = layoutImport ?? {
  cardPadding: 24, cardPaddingLarge: 32, sectionSpacing: 40, holoSpacing: 64,
  screenPadding: 16, screenPaddingLarge: 24, componentSpacing: 12, componentSpacingLarge: 24
};
const textStyles = textStylesImport ?? {
  display: { fontSize: 48, fontWeight: '700', lineHeight: 67 },
  hero: { fontSize: 38, fontWeight: '700', lineHeight: 53 },
  h1: { fontSize: 30, fontWeight: '600', lineHeight: 42 },
  h2: { fontSize: 24, fontWeight: '600', lineHeight: 34 },
  h3: { fontSize: 20, fontWeight: '500', lineHeight: 28 },
  bodyLarge: { fontSize: 18, fontWeight: '400', lineHeight: 25 },
  body: { fontSize: 16, fontWeight: '400', lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '400', lineHeight: 18 },
  micro: { fontSize: 11, fontWeight: '400', lineHeight: 15 },
};
import { useScanStore } from '@/store/useScanStore';
import { productDetectionService } from '@/services/productDetectionService';
import { isLimitRefusedError } from '@/services/limitErrorToast';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { TourAnchor } from '@/features/tour';
import { usedDraftsFromScan } from '@/utils/usedIngredientDrafts';
import { handBackUsedDrafts } from '@/components/inventory/useUsedIngredientsAddMore';

type ScanMode = 'barcode' | 'product' | 'receipt' | 'multi';

type ScanScreenRouteProp = RouteProp<{
  Scan: { mode?: ScanMode; target?: 'consume'; append?: boolean; appendTo?: 'RecipeDetail' };
}, 'Scan'>;

export const ScanScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<ScanScreenRouteProp>();
  const theme = useTheme();
  const colors = theme.colors;
  const [permission, requestPermission] = useCameraPermissions();
  // This screen *is* the camera, so opening it is the request. The web fallback
  // below is rendered before the gate is consulted.
  const cameraGate = useSystemPermission(permission, requestPermission, {
    enabled: Platform.OS !== 'web',
  });
  
  const [mode, setMode] = useState<ScanMode>(route.params?.mode || 'barcode');
  const [enableTorch, setEnableTorch] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const setScanResult = useScanStore(state => state.setScanResult);
  const setMultiScanResult = useScanStore(state => state.setMultiScanResult);
  const scanItemsResult = useScanStore(state => state.items);
  const boundingBoxes = useScanStore(state => state.boundingBoxes);
  const lastImageUri = useScanStore(state => state.imageUri);
  
  const cameraRef = useRef<any>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const isScreenFocused = useIsFocused();
  const reduceMotion = useReduceMotion();

  // Product translation
  const productNames = React.useMemo(() => {
    return scanItemsResult.map(item => item.name);
  }, [scanItemsResult]);
  const { getTranslatedName } = useProductTranslation(productNames);

  // A decline the OS will ask about again needs no screen of its own: leave, and
  // the next time the scanner is opened it prompts afresh.
  useEffect(() => {
    if (cameraGate === 'denied') navigation.goBack();
  }, [cameraGate, navigation]);

  // Pulse animation for scan frame; paused while a result screen covers it.
  // Under Reduce Motion the frame rests at 1.
  useEffect(() => {
    if (!isScreenFocused || reduceMotion) return;
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.05,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [isScreenFocused, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) pulseAnim.setValue(1);
  }, [reduceMotion]);

  // Camera off while a result screen covers it. iOS uses CameraView's `active`
  // prop; Android does not support it, so the preview is unbound and rebound.
  useEffect(() => {
    if (Platform.OS !== 'android' || isScreenFocused) return;
    cameraRef.current?.pausePreview?.()?.catch?.(() => {});
    return () => {
      cameraRef.current?.resumePreview?.()?.catch?.(() => {});
    };
  }, [isScreenFocused]);

  // iOS sets the torch only when enableTorch changes, not when the session
  // restarts, so the flash goes off with the camera and the icon follows.
  // Android re-applies enableTorch itself each time the camera reopens.
  useEffect(() => {
    if (Platform.OS === 'ios' && !isScreenFocused) setEnableTorch(false);
  }, [isScreenFocused]);

  const getModeTitle = () => {
    switch (mode) {
      case 'barcode':
        return t('scan.barcodeTitle', 'Scan Barcode');
      case 'product':
        return t('scan.productTitle', 'Scan Product');
      case 'receipt':
        return t('scan.receiptTitle', 'Scan Receipt');
      case 'multi':
        return t('fridgeV2.add.photo');
    }
  };

  const getModeHint = () => {
    switch (mode) {
      case 'barcode':
        return t('scan.barcodeHint', 'Align the barcode in the frame');
      case 'product':
        return t('scan.productHint', 'Center the product in the frame');
      case 'receipt':
        return t('scan.receiptHint', 'Capture the entire receipt clearly');
      case 'multi':
        return t('scanV2.shelf_hint');
    }
  };

  const toggleFlash = () => {
    setEnableTorch(current => !current);
  };

  const takePicture = async () => {
    if (!cameraRef.current || isProcessing || !cameraReady) return;

    try {
      setIsProcessing(true);
      
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        base64: false,
      });

      // Process based on mode
      await processImage(photo.uri);
      
    } catch (error: any) {
      console.error('Camera error:', error);
      holoAlert(
        t('scan.error', 'Scan Error'),
        error.message || t('scan.errorMessage', 'Failed to capture image. Please try again.')
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const pickImageFromGallery = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        setIsProcessing(true);
        await processImage(result.assets[0].uri);
      }
    } catch (error: any) {
      console.error('Image picker error:', error);
      holoAlert(
        t('scan.error', 'Error'),
        error.message || t('scan.pickError', 'Failed to pick image')
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const processImage = async (imageUri: string) => {
    setIsAnalyzing(true);
    try {
      // Handle multi-scan mode with AddItemDraft schema
      if (mode === 'multi') {
        const result = await productDetectionService.scanMultipleProducts(imageUri);
        setIsAnalyzing(false);
        
        if (result.drafts.length === 0) {
          holoAlert(
            t('scan.noData', 'No Data'),
            t('scan.noDataMessage', 'Could not extract information. Please try again or enter manually.')
          );
          return;
        }
        
        // Update inventory → Photo: the products are what was used.
        if (route.params?.target === 'consume') {
          if (route.params.append) handBackUsedDrafts(navigation, route.params.appendTo, usedDraftsFromScan(result.drafts));
          else navigation.replace('UsedIngredients', { drafts: usedDraftsFromScan(result.drafts) });
          return;
        }

        // Set multi-scan result in store and navigate to results screen
        useScanStore.getState().setCaptureSource('scan');
        setMultiScanResult(result);
        navigation.navigate('MultiScanResults');
        return;
      }
      
      // Unified scan for barcode / product / receipt using /api/scan
      const result = await productDetectionService.scanItems(imageUri, mode);
      setIsAnalyzing(false);
      setScanResult({
        items: result.items || [],
        boundingBoxes: result.boundingBoxes || [],
        imageUri,
        modelUsed: result.modelUsed,
        fallbackUsed: result.fallbackUsed,
        correlation_id: result.correlation_id,
        annotated_image: result.annotated_image,
      });
      if (!result.items || result.items.length === 0) {
        holoAlert(
          t('scan.noData', 'No Data'),
          t('scan.noDataMessage', 'Could not extract information. Please try again or enter manually.')
        );
      }
    } catch (error: any) {
      setIsAnalyzing(false);
      console.error('Processing error:', error);
      // A refused scan is already explained by the limit toast, in the user's
      // language. Alerting on top of it says the same thing twice and invites a
      // retry that cannot succeed until the allowance resets.
      if (isLimitRefusedError(error)) return;
      holoAlert(
        t('scan.error', 'Scan Error'),
        error.response?.data?.message || error.message || t('scan.processingError', 'Failed to process image. Please try again.')
      );
    }
  };

  // Web fallback
  if (Platform.OS === 'web') {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.backButton}
            >
              <Ionicons name="close" size={28} color={colors.text} />
            </TouchableOpacity>
            <Text style={[textStyles.h2, { color: colors.text }]}>
              {getModeTitle()}
            </Text>
            <View style={{ width: 28 }} />
          </View>

          <View style={styles.webFallback}>
            <Card style={styles.webCard}>
              <Ionicons name="camera-outline" size={64} color={colors.textSecondary} />
              <Text style={[textStyles.h3, { color: colors.text, marginTop: spacing.lg }]}>
                {t('scan.webNotAvailable', 'Camera Not Available')}
              </Text>
              <Text style={[textStyles.body, { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.md }]}>
                {t('scan.webMessage', 'Camera scanning is not available in browser preview. Please use the mobile app to scan barcodes, products, and receipts.')}
              </Text>
              <Button
                title={t('scan.pickFromGallery', 'Pick from Gallery')}
                onPress={pickImageFromGallery}
                style={{ marginTop: spacing.xl }}
              />
              <Button
                title={t('scan.addManually', 'Add Manually')}
                onPress={() => navigation.navigate('AddItem' as never)}
                variant="secondary"
                style={{ marginTop: spacing.md }}
              />
            </Card>
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  // Asking is the first thing this screen does, so anything before an answer is
  // the camera loading. The card is only for a camera the OS will not ask about
  // again — a "Request Permission" button at that point does nothing.
  if (cameraGate !== 'granted') {
    return (
      <ScreenBackground>
        <SafeAreaView style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.backButton}
            >
              <Ionicons name="close" size={28} color={colors.text} />
            </TouchableOpacity>
            <Text style={[textStyles.h2, { color: colors.text }]}>
              {getModeTitle()}
            </Text>
            <View style={{ width: 28 }} />
          </View>

          <View style={styles.webFallback}>
            {cameraGate === 'blocked' ? (
              <PermissionDenied kind="camera" onClose={() => navigation.goBack()} />
            ) : (
              <ActivityIndicator size="large" color={colors.deepTurquoise} />
            )}
          </View>
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        ref={cameraRef}
        style={styles.camera}
        facing="back"
        active={isScreenFocused}
        enableTorch={enableTorch}
        onCameraReady={() => setCameraReady(true)}
      />
      {/* The viewfinder chrome sits in its own layer over the preview.
          expo-camera does not support children inside CameraView, and from
          SDK 57 / RN 0.86 they stop rendering, which left the screen with no
          close, mode or capture buttons. Same column layout as before, now
          filling the camera's bounds from a sibling. */}
      <View style={StyleSheet.absoluteFill}>
        {/* Header */}
        <SafeAreaView style={styles.cameraHeader}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.cameraButton}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            testID="scan-close"
          >
            <Ionicons name="close" size={20} color="#F4F2EC" />
          </TouchableOpacity>
          
          <Text style={styles.cameraTitle}>{getModeTitle()}</Text>
          
          <TouchableOpacity
            onPress={toggleFlash}
            style={styles.cameraButton}
          >
            <Ionicons
              name={enableTorch ? 'flash' : 'flash-off'}
              size={18}
              color={enableTorch ? '#5ED6CB' : '#F4F2EC'}
            />
          </TouchableOpacity>
        </SafeAreaView>

        {/* Scan Frame */}
        <View style={styles.scanFrameContainer}>
          <Animated.View
            style={[
              styles.scanFrame,
              {
                transform: [{ scale: pulseAnim }],
              },
            ]}
          />
        </View>

        {/* Hint Text */}
        <View style={styles.hintContainer}>
          <Text style={styles.hintText}>{getModeHint()}</Text>
        </View>

        {/* Bottom Controls */}
        <SafeAreaView style={styles.bottomControls}>
          {/* Board S-Scan (17 Nov 2026): one quiet segmented row, Shelf ·
              Receipt · Barcode. Shelf is the whole-shelf photo (multi). */}
          <View style={styles.modeSelector} testID="scan-modes">
            {([
              { key: 'multi', label: t('scanV2.shelf'), onPress: () => setMode('multi') },
              { key: 'receipt', label: t('scan.receipt', 'Receipt'), onPress: () => navigation.replace('AddItem', { mode: 'receipt' }) },
              { key: 'barcode', label: t('scan.barcode', 'Barcode'), onPress: () => setMode('barcode') },
            ] as const).map((m) => {
              const active = mode === m.key || (m.key === 'multi' && mode === 'product');
              return (
                <TouchableOpacity
                  key={m.key}
                  onPress={m.onPress}
                  style={[styles.modeButton, active && styles.modeButtonActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  testID={`scan-mode-${m.key}`}
                >
                  {m.key === 'multi' ? <TourAnchor id="scan.multiMode" /> : null}
                  {m.key === 'multi' ? <TourAnchor id="scan.photoMode" /> : null}
                  <Text style={[styles.modeText, active && styles.modeTextActive]}>{m.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Capture Button */}
          <View style={styles.captureContainer}>
            <TouchableOpacity
              onPress={pickImageFromGallery}
              style={styles.galleryButton}
              disabled={isProcessing || isAnalyzing}
            >
              <Ionicons name="images-outline" size={20} color="#F4F2EC" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={takePicture}
              style={styles.captureButton}
              disabled={isProcessing || isAnalyzing || !cameraReady}
            >
              <TourAnchor id="bridge.scan.capture" />
              {isProcessing ? (
                <ActivityIndicator size="large" color={colors.deepTurquoise} />
              ) : (
                <View style={styles.captureButtonInner} />
              )}
            </TouchableOpacity>

            <View style={{ width: 48 }} />
          </View>
        </SafeAreaView>
      </View>
      {/* Results display - hidden in multi mode since it navigates to MultiScanResults */}
      {mode !== 'multi' && scanItemsResult.length > 0 && (
        <View style={styles.resultsContainer}>
          <Card style={styles.resultsCard}>
            <Text style={[textStyles.h3, { color: colors.text, marginBottom: spacing.sm }]}>
              {t('scan.resultsTitle', 'Detected items')}
            </Text>
            {lastImageUri && boundingBoxes.length > 0 && (
              <View style={styles.previewContainer}>
                <ImageBackground source={{ uri: lastImageUri }} style={styles.previewImage} imageStyle={{ borderRadius: 12 }}>
                  {boundingBoxes.map((box, idx) => {
                    if (!box.box || box.box.length === 0) return null;
                    const xs = box.box.map(p => p.x);
                    const ys = box.box.map(p => p.y);
                    const left = Math.min(...xs) * 100;
                    const top = Math.min(...ys) * 100;
                    const right = Math.max(...xs) * 100;
                    const bottom = Math.max(...ys) * 100;
                    const width = right - left;
                    const height = bottom - top;
                    return (
                      <View
                        key={`${box.name}-${idx}`}
                        style={[
                          styles.boxOverlay,
                          {
                            left: `${left}%`,
                            top: `${top}%`,
                            width: `${width}%`,
                            height: `${height}%`,
                          },
                        ]}
                      >
                        <Text style={styles.boxLabel}>{box.name}</Text>
                      </View>
                    );
                  })}
                </ImageBackground>
              </View>
            )}
            {scanItemsResult.map((item, idx) => (
              <View key={`${item.name}-${idx}`} style={styles.resultRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[textStyles.body, { color: colors.text }]}>
                    {getTranslatedName(item.name)} · {item.quantity}
                  </Text>
                  <Text style={[textStyles.caption, { color: colors.textSecondary }]}>
                    {t('scan.macros', 'Kcal {cal} • P {p}g • F {f}g • C {c}g', {
                      cal: item.nutrition?.calories ?? '—',
                      p: item.nutrition?.protein ?? '—',
                      f: item.nutrition?.fat ?? '—',
                      c: item.nutrition?.carbs ?? '—',
                    })}
                  </Text>
                </View>
                <Text style={[textStyles.caption, { color: colors.textSecondary }]}>
                  {item.estimated_price || ''}
                </Text>
              </View>
            ))}
          </Card>
        </View>
      )}

      {/* Holo analyzing loading overlay */}
      <HoloScanLoadingOverlay visible={isAnalyzing} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  backButton: {
    padding: spacing.sm,
  },
  webFallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
  },
  webCard: {
    alignItems: 'center',
    padding: spacing.xl,
  },
  camera: {
    flex: 1,
  },
  cameraHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  cameraButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(11,12,12,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  cameraTitle: { color: '#F4F2EC', fontSize: 16, fontWeight: '600', letterSpacing: -0.1 },
  scanFrameContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', alignSelf: 'stretch' },
  scanFrame: { width: '80%', aspectRatio: 1, borderWidth: 1.5, borderColor: '#2EC4B6', borderRadius: 28, backgroundColor: 'rgba(46,196,182,0.04)', shadowColor: '#2EC4B6', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } },
  hintContainer: { paddingHorizontal: 32, paddingVertical: 14 },
  hintText: { color: 'rgba(244,242,236,0.88)', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  bottomControls: { paddingBottom: 18 },
  modeSelector: { flexDirection: 'row', marginHorizontal: 40, padding: 4, borderRadius: 999, backgroundColor: 'rgba(11,12,12,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  modeButton: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 999 },
  modeButtonActive: { backgroundColor: 'rgba(46,196,182,0.22)', borderWidth: 1, borderColor: 'rgba(46,196,182,0.55)' },
  modeText: { color: 'rgba(244,242,236,0.55)', fontSize: 13, fontWeight: '500' },
  modeTextActive: { color: '#F4F2EC', fontWeight: '600' },
  captureContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 40, paddingTop: 26 },
  galleryButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(11,12,12,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  captureButton: { width: 78, height: 78, borderRadius: 39, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#F4F2EC', backgroundColor: 'transparent' },
  captureButtonInner: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#F4F2EC' },
  resultsContainer: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing['4xl'],
  },
  resultsCard: {
    borderRadius: 16,
    padding: spacing.lg,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  previewContainer: {
    width: '100%',
    height: 200,
    marginBottom: spacing.md,
  },
  previewImage: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  boxOverlay: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#3fc5b7',
    borderRadius: 8,
    backgroundColor: 'rgba(63, 197, 183, 0.15)',
  },
  boxLabel: {
    ...textStyles.caption,
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderTopLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
});
