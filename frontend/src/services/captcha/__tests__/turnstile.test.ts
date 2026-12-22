import { CaptchaError, TurnstileController, isCaptchaError, parseTurnstileMessage, turnstileHtml } from '../turnstile';

describe('TurnstileController', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('waits for the widget, then runs one challenge and resolves with its token', async () => {
    const execute = jest.fn();
    const c = new TurnstileController(execute);
    const token = c.getToken();
    expect(execute).not.toHaveBeenCalled();
    c.handle({ type: 'ready' });
    expect(execute).toHaveBeenCalledTimes(1);
    c.handle({ type: 'token', token: 'tok-1' });
    await expect(token).resolves.toBe('tok-1');
  });

  it('asks for a fresh challenge on every request once ready', async () => {
    const execute = jest.fn();
    const c = new TurnstileController(execute);
    c.handle({ type: 'ready' });
    const first = c.getToken();
    c.handle({ type: 'token', token: 'a' });
    await expect(first).resolves.toBe('a');
    const second = c.getToken();
    c.handle({ type: 'token', token: 'b' });
    await expect(second).resolves.toBe('b');
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('rejects on a widget error, a timeout, a newer request and unmount', async () => {
    const c = new TurnstileController(jest.fn(), 1000);
    c.handle({ type: 'ready' });

    const errored = c.getToken();
    c.handle({ type: 'error', code: '110200' });
    await expect(errored).rejects.toMatchObject({ name: 'CaptchaError', code: '110200' });

    const timedOut = c.getToken();
    jest.advanceTimersByTime(1000);
    await expect(timedOut).rejects.toMatchObject({ code: 'timeout' });

    const replaced = c.getToken();
    const latest = c.getToken();
    await expect(replaced).rejects.toMatchObject({ code: 'superseded' });
    c.dispose();
    await expect(latest).rejects.toMatchObject({ code: 'unmounted' });
  });

  it('ignores a token nobody asked for', () => {
    const c = new TurnstileController(jest.fn());
    expect(() => c.handle({ type: 'token', token: 'stray' })).not.toThrow();
    expect(() => c.handle({ type: 'expired' })).not.toThrow();
  });
});

describe('turnstile helpers', () => {
  it('parses only the messages the page sends', () => {
    expect(parseTurnstileMessage('{"type":"token","token":"x"}')).toEqual({ type: 'token', token: 'x' });
    expect(parseTurnstileMessage('{"type":"error","code":300030}')).toEqual({ type: 'error', code: '300030' });
    expect(parseTurnstileMessage('{"type":"token","token":""}')).toBeNull();
    expect(parseTurnstileMessage('{"type":"other"}')).toBeNull();
    expect(parseTurnstileMessage('not json')).toBeNull();
    expect(parseTurnstileMessage(42)).toBeNull();
  });

  it('embeds the site key as a string literal that cannot close the script, and renders in execute mode', () => {
    expect(turnstileHtml('0x4AAAAAAA')).toContain('sitekey: "0x4AAAAAAA"');
    const html = turnstileHtml('0x4AAA"</script>');
    expect(html).toContain('sitekey: "0x4AAA\\"\\u003c/script>"');
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(html).toContain("execution: 'execute'");
    expect(html).toContain('render=explicit');
  });

  it('recognises our refusal and Supabase\'s', () => {
    expect(isCaptchaError(new CaptchaError('timeout'))).toBe(true);
    expect(isCaptchaError({ code: 'captcha_failed', message: 'captcha protection: request disallowed' })).toBe(true);
    expect(isCaptchaError({ code: 'invalid_credentials' })).toBe(false);
    expect(isCaptchaError(null)).toBe(false);
  });
});
