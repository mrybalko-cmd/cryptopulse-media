// Час вместо пяти минут — причина в src/app/[locale]/news/[slug]/page.tsx.
// Правки доезжают мимо окна: админка сбрасывает теги этого раздела.
export const revalidate = 3600;

import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { buildOg, buildTwitter, BASE, fitDesc } from '@/lib/metadata';
import { fetchAuthorBySlug, fetchAuthorFeed, fetchAuthorStats } from '@/lib/sanity';
import AuthorPageBody from './AuthorPageBody';
import { SITE_NAME } from '@/lib/site';
import { authorName } from '@/lib/authorName';
import { authorJsonLd } from '@/lib/authorJsonLd';

export const AUTHOR_PAGE_SIZE = 20;

type Props = { params: Promise<{ locale: string; slug: string }> };

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const author = await fetchAuthorBySlug(slug);
  if (!author) return {};
  const isRu = locale === 'ru';
  const role = (isRu ? author.roleRu : author.roleEn) || '';
  const display = authorName(author, locale);
  // У редакции-организации должности нет, и заголовок выходил
  // «Intokened.com | Intokened.com». Ей своё слово и без суффикса сайта.
  const isOrg = author.entityKind === 'organization' && !role;
  const title = isOrg
    ? `${display} — ${isRu ? 'редакция и все материалы' : 'newsroom and all stories'}`
    : `${display}${role ? ` — ${role}` : ''}`;
  const bio = isRu ? author.bioRu : author.bioEn;
  const description = bio
    ? fitDesc(bio, isOrg ? (isRu ? 'Все материалы редакции: новости, разборы и справочные страницы.' : 'Every story from the newsroom: news, analysis and reference pages.') : (isRu ? `Все материалы ${display} на ${SITE_NAME}: новости, разборы и справочные страницы.` : `All stories by ${display} on ${SITE_NAME}: news, analysis and reference pages.`))
    : isRu
    ? `Материалы автора ${display} на ${SITE_NAME}`
    : `Articles by ${display} on ${SITE_NAME}`;
  return {
    title: isOrg ? { absolute: title } : title,
    description,
    openGraph: buildOg({ url: `${BASE}/${locale}/authors/${slug}`, title, description, locale, image: author.photo }),
    twitter: buildTwitter({ url: `${BASE}/${locale}/authors/${slug}`, title, description, locale, image: author.photo }),
    alternates: {
      canonical: `${BASE}/${locale}/authors/${slug}`,
      languages: { ru: `${BASE}/ru/authors/${slug}`, en: `${BASE}/en/authors/${slug}`, 'x-default': `${BASE}/en/authors/${slug}` },
    },
  };
}

export default async function AuthorPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const isRu = locale === 'ru';

  const [author, feed, stats] = await Promise.all([
    fetchAuthorBySlug(slug),
    fetchAuthorFeed(slug, locale, AUTHOR_PAGE_SIZE, 0),
    fetchAuthorStats(slug, locale),
  ]);

  if (!author) notFound();

  return (
    <>
      <script type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(authorJsonLd(author, locale, slug, isRu)) }} />
      <AuthorPageBody
        locale={locale}
        slug={slug}
        author={author}
        items={feed.items}
        stats={stats}
        page={1}
        pageSize={AUTHOR_PAGE_SIZE}
      />
    </>
  );
}
