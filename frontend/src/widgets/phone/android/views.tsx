/**
 * Android Home Screen widgets (S12, B5.15). Layout matches the 13 Oct mockups
 * and the iOS WidgetKit views in `targets/widgets/Widgets.swift`. Each card
 * is built twice (light + dark). Data comes from the on-device snapshot only.
 */

import React from 'react';
import {
  FlexWidget,
  ImageWidget,
  OverlapWidget,
  SvgWidget,
  TextWidget,
} from 'react-native-android-widget';
import { copyFor, extraFor, fmtNumber, greeting } from '../copy';
import { freshness, WIDGET_DEEP_LINKS, type FridgeSnapshot, type KcalSnapshot, type MealSlotKey, type MealsSnapshot, type MealSnapshotSlot, type ProfileSnapshot, type ShoppingSnapshot, type TonightSnapshot, type WeekSnapshot } from '../types';
import { HOLO_DISC, isMedium, type WidgetPalette } from './theme';
import type { ExtraTable } from '../copy';

function slotLabel(extra: ExtraTable, slot: MealSlotKey): string {
  if (slot === 'lunch') return extra.slot_lunch;
  if (slot === 'dinner') return extra.slot_dinner;
  return extra.slot_breakfast;
}

function open(uri: string) {
  return { clickAction: 'OPEN_URI' as const, clickActionData: { uri } };
}

function eyebrow(text: string, p: WidgetPalette) {
  return (
    <TextWidget
      text={text.toUpperCase()}
      style={{ color: p.muted, fontSize: 10, fontWeight: '600', letterSpacing: 0.8 }}
      maxLines={1}
      truncate="END"
    />
  );
}

const HOLO_MARK = require('@/assets/holo/holo_mark.png');

/** Holo (src/assets/holo/holo.png, cropped) on its turquoise disc, as in the mockups. */
function holoMark(p: WidgetPalette, size = 30) {
  const ring = Math.round(size * 0.1);
  const disc = size - ring * 2;
  const art = Math.round(size * 0.6);
  return (
    <FlexWidget
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: p.accentSoft, alignItems: 'center', justifyContent: 'center' }}
    >
      <FlexWidget
        style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: HOLO_DISC, alignItems: 'center', justifyContent: 'center' }}
      >
        <ImageWidget image={HOLO_MARK} imageWidth={art} imageHeight={art} style={{ width: art, height: art }} />
      </FlexWidget>
    </FlexWidget>
  );
}

function header(title: string, p: WidgetPalette) {
  return (
    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
      {eyebrow(title, p)}
      <FlexWidget style={{ flex: 1 }} />
      {holoMark(p)}
    </FlexWidget>
  );
}

function card(children: React.ReactNode, p: WidgetPalette, uri?: string) {
  return (
    <FlexWidget
      style={{
        width: 'match_parent',
        height: 'match_parent',
        backgroundColor: p.bg,
        padding: 12,
        flexDirection: 'column',
      }}
      {...(uri ? open(uri) : {})}
    >
      <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>{children}</FlexWidget>
    </FlexWidget>
  );
}

function signedOutBody(locale: string, title: string, p: WidgetPalette) {
  return (
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>
      {header(title, p)}
      <FlexWidget style={{ flex: 1, justifyContent: 'center' }}>
        <TextWidget text={copyFor(locale).signed_out} style={{ color: p.muted, fontSize: 13 }} maxLines={3} />
      </FlexWidget>
    </FlexWidget>
  );
}

function staleNote(updatedAt: string, locale: string, p: WidgetPalette) {
  if (freshness(updatedAt) === 'fresh') return null;
  const hours = Math.max(1, Math.floor((Date.now() - Date.parse(updatedAt)) / 3_600_000));
  return <TextWidget text={copyFor(locale).updated_ago(hours)} style={{ color: p.muted, fontSize: 10 }} maxLines={1} />;
}

