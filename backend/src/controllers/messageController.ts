/**
 * Message Controller
 * Handles user-to-user messaging, including GPT responses for example users
 */

import { Response } from 'express';
import { supabase } from '../config/supabase.js';
import { chatService, getMockUserResponse } from '../services/chatService.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { canMakePaidCall } from '../utils/paidCallGuard.js';
import { withAiUsageAttribution } from '../utils/aiUsageContext.js';
import { isSupportedLanguage, type SupportedLanguageCode } from '../utils/languageDetection.js';
import { resolveLanguage } from './scanLang.js';

/** What a demo persona's reply is attributed to in the ledger. */
const EXAMPLE_USER_CHAT_FEATURE_KEY = 'chat.example_user';

/**
 * A persona that simply goes quiet reads as a broken feature, and a 403 would
 * strand the sender mid-thread, so the refusal is the reply.
 *
 * These stay server-side rather than joining `aiConsent.*` in the app bundle
 * because the line is persisted as the persona's message body, not rendered
 * from a key. Once written it is an ordinary row in `user_messages`, so the
 * language has to be chosen here, at write time.
 */
const AI_CONSENT_FALLBACK: Record<SupportedLanguageCode, string> = {
  en: "I'd love to chat! Turn on AI features in Profile → Privacy and message me again.",
  de: 'Ich würde gern plaudern! Aktiviere KI-Funktionen unter Profil → Datenschutz und schreib mir noch einmal.',
  fr: "J'adorerais discuter ! Activez les fonctions IA dans Profil → Confidentialité et réécrivez-moi.",
  es: '¡Me encantaría charlar! Activa las funciones de IA en Perfil → Privacidad y vuelve a escribirme.',
  it: 'Mi piacerebbe chiacchierare! Attiva le funzioni IA in Profilo → Privacy e riscrivimi.',
  pt: 'Adorava conversar! Ative as funções de IA em Perfil → Privacidade e escreva-me de novo.',
  nl: 'Ik klets graag! Zet AI-functies aan via Profiel → Privacy en stuur me nog een berichtje.',
  da: 'Jeg vil gerne snakke! Slå AI-funktioner til under Profil → Privatliv og skriv til mig igen.',
  sv: 'Jag pratar gärna! Slå på AI-funktioner under Profil → Integritet och skriv till mig igen.',
  fi: 'Juttelisin mielelläni! Ota tekoälytoiminnot käyttöön kohdassa Profiili → Tietosuoja ja kirjoita minulle uudelleen.',
  pl: 'Chętnie pogadam! Włącz funkcje AI w Profil → Prywatność i napisz do mnie jeszcze raz.',
  lt: 'Mielai pabendraučiau! Įjunkite AI funkcijas skiltyje Profilis → Privatumas ir parašykite man dar kartą.',
  ro: 'Mi-ar plăcea să vorbim! Activează funcțiile AI în Profil → Confidențialitate și scrie-mi din nou.',
  ru: 'С радостью поболтаю! Включите ИИ-функции в Профиль → Конфиденциальность и напишите мне снова.',
  ua: 'Залюбки поспілкуюся! Увімкніть ШІ-функції в Профіль → Приватність і напишіть мені ще раз.',
};

/** A language we carry no line for reads as English rather than as silence. */
function aiConsentFallbackFor(language: string): string {
  return isSupportedLanguage(language) ? AI_CONSENT_FALLBACK[language] : AI_CONSENT_FALLBACK.en;
}

