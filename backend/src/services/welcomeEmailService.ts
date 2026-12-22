/**
 * Welcome email (27 Nov 2026, Mariia): one letter right after an account is created, in the
 * same dark lux style as the Supabase reset-password template (supabase/templates).
 *
 * Sign-up confirmation is off, so Supabase sends nothing on sign-up; the app asks this route once
 * after every sign-in and the server decides: only accounts younger than two days, only once
 * (public.welcome_emails). Sent through the same Gmail SMTP transport as feedback; with no
 * credentials it logs and skips, never throws.
 */
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { getFeedbackTransporter, feedbackFromAddress } from './feedbackEmailService.js';

type Copy = { subject: string; title: string; body: string; steps: [string, string, string]; cta: string; why: string; coach: string };

const COPY: Record<string, Copy> = {
  en: { subject: 'Welcome to Holo Fridge', title: 'Welcome home.', body: 'Your kitchen now has a calm helper.', steps: ['Open “What can I cook” for a dish from what you have.', 'See what to use first, before it expires.', 'Day 1 of the 21-day challenge takes two minutes.'], cta: 'Open Holo Fridge', why: 'You are receiving this because you created a Holo Fridge account.', coach: 'Working with a coach? Holo Fridge connects with LEGRAM Coach.' },
  uk: { subject: 'Вітаємо в Holo Fridge', title: 'Ласкаво просимо додому.', body: 'Тепер у твоєї кухні є спокійний помічник.', steps: ['Відкрий «Що приготувати», щоб знайти страву з того, що є.', 'Подивись, що варто використати першим, поки не зіпсувалось.', 'Перший день 21-денного челенджу займає дві хвилини.'], cta: 'Відкрити Holo Fridge', why: 'Ти отримуєш цей лист, бо створила або створив акаунт Holo Fridge.', coach: 'Працюєш із тренером? Holo Fridge поєднується з LEGRAM Coach.' },
  ru: { subject: 'Добро пожаловать в Holo Fridge', title: 'Добро пожаловать домой.', body: 'Теперь у твоей кухни есть спокойный помощник.', steps: ['Открой «Что приготовить», чтобы найти блюдо из того, что есть.', 'Посмотри, что стоит использовать первым, пока не испортилось.', 'Первый день 21-дневного челленджа занимает две минуты.'], cta: 'Открыть Holo Fridge', why: 'Ты получаешь это письмо, потому что создал(а) аккаунт Holo Fridge.', coach: 'Работаешь с тренером? Holo Fridge соединяется с LEGRAM Coach.' },
  lt: { subject: 'Sveiki atvykę į Holo Fridge', title: 'Sveiki sugrįžę namo.', body: 'Tavo virtuvė dabar turi ramų pagalbininką.', steps: ['Atidaryk „Ką gaminti“ ir rask patiekalą iš to, ką turi.', 'Pažiūrėk, ką sunaudoti pirmiausia, kol nesugedo.', 'Pirmoji 21 dienos iššūkio diena užtrunka dvi minutes.'], cta: 'Atidaryti Holo Fridge', why: 'Gavai šį laišką, nes susikūrei Holo Fridge paskyrą.', coach: 'Dirbi su treneriu? Holo Fridge jungiasi su LEGRAM Coach.' },
  pl: { subject: 'Witaj w Holo Fridge', title: 'Witaj w domu.', body: 'Twoja kuchnia ma teraz spokojnego pomocnika.', steps: ['Otwórz „Co ugotować”, by znaleźć danie z tego, co masz.', 'Zobacz, co zużyć najpierw, zanim się zepsuje.', 'Pierwszy dzień 21-dniowego wyzwania zajmuje dwie minuty.'], cta: 'Otwórz Holo Fridge', why: 'Otrzymujesz tę wiadomość, bo założono konto Holo Fridge.', coach: 'Pracujesz z trenerem? Holo Fridge łączy się z LEGRAM Coach.' },
  de: { subject: 'Willkommen bei Holo Fridge', title: 'Willkommen zu Hause.', body: 'Deine Küche hat jetzt einen ruhigen Helfer.', steps: ['Öffne „Was kann ich kochen“ für ein Gericht aus dem, was du hast.', 'Sieh nach, was zuerst weg sollte, bevor es verdirbt.', 'Tag 1 der 21-Tage-Challenge dauert zwei Minuten.'], cta: 'Holo Fridge öffnen', why: 'Du erhältst diese E-Mail, weil du ein Holo-Fridge-Konto erstellt hast.', coach: 'Du arbeitest mit einem Coach? Holo Fridge verbindet sich mit LEGRAM Coach.' },
  fr: { subject: 'Bienvenue dans Holo Fridge', title: 'Bienvenue chez toi.', body: 'Ta cuisine a désormais un assistant calme.', steps: ['Ouvre « Que cuisiner » pour un plat avec ce que tu as.', 'Vois ce qu’il faut utiliser d’abord, avant que ça se perde.', 'Le jour 1 du défi de 21 jours prend deux minutes.'], cta: 'Ouvrir Holo Fridge', why: 'Tu reçois cet e-mail parce que tu as créé un compte Holo Fridge.', coach: 'Tu travailles avec un coach ? Holo Fridge se connecte à LEGRAM Coach.' },
  es: { subject: 'Bienvenida a Holo Fridge', title: 'Bienvenido a casa.', body: 'Tu cocina ya tiene un ayudante tranquilo.', steps: ['Abre «Qué cocinar» para un plato con lo que tienes.', 'Mira qué usar primero, antes de que caduque.', 'El día 1 del reto de 21 días lleva dos minutos.'], cta: 'Abrir Holo Fridge', why: 'Recibes este correo porque creaste una cuenta de Holo Fridge.', coach: '¿Trabajas con un entrenador? Holo Fridge se conecta con LEGRAM Coach.' },
  it: { subject: 'Benvenuto in Holo Fridge', title: 'Bentornato a casa.', body: 'La tua cucina ora ha un aiutante tranquillo.', steps: ['Apri «Cosa cucino» per un piatto con quello che hai.', 'Guarda cosa usare prima, prima che scada.', 'Il giorno 1 della sfida di 21 giorni richiede due minuti.'], cta: 'Apri Holo Fridge', why: 'Ricevi questa email perché hai creato un account Holo Fridge.', coach: 'Lavori con un coach? Holo Fridge si collega a LEGRAM Coach.' },
  pt: { subject: 'Bem-vindo ao Holo Fridge', title: 'Bem-vindo a casa.', body: 'A tua cozinha tem agora um ajudante tranquilo.', steps: ['Abre «O que cozinhar» para um prato com o que tens.', 'Vê o que usar primeiro, antes que se estrague.', 'O dia 1 do desafio de 21 dias leva dois minutos.'], cta: 'Abrir o Holo Fridge', why: 'Recebes este email porque criaste uma conta Holo Fridge.', coach: 'Trabalhas com um treinador? O Holo Fridge liga-se ao LEGRAM Coach.' },
  nl: { subject: 'Welkom bij Holo Fridge', title: 'Welkom thuis.', body: 'Je keuken heeft nu een rustige helper.', steps: ['Open “Wat kan ik koken” voor een gerecht met wat je hebt.', 'Zie wat je eerst moet gebruiken, voordat het bederft.', 'Dag 1 van de 21-dagenchallenge duurt twee minuten.'], cta: 'Holo Fridge openen', why: 'Je ontvangt deze e-mail omdat je een Holo Fridge-account hebt gemaakt.', coach: 'Werk je met een coach? Holo Fridge koppelt met LEGRAM Coach.' },
  sv: { subject: 'Välkommen till Holo Fridge', title: 'Välkommen hem.', body: 'Ditt kök har nu en lugn hjälpreda.', steps: ['Öppna ”Vad kan jag laga” för en rätt av det du har.', 'Se vad du ska använda först, innan det blir dåligt.', 'Dag 1 av 21-dagarsutmaningen tar två minuter.'], cta: 'Öppna Holo Fridge', why: 'Du får det här mejlet eftersom du skapade ett Holo Fridge-konto.', coach: 'Tränar du med en coach? Holo Fridge kopplas till LEGRAM Coach.' },
  da: { subject: 'Velkommen til Holo Fridge', title: 'Velkommen hjem.', body: 'Dit køkken har nu en rolig hjælper.', steps: ['Åbn “Hvad kan jeg lave” for en ret af det, du har.', 'Se, hvad du skal bruge først, før det bliver dårligt.', 'Dag 1 af 21-dages-udfordringen tager to minutter.'], cta: 'Åbn Holo Fridge', why: 'Du får denne e-mail, fordi du har oprettet en Holo Fridge-konto.', coach: 'Arbejder du med en coach? Holo Fridge forbinder sig med LEGRAM Coach.' },
  fi: { subject: 'Tervetuloa Holo Fridgeen', title: 'Tervetuloa kotiin.', body: 'Keittiölläsi on nyt rauhallinen apulainen.', steps: ['Avaa ”Mitä voin kokata” ja löydä ruoka siitä, mitä sinulla on.', 'Katso, mitä kannattaa käyttää ensin, ennen kuin se pilaantuu.', '21 päivän haasteen ensimmäinen päivä vie kaksi minuuttia.'], cta: 'Avaa Holo Fridge', why: 'Saat tämän viestin, koska loit Holo Fridge -tilin.', coach: 'Treenaatko valmentajan kanssa? Holo Fridge yhdistyy LEGRAM Coachiin.' },
  ro: { subject: 'Bun venit în Holo Fridge', title: 'Bine ai venit acasă.', body: 'Bucătăria ta are acum un ajutor liniștit.', steps: ['Deschide „Ce pot găti” pentru un fel de mâncare din ce ai.', 'Vezi ce să folosești mai întâi, înainte să se strice.', 'Ziua 1 a provocării de 21 de zile durează două minute.'], cta: 'Deschide Holo Fridge', why: 'Primești acest email pentru că ți-ai creat un cont Holo Fridge.', coach: 'Lucrezi cu un antrenor? Holo Fridge se conectează cu LEGRAM Coach.' },
};

