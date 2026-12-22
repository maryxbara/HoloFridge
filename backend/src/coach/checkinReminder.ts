/**
 * Sunday evening, one calm push: "a check-in for your coach — 10 seconds"
 * (mockup Holo · Push). Only for a client who shares check-ins with their
 * trainer (checkin.weekly), at 18:00–20:59 in their own time zone, never in
 * quiet hours, at most once in five days, and only when the app's
 * notifications are on (sendNotification checks). Tapping it opens Coach.
 */
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { activeLinks } from '../bridge/links.js';
import { inQuietHours, localPartsForUser, recipientLanguage, userOffsetMinutes } from '../bridge/inbound.js';
import { sendNotification } from '../services/notificationService.js';
import { CHECKIN_SCOPE } from './checkin.js';

const COPY: Record<string, { title: (coach: string | null) => string; body: string }> = {
  en: { title: (c) => (c ? `${c} asks how your week went` : 'How did your week go?'), body: 'A check-in for your coach, 10 seconds.' },
  ua: { title: (c) => (c ? `${c} питає, як пройшов тиждень` : 'Як пройшов тиждень?'), body: 'Чек-ін для тренера — 10 секунд.' },
  uk: { title: (c) => (c ? `${c} питає, як пройшов тиждень` : 'Як пройшов тиждень?'), body: 'Чек-ін для тренера — 10 секунд.' },
  pl: { title: (c) => (c ? `${c} pyta, jak minął tydzień` : 'Jak minął tydzień?'), body: 'Podsumowanie dla trenera, 10 sekund.' },
  lt: { title: (c) => (c ? `${c} klausia, kaip praėjo savaitė` : 'Kaip praėjo savaitė?'), body: 'Apžvalga treneriui, 10 sekundžių.' },
  ru: { title: (c) => (c ? `${c} спрашивает, как прошла неделя` : 'Как прошла неделя?'), body: 'Чек-ин для тренера — 10 секунд.' },
  de: { title: (c) => (c ? `${c} fragt, wie deine Woche war` : 'Wie war deine Woche?'), body: 'Ein Check-in für deinen Coach, 10 Sekunden.' },
};

/** Sunday in the client's own time (offset applied), 18:00–20:59. */
export function isReminderHour(now: Date, offsetMinutes: number): boolean {
  const shifted = new Date(now.getTime() + offsetMinutes * 60_000);
  const parts = localPartsForUser(now, offsetMinutes);
  return shifted.getUTCDay() === 0 && parts.hour >= 18 && parts.hour <= 20 && !inQuietHours(parts);
}

export async function runCheckinReminders(now: Date = new Date()): Promise<{ sent: number }> {
  let sent = 0;
  const links = (await activeLinks()).filter((l) => (l.scopes_granted ?? []).includes(CHECKIN_SCOPE));
  for (const link of links) {
    try {
      if (!isReminderHour(now, await userOffsetMinutes(link.user_id))) continue;
      const since = new Date(now.getTime() - 5 * 86_400_000).toISOString();
      const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true })
        .eq('user_id', link.user_id).eq('type', 'trainer_checkin').gte('created_at', since);
      if ((count ?? 0) > 0) continue;
      const lang = await recipientLanguage(link.user_id);
      const copy = COPY[lang] ?? COPY[lang.slice(0, 2)] ?? COPY.en!;
      await sendNotification(link.user_id, 'trainer_checkin', copy.title(link.trainer_name), copy.body, { type: 'trainer_checkin' });
      sent += 1;
    } catch (err) {
      logger.warn({ err, userId: link.user_id }, '[coach] check-in reminder failed');
    }
  }
  if (sent) logger.info({ sent }, '[coach] check-in reminders sent');
  return { sent };
}