export const messageController = {
  // Send a message to another user
  sendMessage: async (req: AuthRequest, res: Response) => {
    try {
      const { recipientId, content } = req.body;

      if (!recipientId || !content || typeof content !== 'string' || content.trim().length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Recipient ID and message content are required',
        });
      }

      // Check if recipient exists
      const { data: recipient, error: recipientError } = await supabase
        .from('users')
        .select('id, is_example_user, personality, username, full_name')
        .eq('id', recipientId)
        .single();

      if (recipientError || !recipient) {
        return res.status(404).json({
          success: false,
          message: 'Recipient not found',
        });
      }

      // Save user message
      const { data: message, error: messageError } = await supabase
        .from('user_messages')
        .insert({
          sender_id: req.user!.id,
          recipient_id: recipientId,
          content: content.trim(),
        })
        .select()
        .single();

      if (messageError) throw messageError;

      // If recipient is an example user, generate GPT response.
      // Messaging a real person never reaches a model and is untouched by any of
      // the checks below.
      if (recipient.is_example_user) {
        try {
          const userId = req.user!.id;
          const personality = (recipient.personality || 'caring') as 'happy' | 'caring' | 'funny' | 'serious' | 'inspired';

          // What goes to OpenAI here is the sender's own typed message and the
          // last ten turns of the thread, so this is a model call like any other
          // and answers to the same consent. Checked before the history read, so
          // a declined user's conversation is never even assembled. A lookup that
          // fails counts as "no".
          const aiConsented = await hasAiConsent(userId);

          let response: string;

          if (!aiConsented) {
            // `user_settings.language` first, same source of truth as every
            // other localized reply (see scanLang.resolveLanguage).
            response = aiConsentFallbackFor(await resolveLanguage(req));
          } else {
            // Get conversation history
            const { data: history } = await supabase
              .from('user_messages')
              .select('sender_id, content, created_at')
              .or(`and(sender_id.eq.${userId},recipient_id.eq.${recipientId}),and(sender_id.eq.${recipientId},recipient_id.eq.${userId})`)
              .order('created_at', { ascending: true })
              .limit(10);

            // Build context for GPT
            // The sender's account name is deliberately not in this prompt: it went
            // to OpenAI purely so a demo persona could say "hi <name>", and the
            // Privacy Policy promises no account name reaches an AI provider.
            const contextPrompt = `You are ${recipient.full_name || recipient.username}, ${getPersonalityDescription(personality)}. A user is messaging you. Respond naturally as ${recipient.full_name || recipient.username} would, staying in character. Keep responses concise (1-3 sentences).`;

            // The paid-call guard this path never had. The attribution wrapper is
            // what gives the guard a user and a plan to judge — without it the
            // spend lands under 'ai.unattributed' and no ceiling applies. A
            // refusal (plan, cap or rate) answers from the deterministic persona
            // lines rather than leaving the thread silent.
            response = await withAiUsageAttribution(
              { userId, featureKey: EXAMPLE_USER_CHAT_FEATURE_KEY },
              async () =>
                (await canMakePaidCall(EXAMPLE_USER_CHAT_FEATURE_KEY))
                  ? chatService.getResponseForUser(content.trim(), personality, contextPrompt, history || [])
                  : getMockUserResponse(content.trim(), personality),
            );
          }

          // Save the reply as a message from the example user
          const { error: responseError } = await supabase
            .from('user_messages')
            .insert({
              sender_id: recipientId,
              recipient_id: req.user!.id,
              content: response,
            });

          if (responseError) {
            console.error('Error saving GPT response:', responseError);
          }

          return res.json({
            success: true,
            data: {
              message,
              autoResponse: response,
            },
          });
        } catch (gptError: any) {
          console.error('Error generating GPT response:', gptError);
          // Still return success for the user message even if GPT fails
          return res.json({
            success: true,
            data: { message },
            warning: 'Message sent, but auto-response failed',
          });
        }
      }

      res.json({
        success: true,
        data: { message },
      });
    } catch (error: any) {
      console.error('Message controller error:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to send message',
      });
    }
  },

  // Get conversation with a user
  getConversation: async (req: AuthRequest, res: Response) => {
    try {
      const { userId } = req.params;

      if (!userId) {
        return res.status(400).json({
          success: false,
          message: 'User ID is required',
        });
      }

      // Get messages where current user is sender or recipient, and other user is the other party
      const { data: messages, error } = await supabase
        .from('user_messages')
        .select(`
          *,
          sender:users!user_messages_sender_id_fkey(id, username, full_name, avatar_url),
          recipient:users!user_messages_recipient_id_fkey(id, username, full_name, avatar_url)
        `)
        .or(`and(sender_id.eq.${req.user!.id},recipient_id.eq.${userId}),and(sender_id.eq.${userId},recipient_id.eq.${req.user!.id})`)
        .order('created_at', { ascending: true });

      if (error) throw error;

      // Mark messages as read
      await supabase
        .from('user_messages')
        .update({ is_read: true })
        .eq('recipient_id', req.user!.id)
        .eq('sender_id', userId)
        .eq('is_read', false);

      res.json({
        success: true,
        data: messages || [],
      });
    } catch (error: any) {
      console.error('Error fetching conversation:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch conversation',
      });
    }
  },

  // Get all conversations for current user
  getConversations: async (req: AuthRequest, res: Response) => {
    try {
      // Get all messages where current user is sender or recipient
      const { data: messages, error } = await supabase
        .from('user_messages')
        .select(`
          *,
          sender:users!user_messages_sender_id_fkey(id, username, full_name, avatar_url),
          recipient:users!user_messages_recipient_id_fkey(id, username, full_name, avatar_url)
        `)
        .or(`sender_id.eq.${req.user!.id},recipient_id.eq.${req.user!.id}`)
        .order('created_at', { ascending: false });

      if (error) throw error;

      // Group by conversation partner
      const conversations = new Map();
      messages?.forEach((msg: any) => {
        const partnerId = msg.sender_id === req.user!.id ? msg.recipient_id : msg.sender_id;
        const partner = msg.sender_id === req.user!.id ? msg.recipient : msg.sender;
        
        if (!conversations.has(partnerId)) {
          conversations.set(partnerId, {
            userId: partnerId,
            user: partner,
            lastMessage: msg,
            unreadCount: 0,
          });
        }
        
        const conv = conversations.get(partnerId);
        if (msg.created_at > conv.lastMessage.created_at) {
          conv.lastMessage = msg;
        }
        if (!msg.is_read && msg.recipient_id === req.user!.id) {
          conv.unreadCount++;
        }
      });

      res.json({
        success: true,
        data: Array.from(conversations.values()),
      });
    } catch (error: any) {
      console.error('Error fetching conversations:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch conversations',
      });
    }
  },
};

function getPersonalityDescription(personality: string): string {
  const descriptions: Record<string, string> = {
    happy: 'a cheerful and enthusiastic person who loves sharing cooking tips',
    caring: 'a warm and caring person who enjoys helping others with food and kitchen organization',
    funny: 'a witty and humorous person who makes cooking fun',
    serious: 'a professional and knowledgeable person focused on culinary excellence',
    inspired: 'a creative and inspiring person who loves exploring new flavors and cuisines',
  };
  return descriptions[personality] || descriptions.caring;
}

