/**
 * Free with Holo films (2 Dec 2026, Mariia; mockup "holo-free-films"): on the plan page a Free
 * user reached from a capped feature sees one quiet card — watch a short film from Holo and
 * open a little more for the month. Five films a day; then a timer to the next ones.
 * The film plays full screen and cannot be skipped; when it ends the server records it.
 */

import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useLux } from '@/components/lux/kit';
import { FullScreenFilm } from '@/components/films/FullScreenFilm';
import { holoToast } from '@/store/useHoloToastStore';
import { FILM_FEATURES, useFilmStore } from '@/features/films/filmState';

const FILM_SECONDS = 10;
/** The plans page's slide-in (about 350 ms) plus a margin: the window opens after it. */
const AUTOPLAY_AFTER_MS = 650;
const FILM_POSTER = 'academy-media/films/poster.jpg';

function useCountdownTo(iso: string): string {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ms = Math.max(0, (iso ? Date.parse(iso) : now) - now);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

/**
 * 4 Dec 2026 (Mariia): with `autoPlay` the film opens full screen first, before the plans,
 * whenever a film can still open this feature today; "Plans" leaves it for the plan list.
 */
export const FilmUnlockCard: React.FC<{ feature: string; onUnlocked: () => void; autoPlay?: boolean }> = ({ feature, onUnlocked, autoPlay }) => {
  const { t } = useTranslation();
  const p = useLux();
  const { today, cap, resetsAt, bonus, film, loaded, load, reward } = useFilmStore();
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useCountdownTo(resetsAt);
  useEffect(() => {
    void load();
  }, [load]);
  const f = FILM_FEATURES[feature];
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  // A ref, not state: setting it must not re-run the effect, whose cleanup would cancel the delayed open.
  const autoDone = useRef(false);
  useEffect(() => {
    if (!autoPlay || autoDone.current || !loaded || !f) return;
    autoDone.current = true;
    if (!((bonus[feature] ?? 0) < f.max && today < cap)) return;
    // Opened only once the plans page has finished sliding in: a window asked for during the
    // transition is never shown on iOS (14 Dec 2026).
    setTimeout(() => {
      if (mounted.current) setPlaying(true);
    }, AUTOPLAY_AFTER_MS);
  }, [autoPlay, loaded, f, bonus, feature, today, cap]);
  if (!f) return null;
  const maxed = (bonus[feature] ?? 0) >= f.max;
  const over = today >= cap;
  const pass = f.window === 'pass';

  const done = async () => {
    setPlaying(false);
    setBusy(true);
    const refused = await reward(feature);
    setBusy(false);
    if (refused) {
      holoToast.error(t(refused === 'daily_cap' ? 'films.over_title' : 'films.failed'));
      return;
    }
    holoToast.success(pass ? t('films.opened_pass') : t('films.opened', { n: f.per }));
    onUnlocked();
  };

  return (
    <View style={[styles.card, { borderColor: p.dark ? 'rgba(46,196,182,0.45)' : 'rgba(31,168,155,0.4)', backgroundColor: p.dark ? 'rgba(46,196,182,0.08)' : 'rgba(46,196,182,0.06)' }]} testID="film-unlock">
      <Text style={[styles.kick, { color: p.gold }]}>{t(pass ? 'films.kicker_pass' : f.window === 'day' ? 'films.kicker_day' : 'films.kicker_month')}</Text>
      <Text style={[styles.title, { color: p.ink }]}>{maxed ? t(pass ? 'films.pass_open_title' : 'films.maxed_title') : over ? t('films.over_title') : t('films.title')}</Text>
      <Text style={[styles.body, { color: p.muted }]}>
        {maxed ? t(pass ? 'films.pass_open_body' : 'films.maxed_body') : over ? t('films.over_body') : pass ? t('films.body_pass') : t(f.window === 'day' ? 'films.body_day' : 'films.body_month', { n: f.per })}
      </Text>
      {over && !maxed ? (
        <Text style={[styles.timer, { color: p.ink }]} testID="film-timer">
          {timer}
        </Text>
      ) : null}
      {!maxed && !over ? (
        <TouchableOpacity disabled={busy || !loaded} onPress={() => setPlaying(true)} accessibilityRole="button" style={[styles.watch, { borderColor: p.teal, opacity: busy || !loaded ? 0.5 : 1 }]} testID="film-watch">
          <View style={[styles.play, { backgroundColor: p.teal }]}>
            <Text style={styles.playText}>▶</Text>
          </View>
          <Text style={[styles.watchText, { color: p.ink }]}>{pass ? t('films.watch_pass') : t('films.watch', { n: f.per })}</Text>
        </TouchableOpacity>
      ) : null}
      <Text style={[styles.fine, { color: p.muted }]}>{t('films.today', { n: Math.min(today, cap), cap })}</Text>
      <FullScreenFilm
        visible={playing}
        video={film}
        poster={FILM_POSTER}
        seconds={FILM_SECONDS}
        title={t('films.title')}
        doneLabel={pass ? t('films.open_pass') : t('films.open_more')}
        busy={busy}
        onDone={() => void done()}
        onClose={() => setPlaying(false)}
        closeLabel={t('films.plans')}
        testID="film-player"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 24, padding: 18, marginBottom: 18 },
  kick: { fontSize: 10.5, letterSpacing: 2.6, fontWeight: '600' },
  title: { fontSize: 20, fontWeight: '600', letterSpacing: -0.3, marginTop: 6 },
  body: { fontSize: 13.5, lineHeight: 19, marginTop: 6 },
  timer: { fontSize: 36, fontWeight: '600', letterSpacing: 1, textAlign: 'center', marginTop: 12, fontVariant: ['tabular-nums'] },
  watch: { height: 52, borderRadius: 26, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 16 },
  play: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  playText: { fontSize: 10, color: '#06110F' },
  watchText: { fontSize: 15, fontWeight: '600' },
  fine: { fontSize: 11.5, textAlign: 'center', marginTop: 10 },
});
