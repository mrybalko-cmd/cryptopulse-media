import { unstable_cache } from 'next/cache';
// Читаем через adminClient, а не через общий client: тот ходит в CDN Sanity,
// который сразу после сохранения ещё отдаёт прежнюю копию документа —
// форма возвращалась со снятой галочкой. Имя оставлено прежним, чтобы
// не трогать 65 обращений ниже.
import { BROKER_LOCALIZED_KEYS, type BrokerLocalizedFields, type BrokerRegulator } from '@/lib/brokerFields';
import { EXCHANGE_PASSPORT_KEYS, type ExchangePassportText } from '@/lib/exchangePassport';
import { adminClient as client, writeClient } from '@/lib/sanity';
import type { Permission } from './permissions';
import type { PortableTextBlock } from './portableText';
import { pragueDateKey, pragueDateKeyToUTCDate } from './timezone';

// ---------------- Admin users ----------------

export interface AdminUserDoc {
  _id: string;
  name: string;
  email: string;
  passwordHash?: string;
  isOwner: boolean;
  permissions: Permission[];
  active: boolean;
  createdAt: string;
}

export async function fetchAdminUserByEmail(email: string): Promise<AdminUserDoc | null> {
  return client.fetch(
    `*[_type == "adminUser" && email == $email][0]{ _id, name, email, passwordHash, isOwner, permissions, active, createdAt }`,
    { email: email.toLowerCase().trim() }
  );
}

export async function fetchAdminUsers(): Promise<AdminUserDoc[]> {
  return client.fetch(
    `*[_type == "adminUser"] | order(createdAt asc){ _id, name, email, isOwner, permissions, active, createdAt }`
  );
}

export async function fetchAdminUserById(id: string): Promise<AdminUserDoc | null> {
  return client.fetch(`*[_type == "adminUser" && _id == $id][0]{ _id, name, email, isOwner, permissions, active, createdAt }`, { id });
}

export async function countAdminUsers(): Promise<number> {
  return client.fetch(`count(*[_type == "adminUser"])`);
}

export async function createAdminUser(input: {
  name: string;
  email: string;
  passwordHash: string;
  isOwner: boolean;
  permissions: Permission[];
}) {
  return writeClient.create({
    _type: 'adminUser',
    name: input.name,
    email: input.email.toLowerCase().trim(),
    passwordHash: input.passwordHash,
    isOwner: input.isOwner,
    permissions: input.isOwner ? [] : input.permissions,
    active: true,
    createdAt: new Date().toISOString(),
  });
}

/**
 * Сколько в системе активных владельцев.
 *
 * Нужно, чтобы последний владелец не смог снять с себя права или
 * деактивировать себя: управлять пользователями стало бы некому, а вернуть
 * доступ из админки невозможно — удаления и восстановления там нет.
 */
/**
 * Удалить учётную запись сотрудника.
 *
 * Записи журнала действий не пострадают: он хранит имя и почту строками, а
 * не ссылкой, поэтому история остаётся читаемой и после удаления автора
 * действий. Входящих ссылок на adminUser в базе нет вовсе (проверено
 * 30.09.2026), так что удаление не упрётся в чужой документ.
 *
 * Все проверки — кого можно удалять — живут в действии, а не здесь: тут
 * только сама операция.
 */
export async function deleteAdminUser(id: string): Promise<void> {
  await writeClient.delete(id);
}

export async function countActiveOwners(): Promise<number> {
  return client.fetch<number>(
    `count(*[_type == "adminUser" && isOwner == true && active != false])`,
  );
}

export async function updateAdminUser(id: string, input: {
  name: string;
  isOwner: boolean;
  permissions: Permission[];
  active: boolean;
}) {
  await writeClient
    .patch(id)
    .set({
      name: input.name,
      isOwner: input.isOwner,
      permissions: input.isOwner ? [] : input.permissions,
      active: input.active,
    })
    .commit({ autoGenerateArrayKeys: false });
}

export async function updateAdminUserPassword(id: string, passwordHash: string) {
  await writeClient.patch(id).set({ passwordHash }).commit({ autoGenerateArrayKeys: false });
}

export async function fetchAdminUserPasswordHash(id: string): Promise<string | null> {
  const doc = await client.fetch<{ passwordHash?: string } | null>(
    `*[_type == "adminUser" && _id == $id][0]{ passwordHash }`,
    { id }
  );
  return doc?.passwordHash ?? null;
}

// ---------------- Banners ----------------

export type BannerPlacement = 'sidebar' | 'inline';
export type BannerContentTypes = 'all' | 'news' | 'article';

export interface AdminBannerDoc {
  _id: string;
  title: string;
  placement: BannerPlacement;
  contentTypes: BannerContentTypes;
  image: string | null;
  /** Только у баннера в тексте: 320×80. */
  mobileImage: string | null;
  altText: string;
  link: string;
  language: 'all' | 'ru' | 'en';
  weight: number;
  startAt?: string;
  endAt?: string;
  active: boolean;
  /** Когда остановили кнопкой или галочкой. Нет у работающих и у старых записей. */
  stoppedAt?: string;
  impressions: number;
  clicks: number;
}

const BANNER_PROJECTION = `
  _id, title, "placement": coalesce(placement, "sidebar"), "contentTypes": coalesce(contentTypes, "all"),
  "image": image.asset->url, "mobileImage": mobileImage.asset->url, altText, link, language, weight, startAt, endAt, active, stoppedAt,
  "impressions": coalesce(impressions, 0), "clicks": coalesce(clicks, 0)
`;

export async function fetchAdminBanners(): Promise<AdminBannerDoc[]> {
  return client.fetch(`*[_type == "sidebarBanner"] | order(_createdAt desc){ ${BANNER_PROJECTION} }`);
}

export async function fetchAdminBannerById(id: string): Promise<AdminBannerDoc | null> {
  return client.fetch(`*[_type == "sidebarBanner" && _id == $id][0]{ ${BANNER_PROJECTION} }`, { id });
}

export interface BannerInput {
  title: string;
  placement: BannerPlacement;
  contentTypes: BannerContentTypes;
  mobileImageAssetId?: string;
  altText: string;
  link: string;
  language: 'all' | 'ru' | 'en';
  weight: number;
  startAt?: string;
  endAt?: string;
  active: boolean;
  imageAssetId?: string;
}

export async function createBanner(input: BannerInput) {
  return writeClient.create({
    _type: 'sidebarBanner',
    title: input.title,
    placement: input.placement,
    contentTypes: input.contentTypes,
    ...(input.mobileImageAssetId ? { mobileImage: { _type: 'image', asset: { _type: 'reference', _ref: input.mobileImageAssetId } } } : {}),
    altText: input.altText,
    link: input.link,
    language: input.language,
    weight: input.weight,
    ...(input.startAt ? { startAt: input.startAt } : {}),
    ...(input.endAt ? { endAt: input.endAt } : {}),
    active: input.active,
    ...(input.active ? {} : { stoppedAt: new Date().toISOString() }),
    impressions: 0,
    clicks: 0,
    ...(input.imageAssetId ? { image: { _type: 'image', asset: { _type: 'reference', _ref: input.imageAssetId } } } : {}),
  });
}

export async function updateBanner(id: string, input: BannerInput) {
  const patch = writeClient.patch(id).set({
    title: input.title,
    placement: input.placement,
    contentTypes: input.contentTypes,
    altText: input.altText,
    link: input.link,
    language: input.language,
    weight: input.weight,
    active: input.active,
  });
  if (input.startAt) patch.set({ startAt: input.startAt }); else patch.unset(['startAt']);
  if (input.endAt) patch.set({ endAt: input.endAt }); else patch.unset(['endAt']);
  if (input.imageAssetId) patch.set({ image: { _type: 'image', asset: { _type: 'reference', _ref: input.imageAssetId } } });
  if (input.mobileImageAssetId) patch.set({ mobileImage: { _type: 'image', asset: { _type: 'reference', _ref: input.mobileImageAssetId } } });
  markStopped(patch, input.active);
  await patch.commit({ autoGenerateArrayKeys: false });
}

/**
 * Сколько баннеров этого места сейчас реально в ротации: включены, дата
 * начала наступила, срок не вышел. Сайт берёт не больше пяти, шестой молча
 * не показывался бы — поэтому админка не даёт его включить.
 */
export async function countLiveBanners(placement: BannerPlacement, exceptId = ''): Promise<number> {
  return client.fetch(
    `count(*[_type == "sidebarBanner" && active == true && coalesce(placement, "sidebar") == $placement
      && _id != $exceptId && (!defined(startAt) || startAt <= now()) && (!defined(endAt) || endAt >= now())])`,
    { placement, exceptId },
  );
}

/** Попадёт ли баннер в ротацию прямо сейчас (а не по расписанию в будущем). */
export function bannerLiveNow(b: { active: boolean; startAt?: string; endAt?: string }): boolean {
  const now = Date.now();
  return b.active && (!b.startAt || new Date(b.startAt).getTime() <= now) && (!b.endAt || new Date(b.endAt).getTime() >= now);
}

type Patch = ReturnType<typeof writeClient.patch>;

/**
 * Дата остановки живёт рядом с полем active. setIfMissing, а не set: повторное
 * сохранение уже остановленной записи не должно сдвигать дату на «сейчас».
 * Счётчики показов и кликов здесь не трогаются ни в одну сторону.
 */
function markStopped(patch: Patch, active: boolean) {
  if (active) patch.unset(['stoppedAt']);
  else patch.setIfMissing({ stoppedAt: new Date().toISOString() });
}

/** Остановить или вернуть в показ баннер либо кнопку монеты, не трогая остальное. */
export async function setPlacementActive(type: 'sidebarBanner' | 'assetCta', id: string, active: boolean) {
  const doc = await client.fetch<{ _id: string } | null>(`*[_type == $type && _id == $id][0]{ _id }`, { type, id });
  if (!doc) throw new Error(`Нет записи ${id}`);
  const patch = writeClient.patch(id).set({ active });
  markStopped(patch, active);
  await patch.commit({ autoGenerateArrayKeys: false });
}

// ---------------- Кнопки партнёров на монетах ----------------

export interface AdminAssetCtaDoc {
  _id: string;
  coinSlug: string;
  active: boolean;
  mode: 'buy' | 'sell' | 'both' | 'custom';
  labelRu?: string;
  labelEn?: string;
  url: string;
  sellUrl?: string;
  partner?: string;
  color?: string;
  showAdLabel: boolean;
  language: 'all' | 'ru' | 'en';
  places: { cards: boolean; table: boolean; page: boolean; sticky: boolean };
  startAt?: string;
  endAt?: string;
  stoppedAt?: string;
  /** Пишет только /api/coin-cta-click. Форма эти поля не отправляет. */
  clicks: number;
  sellClicks: number;
}

const ASSET_CTA_PROJECTION = `
  _id, coinSlug, mode, labelRu, labelEn, url, sellUrl, partner, color,
  "active": coalesce(active, true),
  "showAdLabel": coalesce(showAdLabel, false),
  "language": coalesce(language, "all"),
  "places": {
    "cards":  coalesce(places.cards,  true),
    "table":  coalesce(places.table,  true),
    "page":   coalesce(places.page,   true),
    "sticky": coalesce(places.sticky, true)
  },
  startAt, endAt, stoppedAt,
  "clicks": coalesce(clicks, 0),
  "sellClicks": coalesce(sellClicks, 0)
`;

export async function fetchAdminAssetCtas(): Promise<AdminAssetCtaDoc[]> {
  return client.fetch(`*[_type == "assetCta"] | order(coinSlug asc){ ${ASSET_CTA_PROJECTION} }`);
}

export async function fetchAdminAssetCtaById(id: string): Promise<AdminAssetCtaDoc | null> {
  return client.fetch(`*[_type == "assetCta" && _id == $id][0]{ ${ASSET_CTA_PROJECTION} }`, { id });
}

/** Занята ли монета другой кнопкой. Уникального индекса в Sanity нет. */
export async function assetCtaSlugTaken(coinSlug: string, exceptId?: string): Promise<boolean> {
  const id = exceptId ?? '';
  return client.fetch(
    `count(*[_type == "assetCta" && coinSlug == $coinSlug && _id != $id]) > 0`,
    { coinSlug, id },
  );
}

export interface AssetCtaInput {
  coinSlug: string;
  active: boolean;
  mode: AdminAssetCtaDoc['mode'];
  labelRu?: string;
  labelEn?: string;
  url: string;
  sellUrl?: string;
  partner?: string;
  color?: string;
  showAdLabel: boolean;
  language: 'all' | 'ru' | 'en';
  places: AdminAssetCtaDoc['places'];
  startAt?: string;
  endAt?: string;
}

/** Необязательные строки: пустое поле снимаем, а не пишем пустышкой. */
const OPTIONAL_CTA_FIELDS = ['labelRu', 'labelEn', 'sellUrl', 'partner', 'color', 'startAt', 'endAt'] as const;

export async function createAssetCta(input: AssetCtaInput) {
  return writeClient.create({
    _type: 'assetCta',
    clicks: 0,
    sellClicks: 0,
    coinSlug: input.coinSlug,
    active: input.active,
    ...(input.active ? {} : { stoppedAt: new Date().toISOString() }),
    mode: input.mode,
    url: input.url,
    showAdLabel: input.showAdLabel,
    language: input.language,
    places: { _type: 'object', ...input.places },
    ...Object.fromEntries(
      OPTIONAL_CTA_FIELDS.filter(k => input[k]).map(k => [k, input[k]]),
    ),
  });
}