function ringSvg(progress: number, p: WidgetPalette, size: number, stroke: number): string {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = c * Math.max(0, Math.min(1, progress));
  const cx = size / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${p.track}" stroke-width="${stroke}"/>
    <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${p.accent}" stroke-width="${stroke}"
      stroke-linecap="round" stroke-dasharray="${dash} ${c}" transform="rotate(-90 ${cx} ${cx})"/>
  </svg>`;
}

function kcalRing(progress: number, center: string, caption: string, p: WidgetPalette, size = 92) {
  return (
    <OverlapWidget style={{ width: size, height: size }}>
      <SvgWidget svg={ringSvg(progress, p, size, 9)} style={{ width: size, height: size }} />
      <FlexWidget style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
        <TextWidget text={center} style={{ color: p.ink, fontSize: 20, fontWeight: '700' }} maxLines={1} />
        <TextWidget text={caption} style={{ color: p.muted, fontSize: 10 }} maxLines={1} />
      </FlexWidget>
    </OverlapWidget>
  );
}

function productGlyph(emoji: string, p: WidgetPalette) {
  if (!emoji) return null;
  if (/^emoji_\d+$/.test(emoji)) {
    try {
      const { EMOJI_ASSETS } = require('@/lib/emoji/emojiAssets') as { EMOJI_ASSETS: Record<string, number> };
      const src = EMOJI_ASSETS[emoji];
      if (src) return <ImageWidget image={src} imageWidth={14} imageHeight={14} style={{ width: 14, height: 14 }} />;
    } catch {
      /* widget task without the manifest */
    }
    return null;
  }
  return <TextWidget text={emoji} style={{ color: p.ink, fontSize: 13 }} />;
}

export function FridgeCard({ snap, width, p }: { snap: FridgeSnapshot | null; width: number; p: WidgetPalette }) {
  const locale = snap?.locale ?? 'en';
  const copy = copyFor(locale);
  const extra = extraFor(locale);
  if (!snap || snap.signedOut) return card(signedOutBody(locale, extra.title_use_soon, p), p, WIDGET_DEEP_LINKS.inventory);
  const rows = snap.showDetails ? snap.top.slice(0, isMedium(width) ? 3 : 2) : [];
  return card(
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>
      {header(extra.title_use_soon, p)}
      {snap.expiring3d === 0 ? (
        <FlexWidget style={{ flex: 1, justifyContent: 'center', flexDirection: 'column' }}>
          <TextWidget text={copy.fridge_empty} style={{ color: p.ink, fontSize: 13, fontWeight: '600' }} maxLines={2} />
          {snap.total > 0 ? <TextWidget text={extra.of_products(snap.total)} style={{ color: p.muted, fontSize: 11 }} /> : null}
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'column', flex: 1, width: 'match_parent' }}>
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <TextWidget text={`${snap.expiring3d}`} style={{ color: p.ink, fontSize: 32, fontWeight: '700' }} />
            {snap.total > 0 ? (
              <TextWidget text={` ${extra.of_products(snap.total)}`} style={{ color: p.muted, fontSize: 11 }} />
            ) : null}
          </FlexWidget>
          {rows.map((item, i) => (
            <FlexWidget key={`${item.name}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', marginTop: 4 }}>
              {productGlyph(item.emoji, p)}
              <FlexWidget style={{ flex: 1, marginLeft: item.emoji ? 6 : 0 }}>
                <TextWidget text={item.name} style={{ color: p.ink, fontSize: 13 }} maxLines={1} truncate="END" />
              </FlexWidget>
              <TextWidget
                text={copy.days(item.daysLeft)}
                style={{ color: p.warm, fontSize: 12, fontWeight: '600' }}
              />
            </FlexWidget>
          ))}
          <FlexWidget style={{ flex: 1 }} />
          {staleNote(snap.updatedAt, locale, p)}
        </FlexWidget>
      )}
    </FlexWidget>,
    p,
    WIDGET_DEEP_LINKS.inventory,
  );
}

