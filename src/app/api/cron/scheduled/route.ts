import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { client } from '@/lib/sanity';
import { ASSET_CTA_TAG } from '@/lib/assetCta';

/**
 * Сброс кэша в момент, когда наступает срок: старт или конец показа баннера и
 * кнопки на монете, время публикации отложенной новости или статьи.
 *
 * Сохранение в админке сбрасывает кэш сразу, когда срок ещё не наступил. В кэш
 * попадает состояние «до» (баннера нет в списке, у материала 404) и держится
 * до часа плюс час кэша страницы. 01.12.2026 так не появлялся баннер «001k BOT»
 * и не открывались английские версии двух отложенных новостей: адрес открыли
 * до срока, 404 закэшировался.
 *
 * Задача идёт раз в 10 минут (vercel.json) и сбрасывает только то, у чего срок
 * наступил за последние 15 минут. Окно шире шага, чтобы не потерять границу
 * при запоздалом запуске; повторный сброс безвреден.
 */
const WINDOW_SECONDS = 15 * 60;

const CROSSED = (field: string) =>
  `(defined(${field}) && dateTime(${field}) <= dateTime(now()) && dateTime(${field}) > dateTime(now()) - $w)`;

const QUERY = `{
  "banners": count(*[_type == "sidebarBanner" && active == true && (${CROSSED('startAt')} || ${CROSSED('endAt')})]),
  "cta": count(*[_type == "assetCta" && active == true && (${CROSSED('startAt')} || ${CROSSED('endAt')})]),
  "items": *[_type in ["news", "article"] && !(_id in path("drafts.**")) && defined(slug.current) && ${CROSSED('publishedAt')}]{
    _type, language, "slug": slug.current
  }
}`;

type Hits = {
  banners: number;
  cta: number;
  items: { _type: 'news' | 'article'; language: string; slug: string }[];
};

export async function GET(request: NextRequest) {
  const auth = request.headers.get('authorization');
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let hits: Hits;
  try {
    hits = await client.fetch<Hits>(QUERY, { w: WINDOW_SECONDS }, { cache: 'no-store' });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }

  if (hits.banners > 0) revalidateTag('banners', { expire: 0 });
  if (hits.cta > 0) revalidateTag(ASSET_CTA_TAG, { expire: 0 });

  const published: string[] = [];
  for (const item of hits.items) {
    const locale = item.language === 'ru' ? 'ru' : 'en';
    const isNews = item._type === 'news';
    // Те же теги, что в /api/revalidate: без персонального тега страница
    // пересоберётся, но прочитает из кэша данных прежний пустой ответ.
    revalidateTag(isNews ? 'news' : 'articles', { expire: 0 });
    revalidateTag('exchange-mentions', 'max');
    revalidateTag(`${isNews ? 'news' : 'article'}:${locale}:${item.slug}`, { expire: 0 });
    const path = `/${locale}/${isNews ? 'news' : 'articles'}/${item.slug}`;
    revalidatePath(path);
    published.push(path);
  }
  if (published.length > 0) {
    revalidatePath('/sitemap.xml');
    revalidatePath('/news-sitemap.xml');
    for (const locale of ['ru', 'en']) {
      revalidatePath(`/${locale}`, 'page');
      revalidatePath(`/${locale}/news`, 'page');
      revalidatePath(`/${locale}/articles`, 'page');
    }
  }

  return NextResponse.json({ ok: true, banners: hits.banners, cta: hits.cta, published });
}
