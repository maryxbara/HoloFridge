/**
 * The main Holo chat's history, as a route.
 *
 * The list itself is shared with the recipe and shopping panels; what belongs
 * here is only what "open" and "new chat" mean for the main chat: restore into
 * the chat store, then go back to the screen that is now showing it.
 *
 * The topic chats are listed here too, grouped by topic. Opening one of those
 * belongs to its topic chat, so it replaces this screen with that chat rather
 * than loading it into the main one.
 */

import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { useChatStore } from '@/store/useChatStore';
import { chatService, type ChatConversationSummary } from '@/services/chatService';
import { ChatHistoryPanel } from '@/components/holo/ChatHistoryPanel';
import { isChatTopic } from '@/holo/topics';
import { isFeatureEnabled } from '@/services/featureFlags';

export const HoloChatHistoryScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const startNewChat = useChatStore((state) => state.startNewChat);

  const handleOpen = React.useCallback(
    async (conversationId: string, conversation: ChatConversationSummary) => {
      if (isChatTopic(conversation.topic)) {
        navigation.replace('HoloTopicChat', { topic: conversation.topic, conversationId });
        return true;
      }
      const opened = await chatService.openConversation(conversationId);
      if (opened) navigation.goBack();
      return opened;
    },
    [navigation]
  );

  const handleNewChat = React.useCallback(() => {
    startNewChat();
    navigation.goBack();
  }, [startNewChat, navigation]);

  return (
    <ChatHistoryPanel
      scope="main"
      groupByTopic
      // Chat v2 look ("Your chats") together with the topic cards.
      variant={isFeatureEnabled('chat_topics') ? 'v2' : 'legacy'}
      onOpen={handleOpen}
      onNewChat={handleNewChat}
      onBack={() => navigation.goBack()}
    />
  );
};
