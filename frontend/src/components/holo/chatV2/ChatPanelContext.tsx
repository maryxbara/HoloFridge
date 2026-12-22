/**
 * The recipe and shopping-list chats are Modals over their screens. A card that
 * pushes a route from inside one would land behind the modal, so the panel
 * hands the cards a hook to run first — closing itself — and the cards call it
 * before they navigate. Screens that are routes themselves provide nothing.
 */
import React from 'react';

interface ChatPanelNavigation {
  beforeNavigate?: () => void;
}

const ChatPanelNavigationContext = React.createContext<ChatPanelNavigation>({});

export const ChatPanelNavigationProvider = ChatPanelNavigationContext.Provider;

/** Runs the panel's close (when there is one) and then the navigation. */
export function useLeavePanel(): (navigate: () => void) => void {
  const { beforeNavigate } = React.useContext(ChatPanelNavigationContext);
  return React.useCallback(
    (navigate: () => void) => {
      beforeNavigate?.();
      navigate();
    },
    [beforeNavigate]
  );
}
