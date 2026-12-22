/**
 * Quick Reply Chips Component
 * Shows contextual quick reply options for common follow-ups
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity as RNTouchableOpacity, ScrollView as RNScrollView, Platform } from 'react-native';
import { ScrollView as GHScrollView, TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';

// Use gesture handler components on Android for better touch handling
const ScrollView = Platform.OS === 'android' ? GHScrollView : RNScrollView;
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

export interface QuickReply {
  id: string;
  text: string;
  icon?: string;
}

export interface QuickReplyChipsProps {
  replies: QuickReply[];
  onSelect: (reply: QuickReply) => void;
  testID?: string;
}

export const QuickReplyChips: React.FC<QuickReplyChipsProps> = ({ replies, onSelect, testID }) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  if (replies.length === 0) {
    return null;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.container}
      style={styles.scrollView}
      testID={testID}
    >
      {replies.map((reply) => (
        <TouchableOpacity
          key={reply.id}
          testID={testID ? `${testID}-${reply.id}` : undefined}
          accessibilityRole="button"
          style={[
            styles.chip,
            {
              backgroundColor: isLight
                ? 'rgba(50, 192, 181, 0.1)'
                : 'rgba(50, 192, 181, 0.2)',
              borderColor: colors.deepTurquoise,
            },
          ]}
          onPress={() => onSelect(reply)}
          activeOpacity={0.7}
        >
          <Text style={[styles.chipText, { color: colors.deepTurquoise }]}>
            {reply.text}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
};

/**
 * Generate contextual quick replies based on message context
 */
export function generateQuickReplies(
  lastMessage: string,
  hasInventory: boolean,
  hasExpiring: boolean
): QuickReply[] {
  const lowerMessage = lastMessage.toLowerCase();
  const replies: QuickReply[] = [];

  // After expiring items query
  if (lowerMessage.includes('expir')) {
    if (hasExpiring) {
      replies.push(
        { id: 'recipes-expiring', text: 'Suggest recipes' },
        { id: 'what-to-cook', text: 'What should I cook?' }
      );
    }
    replies.push({ id: 'add-item', text: 'Add items' });
  }

  // After recipe query
  else if (lowerMessage.includes('recipe') || lowerMessage.includes('cook')) {
    replies.push(
      { id: 'generate-recipe', text: 'Generate recipe' },
      { id: 'different-meal', text: 'Different meal type' },
      { id: 'dietary-filter', text: 'Filter by diet' }
    );
  }

  // After shopping list query
  else if (lowerMessage.includes('shopping') || lowerMessage.includes('list')) {
    replies.push(
      { id: 'add-to-list', text: 'Add items' },
      { id: 'view-list', text: 'View list' },
      { id: 'organize-aisles', text: 'Organize by aisle' }
    );
  }

  // After storage query
  else if (lowerMessage.includes('storage') || lowerMessage.includes('store')) {
    replies.push(
      { id: 'fridge-tips', text: 'Fridge tips' },
      { id: 'freezer-tips', text: 'Freezer tips' },
      { id: 'pantry-tips', text: 'Pantry tips' }
    );
  }

  // After greeting
  else if (lowerMessage.includes('hello') || lowerMessage.includes('hi')) {
    if (hasExpiring) {
      replies.push({ id: 'check-expiring', text: 'Check expiring items' });
    }
    if (hasInventory) {
      replies.push({ id: 'suggest-meal', text: 'Suggest a meal' });
    }
    replies.push(
      { id: 'what-can-you-do', text: 'What can you do?' },
      { id: 'add-items', text: 'Add items' }
    );
  }

  // Default suggestions if no specific context
  else if (replies.length === 0) {
    if (hasExpiring) {
      replies.push({ id: 'check-expiring', text: 'Expiring items' });
    }
    if (hasInventory) {
      replies.push({ id: 'find-recipes', text: 'Find recipes' });
    }
    replies.push({ id: 'help', text: 'Help' });
  }

  return replies.slice(0, 4); // Limit to 4 chips for clean UI
}

const styles = StyleSheet.create({
  scrollView: {
    marginVertical: spacing.sm,
  },
  container: {
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  chip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: spacing.sm,
  },
  chipText: {
    ...textStyles.body,
    fontSize: 14,
    fontWeight: '500',
  },
});