export function KcalCard({ snap, p }: { snap: KcalSnapshot | null; p: WidgetPalette }) {
  const locale = snap?.locale ?? 'en';
  const copy = copyFor(locale);
  const extra = extraFor(locale);
  const uri = snap?.tier === 'free' ? WIDGET_DEEP_LINKS.pricing : WIDGET_DEEP_LINKS.kcal;
  if (!snap || snap.signedOut) return card(signedOutBody(locale, extra.kcal, p), p, uri);
  const progress = snap.target && snap.target > 0 ? (snap.eaten ?? 0) / snap.target : 0;
  return card(
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>
      {header(extra.kcal, p)}
      {snap.tier === 'free' ? (
        <FlexWidget style={{ flex: 1, justifyContent: 'center' }}>
          <TextWidget text={copy.kcal_locked} style={{ color: p.muted, fontSize: 13 }} maxLines={2} />
        </FlexWidget>
      ) : snap.target != null ? (
        <FlexWidget style={{ flex: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
          {kcalRing(progress, snap.eaten != null ? fmtNumber(snap.eaten) : '—', extra.of_target(snap.target), p)}
          {snap.protein != null && snap.carbs != null && snap.fat != null ? (
            <TextWidget text={extra.macros(snap.protein, snap.carbs, snap.fat)} style={{ color: p.muted, fontSize: 10, marginTop: 6 }} />
          ) : null}
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flex: 1, justifyContent: 'center' }}>
          <TextWidget text={copy.kcal_set_target} style={{ color: p.ink, fontSize: 13, fontWeight: '600' }} />
        </FlexWidget>
      )}
      {snap.tier !== 'free' ? staleNote(snap.updatedAt, locale, p) : null}
    </FlexWidget>,
    p,
    uri,
  );
}

function mealThumb(slot: MealSnapshotSlot, extra: ReturnType<typeof extraFor>, p: WidgetPalette, outlined: boolean) {
  const photo = slot.photo ? (`data:image/jpeg;base64,${slot.photo}` as const) : null;
  return (
    <FlexWidget
      style={{
        flex: 1,
        flexDirection: 'column',
        padding: 6,
        borderRadius: 14,
        borderWidth: outlined ? 2 : 0,
        borderColor: outlined ? p.accent : p.bg,
      }}
    >
      {photo ? (
        <ImageWidget image={photo} imageWidth={72} imageHeight={44} radius={10} resizeMode="cover" style={{ width: 'match_parent', height: 44, borderRadius: 10 }} />
      ) : (
        <FlexWidget style={{ height: 44, borderRadius: 10, backgroundColor: p.tile, alignItems: 'center', justifyContent: 'center' }}>
          <TextWidget text="🍴" style={{ fontSize: 14, color: p.muted }} />
        </FlexWidget>
      )}
      <TextWidget text={slotLabel(extra, slot.slot)} style={{ color: p.muted, fontSize: 9, fontWeight: '600', marginTop: 4 }} />
      <TextWidget text={slot.title || '·'} style={{ color: p.ink, fontSize: 11, fontWeight: '600' }} maxLines={2} truncate="END" />
      {slot.kcal != null ? <TextWidget text={`${fmtNumber(slot.kcal)} ${extra.kcal}`} style={{ color: p.muted, fontSize: 10 }} /> : null}
    </FlexWidget>
  );
}

export function MealsCard({ snap, p }: { snap: MealsSnapshot | null; p: WidgetPalette }) {
  const locale = snap?.locale ?? 'en';
  const extra = extraFor(locale);
  const uri = snap?.tier === 'premium' ? WIDGET_DEEP_LINKS.mealPlan : WIDGET_DEEP_LINKS.pricing;
  if (!snap || snap.signedOut) return card(signedOutBody(locale, extra.title_meals, p), p, uri);
  return card(
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>
      {header(extra.title_meals, p)}
      {snap.tier !== 'premium' ? (
        <FlexWidget style={{ flex: 1, justifyContent: 'center' }}>
          <TextWidget text={extra.plan_locked} style={{ color: p.muted, fontSize: 13 }} />
        </FlexWidget>
      ) : snap.slots.length === 0 ? (
        <FlexWidget style={{ flex: 1, justifyContent: 'center' }}>
          <TextWidget text={extra.no_plan} style={{ color: p.muted, fontSize: 13 }} />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', flex: 1, marginTop: 6 }}>
          {snap.slots.slice(0, 3).map((slot) => mealThumb(slot, extra, p, slot.active))}
        </FlexWidget>
      )}
      {snap.tier === 'premium' ? staleNote(snap.updatedAt, locale, p) : null}
    </FlexWidget>,
    p,
    uri,
  );
}