export async function updateAssetCta(id: string, input: AssetCtaInput) {
  const patch = writeClient.patch(id).set({
    coinSlug: input.coinSlug,
    active: input.active,
    mode: input.mode,
    url: input.url,
    showAdLabel: input.showAdLabel,
    language: input.language,
    places: { _type: 'object', ...input.places },
  });
  for (const k of OPTIONAL_CTA_FIELDS) {
    if (input[k]) patch.set({ [k]: input[k] });
    else patch.unset([k]);
  }
  markStopped(patch, input.active);
  await patch.commit({ autoGenerateArrayKeys: false });
}

export async function deleteAssetCta(id: string) {
  await writeClient.delete(id);
}

export async function uploadImageAsset(file: File): Promise<string> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const asset = await writeClient.assets.upload('image', buffer, { filename: file.name });
  return asset._id;
}

function imageField(assetId: string) {
  return { _type: 'image' as const, asset: { _type: 'reference' as const, _ref: assetId } };
}

// ---------------- Authors ----------------

export interface AdminAuthorOption {
  _id: string;
  name: string;
  photo: string | null;
  roleRu?: string;
  roleEn?: string;
  hidden?: boolean;
}

export async function fetchAuthorOptions(): Promise<AdminAuthorOption[]> {
  // Скрытые остаются в выборе: скрытие убирает автора из витрины, а не
  // запрещает им подписывать материалы.
  return client.fetch(`*[_type == "author"] | order(coalesce(hidden, false) asc, name asc){
    _id, name, "photo": photo.asset->url, roleRu, roleEn, "hidden": coalesce(hidden, false)
  }`);
}

export interface AdminAuthorDoc {
  _id: string;
  name: string;
  slug: string;
  photo: string | null;
  firstNameRu?: string;
  lastNameRu?: string;
  firstNameEn?: string;
  lastNameEn?: string;
  roleRu?: string;
  roleEn?: string;
  bioRu?: string;
  bioEn?: string;
  telegram?: string;
  linkedin?: string;
  facebook?: string;
  twitter?: string;
  instagram?: string;
  website?: string;
  email?: string;
  hidden?: boolean;
  entityKind?: 'person' | 'organization';
  sponsored?: boolean;
  haloColor?: 'violet' | 'cyan' | 'pink';
  sortOrder?: number;
  placementFrom?: string;
  placementTo?: string;
  rubrics?: string[];
  materials?: number;
}

const AUTHOR_DOC_PROJECTION = `
  _id, name, "slug": slug.current, "photo": photo.asset->url,
  firstNameRu, lastNameRu, firstNameEn, lastNameEn,
  roleRu, roleEn, bioRu, bioEn,
  telegram, linkedin, facebook, twitter, instagram, website, email,
  "hidden": coalesce(hidden, false),
  "entityKind": coalesce(entityKind, "person"),
  "sponsored": coalesce(sponsored, false),
  "haloColor": coalesce(haloColor, "violet"),
  "sortOrder": coalesce(sortOrder, 100),
  placementFrom, placementTo,
  "rubrics": rubrics[]->_id
`;

export async function fetchAdminAuthors(): Promise<AdminAuthorDoc[]> {
  // Число материалов нужно прямо в списке: без него не видно, кого можно
  // удалить, а кого база не отдаст из-за входящих ссылок. Скрытые уходят
  // в конец, чтобы не путались с рабочими.
  return client.fetch(`*[_type == "author"] | order(coalesce(hidden, false) asc, name asc){
    ${AUTHOR_DOC_PROJECTION},
    "materials": count(*[_type in ["news", "article"] && author._ref == ^._id])
  }`);
}

export async function fetchAdminAuthorById(id: string): Promise<AdminAuthorDoc | null> {
  return client.fetch(`*[_type == "author" && _id == $id][0]{ ${AUTHOR_DOC_PROJECTION} }`, { id });
}

export interface AuthorInput {
  name: string;
  slug: string;
  firstNameRu?: string;
  lastNameRu?: string;
  firstNameEn?: string;
  lastNameEn?: string;
  hidden?: boolean;
  instagram?: string;
  website?: string;
  roleRu?: string;
  roleEn?: string;
  bioRu?: string;
  bioEn?: string;
  telegram?: string;
  linkedin?: string;
  facebook?: string;
  twitter?: string;
  email?: string;
  entityKind?: 'person' | 'organization';
  sponsored?: boolean;
  haloColor?: 'violet' | 'cyan' | 'pink';
  sortOrder?: number;
  placementFrom?: string;
  placementTo?: string;
  rubrics?: string[];
}

function authorSetFields(input: AuthorInput) {
  return {
    name: input.name,
    slug: { _type: 'slug' as const, current: input.slug },
    firstNameRu: input.firstNameRu || undefined,
    lastNameRu: input.lastNameRu || undefined,
    firstNameEn: input.firstNameEn || undefined,
    lastNameEn: input.lastNameEn || undefined,
    hidden: Boolean(input.hidden),
    instagram: input.instagram || undefined,
    website: input.website || undefined,
    roleRu: input.roleRu || undefined,
    roleEn: input.roleEn || undefined,
    bioRu: input.bioRu || undefined,
    bioEn: input.bioEn || undefined,
    telegram: input.telegram || undefined,
    linkedin: input.linkedin || undefined,
    facebook: input.facebook || undefined,
    twitter: input.twitter || undefined,
    email: input.email || undefined,
    entityKind: input.entityKind || 'person',
    sponsored: Boolean(input.sponsored),
    haloColor: input.haloColor || 'violet',
    sortOrder: Number.isFinite(input.sortOrder) ? input.sortOrder : 100,
    placementFrom: input.placementFrom || undefined,
    placementTo: input.placementTo || undefined,
    // _key обязателен у каждого элемента массива, иначе Studio показывает
    // «Missing keys» и молча не даёт редактировать поле руками.
    rubrics: (input.rubrics || []).map(id => ({
      _type: 'reference' as const, _ref: id, _key: id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 20),
    })),
  };
}

export async function createAuthor(input: AuthorInput, photoAssetId?: string) {
  const fields = authorSetFields(input);
  return writeClient.create({
    _type: 'author',
    ...fields,
    ...(photoAssetId ? { photo: imageField(photoAssetId) } : {}),
  });
}

export async function updateAuthor(id: string, input: AuthorInput, photoAssetId?: string) {
  const fields = authorSetFields(input);
  const patch = writeClient.patch(id).set(fields);
  if (photoAssetId) patch.set({ photo: imageField(photoAssetId) });
  await patch.commit({ autoGenerateArrayKeys: false });
}

export async function deleteAuthor(id: string) {
  const used = await client.fetch<number>(`count(*[references($id)])`, { id });
  if (used > 0) {
    throw new Error(
      `Автор подписан под ${used} материал(ами) или стоит в подборке на главной. Переназначьте их другому автору и удалите снова.`
    );
  }
  await writeClient.delete(id);
}

export async function fetchTranslationCandidates(
  type: 'news' | 'article',
  language: 'ru' | 'en'
): Promise<{ _id: string; title: string; coverImage: string | null }[]> {
  return client.fetch(
    `*[_type == $type && language == $language] | order(title asc){ _id, title, "coverImage": coverImage.asset->url }`,
    { type, language }
  );
}

// ---------------- Calendar events ----------------

export interface AdminCalendarEventDoc {
  _id: string;
  titleRu: string;
  titleEn: string;
  slug: string;
  descriptionRu?: string;
  descriptionEn?: string;
  date: string;
  time?: string;
  endDate?: string;
  outcomeRu?: string;
  outcomeEn?: string;
  category: string;
  importance: 'low' | 'medium' | 'high';
  icon: string | null;
  sourceUrl?: string;
  venueName?: string;
  venueCity?: string;
  venueCountry?: string;
  likes: number;
  dislikes: number;
}

const CALENDAR_EVENT_PROJECTION = `
  _id, "titleRu": title.ru, "titleEn": title.en, "slug": slug.current,
  "descriptionRu": description.ru, "descriptionEn": description.en,
  date, time, endDate, "outcomeRu": outcome.ru, "outcomeEn": outcome.en,
  category, importance, "icon": icon.asset->url, sourceUrl,
  "venueName": venue.name, "venueCity": venue.city, "venueCountry": venue.country,
  "likes": coalesce(likes, 0), "dislikes": coalesce(dislikes, 0)
`;

export async function fetchAdminCalendarEvents(): Promise<AdminCalendarEventDoc[]> {
  return client.fetch(`*[_type == "calendarEvent"] | order(date asc){ ${CALENDAR_EVENT_PROJECTION} }`);
}

export async function fetchAdminCalendarEventById(id: string): Promise<AdminCalendarEventDoc | null> {
  return client.fetch(`*[_type == "calendarEvent" && _id == $id][0]{ ${CALENDAR_EVENT_PROJECTION} }`, { id });
}

export interface CalendarEventInput {
  titleRu: string;
  titleEn: string;
  slug: string;
  descriptionRu?: string;
  descriptionEn?: string;
  date: string;
  time?: string;
  endDate?: string;
  outcomeRu?: string;
  outcomeEn?: string;
  category: string;
  importance: 'low' | 'medium' | 'high';
  sourceUrl?: string;
  venueName?: string;
  venueCity?: string;
  venueCountry?: string;
}

function calendarEventSetFields(input: CalendarEventInput) {
  return {
    title: { _type: 'object' as const, ru: input.titleRu, en: input.titleEn },
    slug: { _type: 'slug' as const, current: input.slug },
    description: { _type: 'object' as const, ru: input.descriptionRu || undefined, en: input.descriptionEn || undefined },
    date: input.date,
    time: input.time || undefined,
    endDate: input.endDate || undefined,
    outcome: { _type: 'object' as const, ru: input.outcomeRu || undefined, en: input.outcomeEn || undefined },
    category: input.category,
    importance: input.importance,
    sourceUrl: input.sourceUrl || undefined,
    venue: {
      _type: 'object' as const,
      name: input.venueName || undefined,
      city: input.venueCity || undefined,
      country: input.venueCountry ? input.venueCountry.trim().toUpperCase().slice(0, 2) : undefined,
    },
  };
}

export async function createCalendarEvent(input: CalendarEventInput, iconAssetId?: string) {
  const fields = calendarEventSetFields(input);
  return writeClient.create({
    _type: 'calendarEvent',
    ...fields,
    likes: 0,
    dislikes: 0,
    ...(iconAssetId ? { icon: imageField(iconAssetId) } : {}),
  });
}

export async function updateCalendarEvent(id: string, input: CalendarEventInput, iconAssetId?: string) {
  const fields = calendarEventSetFields(input);
  const patch = writeClient.patch(id).set(fields);
  if (iconAssetId) patch.set({ icon: imageField(iconAssetId) });
  await patch.commit({ autoGenerateArrayKeys: false });
}

export async function deleteCalendarEvent(id: string) {
  await deleteWithDependents(id, ['eventVote'], types =>
    `Событие нельзя удалить: на него ссылается «${types.join(', ')}».`);
}

// ---------------- News ----------------

export interface AdminNewsListItem {
  _id: string;
  title: string;
  language: 'ru' | 'en';
  slug: string;
  coverImage: string | null;
  publishTiming: 'now' | 'scheduled' | 'draft';
  publishedAt?: string;
  topic?: string;
  breaking: boolean;
}

const NEWS_LIST_PROJECTION = `
  _id, title, language, "slug": slug.current, "coverImage": coverImage.asset->url,
  publishTiming, publishedAt, topic, "breaking": coalesce(breaking, false)
`;

export async function fetchAdminNewsList(): Promise<AdminNewsListItem[]> {
  return client.fetch(`*[_type == "news"] | order(select(publishTiming == "scheduled" && defined(publishedAt) && publishedAt > now() => _createdAt, coalesce(publishedAt, _createdAt)) desc){ ${NEWS_LIST_PROJECTION} }`);
}

export const ADMIN_LIST_PAGE_SIZE = 40;

export type AdminListStatusFilter = 'all' | 'published' | 'draft' | 'scheduled';

// Was: fetch every doc of the type (unbounded — 750+ news docs with an image
// join each) and filter/paginate in JS. That's the single biggest admin
// perf offender: filters/search now run in GROQ so only a page's worth of
// docs (with their image joins) ever crosses the wire, and status counts
// come from count() queries instead of scanning the full fetched array.
function statusFilterClause(filter: AdminListStatusFilter): string {
  if (filter === 'draft') return '&& publishTiming == "draft"';
  if (filter === 'scheduled') return '&& publishTiming == "scheduled" && defined(publishedAt) && publishedAt > now()';
  if (filter === 'published') return '&& publishTiming != "draft" && !(publishTiming == "scheduled" && defined(publishedAt) && publishedAt > now())';
  return '';
}

export interface AdminListPage<T> {
  items: T[];
  filteredTotal: number;
  counts: { all: number; published: number; draft: number; scheduled: number };
}

