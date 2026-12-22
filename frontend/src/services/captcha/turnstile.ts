/**
 * Cloudflare Turnstile in front of Supabase's email auth endpoints: sign-up,
 * password sign-in, resending the confirmation and password reset. Google and
 * Apple sign-in are exempt on Supabase's side (the `id_token` and `pkce`
 * grants skip CAPTCHA) and send no token.
 *
 * The widget must be created as "Invisible" in Cloudflare. The page that runs
 * it is never on screen, so a challenge that asks for a click could not be
 * answered. TURNSTILE_ORIGIN must be in the widget's allowed hostnames.
 *
 * No site key means no CAPTCHA: `getToken` answers null and the requests go
 * out without one, as before. Supabase's "Enable CAPTCHA protection" switch
 * applies to every installed build at once, so it is turned on only after a
 * build carrying the key is what users run; before that it refuses every email
 * sign-in from the builds in the stores.
 */

export function turnstileSiteKey(): string {
  return process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '';
}

/** The document origin the widget runs under; it never loads anything from it. */
export const TURNSTILE_ORIGIN = 'https://holofridge.com';

export const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/**
 * An invisible challenge answers in a second or two; past this it is not
 * coming. Kept short because a failed widget delays the sign-in it then lets through.
 */
export const TURNSTILE_TIMEOUT_MS = 8_000;

export interface CaptchaHandle {
  /** A fresh single-use token, or null when CAPTCHA is not configured. */
  getToken(): Promise<string | null>;
}

export class CaptchaError extends Error {
  constructor(public readonly code: string) {
    super(`captcha: ${code}`);
    this.name = 'CaptchaError';
  }
}

export function isCaptchaError(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'CaptchaError' || (error as { code?: string } | null)?.code === 'captcha_failed';
}

export type TurnstileMessage =
  | { type: 'ready' }
  | { type: 'token'; token: string }
  | { type: 'error'; code: string }
  | { type: 'expired' };

export function parseTurnstileMessage(data: unknown): TurnstileMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const msg = JSON.parse(data) as Partial<TurnstileMessage> & { token?: unknown; code?: unknown };
    switch (msg.type) {
      case 'ready':
      case 'expired':
        return { type: msg.type };
      case 'token':
        return typeof msg.token === 'string' && msg.token ? { type: 'token', token: msg.token } : null;
      case 'error':
        return { type: 'error', code: String(msg.code ?? 'unknown') };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/**
 * The page the native WebView runs. Renders the widget in execute mode, so it
 * challenges only when `holoExecute()` asks, and posts every outcome back.
 */
export function turnstileHtml(siteKey: string): string {
  return `<!DOCTYPE html>
<html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<script>
var widgetId = null;
var executed = false;
function post(m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
function onTurnstileLoad() {
  widgetId = turnstile.render('#ts', {
    sitekey: ${JSON.stringify(siteKey).replace(/</g, '\\u003c')},
    execution: 'execute',
    callback: function (token) { post({ type: 'token', token: token }); },
    'error-callback': function (code) { post({ type: 'error', code: String(code) }); return true; },
    'expired-callback': function () { post({ type: 'expired' }); }
  });
  post({ type: 'ready' });
}
window.holoExecute = function () {
  try {
    if (executed) turnstile.reset(widgetId);
    executed = true;
    turnstile.execute(widgetId);
  } catch (e) { post({ type: 'error', code: 'execute_failed' }); }
};
</script>
<script src="${TURNSTILE_SCRIPT_URL}&onload=onTurnstileLoad" async defer onerror="post({ type: 'error', code: 'script_load_failed' })"></script>
</head><body><div id="ts"></div></body></html>`;
}

/**
 * One token at a time, shared by the native and web gates. A request made
 * before the widget is ready waits for it; a second request replaces the
 * first, since a token can only be spent once anyway.
 */
export class TurnstileController {
  private ready = false;
  private queued = false;
  private pending: { resolve: (token: string) => void; reject: (error: CaptchaError) => void; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(
    private readonly execute: () => void,
    private readonly timeoutMs: number = TURNSTILE_TIMEOUT_MS,
  ) {}

  getToken(): Promise<string> {
    this.settle(new CaptchaError('superseded'));
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => this.settle(new CaptchaError('timeout')), this.timeoutMs);
      this.pending = { resolve, reject, timer };
      if (this.ready) this.execute();
      else this.queued = true;
    });
  }

  handle(msg: TurnstileMessage): void {
    switch (msg.type) {
      case 'ready':
        this.ready = true;
        if (this.queued) {
          this.queued = false;
          this.execute();
        }
        return;
      case 'token':
        this.settle(null, msg.token);
        return;
      case 'error':
        this.settle(new CaptchaError(msg.code));
        return;
      case 'expired':
        // A token nobody is waiting for went stale; the next request resets the widget.
        return;
    }
  }

  dispose(): void {
    this.settle(new CaptchaError('unmounted'));
  }

  private settle(error: CaptchaError | null, token?: string): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    this.queued = false;
    clearTimeout(pending.timer);
    if (error) pending.reject(error);
    else pending.resolve(token as string);
  }
}