const OPEN_URL = 'https://holofridge.com';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** The letter, in the reset-password template's style (dark, gold glow, one card, turquoise button). */
export function welcomeEmailHtml(lang: string): { subject: string; html: string; text: string } {
  const c = COPY[lang] ?? COPY.en;
  const steps = c.steps
    .map((s, i) => `<tr><td valign="top" class="t-gold" style="width:26px;padding:0 0 12px;font-size:13px;font-weight:600;color:#D9C08A;">${i + 1}</td><td class="t-grey" style="padding:0 0 12px;font-size:15px;line-height:1.6;color:#B9BEC5;text-align:left;">${esc(s)}</td></tr>`)
    .join('');
  const html = `<!DOCTYPE html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(c.subject)}</title>
<style>
:root{color-scheme:light;supported-color-schemes:light}
u + .body .gmail-blend-screen{background:#000000;mix-blend-mode:screen}
u + .body .gmail-blend-difference{background:#000000;mix-blend-mode:difference}
[data-ogsc] .outer{background-color:#0F0F0F !important}
[data-ogsc] .card{background-color:#161616 !important;border-color:rgba(255,255,255,0.08) !important}
[data-ogsc] .t-white{color:#FFFFFF !important}[data-ogsc] .t-grey{color:#B9BEC5 !important}
[data-ogsc] .t-gold{color:#D9C08A !important}[data-ogsc] .t-footer{color:#8F959C !important}[data-ogsc] .t-copy{color:#7D838A !important}
[data-ogsc] .btn{background-color:#32C0B5 !important;color:#FFFFFF !important}
</style></head>
<body class="body" style="margin:0;padding:0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="outer" bgcolor="#0F0F0F"
 style="background:radial-gradient(circle 380px at 85% 0%, rgba(255,215,0,0.16) 0%, rgba(255,215,0,0) 70%), radial-gradient(circle 380px at 10% 100%, rgba(50,192,181,0.14) 0%, rgba(50,192,181,0) 70%), linear-gradient(135deg,#0A0A0A 0%,#0F0F0F 50%,#121212 100%);background-color:#0F0F0F;">
<tr><td align="center" style="padding:48px 24px 56px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
<tr><td align="center" style="padding:0 0 44px;"><div class="gmail-blend-screen"><div class="gmail-blend-difference">
<div class="t-white" style="font-size:24px;font-weight:600;letter-spacing:0.03em;color:#FFFFFF;">HoloFridge</div></div></div></td></tr>
<tr><td class="card" style="background:radial-gradient(circle 300px at 100% 0%, rgba(255,215,0,0.10) 0%, rgba(255,215,0,0) 65%), linear-gradient(#161616,#161616);background-color:#161616;border:1px solid rgba(255,255,255,0.08);border-radius:28px;padding:52px 44px;text-align:center;">
<div class="gmail-blend-screen"><div class="gmail-blend-difference">
<h1 class="t-white" style="margin:0 0 14px;font-size:26px;font-weight:600;letter-spacing:-0.01em;color:#FFFFFF;">${esc(c.title)}</h1>
<p class="t-grey" style="margin:0 0 30px;font-size:15px;line-height:1.65;color:#B9BEC5;">${esc(c.body)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 26px;max-width:380px;">${steps}</table>
</div></div>
<div style="display:inline-block;background:#32C0B5;background-image:linear-gradient(#32C0B5,#32C0B5);border-radius:16px;">
<div class="gmail-blend-screen" style="border-radius:16px;overflow:hidden;"><div class="gmail-blend-difference" style="border-radius:16px;overflow:hidden;">
<a href="${OPEN_URL}" class="btn t-white" style="display:inline-block;padding:17px 46px;color:#FFFFFF;text-decoration:none;border-radius:16px;font-size:16px;font-weight:600;letter-spacing:0.01em;">${esc(c.cta)}</a>
</div></div></div>
<p class="t-grey" style="margin:26px 0 0;font-size:13px;line-height:1.6;color:#B9BEC5;">${esc(c.coach)}</p>
</td></tr>
<tr><td align="center" style="padding:36px 0 0;"><div class="gmail-blend-screen"><div class="gmail-blend-difference">
<div class="t-footer" style="font-size:12px;color:#8F959C;">${esc(c.why)}</div>
<div class="t-footer" style="padding-top:6px;font-size:12px;letter-spacing:0.02em;color:#8F959C;">Not just a fridge.</div>
<div class="t-copy" style="padding-top:4px;font-size:11px;color:#7D838A;">&copy; 2026 HoloFridge. All rights reserved.</div>
</div></div></td></tr>
</table></td></tr></table></body></html>`;
  const text = [c.title, '', c.body, '', ...c.steps.map((s, i) => `${i + 1}. ${s}`), '', `${c.cta}: ${OPEN_URL}`, '', c.coach, '', c.why].join('\n');
  return { subject: c.subject, html, text };
}