function shoppingRow(name: string, checked: boolean, p: WidgetPalette) {
  return (
    <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', marginTop: 4 }}>
      <FlexWidget
        style={{
          width: 16,
          height: 16,
          borderRadius: 8,
          borderWidth: 2,
          borderColor: checked ? p.accent : p.muted,
          backgroundColor: checked ? p.accent : p.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <TextWidget text="✓" style={{ color: p.onAccent, fontSize: 9, fontWeight: '700' }} /> : null}
      </FlexWidget>
      <FlexWidget style={{ flex: 1, marginLeft: 8 }}>
        <TextWidget text={name} style={{ color: checked ? p.muted : p.ink, fontSize: 13 }} maxLines={1} truncate="END" />
      </FlexWidget>
    </FlexWidget>
  );
}

export function ShoppingCard({ snap, width, p }: { snap: ShoppingSnapshot | null; width: number; p: WidgetPalette }) {
  const locale = snap?.locale ?? 'en';
  const copy = copyFor(locale);
  const extra = extraFor(locale);
  if (!snap || snap.signedOut) return card(signedOutBody(locale, extra.title_shopping_list, p), p, WIDGET_DEEP_LINKS.shopping);
  const rows = snap.showDetails ? snap.first.slice(0, isMedium(width) ? 4 : 3) : [];
  return card(
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>
      {header(extra.title_shopping_list, p)}
      {snap.itemsLeft === 0 && snap.first.length === 0 ? (
        <FlexWidget style={{ flex: 1, justifyContent: 'center' }}>
          <TextWidget text={copy.shopping_empty} style={{ color: p.ink, fontSize: 13, fontWeight: '600' }} />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flexDirection: 'column', flex: 1, width: 'match_parent' }}>
          {snap.showDetails ? rows.map((item) => shoppingRow(item.name, item.checked, p)) : (
            <TextWidget text={`${snap.itemsLeft}`} style={{ color: p.ink, fontSize: 28, fontWeight: '700' }} />
          )}
          <FlexWidget style={{ flex: 1 }} />
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
            <FlexWidget style={{ flex: 1 }}>
              <TextWidget text={extra.left_to_buy(snap.itemsLeft)} style={{ color: p.muted, fontSize: 11 }} />
            </FlexWidget>
            {isMedium(width) ? (
              <FlexWidget style={{ backgroundColor: p.accent, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 }} {...open(WIDGET_DEEP_LINKS.shopping)}>
                <TextWidget text={`+ ${extra.add}`} style={{ color: p.onAccent, fontSize: 11, fontWeight: '700' }} />
              </FlexWidget>
            ) : null}
          </FlexWidget>
          {staleNote(snap.updatedAt, locale, p)}
        </FlexWidget>
      )}
    </FlexWidget>,
    p,
    WIDGET_DEEP_LINKS.shopping,
  );
}

