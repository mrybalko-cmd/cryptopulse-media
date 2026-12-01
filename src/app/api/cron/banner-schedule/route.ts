import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { client } from '@/lib/sanity';
import { ASSET_CTA_TAG } from '@/lib/assetCta';

/**
 * Сброс кэша в момент старта или окончания показа баннера и кнопки на монете.
 *
 * Админка сбрасывает кэш при сохранении. Но если время «Показывать с» ещё не
 * наступило, в кэш попадает список без нового баннера, и держится он до часа
 * плюс час кэша страницы. Так 01.12.2026 баннер, сохранённый в 08:18 со стартом
 * 08:20 UTC, не появлялся. Задача запускается раз в 10 минут (vercel.json) и
 * сбрасывает тег, только когда у включённой записи за последние 15 минут
 * наступил startAt или endAt. Окно больше шага, чтобы не терять границу при
 * запоздалом запуске; лишний сброс безвреден.
 */
const WINDOW_SECONDS = 15 * 60;

const QUERY = `{
  "banners": count(*[_type == "sidebarBanner" && active == true && (
    (defined(startAt) && dateTime(startAt) <= dateTime(now()) && dateTime(startAt) > dateTime(now()) - $w) ||
    (defined(endAt) && dateTime(endAt) <= dateTime(now()) && dateTime(endAt) > dateTime(now()) - $w)
  )]),
  "cta": count(*[_type == "assetCta" && active == true && (
    (defined(startAt) && dateTime(startAt) <= dateTime(now()) && dateTime(startAt) > dateTime(now()) - $w) ||
    (defined(endAt) && dateTime(endAt) <= dateTime(now()) && dateTime(endAt) > dateTime(now()) - $w)
  )])
}`;

export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization');
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const hits = await client.fetch<{ banners: number; cta: number }>(
      QUERY,
      { w: WINDOW_SECONDS },
      { cache: 'no-store' },
    );
    if (hits.banners > 0) revalidateTag('banners', { expire: 0 });
    if (hits.cta > 0) revalidateTag(ASSET_CTA_TAG, { expire: 0 });
    return NextResponse.json({ ok: true, ...hits });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
