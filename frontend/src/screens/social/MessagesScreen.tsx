/**
 * Messages Screen
 * User-to-user messaging with GPT responses for example users
 */

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { useHideKeyboardBar } from '@/components/ui/KeyboardBar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { spacing, textStyles } from '@/theme';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

interface Message {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string;
  is_read: boolean;
  created_at: string;
  sender?: {
    id: string;
    username?: string;
    full_name?: string;
    avatar_url?: string;
  };
}

interface RouteParams {
  userId?: string;
  username?: string;
}

export const MessagesScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute();
  const theme = useTheme();
  const colors = theme.colors;
  const { session } = useAuthStore();
  const { userId, username } = (route.params as RouteParams) || {};

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<FlatList<Message>>();

  useEffect(() => {
    if (userId) {
      loadConversation();
    }
  }, [userId]);

  const loadConversation = async () => {
    if (!userId || !session?.access_token) return;

    try {
      setIsLoading(true);
      const response = await apiClient.get<Message[]>(
        `/api/messages/conversation/${userId}`,
        session.access_token
      );

      if (response.success && response.data) {
        setMessages(Array.isArray(response.data) ? response.data : []);
        // Scroll to bottom
        setTimeout(() => {
          scrollRef.current?.scrollToEnd({ animated: false });
        }, 100);
      }
    } catch (error) {
      console.error('Failed to load conversation:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const sendMessage = async () => {
    if (!inputText.trim() || !userId || !session?.access_token || isSending) return;

    const messageContent = inputText.trim();
    setInputText('');
    setIsSending(true);

    // Optimistically add user message
    const tempMessage: Message = {
      id: `temp-${Date.now()}`,
      sender_id: session.user.id,
      recipient_id: userId,
      content: messageContent,
      is_read: false,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempMessage]);

    try {
      const response = await apiClient.post(
        '/api/messages',
        {
          recipientId: userId,
          content: messageContent,
        },
        session.access_token
      );

      if (response.success) {
        // Reload conversation to get both messages (user + GPT response if example user)
        await loadConversation();
      } else {
        // Remove temp message on error
        setMessages((prev) => prev.filter((m) => m.id !== tempMessage.id));
      }
    } catch (error) {
      console.error('Failed to send message:', error);
      // Remove temp message on error
      setMessages((prev) => prev.filter((m) => m.id !== tempMessage.id));
    } finally {
      setIsSending(false);
    }
  };

  const renderMessage = useCallback(({ item }: { item: Message }) => {
    return (
      <MessageItemMemoized
        message={item}
        isOwnMessage={item.sender_id === session?.user.id}
        colors={colors}
      />
    );
  }, [session?.user.id, colors]);

  // This composer already sits above the keyboard with its own send button, so
  // the global ✓ bar would stack a second, duplicate input row on top of it.
  const [isInputFocused, setIsInputFocused] = useState(false);
  useHideKeyboardBar(isInputFocused);

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {username ? `@${username}` : 'Messages'}
          </Text>
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.deepTurquoise} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          {username ? `@${username}` : 'Messages'}
        </Text>
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <FlatList
          ref={scrollRef}
          data={messages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.messagesList}
          onContentSizeChange={(width, height) => {
            scrollRef.current?.scrollToEnd({ animated: true });
            scrollProps.onContentSizeChange(width, height);
          }}
          onScroll={scrollProps.onScroll}
          onScrollBeginDrag={scrollProps.onScrollBeginDrag}
          onScrollEndDrag={scrollProps.onScrollEndDrag}
          onMomentumScrollEnd={scrollProps.onMomentumScrollEnd}
          onTouchMove={scrollProps.onTouchMove}
          scrollEventThrottle={scrollProps.scrollEventThrottle}
          onLayout={scrollProps.onLayout}
          // Performance optimizations
          removeClippedSubviews={Platform.OS !== 'web'}
          maxToRenderPerBatch={8}
          updateCellsBatchingPeriod={60}
          initialNumToRender={12}
          windowSize={9}
          inverted={false}
          maintainVisibleContentPosition={{
            minIndexForVisible: 0,
          }}
        />

        <View
          style={[
            styles.inputContainer,
            {
              backgroundColor: colors.scheme === 'light' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.05)',
              borderTopColor: colors.divider,
            },
          ]}
        >
          <TextInput
            style={[styles.input, { color: colors.text }]}
            placeholder={t('social.messages.placeholder')}
            placeholderTextColor={colors.textSecondary}
            value={inputText}
            onChangeText={setInputText}
            onFocus={() => setIsInputFocused(true)}
            onBlur={() => setIsInputFocused(false)}
            multiline
            maxLength={500}
          />
          <TouchableOpacity
            onPress={sendMessage}
            disabled={!inputText.trim() || isSending}
            style={[
              styles.sendButton,
              {
                backgroundColor: inputText.trim() && !isSending ? colors.deepTurquoise : colors.divider,
                opacity: inputText.trim() && !isSending ? 1 : 0.5,
              },
            ]}
          >
            {isSending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={20} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </View>

        <ScrollArrows {...arrowProps} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

// Memoized message item for better performance
interface MessageItemMemoizedProps {
  message: Message;
  isOwnMessage: boolean;
  colors: any;
}

const MessageItemMemoized = React.memo<MessageItemMemoizedProps>(
  ({ message, isOwnMessage, colors }) => {
    const isLight = colors.scheme === 'light';

    return (
      <View
        style={[
          styles.messageContainer,
          isOwnMessage ? styles.ownMessage : styles.otherMessage,
        ]}
      >
        <View
          style={[
            styles.messageBubble,
            {
              backgroundColor: isOwnMessage
                ? colors.deepTurquoise
                : isLight
                ? 'rgba(0, 0, 0, 0.05)'
                : 'rgba(255, 255, 255, 0.1)',
            },
          ]}
        >
          <Text
            style={[
              styles.messageText,
              { color: isOwnMessage ? '#FFFFFF' : colors.text },
            ]}
          >
            {message.content}
          </Text>
          <Text
            style={[
              styles.messageTime,
              { color: isOwnMessage ? 'rgba(255, 255, 255, 0.7)' : colors.textSecondary },
            ]}
          >
            {new Date(message.created_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </Text>
        </View>
      </View>
    );
  },
  (prevProps, nextProps) => {
    // Only re-render if message content or status changes
    return (
      prevProps.message.id === nextProps.message.id &&
      prevProps.message.content === nextProps.message.content &&
      prevProps.isOwnMessage === nextProps.isOwnMessage
    );
  }
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(128, 128, 128, 0.2)',
  },
  backButton: {
    marginRight: spacing.base,
  },
  headerTitle: {
    ...textStyles.h3,
    fontWeight: '600',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyboardView: {
    flex: 1,
  },
  messagesList: {
    padding: spacing.lg,
    paddingBottom: spacing['2xl'],
  },
  messageContainer: {
    marginBottom: spacing.base,
  },
  ownMessage: {
    alignItems: 'flex-end',
  },
  otherMessage: {
    alignItems: 'flex-start',
  },
  messageBubble: {
    maxWidth: '80%',
    padding: spacing.base,
    borderRadius: 16,
  },
  messageText: {
    ...textStyles.body,
    marginBottom: spacing.xs / 2,
  },
  messageTime: {
    ...textStyles.caption,
    fontSize: 10,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    ...textStyles.body,
    maxHeight: 100,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderRadius: 20,
    marginRight: spacing.base,
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
