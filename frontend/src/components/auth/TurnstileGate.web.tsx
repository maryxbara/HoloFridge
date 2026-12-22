/**
 * The invisible Turnstile widget for the web build (see
 * services/captcha/turnstile.ts). react-native-webview has no web
 * implementation, so the script is loaded into the page itself and the widget
 * rendered into an off-screen container. Renders nothing.
 */

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import {
  TURNSTILE_SCRIPT_URL,
  TurnstileController,
  turnstileSiteKey,
  type CaptchaHandle,
} from '@/services/captcha/turnstile';

const SCRIPT_ID = 'cf-turnstile-script';

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  execute: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

function loadScript(): Promise<TurnstileApi> {
  const w = window as unknown as { turnstile?: TurnstileApi };
  if (w.turnstile) return Promise.resolve(w.turnstile);
  return new Promise((resolve, reject) => {
    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = TURNSTILE_SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => (w.turnstile ? resolve(w.turnstile) : reject(new Error('turnstile missing'))));
    script.addEventListener('error', () => reject(new Error('script_load_failed')));
  });
}

export const TurnstileGate = forwardRef<CaptchaHandle>(function TurnstileGate(_props, ref) {
  const siteKey = turnstileSiteKey();
  const api = useRef<TurnstileApi | null>(null);
  const widgetId = useRef<string | null>(null);
  const executed = useRef(false);

  const controller = useMemo(() => {
    const c = new TurnstileController(() => {
      if (!api.current || widgetId.current == null) {
        c.handle({ type: 'error', code: 'not_ready' });
        return;
      }
      if (executed.current) api.current.reset(widgetId.current);
      executed.current = true;
      api.current.execute(widgetId.current);
    });
    return c;
  }, []);

  useEffect(() => {
    if (!siteKey) return undefined;
    let cancelled = false;
    const container = document.createElement('div');
    container.setAttribute('aria-hidden', 'true');
    container.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;';
    document.body.appendChild(container);

    loadScript()
      .then((ts) => {
        if (cancelled) return;
        api.current = ts;
        widgetId.current = ts.render(container, {
          sitekey: siteKey,
          execution: 'execute',
          callback: (token: string) => controller.handle({ type: 'token', token }),
          'error-callback': (code: unknown) => {
            controller.handle({ type: 'error', code: String(code) });
            return true;
          },
          'expired-callback': () => controller.handle({ type: 'expired' }),
        });
        controller.handle({ type: 'ready' });
      })
      .catch(() => controller.handle({ type: 'error', code: 'script_load_failed' }));

    return () => {
      cancelled = true;
      if (api.current && widgetId.current != null) api.current.remove(widgetId.current);
      widgetId.current = null;
      container.remove();
      controller.dispose();
    };
  }, [controller, siteKey]);

  useImperativeHandle(ref, () => ({ getToken: () => (siteKey ? controller.getToken() : Promise.resolve(null)) }), [controller, siteKey]);

  return null;
});
