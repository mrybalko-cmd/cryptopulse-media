import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { SITE_HOST, SITE_URL } from '@/lib/site';

const BASE = SITE_URL;

// Метка версии маршрута. Возвращается в ответе, чтобы можно было убедиться,
// какой код сейчас живёт на сайте. 24.09.2026 сброс кэша «срабатывал», но
// страница пересобиралась со старым текстом, и полчаса ушло на догадки —
// выкатился ли нужный коммит. Теперь это один запрос.
const ROUTE_VERSION = '2026-09-24-per-page-tags';

async function pingIndexNow(urls: string[]) {
  const key = process.env.INDEXNOW_KEY;
  if (!key || urls.length === 0) return;

  try {
    await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: SITE_HOST,
        key,
        keyLocation: `${BASE}/${key}.txt`,
        urlList: urls,
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // IndexNow ping is best-effort — never block revalidation
  }
}

async function pingGoogleSitemap() {
  try {
    await fetch(
      `https://www.google.com/ping?sitemap=${encodeURIComponent(`${BASE}/news-sitemap.xml`)}`,
      { signal: AbortSignal.timeout(5000) }
    );
  } catch {
    // best-effort
  }
}

export async function POST(request: NextRequest) {
  const secret = request.nextUrl.searchParams.get('secret');
  if (secret !== process.env.REVALIDATE_SECRET) {
    return NextResponse.json({ error: 'Invalid secret' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const { type, slug, locale } = body;

  const urlsToIndex: string[] = [];

  if (type === 'article' && slug) {
    revalidateTag('articles', { expire: 0 });
    revalidateTag('exchange-mentions', 'max');
    // Ping tells Google to re-fetch the sitemap, but that's pointless if our
    // own ISR cache still serves the pre-publish version for up to 5 min —
    // bust it here so the ping actually reflects the new item immediately.
    revalidatePath('/sitemap.xml');
    revalidatePath('/news-sitemap.xml');
    if (locale) {
      // Персональный тег материала обязателен, а не желателен. revalidatePath
      // сбрасывает только отрисовку: без этой строки страница пересобралась
      // бы, прочитала данные из кэша и показала СТАРЫЙ текст. Пока окно
      // данных было пять минут, это сходило с рук. С 24.09.2026 окно час,
      // и старый текст держался бы час.
      revalidateTag(`article:${locale}:${slug}`, { expire: 0 });
      revalidatePath(`/${locale}/articles/${slug}`);
      revalidatePath(`/${locale}`, 'page');
      urlsToIndex.push(`${BASE}/${locale}/articles/${slug}`);
    } else {
      // Локаль не передали — сбрасываем постраничный тег вместо обхода
      // всего маршрута. Раньше эта строка помечала устаревшими все статьи.
      revalidateTag('article-item', { expire: 0 });
      revalidatePath('/ru', 'page');
      revalidatePath('/en', 'page');
      // No locale given — slug is only valid for one language, so we can't
      // build the other locale's URL (it has its own translated slug).
      // Pinging both with this same slug would submit a non-existent URL.
    }
    revalidatePath('/ru/articles', 'page');
    revalidatePath('/en/articles', 'page');
    revalidatePath('/ru/ai', 'page');
    revalidatePath('/en/ai', 'page');
  // Тег `popular` здесь сбрасывать НЕЛЬЗЯ, хотя рука тянется. «Популярное»
  // стоит в боковой колонке каждого материала, и его сброс пометил бы
  // устаревшими все 2200 страниц архива — ровно та рассылка пересборок, из-за
  // которой счёт за сентябрь дошёл до $20 по одной строке. Смысла в нём тоже
  // нет: список строится по просмотрам, а у только что вышедшего материала их
  // ноль. Блок обновится сам по своему окну.

  } else if (type === 'regulation') {
    // Country data and the long country pages. Scripts that write straight to
    // Sanity bypass the admin's own revalidation, so without this the map and
    // the country pages keep serving the previous text for up to five minutes
    // and the edit looks like it did not save.
    revalidateTag('regulation', { expire: 0 });
    revalidatePath('/sitemap.xml');
    revalidatePath('/ru/regulation', 'page');
    revalidatePath('/en/regulation', 'page');
    revalidatePath('/ru/regulation/[country]', 'page');
    revalidatePath('/en/regulation/[country]', 'page');
    if (slug) {
      urlsToIndex.push(`${BASE}/ru/regulation/${slug}`, `${BASE}/en/regulation/${slug}`);
    }
  } else if (type === 'ai') {
    // Каталог AI-сервисов. Прямая запись в Sanity ревалидацию не дёргает,
    // поэтому скрипты наполнения обязаны звать этот endpoint сами.
    revalidateTag('ai', { expire: 0 });
    revalidatePath('/sitemap.xml');
    revalidatePath('/ru/ai/tools', 'page');
    revalidatePath('/en/ai/tools', 'page');
    revalidatePath('/ru/ai/tools/[slug]', 'page');
    revalidatePath('/en/ai/tools/[slug]', 'page');
    if (slug) {
      urlsToIndex.push(`${BASE}/ru/ai/tools/${slug}`, `${BASE}/en/ai/tools/${slug}`);
    }
  } else if (type === 'news' && slug) {
    revalidateTag('news', { expire: 0 });
    revalidateTag('exchange-mentions', 'max');
    revalidatePath('/sitemap.xml');
    revalidatePath('/news-sitemap.xml');
    if (locale) {
      // См. комментарий в ветке статей: без персонального тега страница
      // пересоберётся со старым текстом и продержит его час.
      revalidateTag(`news:${locale}:${slug}`, { expire: 0 });
      revalidatePath(`/${locale}/news/${slug}`);
      revalidatePath(`/${locale}`, 'page');
      urlsToIndex.push(`${BASE}/${locale}/news/${slug}`);
    } else {
      // Локаль не передали — адрес одной страницы не построить. Раньше здесь
      // сбрасывался ВЕСЬ маршрут новостей, то есть все 1768 страниц.
      // Теперь сбрасываем постраничный тег: результат тот же, но это один
      // явный вызов, а не обход маршрута, и видно, что ветка аварийная.
      revalidateTag('news-item', { expire: 0 });
      revalidatePath('/ru', 'page');
      revalidatePath('/en', 'page');
      // No locale given — slug is only valid for one language, so we can't
      // build the other locale's URL (it has its own translated slug).
      // Pinging both with this same slug would submit a non-existent URL.
    }
    revalidatePath('/ru/news', 'page');
    revalidatePath('/en/news', 'page');
    revalidatePath('/ru/ai', 'page');
    revalidatePath('/en/ai', 'page');
  } else {
    revalidatePath('/', 'layout');
  }

  // Ping in background — don't await so revalidate response is instant
  if (urlsToIndex.length > 0) {
    void Promise.all([pingIndexNow(urlsToIndex), pingGoogleSitemap()]);
  }

  return NextResponse.json({ revalidated: true, version: ROUTE_VERSION, pinged: urlsToIndex, at: new Date().toISOString() });
}

export async function GET(request: NextRequest) {
  const secret = request.nextUrl.searchParams.get('secret');
  if (secret !== process.env.REVALIDATE_SECRET) {
    return NextResponse.json({ error: 'Invalid secret' }, { status: 401 });
  }

  const path = request.nextUrl.searchParams.get('path') || '/';
  revalidatePath(path);
  return NextResponse.json({ revalidated: true, path, at: new Date().toISOString() });
}