export function WeekCard({ snap, p }: { snap: WeekSnapshot | null; p: WidgetPalette }) {
  const locale = snap?.locale ?? 'en';
  const extra = extraFor(locale);
  if (!snap || snap.signedOut) return card(signedOutBody(locale, extra.title_week, p), p, WIDGET_DEEP_LINKS.analytics);
  const maxV = Math.max(1, ...snap.bars);
  const todayIndex = (new Date().getDay() + 6) % 7;
  return card(
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>
      {header(extra.title_week, p)}
      {snap.usedPct != null ? (
        <FlexWidget style={{ flexDirection: 'column' }}>
          <TextWidget text={`${snap.usedPct}%`} style={{ color: p.ink, fontSize: 30, fontWeight: '700' }} />
          <TextWidget text={extra.used_in_time} style={{ color: p.muted, fontSize: 11 }} />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flex: 1, justifyContent: 'center' }}>
          <TextWidget text={extra.week_empty} style={{ color: p.muted, fontSize: 12 }} maxLines={2} />
        </FlexWidget>
      )}
      <FlexWidget style={{ flex: 1 }} />
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-end', width: 'match_parent', height: 22 }}>
        {snap.bars.slice(0, 7).map((v, i) => (
          <FlexWidget
            key={i}
            style={{
              flex: 1,
              height: Math.max(3, Math.round(22 * v / maxV)),
              marginHorizontal: 2,
              borderRadius: 2,
              backgroundColor: i === todayIndex ? p.accent : p.accentSoft,
            }}
          />
        ))}
      </FlexWidget>
      {staleNote(snap.updatedAt, locale, p)}
    </FlexWidget>,
    p,
    WIDGET_DEEP_LINKS.analytics,
  );
}

function actionBtn(label: string, filled: boolean, p: WidgetPalette, uri: string) {
  return (
    <FlexWidget
      style={{
        flex: 1,
        backgroundColor: filled ? p.accent : p.tile,
        borderRadius: 12,
        paddingVertical: 8,
        alignItems: 'center',
        justifyContent: 'center',
        marginHorizontal: 3,
      }}
      {...open(uri)}
    >
      <TextWidget text={label} style={{ color: filled ? p.onAccent : p.ink, fontSize: 11, fontWeight: '600' }} maxLines={1} />
    </FlexWidget>
  );
}

function iconSvg(kind: 'camera' | 'scan' | 'mic' | 'cart', color: string): string {
  if (kind === 'camera') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>`;
  }
  if (kind === 'scan') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"><path d="M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3"/><path d="M6 12h12"/></svg>`;
  }
  if (kind === 'mic') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M3 4h2l2.2 11h11.3l2-7H7"/></svg>`;
}