export async function fetchAdminNewsListPage(opts: {
  filter: AdminListStatusFilter;
  lang?: 'ru' | 'en';
  q?: string;
  page: number;
}): Promise<AdminListPage<AdminNewsListItem>> {
  const langClause = opts.lang ? `&& language == $lang` : '';
  const qClause = opts.q ? `&& (title match $q || pt::text(body) match $q)` : '';
  const params = { lang: opts.lang, q: opts.q ? `*${opts.q}*` : undefined };
  const filterClause = statusFilterClause(opts.filter);
  const start = Math.max(0, (opts.page - 1) * ADMIN_LIST_PAGE_SIZE);
  const end = start + ADMIN_LIST_PAGE_SIZE;

  const [items, filteredTotal, countAll, countDraft, countScheduled] = await Promise.all([
    client.fetch<AdminNewsListItem[]>(
      `*[_type == "news" ${langClause} ${qClause} ${filterClause}] | order(select(publishTiming == "scheduled" && defined(publishedAt) && publishedAt > now() => _createdAt, coalesce(publishedAt, _createdAt)) desc) [${start}...${end}]{ ${NEWS_LIST_PROJECTION} }`,
      params
    ),
    client.fetch<number>(`count(*[_type == "news" ${langClause} ${qClause} ${filterClause}])`, params),
    client.fetch<number>(`count(*[_type == "news"])`),
    client.fetch<number>(`count(*[_type == "news" && publishTiming == "draft"])`),
    client.fetch<number>(`count(*[_type == "news" && publishTiming == "scheduled" && defined(publishedAt) && publishedAt > now()])`),
  ]);

  return {
    items,
    filteredTotal,
    counts: { all: countAll, draft: countDraft, scheduled: countScheduled, published: countAll - countDraft - countScheduled },
  };
}

export interface AdminNewsDoc {
  _id: string;
  language: 'ru' | 'en';
  title: string;
  slug: string;
  excerpt?: string;
  coverImage: string | null;
  coverImageAlt?: string;
  publishTiming: 'now' | 'scheduled' | 'draft';
  publishedAt?: string;
  body: PortableTextBlock[];
  sourceName?: string;
  sourceUrl?: string;
  seoFocusKeyphrase?: string;
  seoMetaTitle?: string;
  seoMetaDescription?: string;
  seoKeywords?: string;
  seoOgImage: string | null;
  seoCanonicalUrl?: string;
  seoNoIndex: boolean;
  topic?: string;
  ownBadge: boolean;
  badge: 'none' | 'promo' | 'companyNews';
  breaking: boolean;
  pinnedUntil?: string;
  authorId?: string;
  commentsEnabled: boolean;
  /** Галочка «Без баннера в тексте». Плашки и партнёрские авторы убирают баннер и без неё. */
  hideInlineBanner: boolean;
  translationRefId?: string;
  views: number;
  likes: number;
}

const NEWS_DOC_PROJECTION = `
  _id, language, title, "slug": slug.current, excerpt,
  "coverImage": coverImage.asset->url, "coverImageAlt": coverImage.alt,
  publishTiming, publishedAt, body, sourceName, sourceUrl,
  "seoFocusKeyphrase": seo.focusKeyphrase, "seoMetaTitle": seo.metaTitle,
  "seoMetaDescription": seo.metaDescription, "seoKeywords": array::join(seo.keywords, ", "),
  "seoOgImage": seo.ogImage.asset->url, "seoCanonicalUrl": seo.canonicalUrl,
  "seoNoIndex": coalesce(seo.noIndex, false),
  topic, "ownBadge": coalesce(ownBadge, false), "badge": coalesce(badge, "none"),
  "breaking": coalesce(breaking, false), pinnedUntil,
  "authorId": author._ref, "commentsEnabled": coalesce(commentsEnabled, true), "hideInlineBanner": coalesce(hideInlineBanner, false),
  "translationRefId": translationRef._ref,
  "views": coalesce(views, 0), "likes": coalesce(likes, 0)
`;

export async function fetchAdminNewsById(id: string): Promise<AdminNewsDoc | null> {
  return client.fetch(`*[_type == "news" && _id == $id][0]{ ${NEWS_DOC_PROJECTION} }`, { id });
}

export interface NewsInput {
  language: 'ru' | 'en';
  title: string;
  slug: string;
  excerpt?: string;
  coverImageAssetId?: string;
  coverImageAlt?: string;
  publishTiming: 'now' | 'scheduled' | 'draft';
  publishedAt?: string;
  body: PortableTextBlock[];
  sourceName?: string;
  sourceUrl?: string;
  seoFocusKeyphrase?: string;
  seoMetaTitle?: string;
  seoMetaDescription?: string;
  seoKeywords?: string[];
  seoOgImageAssetId?: string;
  seoCanonicalUrl?: string;
  seoNoIndex: boolean;
  topic?: string;
  ownBadge: boolean;
  badge: 'none' | 'promo' | 'companyNews';
  breaking: boolean;
  pinnedUntil?: string;
  authorId?: string;
  commentsEnabled: boolean;
  /** Галочка «Без баннера в тексте». Плашки и партнёрские авторы убирают баннер и без неё. */
  hideInlineBanner: boolean;
  translationRefId?: string;
}

function newsSetFields(input: NewsInput) {
  return {
    language: input.language,
    title: input.title,
    slug: { _type: 'slug', current: input.slug },
    excerpt: input.excerpt || undefined,
    publishTiming: input.publishTiming,
    ...(input.publishTiming === 'scheduled' && input.publishedAt ? { publishedAt: input.publishedAt } : {}),
    ...(input.publishTiming === 'now' ? { publishedAt: new Date().toISOString() } : {}),
    body: input.body,
    sourceName: input.sourceName || undefined,
    sourceUrl: input.sourceUrl || undefined,
    seo: {
      _type: 'object',
      focusKeyphrase: input.seoFocusKeyphrase || undefined,
      metaTitle: input.seoMetaTitle || undefined,
      metaDescription: input.seoMetaDescription || undefined,
      keywords: input.seoKeywords?.length ? input.seoKeywords : undefined,
      canonicalUrl: input.seoCanonicalUrl || undefined,
      noIndex: input.seoNoIndex,
    },
    topic: input.topic || undefined,
    ownBadge: input.ownBadge,
    badge: input.badge,
    breaking: input.breaking,
    pinnedUntil: input.pinnedUntil || undefined,
    commentsEnabled: input.commentsEnabled,
    hideInlineBanner: input.hideInlineBanner,
    ...(input.authorId ? { author: { _type: 'reference', _ref: input.authorId } } : {}),
    ...(input.translationRefId ? { translationRef: { _type: 'reference', _ref: input.translationRefId } } : {}),
  };
}

export async function createNews(input: NewsInput, coverImageAssetId?: string, ogImageAssetId?: string) {
  const fields = newsSetFields(input);
  return writeClient.create({
    _type: 'news',
    ...fields,
    ...(coverImageAssetId ? { coverImage: { ...imageField(coverImageAssetId), alt: input.coverImageAlt || undefined } } : {}),
    seo: {
      ...fields.seo,
      ...(ogImageAssetId ? { ogImage: imageField(ogImageAssetId) } : {}),
    },
    views: 0,
    likes: 0,
  });
}

export async function updateNews(id: string, input: NewsInput, coverImageAssetId?: string, ogImageAssetId?: string) {
  const fields = newsSetFields(input);
  const patch = writeClient.patch(id).set(fields);
  if (coverImageAssetId) {
    patch.set({ coverImage: { ...imageField(coverImageAssetId), alt: input.coverImageAlt || undefined } });
  } else if (input.coverImageAlt !== undefined) {
    patch.set({ 'coverImage.alt': input.coverImageAlt });
  }
  if (ogImageAssetId) patch.set({ 'seo.ogImage': imageField(ogImageAssetId) });
  if (!input.authorId) patch.unset(['author']);
  if (!input.translationRefId) patch.unset(['translationRef']);
  if (input.publishTiming === 'draft') patch.unset(['publishedAt']);
  await patch.commit({ autoGenerateArrayKeys: false });
}

/**
 * Удаление материала вместе с тем, что на него ссылается.
 *
 * Sanity отказывается удалять документ, на который указывает хотя бы одна
 * ссылка, а русская и английская версии всегда указывают друг на друга через
 * translationRef. Из-за этого кнопка «Удалить» не срабатывала ни на одном
 * материале: проверено на выборке из 60 свежих — входящая ссылка есть у всех.
 *
 * Парную ссылку и комментарии снимаем сами: и то и другое существует только
 * ради удаляемого материала. А вот слот на главной редактор выбирал руками,
 * поэтому там останавливаемся и говорим, что именно мешает.
 */
/**
 * Удаление чего угодно, на что могут ссылаться другие документы.
 *
 * Та же причина, что и у deleteMaterial: Sanity не удаляет документ, пока на
 * него указывает ссылка. Здесь мы сносим вместе с ним то, что без него не
 * существует (голоса за событие, отзывы о бирже, ответы в ветке комментария),
 * а на всём остальном останавливаемся с понятным текстом вместо отказа Sanity.
 *
 * @param owned типы, которые живут только ради удаляемого документа
 * @param blockedMessage что сказать редактору, если мешает что-то ещё
 */
async function deleteWithDependents(
  id: string,
  owned: string[],
  blockedMessage: (types: string[]) => string
): Promise<void> {
  const referring = await client.fetch<{ _id: string; _type: string }[]>(
    `*[references($id)]{ _id, _type }`,
    { id }
  );
  const blockers = [...new Set(referring.filter(r => !owned.includes(r._type)).map(r => r._type))];
  if (blockers.length > 0) throw new Error(blockedMessage(blockers));

  const tx = writeClient.transaction();
  for (const r of referring) tx.delete(r._id);
  tx.delete(id);
  await tx.commit();
}

async function deleteMaterial(id: string): Promise<void> {
  const referring = await client.fetch<{ _id: string; _type: string }[]>(
    `*[references($id)]{ _id, _type }`,
    { id }
  );

  const onHomepage = referring.filter(r => r._type === 'homeSettings');
  if (onHomepage.length > 0) {
    throw new Error(
      'Материал стоит в подборке на главной странице. Уберите его в разделе «Главная страница» и удалите снова.'
    );
  }

  const tx = writeClient.transaction();
  for (const r of referring) {
    if (r._type === 'news' || r._type === 'article') {
      tx.patch(r._id, patch => patch.unset(['translationRef']));
    } else if (r._type === 'comment') {
      tx.delete(r._id);
    } else {
      throw new Error(`Материал нельзя удалить: на него ссылается «${r._type}». Уберите ссылку и повторите.`);
    }
  }
  tx.delete(id);
  await tx.commit();
}

export async function deleteNews(id: string) {
  await deleteMaterial(id);
}

// ---------------- Taking material off the site (news + articles) ----------------
// Every public query filters on `publishedAt <= now()` and never looks at
// publishTiming, so the only thing that actually hides a material is clearing
// publishedAt. That would lose the original date, so it is parked in
// `unpublishedFrom` and put back verbatim when the material returns — a
// restored article keeps its real publication date instead of jumping to today.

export async function unpublishDocument(id: string): Promise<void> {
  const current = await client.fetch<{ publishedAt?: string } | null>(
    `*[_id == $id][0]{ publishedAt }`,
    { id }
  );
  const patch = writeClient.patch(id).set({ publishTiming: 'draft' }).unset(['publishedAt']);
  if (current?.publishedAt) patch.set({ unpublishedFrom: current.publishedAt });
  await patch.commit();
}

export async function republishDocument(id: string): Promise<void> {
  const current = await client.fetch<{ unpublishedFrom?: string } | null>(
    `*[_id == $id][0]{ unpublishedFrom }`,
    { id }
  );
  // No parked date means it never had one (a draft that was never live), so it
  // goes out now — publishTiming 'now' must never be left without a real
  // timestamp or the material is invisible to every listing query.
  await writeClient
    .patch(id)
    .set({ publishTiming: 'now', publishedAt: current?.unpublishedFrom ?? new Date().toISOString() })
    .unset(['unpublishedFrom'])
    .commit();
}

