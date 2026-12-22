/**
 * Recipe Message Card
 * Structured, premium recipe display for Holo chat
 * Follows Apple-level UX principles: calm, fast, zero chaos
 */

import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, Image, ActivityIndicator } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { CHAT_CARD_SURFACE_LIGHT } from '@/utils/glassmorphism';
import { spacing, textStyles } from '@/theme';

interface RecipeMessageCardProps {
  content: string;
  imageUrl?: string;
  isStreaming?: boolean;
}

interface ParsedRecipe {
  title?: string;
  intro?: string;
  ingredients?: string[];
  steps?: string[];
  nutrition?: string;
}

/**
 * Parse structured recipe from message content
 */
function parseRecipe(content: string): ParsedRecipe {
  const lines = content.split('\n').filter(line => line.trim());
  const recipe: ParsedRecipe = {};
  
  let currentSection: 'title' | 'intro' | 'ingredients' | 'steps' | 'nutrition' | null = null;
  
  for (const line of lines) {
    const trimmed = line.trim();
    
    // Detect title (first line or line with emoji)
    if (!recipe.title && (trimmed.includes('🍝') || trimmed.includes('🍗') || trimmed.includes('🥗'))) {
      recipe.title = trimmed;
      continue;
    }
    
    // Detect sections
    if (trimmed.toLowerCase().startsWith('ingredients:')) {
      currentSection = 'ingredients';
      recipe.ingredients = [];
      continue;
    }
    
    if (trimmed.toLowerCase().startsWith('steps:')) {
      currentSection = 'steps';
      recipe.steps = [];
      continue;
    }
    
    if (trimmed.toLowerCase().includes('nutrition') || trimmed.toLowerCase().includes('kcal')) {
      currentSection = 'nutrition';
      recipe.nutrition = trimmed;
      continue;
    }
    
    // Parse content based on current section
    if (currentSection === 'ingredients' && (trimmed.startsWith('•') || trimmed.startsWith('-'))) {
      recipe.ingredients?.push(trimmed.replace(/^[•\-]\s*/, ''));
    } else if (currentSection === 'steps' && /^\d+\./.test(trimmed)) {
      recipe.steps?.push(trimmed);
    } else if (!currentSection && !recipe.intro && !recipe.title) {
      recipe.title = trimmed;
    } else if (!currentSection && recipe.title && !recipe.intro) {
      recipe.intro = trimmed;
    }
  }
  
  return recipe;
}

export const RecipeMessageCard: React.FC<RecipeMessageCardProps> = ({
  content,
  imageUrl,
  isStreaming = false,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const { t } = useTranslation();
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  
  const recipe = useMemo(() => parseRecipe(content), [content]);
  const hasStructure = recipe.title || recipe.ingredients || recipe.steps;
  
  // If no structure detected, render as plain text
  if (!hasStructure) {
    return (
      <View style={[styles.plainCard, { backgroundColor: isLight ? 'rgba(166, 245, 232, 0.45)' : 'rgba(166, 245, 232, 0.2)' }]}>
        <Text style={[styles.plainText, { color: isLight ? '#0D3B3C' : '#FFFFFF' }]}>
          {content}
        </Text>
      </View>
    );
  }
  
  return (
    <View
      style={[
        styles.recipeCard,
        isLight
          ? CHAT_CARD_SURFACE_LIGHT
          : { backgroundColor: 'rgba(0, 0, 0, 0.6)' },
      ]}
    >
      {/* Image Section - Non-blocking */}
      {imageUrl && !imageError && (
        <View style={styles.imageContainer}>
          {!imageLoaded && (
            <View style={[styles.imagePlaceholder, { backgroundColor: isLight ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.1)' }]}>
              <ActivityIndicator size="small" color={colors.deepTurquoise} />
            </View>
          )}
          <Image
            source={{ uri: imageUrl }}
            style={[styles.image, { opacity: imageLoaded ? 1 : 0 }]}
            onLoad={() => setImageLoaded(true)}
            onError={() => setImageError(true)}
          />
        </View>
      )}
      
      {/* Title */}
      {recipe.title && (
        <Text style={[styles.title, { color: colors.text }]}>
          {recipe.title}
        </Text>
      )}
      
      {/* Intro */}
      {recipe.intro && (
        <Text style={[styles.intro, { color: colors.textSecondary }]}>
          {recipe.intro}
        </Text>
      )}
      
      {/* Ingredients */}
      {recipe.ingredients && recipe.ingredients.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.deepTurquoise }]}>
            {t('recipes.ingredients')}
          </Text>
          {recipe.ingredients.map((ingredient, index) => (
            <Text key={index} style={[styles.ingredient, { color: colors.text }]}>
              • {ingredient}
            </Text>
          ))}
        </View>
      )}
      
      {/* Steps */}
      {recipe.steps && recipe.steps.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.deepTurquoise }]}>
            {t('recipes.steps')}
          </Text>
          {recipe.steps.map((step, index) => (
            <Text key={index} style={[styles.step, { color: colors.text }]}>
              {step}
            </Text>
          ))}
        </View>
      )}
      
      {/* Nutrition */}
      {recipe.nutrition && (
        <View style={[styles.nutritionBadge, { backgroundColor: isLight ? 'rgba(50, 192, 181, 0.1)' : 'rgba(50, 192, 181, 0.2)' }]}>
          <Text style={[styles.nutrition, { color: colors.deepTurquoise }]}>
            {recipe.nutrition}
          </Text>
        </View>
      )}
      
      {/* Streaming indicator */}
      {isStreaming && (
        <View style={styles.streamingIndicator}>
          <ActivityIndicator size="small" color={colors.deepTurquoise} />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  recipeCard: {
    borderRadius: 20,
    padding: spacing.xl,
    marginBottom: spacing.md,
    alignSelf: 'flex-start',
    maxWidth: '90%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  plainCard: {
    borderRadius: 20,
    padding: spacing.lg,
    marginBottom: spacing.sm,
    alignSelf: 'flex-start',
    maxWidth: '85%',
  },
  plainText: {
    fontSize: 15,
    lineHeight: 22,
  },
  imageContainer: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    marginBottom: spacing.lg,
    overflow: 'hidden',
  },
  imagePlaceholder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  title: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: spacing.sm,
    lineHeight: 26,
  },
  intro: {
    ...textStyles.body,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: spacing.lg,
    opacity: 0.8,
  },
  section: {
    marginBottom: spacing.lg,
  },
  sectionTitle: {
    ...textStyles.h3,
    fontSize: 16,
    fontWeight: '600',
    marginBottom: spacing.sm,
    letterSpacing: 0.5,
  },
  ingredient: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: spacing.xs,
    paddingLeft: spacing.xs,
  },
  step: {
    fontSize: 14,
    lineHeight: 22,
    marginBottom: spacing.sm,
  },
  nutritionBadge: {
    borderRadius: 12,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  nutrition: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  streamingIndicator: {
    marginTop: spacing.md,
    alignItems: 'center',
  },
});

