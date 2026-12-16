import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { buildOg, buildTwitter, BASE } from '@/lib/metadata';
import GlossaryFilter from '@/components/ui/GlossaryFilter';
import { getAiGlossary } from '@/lib/glossaryData';
import { SITE_NAME } from '@/lib/site';
import { stripInlineLinks } from '@/lib/inlineLinks';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const AI_GLOSSARY = await getAiGlossary();
  const { locale } = await params;
  setRequestLocale(locale);
  const isRu = locale === 'ru';
  const title = isRu ? 'Глоссарий ИИ — термины и определения' : 'AI glossary — terms and definitions';
  const description = isRu
    ? `Понятные объяснения ${AI_GLOSSARY.length}+ ключевых терминов искусственного интеллекта: LLM, промпт-инжиниринг, RAG, галлюцинации и другие — простыми словами.`
    : `Clear explanations of ${AI_GLOSSARY.length}+ key artificial intelligence terms: LLM, prompt engineering, RAG, hallucinations, and more — in plain language.`;

  return {
    title,
    description,
    openGraph: buildOg({ url: `${BASE}/${locale}/ai/glossary`, title, description, locale }),
    twitter: buildTwitter({ url: `${BASE}/${locale}/ai/glossary`, title, description, locale }),
    alternates: {
      canonical: `${BASE}/${locale}/ai/glossary`,
      languages: { ru: `${BASE}/ru/ai/glossary`, en: `${BASE}/en/ai/glossary`, 'x-default': `${BASE}/en/ai/glossary` },
    },
  };
}

export default async function AiGlossaryPage({ params }: Props) {
  const AI_GLOSSARY = await getAiGlossary();
  const { locale } = await params;
  const isRu = locale === 'ru';
  const loc = (isRu ? 'ru' : 'en') as 'ru' | 'en';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'DefinedTermSet',
    '@id': `${BASE}/${locale}/ai/glossary#dictionary`,
    name: isRu ? `Глоссарий ИИ ${SITE_NAME}` : `${SITE_NAME} AI Glossary`,
    url: `${BASE}/${locale}/ai/glossary`,
    hasDefinedTerm: AI_GLOSSARY.map((t) => ({
      '@type': 'DefinedTerm',
      '@id': `${BASE}/${locale}/ai/glossary/${t.slug}`,
      name: t.term[loc],
      description: stripInlineLinks(t.definition[loc]),
      url: `${BASE}/${locale}/ai/glossary/${t.slug}`,
    })),
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: isRu ? 'Главная' : 'Home', item: `${BASE}/${locale}` },
      { '@type': 'ListItem', position: 2, name: 'AI', item: `${BASE}/${locale}/ai` },
      { '@type': 'ListItem', position: 3, name: isRu ? 'Глоссарий ИИ' : 'AI Glossary', item: `${BASE}/${locale}/ai/glossary` },
    ],
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }} />
      <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-2">
        {isRu ? 'Глоссарий ИИ' : 'AI Glossary'}
      </h1>
      <p className="text-muted text-sm mb-8 leading-relaxed">
        {isRu
          ? `Собрали ${AI_GLOSSARY.length}+ ключевых терминов из мира искусственного интеллекта и объяснили их простыми словами — без жаргона, который понятен только специалистам. Кликните на термин, чтобы раскрыть определение, или воспользуйтесь поиском.`
          : `We've collected ${AI_GLOSSARY.length}+ key artificial intelligence terms and explained them in plain language — no jargon that only specialists would understand. Click a term to expand its definition, or use the search box.`}
      </p>

      <GlossaryFilter terms={AI_GLOSSARY} locale={loc} basePath="ai/glossary" />
    </div>
  );
}