// Clones the raw document as-is (keeps images/body/SEO intact) rather than
// routing through NewsInput/newsSetFields — that pipeline is built for
// form submissions, not for cloning a document Sanity already has in full.
export async function duplicateNews(id: string): Promise<string> {
  const original = await client.fetch<Record<string, unknown> | null>(`*[_id == $id][0]`, { id });
  if (!original) throw new Error('News item not found');
  // Копия не наследует ни ссылку на перевод оригинала, ни его счётчики:
  // иначе перевод другого языка начинает указывать на два документа,
  // а свежий черновик открывается с чужими просмотрами и лайками.
  const {
    _id: _o, _rev: _r, _createdAt: _c, _updatedAt: _u,
    slug, title, publishedAt: _p, translationRef: _t, views: _v, likes: _l,
    ...rest
  } = original;
  const originalSlug = (slug as { current?: string } | undefined)?.current ?? 'copy';
  const newSlug = `${originalSlug}-copy-${Math.random().toString(36).slice(2, 7)}`;
  const doc = await writeClient.create({
    ...rest,
    title: `(Копия) ${String(title ?? '')}`,
    slug: { _type: 'slug', current: newSlug },
    publishTiming: 'draft',
    views: 0,
    likes: 0,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
  return doc._id;
}

// ---------------- Articles ----------------

export interface AdminArticleListItem {
  _id: string;
  title: string;
  language: 'ru' | 'en';
  slug: string;
  coverImage: string | null;
  publishTiming: 'now' | 'scheduled' | 'draft';
  publishedAt?: string;
  topic?: string;
  badge: string;
}

const ARTICLE_LIST_PROJECTION = `
  _id, title, language, "slug": slug.current, "coverImage": coverImage.asset->url,
  publishTiming, publishedAt, topic, "badge": coalesce(badge, "none")
`;

export async function fetchAdminArticlesList(): Promise<AdminArticleListItem[]> {
  return client.fetch(`*[_type == "article"] | order(select(publishTiming == "scheduled" && defined(publishedAt) && publishedAt > now() => _createdAt, coalesce(publishedAt, _createdAt)) desc){ ${ARTICLE_LIST_PROJECTION} }`);
}

export async function fetchAdminArticlesListPage(opts: {
  filter: AdminListStatusFilter;
  lang?: 'ru' | 'en';
  q?: string;
  page: number;
}): Promise<AdminListPage<AdminArticleListItem>> {
  const langClause = opts.lang ? `&& language == $lang` : '';
  const qClause = opts.q ? `&& (title match $q || pt::text(body) match $q)` : '';
  const params = { lang: opts.lang, q: opts.q ? `*${opts.q}*` : undefined };
  const filterClause = statusFilterClause(opts.filter);
  const start = Math.max(0, (opts.page - 1) * ADMIN_LIST_PAGE_SIZE);
  const end = start + ADMIN_LIST_PAGE_SIZE;

  const [items, filteredTotal, countAll, countDraft, countScheduled] = await Promise.all([
    client.fetch<AdminArticleListItem[]>(
      `*[_type == "article" ${langClause} ${qClause} ${filterClause}] | order(select(publishTiming == "scheduled" && defined(publishedAt) && publishedAt > now() => _createdAt, coalesce(publishedAt, _createdAt)) desc) [${start}...${end}]{ ${ARTICLE_LIST_PROJECTION} }`,
      params
    ),
    client.fetch<number>(`count(*[_type == "article" ${langClause} ${qClause} ${filterClause}])`, params),
    client.fetch<number>(`count(*[_type == "article"])`),
    client.fetch<number>(`count(*[_type == "article" && publishTiming == "draft"])`),
    client.fetch<number>(`count(*[_type == "article" && publishTiming == "scheduled" && defined(publishedAt) && publishedAt > now()])`),
  ]);

  return {
    items,
    filteredTotal,
    counts: { all: countAll, draft: countDraft, scheduled: countScheduled, published: countAll - countDraft - countScheduled },
  };
}

export interface AdminArticleDoc {
  _id: string;
  language: 'ru' | 'en';
  title: string;
  slug: string;
  excerpt?: string;
  coverImage: string | null;
  coverImageAlt?: string;
  publishTiming: 'now' | 'scheduled' | 'draft';
  publishedAt?: string;
  readingTime?: number;
  topic?: string;
  badge: string;
  ownBadge: boolean;
  body: PortableTextBlock[];
  seoFocusKeyphrase?: string;
  seoMetaTitle?: string;
  seoMetaDescription?: string;
  seoKeywords?: string;
  seoOgImage: string | null;
  seoSchemaType: string;
  seoCanonicalUrl?: string;
  seoNoIndex: boolean;
  authorId?: string;
  commentsEnabled: boolean;
  /** Галочка «Без баннера в тексте». Плашки и партнёрские авторы убирают баннер и без неё. */
  hideInlineBanner: boolean;
  translationRefId?: string;
  views: number;
  likes: number;
}

const ARTICLE_DOC_PROJECTION = `
  _id, language, title, "slug": slug.current, excerpt,
  "coverImage": coverImage.asset->url, "coverImageAlt": coverImage.alt,
  publishTiming, publishedAt, readingTime, topic, "badge": coalesce(badge, "none"), "ownBadge": coalesce(ownBadge, false), body,
  "seoFocusKeyphrase": seo.focusKeyphrase, "seoMetaTitle": seo.metaTitle,
  "seoMetaDescription": seo.metaDescription, "seoKeywords": array::join(seo.keywords, ", "),
  "seoOgImage": seo.ogImage.asset->url, "seoSchemaType": coalesce(seo.schemaType, "BlogPosting"),
  "seoCanonicalUrl": seo.canonicalUrl, "seoNoIndex": coalesce(seo.noIndex, false),
  "authorId": author._ref, "commentsEnabled": coalesce(commentsEnabled, true), "hideInlineBanner": coalesce(hideInlineBanner, false),
  "translationRefId": translationRef._ref,
  "views": coalesce(views, 0), "likes": coalesce(likes, 0)
`;

export async function fetchAdminArticleById(id: string): Promise<AdminArticleDoc | null> {
  return client.fetch(`*[_type == "article" && _id == $id][0]{ ${ARTICLE_DOC_PROJECTION} }`, { id });
}

export interface ArticleInput {
  language: 'ru' | 'en';
  title: string;
  slug: string;
  excerpt?: string;
  coverImageAlt?: string;
  publishTiming: 'now' | 'scheduled' | 'draft';
  publishedAt?: string;
  readingTime?: number;
  topic?: string;
  badge: string;
  ownBadge: boolean;
  body: PortableTextBlock[];
  seoFocusKeyphrase?: string;
  seoMetaTitle?: string;
  seoMetaDescription?: string;
  seoKeywords?: string[];
  seoSchemaType: string;
  seoCanonicalUrl?: string;
  seoNoIndex: boolean;
  authorId?: string;
  commentsEnabled: boolean;
  /** Галочка «Без баннера в тексте». Плашки и партнёрские авторы убирают баннер и без неё. */
  hideInlineBanner: boolean;
  translationRefId?: string;
}

function articleSetFields(input: ArticleInput) {
  return {
    language: input.language,
    title: input.title,
    slug: { _type: 'slug', current: input.slug },
    excerpt: input.excerpt || undefined,
    publishTiming: input.publishTiming,
    ...(input.publishTiming === 'scheduled' && input.publishedAt ? { publishedAt: input.publishedAt } : {}),
    ...(input.publishTiming === 'now' ? { publishedAt: new Date().toISOString() } : {}),
    readingTime: input.readingTime || undefined,
    topic: input.topic || undefined,
    badge: input.badge,
    ownBadge: input.ownBadge,
    body: input.body,
    seo: {
      _type: 'object',
      focusKeyphrase: input.seoFocusKeyphrase || undefined,
      metaTitle: input.seoMetaTitle || undefined,
      metaDescription: input.seoMetaDescription || undefined,
      keywords: input.seoKeywords?.length ? input.seoKeywords : undefined,
      schemaType: input.seoSchemaType,
      canonicalUrl: input.seoCanonicalUrl || undefined,
      noIndex: input.seoNoIndex,
    },
    commentsEnabled: input.commentsEnabled,
    hideInlineBanner: input.hideInlineBanner,
    ...(input.authorId ? { author: { _type: 'reference', _ref: input.authorId } } : {}),
    ...(input.translationRefId ? { translationRef: { _type: 'reference', _ref: input.translationRefId } } : {}),
  };
}

export async function createArticle(input: ArticleInput, coverImageAssetId?: string, ogImageAssetId?: string) {
  const fields = articleSetFields(input);
  return writeClient.create({
    _type: 'article',
    ...fields,
    ...(coverImageAssetId ? { coverImage: { ...imageField(coverImageAssetId), alt: input.coverImageAlt || undefined } } : {}),
    seo: {
      ...fields.seo,
      ...(ogImageAssetId ? { ogImage: imageField(ogImageAssetId) } : {}),
    },
    views: 0,
    likes: 0,
  });
}

export async function updateArticle(id: string, input: ArticleInput, coverImageAssetId?: string, ogImageAssetId?: string) {
  const fields = articleSetFields(input);
  const patch = writeClient.patch(id).set(fields);
  if (coverImageAssetId) {
    patch.set({ coverImage: { ...imageField(coverImageAssetId), alt: input.coverImageAlt || undefined } });
  } else if (input.coverImageAlt !== undefined) {
    patch.set({ 'coverImage.alt': input.coverImageAlt });
  }
  if (ogImageAssetId) patch.set({ 'seo.ogImage': imageField(ogImageAssetId) });
  if (!input.authorId) patch.unset(['author']);
  if (!input.translationRefId) patch.unset(['translationRef']);
  if (input.publishTiming === 'draft') patch.unset(['publishedAt']);
  await patch.commit({ autoGenerateArrayKeys: false });
}

export async function deleteArticle(id: string) {
  await deleteMaterial(id);
}

export async function duplicateArticle(id: string): Promise<string> {
  const original = await client.fetch<Record<string, unknown> | null>(`*[_id == $id][0]`, { id });
  if (!original) throw new Error('Article not found');
  // Копия не наследует ни ссылку на перевод оригинала, ни его счётчики:
  // иначе перевод другого языка начинает указывать на два документа,
  // а свежий черновик открывается с чужими просмотрами и лайками.
  const {
    _id: _o, _rev: _r, _createdAt: _c, _updatedAt: _u,
    slug, title, publishedAt: _p, translationRef: _t, views: _v, likes: _l,
    ...rest
  } = original;
  const originalSlug = (slug as { current?: string } | undefined)?.current ?? 'copy';
  const newSlug = `${originalSlug}-copy-${Math.random().toString(36).slice(2, 7)}`;
  const doc = await writeClient.create({
    ...rest,
    title: `(Копия) ${String(title ?? '')}`,
    slug: { _type: 'slug', current: newSlug },
    publishTiming: 'draft',
    views: 0,
    likes: 0,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
  return doc._id;
}

// ---------------- Exchanges ----------------

export interface AdminExchangeListItem {
  _id: string;
  name: string;
  logo: string | null;
  extendedEnabled: boolean;
  adEnabled: boolean;
  hasTradeUrl: boolean;
  venueKind: 'exchange' | 'broker';
  volume24h?: number;
  type: string[];
  foundedYear?: number;
  regionTones: string[];
}

export async function fetchAdminExchangesList(): Promise<AdminExchangeListItem[]> {
  return client.fetch<AdminExchangeListItem[]>(
    `*[_type in ["exchange", "broker"]] | order(_type desc, volume24h desc){
      _id, "venueKind": select(_type == "broker" => "broker", "exchange"), name, "logo": logo.asset->url, volume24h,
      "extendedEnabled": coalesce(extendedEnabled, false), "adEnabled": coalesce(adEnabled, false), "hasTradeUrl": defined(tradeUrl),
      "type": coalesce(type, []), foundedYear, "regionTones": coalesce(regions[].tone, [])
    }`
  );
}

export interface ExchangeBadgeItem { textRu: string; textEn: string; tone: string; link?: string }
export interface ExchangeRegionItem { regionRu: string; regionEn: string; tone: string; noteRu?: string; noteEn?: string }
export interface ExchangeProductItem {
  image: string | null;
  imageAssetRef: string | null;
  nameRu: string;
  nameEn: string;
  shortRu?: string;
  shortEn?: string;
  longRu?: string;
  longEn?: string;
}

export interface AdminExchangeDoc {
  _id: string;
  name: string;
  logo: string | null;
  logoBg?: string;
  slugRu: string;
  slugEn: string;
  foundedYear?: number;
  website: string;
  linkLabel?: string;
  trackingUrl?: string;
  tradeUrl?: string;
  coingeckoId?: string;
  type: string[];
  taglineRu?: string;
  taglineEn?: string;
  descriptionRu: PortableTextBlock[];
  descriptionEn: PortableTextBlock[];
  products: ExchangeProductItem[];
  badges: ExchangeBadgeItem[];
  regions: ExchangeRegionItem[];
  venueKind?: 'exchange' | 'broker';
  regulators?: BrokerRegulator[];
  offersCoins?: boolean;
  offersCfd?: boolean;
  minDeposit?: string;
  lossPercent?: string;
  demoUrl?: string;
  verifiedAt?: string;
  brokerText?: BrokerLocalizedFields;
  reservesUrl?: string;
  passportText?: ExchangePassportText;
  buttonColor?: string;
  tradeUntil?: string;
  extendedEnabled: boolean;
  extendedUntil?: string;
  extendedPerkRu?: string;
  extendedPerkEn?: string;
  extendedFactsRu?: string;
  extendedFactsEn?: string;
  extendedTradeUrl?: string;
  extendedBonusUrl?: string;
  extendedBonusLabelRu?: string;
  extendedBonusLabelEn?: string;
  extendedBannerId?: string;
  extendedStepsRu?: string;
  extendedStepsEn?: string;
  extendedFaqRu?: string;
  extendedFaqEn?: string;
  extendedCover?: string;
  adEnabled: boolean;
  adUntil?: string;
  adUrl?: string;
  adTextRu?: string;
  adTextEn?: string;
  adOfferRu?: string;
  adOfferEn?: string;
  adOfferNoteRu?: string;
  adOfferNoteEn?: string;
  adButtonRu?: string;
  adButtonEn?: string;
  reviewsEnabled: boolean;
  seoMetaTitleRu?: string;
  seoMetaTitleEn?: string;
  seoMetaDescriptionRu?: string;
  seoMetaDescriptionEn?: string;
  seoNoIndex: boolean;
}

const EXCHANGE_DOC_PROJECTION = `
  _id, "venueKind": select(_type == "broker" => "broker", "exchange"), name, "logo": logo.asset->url, logoBg, "slugRu": slugRu.current, "slugEn": slugEn.current,
  regulators[]{ name, nameEn, entity, licence, licenceEn, noteRu, noteEn, url, tier1 },
  offersCoins, offersCfd, minDeposit, lossPercent, demoUrl, verifiedAt,
  "brokerText": { ${BROKER_LOCALIZED_KEYS.join(', ')} },
  reservesUrl, "passportText": { ${EXCHANGE_PASSPORT_KEYS.join(', ')} },
  foundedYear, website, linkLabel, trackingUrl, tradeUrl, coingeckoId, type, taglineRu, taglineEn,
  descriptionRu, descriptionEn,
  "products": products[]{ "image": image.asset->url, "imageAssetRef": image.asset._ref, nameRu, nameEn, shortRu, shortEn, longRu, longEn },
  "badges": badges[]{ textRu, textEn, tone, link },
  "regions": regions[]{ regionRu, regionEn, tone, noteRu, noteEn },
  buttonColor, tradeUntil,
  "extendedEnabled": coalesce(extendedEnabled, false), extendedUntil, extendedPerkRu, extendedPerkEn, extendedFactsRu, extendedFactsEn,
  "extendedCover": extendedCover.asset->url, extendedTradeUrl, extendedBonusUrl, extendedBonusLabelRu, extendedBonusLabelEn,
  extendedBannerId, extendedStepsRu, extendedStepsEn, extendedFaqRu, extendedFaqEn,
  "adEnabled": coalesce(adEnabled, false), adUntil, adUrl, adTextRu, adTextEn, adOfferRu, adOfferEn, adOfferNoteRu, adOfferNoteEn, adButtonRu, adButtonEn,
  "reviewsEnabled": coalesce(reviewsEnabled, true),
  "seoMetaTitleRu": seo.metaTitleRu, "seoMetaTitleEn": seo.metaTitleEn,
  "seoMetaDescriptionRu": seo.metaDescriptionRu, "seoMetaDescriptionEn": seo.metaDescriptionEn,
  "seoNoIndex": coalesce(seo.noIndex, false)
`;

export async function fetchAdminExchangeById(id: string): Promise<AdminExchangeDoc | null> {
  return client.fetch(`*[_type in ["exchange", "broker"] && _id == $id][0]{ ${EXCHANGE_DOC_PROJECTION} }`, { id });
}

export interface ExchangeInput {
  name: string;
  logoBg?: string;
  slugRu: string;
  slugEn: string;
  foundedYear?: number;
  website: string;
  linkLabel?: string;
  trackingUrl?: string;
  tradeUrl?: string;
  coingeckoId?: string;
  type: string[];
  taglineRu?: string;
  taglineEn?: string;
  descriptionRu: PortableTextBlock[];
  descriptionEn: PortableTextBlock[];
  products: (ExchangeProductItem & { imageAssetId?: string })[];
  badges: ExchangeBadgeItem[];
  regions: ExchangeRegionItem[];
  venueKind?: 'exchange' | 'broker';
  regulators?: BrokerRegulator[];
  offersCoins?: boolean;
  offersCfd?: boolean;
  minDeposit?: string;
  lossPercent?: string;
  demoUrl?: string;
  verifiedAt?: string;
  brokerText?: BrokerLocalizedFields;
  reservesUrl?: string;
  passportText?: ExchangePassportText;
  buttonColor?: string;
  tradeUntil?: string;
  extendedEnabled: boolean;
  extendedUntil?: string;
  extendedPerkRu?: string;
  extendedPerkEn?: string;
  extendedFactsRu?: string;
  extendedFactsEn?: string;
  extendedTradeUrl?: string;
  extendedBonusUrl?: string;
  extendedBonusLabelRu?: string;
  extendedBonusLabelEn?: string;
  extendedBannerId?: string;
  extendedStepsRu?: string;
  extendedStepsEn?: string;
  extendedFaqRu?: string;
  extendedFaqEn?: string;
  adEnabled: boolean;
  adUntil?: string;
  adUrl?: string;
  adTextRu?: string;
  adTextEn?: string;
  adOfferRu?: string;
  adOfferEn?: string;
  adOfferNoteRu?: string;
  adOfferNoteEn?: string;
  adButtonRu?: string;
  adButtonEn?: string;
  reviewsEnabled: boolean;
  seoMetaTitleRu?: string;
  seoMetaTitleEn?: string;
  seoMetaDescriptionRu?: string;
  seoMetaDescriptionEn?: string;
  seoNoIndex: boolean;
}

function exchangeSetFields(input: ExchangeInput): Record<string, unknown> {
  return {
    name: input.name,
    logoBg: input.logoBg || undefined,
    slugRu: { _type: 'slug', current: input.slugRu },
    slugEn: { _type: 'slug', current: input.slugEn },
    foundedYear: input.foundedYear || undefined,
    website: input.website,
    linkLabel: input.linkLabel || undefined,
    trackingUrl: input.trackingUrl || undefined,
    tradeUrl: input.tradeUrl || undefined,
    coingeckoId: input.coingeckoId || undefined,
    type: input.type,
    taglineRu: input.taglineRu || undefined,
    taglineEn: input.taglineEn || undefined,
    descriptionRu: input.descriptionRu,
    descriptionEn: input.descriptionEn,
    products: input.products.map((p, i) => ({
      _type: 'exchangeProduct',
      _key: `product-${i}-${Math.random().toString(36).slice(2, 8)}`,
      nameRu: p.nameRu,
      nameEn: p.nameEn,
      shortRu: p.shortRu || undefined,
      shortEn: p.shortEn || undefined,
      longRu: p.longRu || undefined,
      longEn: p.longEn || undefined,
      ...(p.imageAssetId ? { image: imageField(p.imageAssetId) } : {}),
    })),
    badges: input.badges.map((b, i) => ({
      _type: 'exchangeBadge',
      _key: `badge-${i}-${Math.random().toString(36).slice(2, 8)}`,
      textRu: b.textRu,
      textEn: b.textEn,
      tone: b.tone,
      link: b.link || undefined,
    })),
    regions: input.regions.map((r, i) => ({
      _type: 'exchangeRegion',
      _key: `region-${i}-${Math.random().toString(36).slice(2, 8)}`,
      regionRu: r.regionRu,
      regionEn: r.regionEn,
      tone: r.tone,
      noteRu: r.noteRu || undefined,
      noteEn: r.noteEn || undefined,
    })),
    ...(input.venueKind === 'broker'
      ? {
          regulators: (input.regulators ?? []).map((r, i) => ({
            _type: 'brokerRegulator',
            _key: `regulator-${i}-${Math.random().toString(36).slice(2, 8)}`,
            name: r.name,
            nameEn: r.nameEn || undefined,
            entity: r.entity || undefined,
            licence: r.licence || undefined,
            licenceEn: r.licenceEn || undefined,
            noteRu: r.noteRu || undefined,
            noteEn: r.noteEn || undefined,
            url: r.url || undefined,
            tier1: Boolean(r.tier1),
          })),
          offersCoins: Boolean(input.offersCoins),
          offersCfd: Boolean(input.offersCfd),
          minDeposit: input.minDeposit || undefined,
          lossPercent: input.lossPercent || undefined,
          demoUrl: input.demoUrl || undefined,
          verifiedAt: input.verifiedAt || undefined,
          ...Object.fromEntries(BROKER_LOCALIZED_KEYS.map(key => [key, input.brokerText?.[key] || undefined])),
        }
      : {
          verifiedAt: input.verifiedAt || undefined,
          reservesUrl: input.reservesUrl || undefined,
          ...Object.fromEntries(EXCHANGE_PASSPORT_KEYS.map(key => [key, input.passportText?.[key] || undefined])),
        }),
    buttonColor: input.buttonColor || undefined,
    tradeUntil: input.tradeUntil || undefined,
    extendedEnabled: input.extendedEnabled,
    extendedUntil: input.extendedUntil || undefined,
    extendedPerkRu: input.extendedPerkRu || undefined,
    extendedPerkEn: input.extendedPerkEn || undefined,
    extendedFactsRu: input.extendedFactsRu || undefined,
    extendedFactsEn: input.extendedFactsEn || undefined,
    extendedTradeUrl: input.extendedTradeUrl || undefined,
    extendedBonusUrl: input.extendedBonusUrl || undefined,
    extendedBonusLabelRu: input.extendedBonusLabelRu || undefined,
    extendedBonusLabelEn: input.extendedBonusLabelEn || undefined,
    extendedBannerId: input.extendedBannerId || undefined,
    extendedStepsRu: input.extendedStepsRu || undefined,
    extendedStepsEn: input.extendedStepsEn || undefined,
    extendedFaqRu: input.extendedFaqRu || undefined,
    extendedFaqEn: input.extendedFaqEn || undefined,
    adEnabled: input.adEnabled,
    adUntil: input.adUntil || undefined,
    adUrl: input.adUrl || undefined,
    adTextRu: input.adTextRu || undefined,
    adTextEn: input.adTextEn || undefined,
    adOfferRu: input.adOfferRu || undefined,
    adOfferEn: input.adOfferEn || undefined,
    adOfferNoteRu: input.adOfferNoteRu || undefined,
    adOfferNoteEn: input.adOfferNoteEn || undefined,
    adButtonRu: input.adButtonRu || undefined,
    adButtonEn: input.adButtonEn || undefined,
    reviewsEnabled: input.reviewsEnabled,
    seo: {
      _type: 'object',
      metaTitleRu: input.seoMetaTitleRu || undefined,
      metaTitleEn: input.seoMetaTitleEn || undefined,
      metaDescriptionRu: input.seoMetaDescriptionRu || undefined,
      metaDescriptionEn: input.seoMetaDescriptionEn || undefined,
      noIndex: input.seoNoIndex,
    },
  };
}

export async function createExchange(input: ExchangeInput, logoAssetId?: string, coverAssetId?: string) {
  const fields = exchangeSetFields(input);
  return writeClient.create({
    _type: input.venueKind === 'broker' ? 'broker' : 'exchange',
    ...fields,
    ...(logoAssetId ? { logo: imageField(logoAssetId) } : {}),
    ...(coverAssetId ? { extendedCover: imageField(coverAssetId) } : {}),
    ...(input.venueKind === 'broker' ? {} : { volume24h: 0 }),
  });
}

export async function updateExchange(id: string, input: ExchangeInput, logoAssetId?: string, coverAssetId?: string) {
  const fields = exchangeSetFields(input);
  // undefined при сериализации просто выпадает, и очищенное в форме поле осталось
  // бы в базе со старым значением: убрать партнёрскую ссылку было бы нельзя.
  // Прежнее закрепление стираем заодно.
  const cleared = Object.entries(fields).filter(([, value]) => value === undefined).map(([key]) => key);
  const patch = writeClient.patch(id).set(fields).unset([...cleared, 'pinned', 'pinPosition', 'pinUntil']);
  if (logoAssetId) patch.set({ logo: imageField(logoAssetId) });
  if (coverAssetId) patch.set({ extendedCover: imageField(coverAssetId) });
  await patch.commit({ autoGenerateArrayKeys: false });
}

export async function deleteExchange(id: string) {
  await deleteWithDependents(id, ['exchangeReview'], types =>
    `Биржу нельзя удалить: на неё ссылается «${types.join(', ')}». Уберите ссылку и повторите.`);
}

// ---------------- Homepage settings ----------------

export interface AdminFeaturedAuthorSlot {
  authorId: string;
  authorName?: string;
  materialRuId: string;
  materialRuTitle?: string;
  materialEnId: string;
  materialEnTitle?: string;
}

export interface AdminWidgetSlot { ruId?: string; enId?: string }

export interface AdminHomeSettings {
  showNews: boolean;
  showArticles: boolean;
  showAuthorColumns: boolean;
  featuredAuthors: AdminFeaturedAuthorSlot[];
  showAuthorsWidget: boolean;
  widgetHero: AdminWidgetSlot;
  widgetItems: AdminWidgetSlot[];
  widgetReading: AdminWidgetSlot[];
  showRegulationWidget: boolean;
  regulationCountries: AdminPickOption[];
  regulationRegimes: AdminPickOption[];
  showAiWidget: boolean;
  aiWidgetServices: AdminPickOption[];
}

/** Строка подборки виджета регуляции: сам документ и его человеческое имя. */
export interface AdminPickOption { id: string; label: string }

const HOME_SETTINGS_ID = 'homeSettings';

export async function fetchAdminHomeSettings(): Promise<AdminHomeSettings> {
  const doc = await client.fetch<AdminHomeSettings | null>(
    `*[_type == "homeSettings" && _id == "${HOME_SETTINGS_ID}"][0]{
      "showNews": coalesce(showNews, true), "showArticles": coalesce(showArticles, true),
      "showAuthorColumns": coalesce(showAuthorColumns, true),
      "featuredAuthors": featuredAuthors[]{
        "authorId": author._ref, "authorName": author->name,
        "materialRuId": materialRu._ref, "materialRuTitle": materialRu->title,
        "materialEnId": materialEn._ref, "materialEnTitle": materialEn->title
      },
      "showAuthorsWidget": coalesce(showAuthorsWidget, true),
      "widgetHero": { "ruId": authorsWidgetHero.ru._ref, "enId": authorsWidgetHero.en._ref },
      "widgetItems": authorsWidgetItems[]{ "ruId": ru._ref, "enId": en._ref },
      "widgetReading": authorsWidgetReading[]{ "ruId": ru._ref, "enId": en._ref },
      "showRegulationWidget": coalesce(showRegulationWidget, true),
      // coalesce обязателен: у документа без этих полей GROQ отдаёт null, а не
      // пустой массив, и страница админки падала на .map() целиком.
      "showAiWidget": coalesce(showAiWidget, true),
      "aiWidgetServices": coalesce(aiWidgetServices[]->{ "id": _id, "label": name }, []),
      "regulationCountries": coalesce(regulationWidgetCountries[]->{ "id": _id, "label": name.ru }, []),
      "regulationRegimes": coalesce(regulationWidgetRegimes[]->{ "id": _id, "label": name.ru }, [])
    }`
  );
  return doc ?? {
    showNews: true, showArticles: true, showAuthorColumns: true, featuredAuthors: [],
    showAuthorsWidget: true, widgetHero: { ruId: '', enId: '' }, widgetItems: [], widgetReading: [],
    showRegulationWidget: true, regulationCountries: [], regulationRegimes: [],
    showAiWidget: true, aiWidgetServices: [],
  };
}

/** Материалы по списку идентификаторов: то, что уже выбрано в блоке, может
 *  быть старше окна «свежих», и без этой догрузки строка в форме выглядела бы
 *  пустой, хотя материал выбран. */
export async function fetchMaterialOptionsByIds(ids: string[]): Promise<MaterialOption[]> {
  const clean = ids.filter(Boolean);
  if (clean.length === 0) return [];
  return client.fetch(
    `*[_type in ["article", "news"] && _id in $ids]{
      _id, title, "authorId": author._ref, "authorName": author->name,
      "coverImage": coverImage.asset->url, publishedAt
    }`,
    { ids: clean }
  );
}

/** Последние материалы для подборщиков блока участников: автор там не важен,
 *  важен сам материал, поэтому фильтра по автору здесь нет. */
export async function fetchRecentMaterialOptions(
  locale: 'ru' | 'en',
  limit = 80
): Promise<MaterialOption[]> {
  return client.fetch(
    `*[_type in ["article", "news"] && language == $locale]
      | order(publishedAt desc)[0...$limit]{
        _id, title, "authorId": author._ref, "authorName": author->name,
        "coverImage": coverImage.asset->url, publishedAt
      }`,
    { locale, limit }
  );
}

export interface MaterialOption {
  _id: string;
  title: string;
  authorId?: string;
  authorName?: string;
  coverImage: string | null;
  publishedAt?: string;
}

// Feeds the homepage author-column material pickers, which need the whole
// set client-side for per-author filtering (see HomeAuthorColumnsEditor) —
// hundreds of docs either way, so a few minutes of staleness here is a much
// better trade than an 800+ row unbounded fetch on every /admin/homepage view.
// Ordered by recency (not title) so the picker's default "recent 3" view
// needs no extra client-side sort.
/**
 * Материалы для подборщика на главной.
 *
 * Берём только тех авторов, что реально стоят в колонках, и только свежие.
 * Раньше запрос тянул вообще всё: 1 192 материала на каждый язык, и страница
 * настроек главной весила мегабайт — при том что подборщик всё равно тут же
 * отфильтровывал список до одного автора уже в браузере.
 *
 * Лимит на автора щедрый: колонка на главной — это витрина свежего, и
 * материал старше двух сотен публикаций туда не ставят. Если понадобится —
 * поднять здесь, а не убирать.
 */
const MATERIAL_OPTIONS_PER_AUTHOR = 200;

export const fetchMaterialOptionsForAuthors = unstable_cache(
  async (language: 'ru' | 'en', authorIds: string[]): Promise<MaterialOption[]> => {
    if (authorIds.length === 0) return [];
    const out = await Promise.all(
      authorIds.map(id =>
        client.fetch<MaterialOption[]>(
          `*[(_type == "article" || _type == "news") && language == $language && author._ref == $id]
           | order(publishedAt desc)[0...${MATERIAL_OPTIONS_PER_AUTHOR}]{
            _id, title, "authorId": author._ref, "authorName": author->name,
            "coverImage": coverImage.asset->url, publishedAt
          }`,
          { language, id }
        )
      )
    );
    return out.flat();
  },
  ['admin-material-options-by-author'],
  { revalidate: 180 }
);

/** Пара «материал на русском / материал на английском» для одного слота. */
export interface WidgetSlotInput { ruId: string; enId: string }

export interface HomeSettingsInput {
  showNews: boolean;
  showArticles: boolean;
  showAuthorColumns: boolean;
  featuredAuthors: { authorId: string; materialRuId: string; materialEnId: string }[];
  showAuthorsWidget: boolean;
  widgetHero: WidgetSlotInput;
  widgetItems: WidgetSlotInput[];
  widgetReading: WidgetSlotInput[];
  showRegulationWidget: boolean;
  regulationCountryIds: string[];
  regulationRegimeIds: string[];
  showAiWidget: boolean;
  aiWidgetServiceIds: string[];
}

const rndKey = () => Math.random().toString(36).slice(2, 8);
/** Пустая ссылка в Sanity — это отсутствующее поле, а не reference на ''. */
function slotRef(slot: WidgetSlotInput) {
  return {
    ...(slot.ruId ? { ru: { _type: 'reference' as const, _ref: slot.ruId } } : {}),
    ...(slot.enId ? { en: { _type: 'reference' as const, _ref: slot.enId } } : {}),
  };
}

export async function updateAdminHomeSettings(input: HomeSettingsInput) {
  const fields = {
    _type: 'homeSettings',
    showNews: input.showNews,
    showArticles: input.showArticles,
    showAuthorColumns: input.showAuthorColumns,
    featuredAuthors: input.featuredAuthors.map((slot, i) => ({
      _type: 'featuredAuthorSlot',
      _key: `slot-${i}-${Math.random().toString(36).slice(2, 8)}`,
      author: { _type: 'reference', _ref: slot.authorId },
      materialRu: { _type: 'reference', _ref: slot.materialRuId },
      materialEn: { _type: 'reference', _ref: slot.materialEnId },
    })),
    // Документ пишется целиком через createOrReplace, поэтому поля виджета
    // обязаны уходить в ту же запись: иначе первое сохранение настроек
    // главной молча стёрло бы подборку блока участников.
    showAuthorsWidget: input.showAuthorsWidget,
    authorsWidgetHero: slotRef(input.widgetHero),
    authorsWidgetItems: input.widgetItems
      .filter((s) => s.ruId || s.enId)
      .map((s, i) => ({ _type: 'widgetSlot', _key: `wi-${i}-${rndKey()}`, ...slotRef(s) })),
    authorsWidgetReading: input.widgetReading
      .filter((s) => s.ruId || s.enId)
      .map((s, i) => ({ _type: 'readingSlot', _key: `wr-${i}-${rndKey()}`, ...slotRef(s) })),
    // Та же ловушка, что и у блока участников: документ пишется целиком, и
    // поле, забытое здесь, стирается первым же сохранением формы.
    showAiWidget: input.showAiWidget,
    aiWidgetServices: input.aiWidgetServiceIds
      .filter(Boolean)
      .map((id, i) => ({ _type: 'reference', _ref: id, _key: `ai-${i}-${rndKey()}` })),
    showRegulationWidget: input.showRegulationWidget,
    regulationWidgetCountries: input.regulationCountryIds
      .filter(Boolean)
      .map((id, i) => ({ _type: 'reference', _ref: id, _key: `rc-${i}-${rndKey()}` })),
    regulationWidgetRegimes: input.regulationRegimeIds
      .filter(Boolean)
      .map((id, i) => ({ _type: 'reference', _ref: id, _key: `rr-${i}-${rndKey()}` })),
  };
  await writeClient.createOrReplace({ _id: HOME_SETTINGS_ID, ...fields });
}

// ---------------- Comments moderation ----------------

export interface AdminCommentDoc {
  _id: string;
  authorName: string;
  text: string;
  approved: boolean;
  rejected: boolean;
  createdAt: string;
  targetTitle: string | null;
  targetType: 'article' | 'news' | null;
  targetSlug: string | null;
  targetLocale: string | null;
}

const COMMENT_PROJECTION = `
  _id, authorName, text, approved, "rejected": coalesce(rejected, false), createdAt,
  "targetTitle": target->title,
  "targetType": target->_type,
  "targetSlug": target->slug.current,
  "targetLocale": target->language
`;

export type ModerationFilter = 'pending' | 'approved' | 'rejected' | 'all';

/**
 * Очередь модерации.
 *
 * «На модерации» — не одобрено И не отклонено. Без второго условия
 * отклонённое возвращалось бы в очередь бесконечно, а кнопка «Отклонить»
 * выглядела бы неработающей: она проставляла approved: false тому, у кого
 * он и так false.
 *
 * rejected != true, а не !rejected: у записей, созданных до появления
 * поля, его просто нет, а отрицание отсутствующего значения в GROQ даёт
 * null и вычеркнуло бы их все.
 */
export function moderationClause(filter: ModerationFilter): string {
  if (filter === 'pending') return '&& approved == false && rejected != true';
  if (filter === 'approved') return '&& approved == true';
  if (filter === 'rejected') return '&& rejected == true';
  return '';
}

export async function fetchAdminComments(filter: ModerationFilter = 'pending'): Promise<AdminCommentDoc[]> {
  return client.fetch(
    `*[_type == "comment" ${moderationClause(filter)}] | order(createdAt desc){ ${COMMENT_PROJECTION} }`,
  );
}

/**
 * Куда ведёт комментарий: тип, slug и язык материала.
 *
 * Нужно действиям модерации, чтобы сбросить кэш именно той страницы, где
 * комментарий показывается. Читается ДО мутации: после удаления ссылки уже
 * нет, а страницу почистить всё равно надо.
 */
export async function fetchCommentTarget(
  id: string,
): Promise<{ type?: string; slug?: string; locale?: string } | null> {
  return client.fetch(
    `*[_type == "comment" && _id == $id][0]{
      "type": target->_type, "slug": target->slug.current, "locale": target->language
    }`,
    { id },
  );
}

export async function countPendingComments(): Promise<number> {
  return client.fetch(`count(*[_type == "comment" && approved == false && rejected != true])`);
}

/** Одобрение снимает отклонение, иначе запись выпала бы из обоих списков. */
export async function setCommentApproved(id: string, approved: boolean) {
  await writeClient.patch(id).set({ approved, ...(approved ? { rejected: false } : {}) })
    .commit({ autoGenerateArrayKeys: false });
}

export async function setCommentRejected(id: string, rejected: boolean) {
  await writeClient.patch(id).set({ rejected, ...(rejected ? { approved: false } : {}) })
    .commit({ autoGenerateArrayKeys: false });
}

export async function updateCommentText(id: string, text: string) {
  await writeClient.patch(id).set({ text }).commit({ autoGenerateArrayKeys: false });
}

export async function deleteComment(id: string) {
  await deleteWithDependents(id, ['comment'], types =>
    `Комментарий нельзя удалить: на него ссылается «${types.join(', ')}».`);
}

// ---------------- Exchange reviews ----------------

export interface AdminExchangeReviewDoc {
  _id: string;
  authorName: string;
  rating: number;
  text: string;
  approved: boolean;
  rejected: boolean;
  createdAt: string;
  exchangeId: string | null;
  exchangeName: string | null;
  exchangeSlugRu: string | null;
  exchangeKind: string | null;
}

const EXCHANGE_REVIEW_PROJECTION = `
  _id, authorName, rating, text, approved, "rejected": coalesce(rejected, false), createdAt,
  "exchangeId": exchange->_id, "exchangeName": exchange->name, "exchangeSlugRu": exchange->slugRu.current, "exchangeKind": exchange->_type
`;

export async function fetchAdminExchangeReviews(filter: ModerationFilter = 'pending'): Promise<AdminExchangeReviewDoc[]> {
  return client.fetch(
    `*[_type == "exchangeReview" ${moderationClause(filter)}] | order(createdAt desc){ ${EXCHANGE_REVIEW_PROJECTION} }`,
  );
}

/** Slug биржи, к которой относится отзыв. Читается до мутации, см. выше. */
export async function fetchExchangeReviewTarget(
  id: string,
): Promise<{ slugRu?: string; slugEn?: string } | null> {
  return client.fetch(
    `*[_type == "exchangeReview" && _id == $id][0]{
      "slugRu": exchange->slugRu.current, "slugEn": exchange->slugEn.current
    }`,
    { id },
  );
}

export async function countPendingExchangeReviews(): Promise<number> {
  return client.fetch(`count(*[_type == "exchangeReview" && approved == false && rejected != true])`);
}

export async function setExchangeReviewApproved(id: string, approved: boolean) {
  await writeClient.patch(id).set({ approved, ...(approved ? { rejected: false } : {}) })
    .commit({ autoGenerateArrayKeys: false });
}

export async function setExchangeReviewRejected(id: string, rejected: boolean) {
  await writeClient.patch(id).set({ rejected, ...(rejected ? { approved: false } : {}) })
    .commit({ autoGenerateArrayKeys: false });
}

export async function updateExchangeReviewText(id: string, text: string) {
  await writeClient.patch(id).set({ text }).commit({ autoGenerateArrayKeys: false });
}

export async function deleteExchangeReview(id: string) {
  await writeClient.delete(id);
}

// ---------------- Dashboard counts ----------------

export interface ScheduleItem {
  type: 'news' | 'article' | 'banner-start' | 'banner-end' | 'exchange-pin';
  id: string;
  title: string;
  at: string;
  href: string;
  permission: Permission;
  /** null = not language-specific (banners/exchanges); 'all' = banner shown in both languages */
  language: 'ru' | 'en' | 'all' | null;
  /** true once `at` is in the past — i.e. already happened/published, not merely planned */
  realized: boolean;
}

export interface ScheduleBannerWindow {
  _id: string;
  title: string;
  startAt?: string;
  endAt?: string;
  language: 'ru' | 'en' | 'all';
}

/** windowStart/windowEnd are ISO strings bounding which items are fetched. */
export async function fetchScheduleItems(
  windowStart: string,
  windowEnd: string
): Promise<{ items: ScheduleItem[]; banners: ScheduleBannerWindow[] }> {
  const [news, articles, banners, exchanges] = await Promise.all([
    client.fetch<{ _id: string; title: string; publishedAt: string; language: 'ru' | 'en' }[]>(
      `*[_type == "news" && defined(publishedAt) && publishedAt >= $windowStart && publishedAt <= $windowEnd]{ _id, title, publishedAt, language }`,
      { windowStart, windowEnd }
    ),
    client.fetch<{ _id: string; title: string; publishedAt: string; language: 'ru' | 'en' }[]>(
      `*[_type == "article" && defined(publishedAt) && publishedAt >= $windowStart && publishedAt <= $windowEnd]{ _id, title, publishedAt, language }`,
      { windowStart, windowEnd }
    ),
    client.fetch<ScheduleBannerWindow[]>(
      `*[_type == "sidebarBanner" && (defined(startAt) || defined(endAt))]{ _id, title, startAt, endAt, "language": coalesce(language, "all") }`
    ),
    client.fetch<{ _id: string; name: string; pinUntil: string }[]>(
      `*[_type in ["exchange", "broker"] && adEnabled == true && defined(adUntil) && adUntil >= $windowStart && adUntil <= $windowEnd]{ _id, name, "pinUntil": adUntil }`,
      { windowStart, windowEnd }
    ),
  ]);

  const items: ScheduleItem[] = [];
  const now = Date.now();
  const startMs = new Date(windowStart).getTime();
  const endMs = new Date(windowEnd).getTime();
  const inWindow = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= startMs && t <= endMs;
  };

  for (const n of news) {
    items.push({ type: 'news', id: n._id, title: n.title, at: n.publishedAt, href: `/admin/news/${n._id}`, permission: 'news', language: n.language, realized: new Date(n.publishedAt).getTime() <= now });
  }
  for (const a of articles) {
    items.push({ type: 'article', id: a._id, title: a.title, at: a.publishedAt, href: `/admin/articles/${a._id}`, permission: 'articles', language: a.language, realized: new Date(a.publishedAt).getTime() <= now });
  }
  for (const b of banners) {
    if (b.startAt && inWindow(b.startAt)) {
      items.push({ type: 'banner-start', id: b._id, title: b.title, at: b.startAt, href: `/admin/banners/${b._id}`, permission: 'banners', language: b.language, realized: new Date(b.startAt).getTime() <= now });
    }
    if (b.endAt && inWindow(b.endAt)) {
      items.push({ type: 'banner-end', id: b._id, title: b.title, at: b.endAt, href: `/admin/banners/${b._id}`, permission: 'banners', language: b.language, realized: new Date(b.endAt).getTime() <= now });
    }
  }
  for (const e of exchanges) {
    items.push({ type: 'exchange-pin', id: e._id, title: e.name, at: e.pinUntil, href: `/admin/exchanges/${e._id}`, permission: 'exchanges', language: null, realized: new Date(e.pinUntil).getTime() <= now });
  }

  return { items: items.sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime()), banners };
}

export async function fetchDashboardCounts() {
  const weekFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const [draftNews, draftArticles, activeBanners, exchangeCount, pendingComments, pendingReviews, scheduleThisWeek, activeSubscribers, regulationNoSource] = await Promise.all([
    client.fetch(`count(*[_type == "news" && publishTiming == "draft"])`),
    client.fetch(`count(*[_type == "article" && publishTiming == "draft"])`),
    client.fetch(`count(*[_type == "sidebarBanner" && active == true])`),
    client.fetch(`count(*[_type == "exchange"])`),
    client.fetch(`count(*[_type == "comment" && approved == false])`),
    client.fetch(`count(*[_type == "exchangeReview" && approved == false])`),
    client.fetch(
      `count(*[
        (_type == "news" && publishTiming == "scheduled" && publishedAt > now() && publishedAt < $weekFromNow) ||
        (_type == "article" && publishTiming == "scheduled" && publishedAt > now() && publishedAt < $weekFromNow) ||
        (_type == "sidebarBanner" && ((defined(startAt) && startAt > now() && startAt < $weekFromNow) || (defined(endAt) && endAt > now() && endAt < $weekFromNow))) ||
        (_type in ["exchange", "broker"] && adEnabled == true && defined(adUntil) && adUntil > now() && adUntil < $weekFromNow)
      ])`,
      { weekFromNow }
    ),
    client.fetch(`count(*[_type == "emailSubscriber" && active != false])`),
    client.fetch(`count(*[_type == "regulationCountry" && !defined(sourceUrl)])`),
  ]);
  return { draftNews, draftArticles, activeBanners, exchangeCount, pendingComments, pendingReviews, scheduleThisWeek, activeSubscribers, regulationNoSource };
}

// ---------------- Schedule analytics ----------------

export interface DailyPublicationCount {
  date: string; // YYYY-MM-DD
  count: number;
}

// These three stats queries don't need per-request freshness (a few minutes
// of staleness is fine for "top liked"/"trend"/"by author" widgets) but were
// each scanning hundreds of docs with no bound on every /admin/schedule view
// — fetchAuthorLikesLeaderboard alone measured ~800ms unbounded. Caching them
// for a few minutes turns that into a one-time cost instead of a per-visit one.
export const fetchPublicationTrend = unstable_cache(
  async (days: number): Promise<{ counts: DailyPublicationCount[]; total: number; average: number }> => {
  const todayKey = pragueDateKey(new Date());
  const todayUTC = pragueDateKeyToUTCDate(todayKey);
  const startUTC = new Date(todayUTC);
  startUTC.setUTCDate(startUTC.getUTCDate() - (days - 1));
  // Fetch a day of buffer on each side — CEST is UTC+2, so the Prague day
  // boundary sits a couple of hours before/after the UTC one — then bucket
  // precisely by Prague day key below rather than trusting this window edge.
  const fetchStart = new Date(startUTC);
  fetchStart.setUTCDate(fetchStart.getUTCDate() - 1);
  const fetchEnd = new Date(todayUTC);
  fetchEnd.setUTCDate(fetchEnd.getUTCDate() + 1);

  const rows = await client.fetch<{ publishedAt: string }[]>(
    `*[_type in ["news", "article"] && defined(publishedAt) && publishedAt >= $start && publishedAt <= $end]{ publishedAt }`,
    { start: fetchStart.toISOString(), end: fetchEnd.toISOString() }
  );

  const countByDay = new Map<string, number>();
  for (const row of rows) {
    const key = pragueDateKey(row.publishedAt);
    countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
  }

  const counts: DailyPublicationCount[] = Array.from({ length: days }, (_, i) => {
    const d = new Date(startUTC);
    d.setUTCDate(startUTC.getUTCDate() + i);
    const key = pragueDateKey(d);
    return { date: key, count: countByDay.get(key) ?? 0 };
  });

  const total = counts.reduce((sum, c) => sum + c.count, 0);
  const average = days > 0 ? total / days : 0;
  return { counts, total, average };
  },
  ['admin-publication-trend'],
  { revalidate: 180 }
);

export interface TopLikedItem {
  id: string;
  type: 'news' | 'article';
  title: string;
  language: 'ru' | 'en';
  likes: number;
  href: string;
}

export const fetchTopLikedContent = unstable_cache(
  async (limit: number): Promise<TopLikedItem[]> => {
  const rows = await client.fetch<{ _id: string; _type: 'news' | 'article'; title: string; language: 'ru' | 'en'; likes: number }[]>(
    `*[_type in ["news", "article"] && coalesce(likes, 0) > 0] | order(likes desc)[0...${limit}]{ _id, _type, title, language, "likes": coalesce(likes, 0) }`
  );
  return rows.map(r => ({
    id: r._id,
    type: r._type,
    title: r.title,
    language: r.language,
    likes: r.likes,
    href: r._type === 'news' ? `/admin/news/${r._id}` : `/admin/articles/${r._id}`,
  }));
  },
  ['admin-top-liked'],
  { revalidate: 180 }
);

export interface AuthorLikesLeaderboardItem {
  id: string;
  name: string;
  totalLikes: number;
}

export const fetchAuthorLikesLeaderboard = unstable_cache(
  async (): Promise<AuthorLikesLeaderboardItem[]> => {
  const [rows, authors] = await Promise.all([
    client.fetch<{ authorId: string | null; likes: number }[]>(
      `*[_type in ["news", "article"] && defined(author)]{ "authorId": author._ref, "likes": coalesce(likes, 0) }`
    ),
    fetchAuthorOptions(),
  ]);

  const totals = new Map<string, number>();
  for (const row of rows) {
    if (!row.authorId) continue;
    totals.set(row.authorId, (totals.get(row.authorId) ?? 0) + row.likes);
  }

  return authors
    .map(a => ({ id: a._id, name: a.name, totalLikes: totals.get(a._id) ?? 0 }))
    .filter(a => a.totalLikes > 0)
    .sort((a, b) => b.totalLikes - a.totalLikes);
  },
  ['admin-author-likes-leaderboard'],
  { revalidate: 180 }
);

export interface AuthorPublicationCountItem {
  id: string;
  name: string;
  count: number;
}

export const fetchAuthorPublicationCounts = unstable_cache(
  async (): Promise<AuthorPublicationCountItem[]> => {
  const [rows, authors] = await Promise.all([
    client.fetch<{ authorId: string | null }[]>(
      `*[_type in ["news", "article"] && defined(author)]{ "authorId": author._ref }`
    ),
    fetchAuthorOptions(),
  ]);

  const totals = new Map<string, number>();
  for (const row of rows) {
    if (!row.authorId) continue;
    totals.set(row.authorId, (totals.get(row.authorId) ?? 0) + 1);
  }

  return authors
    .map(a => ({ id: a._id, name: a.name, count: totals.get(a._id) ?? 0 }))
    .filter(a => a.count > 0)
    .sort((a, b) => b.count - a.count);
  },
  ['admin-author-publication-counts'],
  { revalidate: 180 }
);

// ---------------- Pulse (read-only snapshot log) ----------------
//
// marketSnapshot is written once a day by /api/cron/pulse-snapshot — every
// field is readOnly in the schema, so this admin section is a history log
// plus a preview of what the share card looks like today, not an editor.

export interface PulseSnapshot {
  _id: string;
  date: string;
  btcVolume24h?: number;
  normVolume?: number;
  weekdayFactor?: number;
  priceChange24h?: number;
  normAbsChange?: number;
  altcoinMarginPp?: number | null;
  altcoinCoins?: number | null;
  volumeScore?: number;
  growthScore?: number;
  volatilityScore?: number;
  fearGreedValue?: number;
  altcoinScoreValue?: number | null;
  pulseScore: number;
  pulseZone?: string;
  reconstructed?: boolean;
  computedAt: string;
}

export async function fetchPulseHistory(limit: number): Promise<PulseSnapshot[]> {
  return client.fetch(
    `*[_type == "marketSnapshot"] | order(date desc) [0...${limit}]{
      _id, date, btcVolume24h, normVolume, weekdayFactor,
      priceChange24h, normAbsChange, altcoinMarginPp, altcoinCoins,
      volumeScore, growthScore, volatilityScore, fearGreedValue, altcoinScoreValue,
      pulseScore, pulseZone, reconstructed, computedAt
    }`
  );
}

// ---------------- Email Subscribers ----------------

export interface AdminSubscriber {
  _id: string;
  email: string;
  locale: 'ru' | 'en';
  source?: string;
  subscribedAt: string;
  active: boolean;
}

export interface AdminSubscribersPage {
  items: AdminSubscriber[];
  filteredTotal: number;
  counts: { all: number; active: number; inactive: number };
}

export async function fetchAdminSubscribersPage(opts: {
  q?: string;
  locale?: 'ru' | 'en';
  status?: 'all' | 'active' | 'inactive';
  page: number;
}): Promise<AdminSubscribersPage> {
  const localeClause = opts.locale ? `&& locale == $locale` : '';
  const qClause = opts.q ? `&& email match $q` : '';
  const statusClause = opts.status === 'active' ? `&& active != false` : opts.status === 'inactive' ? `&& active == false` : '';
  const params = { locale: opts.locale, q: opts.q ? `*${opts.q}*` : undefined };
  const start = Math.max(0, (opts.page - 1) * ADMIN_LIST_PAGE_SIZE);
  const end = start + ADMIN_LIST_PAGE_SIZE;

  const [items, filteredTotal, countAll, countInactive] = await Promise.all([
    client.fetch<AdminSubscriber[]>(
      `*[_type == "emailSubscriber" ${localeClause} ${qClause} ${statusClause}] | order(subscribedAt desc) [${start}...${end}]{
        _id, email, locale, source, subscribedAt, "active": coalesce(active, true)
      }`,
      params
    ),
    client.fetch<number>(`count(*[_type == "emailSubscriber" ${localeClause} ${qClause} ${statusClause}])`, params),
    client.fetch<number>(`count(*[_type == "emailSubscriber"])`),
    client.fetch<number>(`count(*[_type == "emailSubscriber" && active == false])`),
  ]);

  return {
    items,
    filteredTotal,
    counts: { all: countAll, inactive: countInactive, active: countAll - countInactive },
  };
}

export async function fetchAllSubscriberEmails(status: 'all' | 'active' | 'inactive', locale?: 'ru' | 'en'): Promise<AdminSubscriber[]> {
  const localeClause = locale ? `&& locale == $locale` : '';
  const statusClause = status === 'active' ? `&& active != false` : status === 'inactive' ? `&& active == false` : '';
  return client.fetch<AdminSubscriber[]>(
    `*[_type == "emailSubscriber" ${localeClause} ${statusClause}] | order(subscribedAt desc) {
      _id, email, locale, source, subscribedAt, "active": coalesce(active, true)
    }`,
    { locale }
  );
}

export async function setSubscriberActive(id: string, active: boolean): Promise<void> {
  await writeClient.patch(id).set({ active }).commit({ autoGenerateArrayKeys: false });
}

export async function deleteSubscriber(id: string): Promise<void> {
  await writeClient.delete(id);
}

export interface SubscriberInput {
  email: string;
  locale: 'ru' | 'en';
  active: boolean;
  source?: string;
}

/**
 * Завести подписчика руками.
 *
 * Пригождается, когда человек просит подписать его письмом или адрес
 * переносят из другого списка. Источник по умолчанию помечается как
 * ручной, чтобы в выгрузке было видно, что подписка не с формы на сайте.
 */
export async function createSubscriber(input: SubscriberInput) {
  const existing = await client.fetch<{ _id: string } | null>(
    `*[_type == "emailSubscriber" && email == $email][0]{_id}`,
    { email: input.email },
  );
  if (existing) throw new Error(`Адрес ${input.email} уже есть в списке.`);
  return writeClient.create({
    _type: 'emailSubscriber',
    email: input.email,
    locale: input.locale,
    source: input.source || 'admin',
    active: input.active,
    subscribedAt: new Date().toISOString(),
  });
}

export async function updateSubscriber(id: string, input: SubscriberInput): Promise<void> {
  // Адрес проверяем на занятость другим документом: иначе правка опечатки
  // молча создала бы дубль в рассылке.
  const clash = await client.fetch<{ _id: string } | null>(
    `*[_type == "emailSubscriber" && email == $email && _id != $id][0]{_id}`,
    { email: input.email, id },
  );
  if (clash) throw new Error(`Адрес ${input.email} уже занят другим подписчиком.`);
  await writeClient
    .patch(id)
    .set({ email: input.email, locale: input.locale, active: input.active })
    .commit({ autoGenerateArrayKeys: false });
}

// ---------------- Regulation map ----------------

/**
 * The long-form fields of a country page, named once.
 *
 * Listing them here rather than spelling out twenty-two flat properties keeps
 * the type, the projection, the form and the parser reading from one source —
 * adding a section to the page is a single edit to this array.
 */
export const REG_PAGE_FIELDS = [
  'intro', 'figures', 'body', 'allowed', 'restricted',
  'timeline', 'faq', 'sources', 'related', 'seoTitle', 'seoDescription',
] as const;
export type RegPageField = (typeof REG_PAGE_FIELDS)[number];
export type RegPageText = Partial<Record<RegPageField, { ru?: string; en?: string }>>;

const REGULATION_PROJECTION = `
  _id, iso2, isoNum, "slug": slug.current, status, region,
  "nameRu": name.ru, "nameEn": name.en,
  "summaryRu": summary.ru, "summaryEn": summary.en,
  "detailsRu": details.ru, "detailsEn": details.en,
  "taxNoteRu": taxNote.ru, "taxNoteEn": taxNote.en,
  "factNoteRu": factNote.ru, "factNoteEn": factNote.en,
  regulatorName, regulatorNameEn, sourceUrl, checkedAt, hasPage, page
`;

export interface AdminRegulationCountryDoc {
  _id: string;
  iso2: string;
  isoNum: string;
  slug: string;
  status: 'legal' | 'restricted' | 'banned' | 'unclear';
  region: 'eu' | 'americas' | 'asia' | 'mena';
  nameRu: string;
  nameEn: string;
  summaryRu: string;
  summaryEn: string;
  detailsRu: string;
  detailsEn: string;
  taxNoteRu?: string;
  taxNoteEn?: string;
  factNoteRu?: string;
  factNoteEn?: string;
  regulatorName?: string;
  regulatorNameEn?: string;
  sourceUrl?: string;
  checkedAt: string;
  hasPage?: boolean;
  page?: RegPageText;
}

export async function fetchAdminRegulationCountries(): Promise<AdminRegulationCountryDoc[]> {
  return client.fetch(
    `*[_type == "regulationCountry"] | order(name.ru asc){ ${REGULATION_PROJECTION} }`
  );
}

export async function fetchAdminRegulationCountryById(id: string): Promise<AdminRegulationCountryDoc | null> {
  return client.fetch(
    `*[_type == "regulationCountry" && _id == $id][0]{ ${REGULATION_PROJECTION} }`, { id }
  );
}

export interface RegulationCountryInput {
  iso2: string;
  isoNum: string;
  slug: string;
  status: AdminRegulationCountryDoc['status'];
  region: AdminRegulationCountryDoc['region'];
  nameRu: string;
  nameEn: string;
  summaryRu: string;
  summaryEn: string;
  detailsRu: string;
  detailsEn: string;
  taxNoteRu?: string;
  taxNoteEn?: string;
  factNoteRu?: string;
  factNoteEn?: string;
  regulatorName?: string;
  regulatorNameEn?: string;
  sourceUrl?: string;
  checkedAt: string;
  hasPage: boolean;
  page: RegPageText;
}

function regulationSetFields(input: RegulationCountryInput) {
  return {
    iso2: input.iso2.toUpperCase(),
    isoNum: input.isoNum,
    slug: { _type: 'slug' as const, current: input.slug },
    status: input.status,
    region: input.region,
    name: { _type: 'object' as const, ru: input.nameRu, en: input.nameEn },
    summary: { _type: 'object' as const, ru: input.summaryRu, en: input.summaryEn },
    details: { _type: 'object' as const, ru: input.detailsRu, en: input.detailsEn },
    // Emptied fields have to be unset, not set to '': an empty string still
    // renders as a tax block with nothing in it.
    taxNote: {
      _type: 'object' as const,
      ru: input.taxNoteRu || undefined,
      en: input.taxNoteEn || undefined,
    },
    factNote: {
      _type: 'object' as const,
      ru: input.factNoteRu || undefined,
      en: input.factNoteEn || undefined,
    },
    regulatorName: input.regulatorName || undefined,
    regulatorNameEn: input.regulatorNameEn || undefined,
    sourceUrl: input.sourceUrl || undefined,
    checkedAt: input.checkedAt,
    hasPage: input.hasPage,
    page: {
      _type: 'object' as const,
      ...Object.fromEntries(
        REG_PAGE_FIELDS.map(f => [
          f,
          {
            _type: 'object' as const,
            ru: input.page[f]?.ru || undefined,
            en: input.page[f]?.en || undefined,
          },
        ])
      ),
    },
  };
}

export async function createRegulationCountry(input: RegulationCountryInput) {
  return writeClient.create({ _type: 'regulationCountry', ...regulationSetFields(input) });
}

export async function updateRegulationCountry(id: string, input: RegulationCountryInput) {
  await writeClient.patch(id).set(regulationSetFields(input)).commit({ autoGenerateArrayKeys: false });
}

export async function deleteRegulationCountry(id: string) {
  await writeClient.delete(id);
}

/** Is this ISO code already taken by another country? */
export async function regulationIso2Taken(iso2: string, exceptId?: string): Promise<boolean> {
  const found: string | null = await client.fetch(
    `*[_type == "regulationCountry" && iso2 == $iso2 && _id != $exceptId][0]._id`,
    { iso2: iso2.toUpperCase(), exceptId: exceptId ?? 'none' }
  );
  return Boolean(found);
}

/* ── Рубрики раздела авторов ────────────────────────────────────────────── */

export interface AdminRubricDoc {
  _id: string;
  titleRu: string;
  titleEn: string;
  slug: string;
  visibility: 'auto' | 'always' | 'never';
  order: number;
  note?: string;
  used?: number;
}

export async function fetchAdminRubrics(): Promise<AdminRubricDoc[]> {
  // Сколько карточек в рубрике — видно сразу: при «авто» пустая рубрика
  // уходит с сайта, и без этого числа непонятно, почему её там нет.
  return client.fetch(`*[_type == "authorRubric"] | order(coalesce(order, 100) asc){
    _id, titleRu, titleEn, "slug": slug.current,
    "visibility": coalesce(visibility, "auto"),
    "order": coalesce(order, 100), note,
    "used": count(*[_type == "author" && references(^._id)])
  }`);
}

export interface RubricInput {
  titleRu: string;
  titleEn: string;
  slug: string;
  visibility: 'auto' | 'always' | 'never';
  order: number;
  note?: string;
}

function rubricSetFields(input: RubricInput) {
  return {
    titleRu: input.titleRu,
    titleEn: input.titleEn,
    slug: { _type: 'slug' as const, current: input.slug },
    visibility: input.visibility,
    order: Number.isFinite(input.order) ? input.order : 100,
    note: input.note || undefined,
  };
}

export async function createRubric(input: RubricInput) {
  return writeClient.create({ _type: 'authorRubric', ...rubricSetFields(input) });
}

export async function updateRubric(id: string, input: RubricInput) {
  await writeClient.patch(id).set(rubricSetFields(input)).commit({ autoGenerateArrayKeys: false });
}

export async function deleteRubric(id: string) {
  // База не отдаст документ, на который кто-то ссылается, и сообщит об этом
  // ошибкой без имён. Снимаем рубрику с карточек сами: она принадлежит нам,
  // а участник остаётся на месте.
  const authors = await client.fetch<{ _id: string }[]>(
    `*[_type == "author" && references($id)]{_id}`, { id }
  );
  for (const a of authors) {
    await writeClient.patch(a._id).unset([`rubrics[_ref=="${id}"]`]).commit({ autoGenerateArrayKeys: false });
  }
  await writeClient.delete(id);
  return authors.length;
}

/* ── Настройки страницы авторов ─────────────────────────────────────────── */

export interface AuthorsPageInput {
  headingRu?: string; headingEn?: string;
  ledeRu?: string; ledeEn?: string;
  seoTitleRu?: string; seoTitleEn?: string;
  seoDescriptionRu?: string; seoDescriptionEn?: string;
  sort: 'manual' | 'materials' | 'alphabet';
}

export async function fetchAuthorsPageDoc(): Promise<(AuthorsPageInput & { _id?: string }) | null> {
  return client.fetch(`*[_type == "authorsPage"][0]{
    _id, headingRu, headingEn, ledeRu, ledeEn,
    seoTitleRu, seoTitleEn, seoDescriptionRu, seoDescriptionEn,
    "sort": coalesce(sort, "manual")
  }`);
}

export async function saveAuthorsPage(input: AuthorsPageInput) {
  // Документ один на сайт, с постоянным _id: createIfNotExists не заводит
  // второй такой же, а патч не падает на пустой базе.
  const id = 'authorsPage';
  await writeClient.createIfNotExists({ _id: id, _type: 'authorsPage' });
  await writeClient.patch(id).set({
    headingRu: input.headingRu || undefined,
    headingEn: input.headingEn || undefined,
    ledeRu: input.ledeRu || undefined,
    ledeEn: input.ledeEn || undefined,
    seoTitleRu: input.seoTitleRu || undefined,
    seoTitleEn: input.seoTitleEn || undefined,
    seoDescriptionRu: input.seoDescriptionRu || undefined,
    seoDescriptionEn: input.seoDescriptionEn || undefined,
    sort: input.sort,
  }).commit({ autoGenerateArrayKeys: false });
}

/** Варианты для подборок виджета регуляции: страны со своей страницей и
 *  видимые лицензионные режимы. */
/**
 * Сервисы для подборщика логотипов виджета.
 *
 * В списке только те, у кого загружен логотип: ряд на главной — витрина
 * чужих знаков, и плитка с двумя буквами в ней не работает. Предложить
 * редактору выбрать такую значит дать ему испортить блок, не поняв, чем.
 */
export async function fetchAiServicePickOptions(): Promise<AdminPickOption[]> {
  const rows = await client.fetch<AdminPickOption[]>(
    `*[_type == "aiService" && hidden != true && defined(logo)]
      | order(coalesce(rank, 999) asc){ "id": _id, "label": name }`
  );
  return rows ?? [];
}

export async function fetchRegulationPickOptions(): Promise<{
  countries: AdminPickOption[];
  regimes: AdminPickOption[];
}> {
  const [countries, regimes] = await Promise.all([
    client.fetch<AdminPickOption[]>(
      `*[_type == "regulationCountry" && hasPage == true] | order(name.ru asc){ "id": _id, "label": name.ru }`
    ),
    client.fetch<AdminPickOption[]>(
      `*[_type == "licenceRegime" && hidden != true] | order(coalesce(order, 50) asc){ "id": _id, "label": name.ru }`
    ),
  ]);
  return { countries: countries ?? [], regimes: regimes ?? [] };
}