function quickTile(label: string, kind: 'camera' | 'scan' | 'mic' | 'cart', filled: boolean, p: WidgetPalette, uri: string) {
  const icon = filled ? p.onAccent : p.ink;
  return (
    <FlexWidget
      style={{
        flex: 1,
        flexDirection: 'column',
        alignItems: 'center',
        marginHorizontal: 4,
      }}
      {...open(uri)}
    >
      <FlexWidget
        style={{
          width: 'match_parent',
          height: 56,
          borderRadius: 14,
          backgroundColor: filled ? p.accent : p.tile,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <SvgWidget svg={iconSvg(kind, icon)} style={{ width: 18, height: 18 }} />
      </FlexWidget>
      <TextWidget text={label} style={{ color: p.ink, fontSize: 10, fontWeight: '600', marginTop: 4 }} maxLines={1} />
    </FlexWidget>
  );
}

export function QuickAddCard({ snap, width, p }: { snap: ProfileSnapshot | null; width: number; p: WidgetPalette }) {
  const extra = extraFor(snap?.locale ?? 'en');
  const small = !isMedium(width);
  return card(
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>
      {header(extra.title_quick, p)}
      <FlexWidget style={{ flex: 1, justifyContent: 'center', flexDirection: 'column', width: 'match_parent' }}>
        {small ? (
          <>
            <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', marginBottom: 8 }}>
              {quickTile(extra.meal, 'camera', true, p, WIDGET_DEEP_LINKS.kcal)}
              {quickTile(extra.scan, 'scan', false, p, WIDGET_DEEP_LINKS.scan)}
            </FlexWidget>
            <FlexWidget style={{ flexDirection: 'row', width: 'match_parent' }}>
              {quickTile(extra.say_it, 'mic', false, p, WIDGET_DEEP_LINKS.kcal)}
              {quickTile(extra.list, 'cart', false, p, WIDGET_DEEP_LINKS.shopping)}
            </FlexWidget>
          </>
        ) : (
          <FlexWidget style={{ flexDirection: 'row', width: 'match_parent' }}>
            {quickTile(extra.meal, 'camera', true, p, WIDGET_DEEP_LINKS.kcal)}
            {quickTile(extra.scan, 'scan', false, p, WIDGET_DEEP_LINKS.scan)}
            {quickTile(extra.say_it, 'mic', false, p, WIDGET_DEEP_LINKS.kcal)}
            {quickTile(extra.list, 'cart', false, p, WIDGET_DEEP_LINKS.shopping)}
          </FlexWidget>
        )}
      </FlexWidget>
    </FlexWidget>,
    p,
    small ? WIDGET_DEEP_LINKS.kcal : undefined,
  );
}

export function TodayCard({
  fridge,
  kcal,
  meals,
  profile,
  p,
}: {
  fridge: FridgeSnapshot | null;
  kcal: KcalSnapshot | null;
  meals: MealsSnapshot | null;
  profile: ProfileSnapshot | null;
  p: WidgetPalette;
}) {
  const locale = profile?.locale ?? kcal?.locale ?? fridge?.locale ?? 'en';
  const copy = copyFor(locale);
  const extra = extraFor(locale);
  const signedOut = (profile?.signedOut ?? true) && (fridge?.signedOut ?? true);
  if (signedOut) return card(signedOutBody(locale, extra.title_today, p), p, WIDGET_DEEP_LINKS.inventory);
  const dinner = meals && !meals.signedOut && meals.tier === 'premium'
    ? meals.slots.find((s) => s.active) ?? meals.slots[meals.slots.length - 1]
    : undefined;
  const progress = kcal && kcal.tier !== 'free' && kcal.target ? (kcal.eaten ?? 0) / Math.max(kcal.target, 1) : 0;
  const first = fridge && !fridge.signedOut && fridge.top[0] ? extra.holo_first(fridge.top[0].name) : fridge && !fridge.signedOut && fridge.expiring3d === 0 ? copy.fridge_empty : '';
  return card(
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent' }}>
        <FlexWidget style={{ flex: 1, flexDirection: 'column' }}>
          {eyebrow(extra.title_today, p)}
          <TextWidget text={greeting(locale, new Date().getHours(), profile?.firstName ?? '')} style={{ color: p.ink, fontSize: 18, fontWeight: '700', marginTop: 4 }} maxLines={1} truncate="END" />
        </FlexWidget>
        {holoMark(p, 40)}
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent', marginTop: 8 }}>
        {kcalRing(
          progress,
          kcal && kcal.tier !== 'free' && kcal.eaten != null ? fmtNumber(kcal.eaten) : '—',
          kcal && kcal.tier !== 'free' && kcal.target != null ? extra.of_target(kcal.target) : '',
          p,
          96,
        )}
        <FlexWidget style={{ flex: 1, flexDirection: 'column', marginLeft: 12 }}>
          {kcal && kcal.tier !== 'free' && kcal.remaining != null ? (
            <TextWidget text={copy.kcal_left(kcal.remaining)} style={{ color: p.ink, fontSize: 15, fontWeight: '600' }} maxLines={1} />
          ) : null}
          {kcal && kcal.tier !== 'free' && kcal.protein != null && kcal.carbs != null && kcal.fat != null ? (
            <TextWidget text={extra.macros(kcal.protein, kcal.carbs, kcal.fat)} style={{ color: p.muted, fontSize: 11 }} />
          ) : null}
          <FlexWidget style={{ flexDirection: 'row', marginTop: 6 }}>
            {fridge && !fridge.signedOut && fridge.expiring3d > 0 ? (
              <FlexWidget style={{ backgroundColor: p.warmSoft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, marginRight: 6 }}>
                <TextWidget text={extra.use_soon_chip(fridge.expiring3d)} style={{ color: p.warm, fontSize: 10, fontWeight: '600' }} />
              </FlexWidget>
            ) : null}
            {fridge && !fridge.signedOut && fridge.total > 0 ? (
              <FlexWidget style={{ backgroundColor: p.accentSoft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
                <TextWidget text={extra.in_fridge(fridge.total)} style={{ color: p.accent, fontSize: 10, fontWeight: '600' }} />
              </FlexWidget>
            ) : null}
          </FlexWidget>
        </FlexWidget>
      </FlexWidget>
      {dinner ? (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: p.tile, borderRadius: 16, padding: 8, marginTop: 10, width: 'match_parent' }} {...open(WIDGET_DEEP_LINKS.mealPlan)}>
          {dinner.photo ? (
            <ImageWidget image={`data:image/jpeg;base64,${dinner.photo}`} imageWidth={56} imageHeight={56} radius={12} resizeMode="cover" style={{ width: 56, height: 56, borderRadius: 12 }} />
          ) : (
            <FlexWidget style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' }}>
              <TextWidget text="🍴" style={{ fontSize: 16, color: p.muted }} />
            </FlexWidget>
          )}
          <FlexWidget style={{ flex: 1, marginLeft: 10, flexDirection: 'column' }}>
            {eyebrow(slotLabel(extra, dinner.slot), p)}
            <TextWidget text={dinner.title} style={{ color: p.ink, fontSize: 13, fontWeight: '600' }} maxLines={2} truncate="END" />
            {dinner.kcal != null ? <TextWidget text={`${fmtNumber(dinner.kcal)} ${extra.kcal}`} style={{ color: p.muted, fontSize: 11 }} /> : null}
          </FlexWidget>
        </FlexWidget>
      ) : meals && !meals.signedOut && meals.tier === 'premium' ? (
        <TextWidget text={extra.no_plan} style={{ color: p.muted, fontSize: 13, marginTop: 10 }} />
      ) : null}
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', marginTop: 10 }}>
        {actionBtn(extra.photo_meal, true, p, WIDGET_DEEP_LINKS.kcal)}
        {actionBtn(extra.scan, false, p, WIDGET_DEEP_LINKS.scan)}
        {actionBtn(extra.say_it, false, p, WIDGET_DEEP_LINKS.kcal)}
      </FlexWidget>
      <FlexWidget style={{ flex: 1 }} />
      {first ? (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
          {holoMark(p, 26)}
          <FlexWidget style={{ flex: 1, marginLeft: 8 }}>
            <TextWidget text={first} style={{ color: p.ink, fontSize: 12 }} maxLines={2} />
          </FlexWidget>
        </FlexWidget>
      ) : null}
    </FlexWidget>,
    p,
  );
}

/** Tonight (14 Dec 2026): Cook now's first dish; the words arrive translated in the snapshot. */
export function TonightCard({ snap, p }: { snap: TonightSnapshot | null; p: WidgetPalette }) {
  const locale = snap?.locale ?? 'en';
  if (!snap || snap.signedOut) return card(signedOutBody(locale, snap?.eyebrow || 'Tonight', p), p, WIDGET_DEEP_LINKS.cookNow);
  return card(
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent', flexDirection: 'column', flex: 1 }}>
      {header(snap.eyebrow, p)}
      <FlexWidget style={{ flex: 1, justifyContent: 'center', flexDirection: 'column', width: 'match_parent' }}>
        {snap.title ? (
          <FlexWidget style={{ flexDirection: 'column', width: 'match_parent' }}>
            <TextWidget text={snap.title} style={{ color: p.ink, fontSize: 15, fontWeight: '700' }} maxLines={2} truncate="END" />
            {snap.meta ? <TextWidget text={snap.meta} style={{ color: p.muted, fontSize: 11, marginTop: 4 }} maxLines={2} truncate="END" /> : null}
          </FlexWidget>
        ) : (
          <TextWidget text={snap.empty} style={{ color: p.muted, fontSize: 13 }} maxLines={3} />
        )}
      </FlexWidget>
      {staleNote(snap.updatedAt, locale, p)}
    </FlexWidget>,
    p,
    snap.title ? WIDGET_DEEP_LINKS.cookNow : WIDGET_DEEP_LINKS.quickFridge,
  );
}
