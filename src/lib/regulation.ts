import { unstable_cache } from 'next/cache';
import { client } from './sanity';
import { REGULATION_DATA, type CountryReg, type RegStatus } from './regulationData';

/**
 * The regulation map's data, read from Sanity with the source file as a net.
 *
 * The 46 countries used to be a TypeScript constant, so every correction meant
 * a deploy — and law does not wait for a deploy. They live in Sanity now and
 * are editable from /admin/regulation.
 *
 * REGULATION_DATA stays in the repo deliberately. If Sanity is unreachable the
 * page shows the last known good map rather than an empty one: stale facts beat
 * a blank page on a URL that 1,716 internal links point at.
 */

export type RegRegion = 'eu' | 'americas' | 'asia' | 'mena';

/** A country as the map renders it: the old shape plus what Sanity adds. */
export interface RegCountry extends CountryReg {
  region: RegRegion;
  /** A single memorable thing that happened here — what makes the entry worth reading. */
  factNote?: { ru: string; en: string };
  regulatorName?: string;
  regulatorNameEn?: string;
  sourceUrl?: string;
  /** ISO date. `updatedYear` is derived from it for the existing UI. */
  checkedAt: string;
  publishedAt?: string;
  /**
   * Whether this country has its own page at /regulation/<slug>.
   *
   * A flag rather than "does it have text": the two must be able to disagree.
   * Text can be half-written and not yet worth a URL, and a page can need
   * pulling without deleting what is in it.
   */
  hasPage?: boolean;
  page?: RawPage;
  /** Кто сверял данные с источниками регулятора. Пусто — значит не назначен. */
  reviewedBy?: RegReviewer;
}

export const REGION_LABELS: Record<RegRegion, { ru: string; en: string }> = {
  eu:       { ru: 'Европа',                     en: 'Europe' },
  americas: { ru: 'Америка',                    en: 'Americas' },
  asia:     { ru: 'Азия',                       en: 'Asia' },
  mena:     { ru: 'Ближний Восток / Африка',    en: 'Middle East / Africa' },
};

/**
 * Where a country sits when the fallback file is in play.
 *
 * This table is the reason Russia vanished from the map: region membership
 * lived only here, and a country absent from every row rendered nowhere while
 * still counting in the totals. In Sanity the region is a required field on the
 * country itself, so the problem cannot recur — this copy only serves the
 * offline fallback, and anything unlisted lands in `eu` rather than disappearing.
 */
const FALLBACK_REGION: Record<string, RegRegion> = {};
for (const [region, codes] of Object.entries({
  eu:       ['CZ','DE','FR','CH','GB','PT','ES','NL','NO','SE','EE','PL','IT','BY','UA','RU'],
  americas: ['US','CA','SV','BR','MX','AR','BO'],
  asia:     ['SG','JP','AU','KR','IN','CN','TR','KZ','GE','TH','ID','PH','PK','UZ','BD','NP'],
  mena:     ['AE','SA','EG','DZ','MA','TN','ZA'],
}) as [RegRegion, string[]][]) {
  for (const c of codes) FALLBACK_REGION[c] = region;
}

interface SanityRegDoc {
  iso2: string;
  isoNum: string;
  slug: string;
  status: RegStatus;
  region: RegRegion;
  nameRu: string; nameEn: string;
  summaryRu: string; summaryEn: string;
  detailsRu: string; detailsEn: string;
  taxNoteRu?: string; taxNoteEn?: string;
  factNoteRu?: string; factNoteEn?: string;
  regulatorName?: string;
  regulatorNameEn?: string;
  sourceUrl?: string;
  checkedAt: string;
  publishedAt?: string;
  hasPage?: boolean;
  page?: RawPage;
  reviewedBy?: RegReviewer;
}

/** Проверяющий страны — ровно то, что нужно разметке, без остального профиля.
 *  Поля имени по языкам тянутся потому, что имя собирает authorName(), а не
 *  одно поле `name`: часть профилей заполнена только по-русски. */
export interface RegReviewer {
  name: string;
  slug: string;
  entityKind?: 'person' | 'organization';
  firstNameRu?: string | null; lastNameRu?: string | null;
  firstNameEn?: string | null; lastNameEn?: string | null;
  roleRu?: string | null; roleEn?: string | null;
}

/** The long-form fields, still as the editor typed them. Parsed at render. */
export interface RawPage {
  intro?: Bi; figures?: Bi; body?: Bi;
  allowed?: Bi; restricted?: Bi;
  timeline?: Bi; faq?: Bi; sources?: Bi; related?: Bi;
  seoTitle?: Bi; seoDescription?: Bi;
}
interface Bi { ru?: string; en?: string }