const MAX_AGE_MS = 2 * 24 * 60 * 60 * 1000;

/** Sends the welcome letter once, to a fresh account. Returns what happened, never throws. */
export async function sendWelcomeEmailOnce(userId: string, appLanguage?: string | null): Promise<'sent' | 'already' | 'too_old' | 'no_email' | 'no_transport' | 'failed'> {
  try {
    const { data: done } = await supabase.from('welcome_emails').select('user_id').eq('user_id', userId).maybeSingle();
    if (done) return 'already';
    const { data: u } = await supabase.auth.admin.getUserById(userId);
    const user = u?.user;
    if (!user?.email) return 'no_email';
    if (Date.now() - new Date(user.created_at).getTime() > MAX_AGE_MS) return 'too_old';
    const transporter = getFeedbackTransporter();
    if (!transporter) {
      logger.warn({ userId }, 'welcome email skipped: no SMTP transport');
      return 'no_transport';
    }
    // Claim first, so two sign-ins at once cannot both send.
    const { error: claimError } = await supabase.from('welcome_emails').insert({ user_id: userId });
    if (claimError) return 'already';
    const raw = (appLanguage ?? '').toLowerCase();
    const lang = raw === 'ua' ? 'uk' : raw.slice(0, 2);
    const mail = welcomeEmailHtml(lang);
    try {
      await transporter.sendMail({ from: feedbackFromAddress(), to: user.email, subject: mail.subject, html: mail.html, text: mail.text });
    } catch (err) {
      // Not sent: free the claim so the next sign-in can try again.
      await supabase.from('welcome_emails').delete().eq('user_id', userId);
      throw err;
    }
    return 'sent';
  } catch (err) {
    logger.error({ userId, err: (err as Error)?.message }, 'welcome email failed');
    return 'failed';
  }
}
