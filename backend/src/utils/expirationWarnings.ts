/**
 * Expiration Warning System
 * Generates warnings and alerts for expiring items
 */

import type { ExpirationPrediction } from '../services/expirationService.js';

export interface ExpirationWarning {
  type: 'use_soon' | 'high_spoilage_risk' | 'expired' | 'unsafe' | 'freezer_suggestion';
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  actionRequired: boolean;
  daysUntilExpiry?: number;
}

/**
 * Generate warnings based on expiration prediction
 */
export function generateExpirationWarnings(
  prediction: ExpirationPrediction,
  currentDate: Date = new Date()
): ExpirationWarning[] {
  const warnings: ExpirationWarning[] = [];

  if (!prediction.estimatedExpirationDate) {
    return warnings;
  }

  const expirationDate = new Date(prediction.estimatedExpirationDate);
  const daysUntilExpiry = Math.ceil(
    (expirationDate.getTime() - currentDate.getTime()) / (1000 * 60 * 60 * 24)
  );

  // Expired items
  if (daysUntilExpiry < 0) {
    warnings.push({
      type: 'expired',
      severity: 'critical',
      message: `${prediction.name} has expired. Check for spoilage before consuming.`,
      actionRequired: true,
      daysUntilExpiry,
    });

    // Check spoilage risk for expired items
    if (prediction.spoilageRisk === 'high' || prediction.spoilageRisk === 'critical') {
      warnings.push({
        type: 'unsafe',
        severity: 'critical',
        message: `${prediction.name} shows high spoilage risk. Do not consume.`,
        actionRequired: true,
        daysUntilExpiry,
      });
    }
  }
  // Expiring soon (within 3 days)
  else if (daysUntilExpiry <= 3) {
    warnings.push({
      type: 'use_soon',
      severity: daysUntilExpiry <= 1 ? 'high' : 'medium',
      message: `${prediction.name} expires in ${daysUntilExpiry} day${daysUntilExpiry !== 1 ? 's' : ''}. Use soon!`,
      actionRequired: true,
      daysUntilExpiry,
    });
  }

  // High spoilage risk (Premium only)
  if (prediction.spoilageRisk === 'high' || prediction.spoilageRisk === 'critical') {
    warnings.push({
      type: 'high_spoilage_risk',
      severity: prediction.spoilageRisk === 'critical' ? 'critical' : 'high',
      message: `${prediction.name} has ${prediction.spoilageRisk} spoilage risk. ${prediction.storageAdvice || 'Check storage conditions.'}`,
      actionRequired: true,
      daysUntilExpiry,
    });
  }

  // Freezer suggestion for items that can be frozen
  if (
    prediction.storageAdvice &&
    prediction.storageAdvice.toLowerCase().includes('freezer') &&
    daysUntilExpiry > 0 &&
    daysUntilExpiry <= 7
  ) {
    warnings.push({
      type: 'freezer_suggestion',
      severity: 'low',
      message: `Consider moving ${prediction.name} to freezer to extend lifespan.`,
      actionRequired: false,
      daysUntilExpiry,
    });
  }

  // Low freshness score warning (Premium only)
  if (prediction.freshnessScore !== null && prediction.freshnessScore < 40) {
    warnings.push({
      type: 'high_spoilage_risk',
      severity: prediction.freshnessScore < 20 ? 'high' : 'medium',
      message: `${prediction.name} has low freshness score (${prediction.freshnessScore}/100). ${prediction.storageAdvice || 'Use soon or discard.'}`,
      actionRequired: true,
      daysUntilExpiry,
    });
  }

  return warnings;
}

/**
 * Get warning summary for display
 */
export function getWarningSummary(warnings: ExpirationWarning[]): {
  critical: number;
  high: number;
  medium: number;
  low: number;
  total: number;
} {
  return {
    critical: warnings.filter(w => w.severity === 'critical').length,
    high: warnings.filter(w => w.severity === 'high').length,
    medium: warnings.filter(w => w.severity === 'medium').length,
    low: warnings.filter(w => w.severity === 'low').length,
    total: warnings.length,
  };
}

/**
 * Filter warnings by tier
 * Guest: Only generic banners
 * Free: Basic safety alerts
 * Premium: All warnings including detailed suggestions
 */
export function filterWarningsByTier(
  warnings: ExpirationWarning[],
  userTier: 'guest' | 'free' | 'premium'
): ExpirationWarning[] {
  if (userTier === 'guest') {
    // Guest: Only critical expired/unsafe warnings
    return warnings.filter(
      w => w.type === 'expired' || w.type === 'unsafe'
    );
  }

  if (userTier === 'free') {
    // Free: Critical and high severity warnings, no freezer suggestions
    return warnings.filter(
      w => w.severity === 'critical' || w.severity === 'high'
    ).filter(w => w.type !== 'freezer_suggestion');
  }

  // Premium: All warnings
  return warnings;
}