const QUERY = `*[_type == "regulationCountry"]{
  iso2, isoNum, "slug": slug.current, status, region,
  "nameRu": name.ru, "nameEn": name.en,
  "summaryRu": summary.ru, "summaryEn": summary.en,
  "detailsRu": details.ru, "detailsEn": details.en,
  "taxNoteRu": taxNote.ru, "taxNoteEn": taxNote.en,
  "factNoteRu": factNote.ru, "factNoteEn": factNote.en,
  regulatorName, regulatorNameEn, sourceUrl, checkedAt, publishedAt, hasPage, page,
  "reviewedBy": reviewedBy->{
    name, "slug": slug.current, entityKind,
    firstNameRu, lastNameRu, firstNameEn, lastNameEn, roleRu, roleEn
  }
}`;

function fromSanity(d: SanityRegDoc): RegCountry {
  return {
    iso2: d.iso2,
    isoNum: d.isoNum,
    slug: d.slug,
    name: { ru: d.nameRu, en: d.nameEn },
    status: d.status,
    summary: { ru: d.summaryRu, en: d.summaryEn },
    details: { ru: d.detailsRu, en: d.detailsEn },
    ...(d.taxNoteRu || d.taxNoteEn
      ? { taxNote: { ru: d.taxNoteRu ?? '', en: d.taxNoteEn ?? '' } }
      : {}),
    ...(d.factNoteRu || d.factNoteEn
      ? { factNote: { ru: d.factNoteRu ?? '', en: d.factNoteEn ?? '' } }
      : {}),
    updatedYear: (d.checkedAt ?? '').slice(0, 4),
    publishedAt: d.publishedAt,
    region: d.region,
    regulatorName: d.regulatorName,
    regulatorNameEn: d.regulatorNameEn,
    sourceUrl: d.sourceUrl,
    checkedAt: d.checkedAt,
    hasPage: Boolean(d.hasPage),
    ...(d.page ? { page: d.page } : {}),
    ...(d.reviewedBy?.name ? { reviewedBy: d.reviewedBy } : {}),
  };
}

function fromFile(): RegCountry[] {
  return REGULATION_DATA.map(c => ({
    ...c,
    region: FALLBACK_REGION[c.iso2] ?? 'eu',
    checkedAt: `${c.updatedYear}-01-01`,
  }));
}

/** Регулятор на языке страницы. До 17.12.2026 поле было одно, по-русски, и
 *  /en/regulation/uae выводил «VARA (Дубай)» (аудит 16.12). */
export function regulatorLabel(c: { regulatorName?: string; regulatorNameEn?: string }, isRu: boolean): string | undefined {
  return (isRu ? c.regulatorName : (c.regulatorNameEn || c.regulatorName)) || undefined;
}

export const getRegulationCountries = unstable_cache(
  async (): Promise<RegCountry[]> => {
    try {
      const docs: SanityRegDoc[] = await client.fetch(QUERY);
      // An empty result is not an outage but it is not a map either — before
      // the migration ran this query returned nothing, and rendering that would
      // have replaced 46 countries with a blank page.
      if (!docs?.length) return fromFile();
      return docs
        .map(fromSanity)
        .sort((a, b) => a.name.en.localeCompare(b.name.en));
    } catch {
      return fromFile();
    }
  },
  ['regulation-countries'],
  // Час: тексты по странам меняются раз в месяцы, а правка в админке
  // сбрасывает тег `regulation` и видна сразу.
  { revalidate: 3600, tags: ['regulation'] }
);

/**
 * Тот же список, но без длинных текстов страниц.
 *
 * Карта и указатель — клиентские компоненты, а всё, что уходит в такой
 * компонент пропсами, Next повторяет в разметке вторым экземпляром: сначала
 * HTML, потом тот же объект в `<script>` для гидратации. Поле `page` держит
 * полные статьи сорока семи стран — замер 07.10.2026: 819 КБ из 946 КБ
 * выборки, и ровно из-за него `/en/regulation` отдавал 1,1 МБ при двадцати
 * килобайтах читаемого текста. Ни карта, ни указатель, ни раскрывающаяся
 * карточка это поле не читают — его читает только страница страны.
 */
export function withoutPageText(countries: RegCountry[]): RegCountry[] {
  return countries.map(c => {
    const lite = { ...c };
    delete lite.page;
    return lite;
  });
}

/** Newest check across all countries — what `dateModified` should say. */
export function lastCheckedAt(countries: RegCountry[]): string {
  return countries.reduce((max, c) => (c.checkedAt > max ? c.checkedAt : max), '');
}
