import { defineField, defineType } from 'sanity';

/**
 * One country on the crypto regulation map.
 *
 * These 46 records used to live in src/lib/regulationData.ts, which meant every
 * correction — a lifted ban, a new tax rule — was a commit and a deploy. Law
 * changes faster than we ship, and the file proved it: Bolivia sat marked
 * `banned` for two years after the ban was lifted, and its own description said
 * so, right under the wrong badge.
 *
 * `region` is a field here rather than a list of codes in the map component.
 * That list is why Russia disappeared: it existed in the data and in no region,
 * so nothing rendered it and nothing complained. A country carries its own
 * region now, and a new one cannot be silently invisible.
 */
/**
 * Every editable text on this document exists twice, once per language. The
 * English side is written, not translated, so both are plain fields rather than
 * anything that implies one is derived from the other.
 */
function bilingual(name: string, title: string, description: string, rows: number) {
  return {
    name,
    title,
    description,
    type: 'object' as const,
    fields: [
      { name: 'ru', title: 'Русский', type: 'text', rows },
      { name: 'en', title: 'English', type: 'text', rows },
    ],
  };
}

export const regulationCountryType = defineType({
  name: 'regulationCountry',
  title: 'Регулирование: страна',
  type: 'document',
  fields: [
    defineField({
      name: 'name',
      title: 'Название',
      type: 'object',
      fields: [
        { name: 'ru', title: 'Русский', type: 'string', validation: Rule => Rule.required() },
        { name: 'en', title: 'English', type: 'string', validation: Rule => Rule.required() },
      ],
    }),
    defineField({
      name: 'iso2',
      title: 'Код ISO (2 буквы)',
      description: 'DE, US, RU — заглавными. Уникален.',
      type: 'string',
      validation: Rule => Rule.required().uppercase().length(2),
    }),
    defineField({
      name: 'isoNum',
      title: 'Номер ISO (3 цифры)',
      description: 'Нужен для сопоставления с географией, когда появится настоящая карта.',
      type: 'string',
      validation: Rule => Rule.required().length(3),
    }),
    defineField({
      name: 'slug',
      title: 'Адрес (slug)',
      type: 'slug',
      options: { source: 'name.en', maxLength: 96 },
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'status',
      title: 'Статус',
      type: 'string',
      options: {
        list: [
          { title: 'Разрешено', value: 'legal' },
          { title: 'С ограничениями', value: 'restricted' },
          { title: 'Запрещено', value: 'banned' },
          { title: 'Нет данных / серая зона', value: 'unclear' },
        ],
        layout: 'radio',
      },
      initialValue: 'unclear',
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'region',
      title: 'Регион на карте',
      type: 'string',
      options: {
        list: [
          { title: 'Европа', value: 'eu' },
          { title: 'Америка', value: 'americas' },
          { title: 'Азия', value: 'asia' },
          { title: 'Ближний Восток / Африка', value: 'mena' },
        ],
      },
      validation: Rule => Rule.required(),
    }),
    defineField({
      name: 'summary',
      title: 'Краткое описание',
      description: 'Показывается в карточке страны на карте.',
      type: 'object',
      fields: [
        { name: 'ru', title: 'Русский', type: 'text', rows: 3, validation: Rule => Rule.required() },
        { name: 'en', title: 'English', type: 'text', rows: 3, validation: Rule => Rule.required() },
      ],
    }),
    defineField({
      name: 'details',
      title: 'Подробности',
      description: 'Раскрывается по клику на страну.',
      type: 'object',
      fields: [
        { name: 'ru', title: 'Русский', type: 'text', rows: 5, validation: Rule => Rule.required() },
        { name: 'en', title: 'English', type: 'text', rows: 5, validation: Rule => Rule.required() },
      ],
    }),
    defineField({
      name: 'taxNote',
      title: 'Налоги (необязательно)',
      description: 'Самая читаемая часть карточки — у большинства конкурентов её нет.',
      type: 'object',
      fields: [
        { name: 'ru', title: 'Русский', type: 'text', rows: 3 },
        { name: 'en', title: 'English', type: 'text', rows: 3 },
      ],
    }),
    defineField({
      name: 'factNote',
      title: 'Любопытный факт (необязательно)',
      description: 'Событие, компания, случай — то, ради чего страницу дочитывают. Один-два предложения.',
      type: 'object',
      fields: [
        { name: 'ru', title: 'Русский', type: 'text', rows: 3 },
        { name: 'en', title: 'English', type: 'text', rows: 3 },
      ],
    }),
    defineField({
      name: 'regulatorName',
      title: 'Регулятор, RU',
      description: 'BaFin, SEC, ЦБ РФ — орган, который принимает правила.',
      type: 'string',
    }),
    defineField({
      name: 'regulatorNameEn',
      title: 'Регулятор, EN',
      description: 'Для английской версии: Bank of Russia, VARA (Dubai). Пусто — выйдет русский вариант.',
      type: 'string',
    }),
    defineField({
      name: 'sourceUrl',
      title: 'Ссылка на источник',
      description: 'Страница регулятора или сам документ. Читателю — проверить, поиску — подтвердить.',
      type: 'url',
      validation: Rule => Rule.uri({ scheme: ['http', 'https'] }),
    }),
    defineField({
      name: 'hasPage',
      title: 'Своя страница',
      description:
        'Открывает /regulation/<slug> на обоих языках, ставит ссылку с карты и строку в sitemap. ' +
        'Включайте только когда длинные тексты ниже заполнены — пустая страница хуже её отсутствия.',
      type: 'boolean',
      initialValue: false,
    }),
    defineField({
      name: 'page',
      title: 'Содержимое отдельной страницы',
      description: 'Работает только при включённой галке выше.',
      type: 'object',
      options: { collapsible: true, collapsed: true },
      fields: [
        bilingual('intro', 'Коротко', 'Прямой ответ на «легальна ли крипта здесь». 60–80 слов.', 4),
        bilingual('figures', 'Цифры', 'По строке на плитку: МЕТКА | значение | подпись. Например: НАЛОГ ФИЗЛИЦ | 0% | на доход и на прирост', 8),
        bilingual('body', 'Разделы', 'Абзацы разделяются пустой строкой. Строка с «## » — заголовок раздела, «### » — подзаголовок. Ссылка: [якорь](https://…)', 18),
        bilingual('allowed', 'Что разрешено', 'По пункту на строку.', 6),
        bilingual('restricted', 'Что ограничено', 'По пункту на строку.', 6),
        bilingual('timeline', 'Хронология', 'По строке на событие: Март 2022 | что произошло. Звёздочка в начале строки выделяет главное событие.', 8),
        bilingual('faq', 'Частые вопросы', 'По строке на пару: Вопрос? | Ответ', 10),
        bilingual('sources', 'Источники', 'По строке: Название | https://…', 6),
        bilingual('related', 'Наши материалы', 'По одному slug на строку. Slug у русской и английской версии разные — заполняйте каждый язык своими.', 5),
        bilingual('seoTitle', 'Заголовок для поиска', 'Если пусто — берётся заголовок страницы.', 2),
        bilingual('seoDescription', 'Описание для поиска', 'Если пусто — берётся «Коротко».', 3),
      ],
    }),
    defineField({
      name: 'publishedAt',
      title: 'Когда гид вышел',
      description:
        'Дата первой публикации гида. Отдельно от «когда проверяли»: проверка повторяется, ' +
        'а вышел материал один раз. Уходит в разметку как datePublished — без неё поисковик ' +
        'не показывает расширенную карточку.',
      type: 'date',
      options: { dateFormat: 'DD.MM.YYYY' },
      hidden: ({ parent }) => !parent?.hasPage,
    }),
    defineField({
      name: 'checkedAt',
      title: 'Когда проверяли',
      description: 'Заменяет прежний «год данных»: живая дата у каждой страны.',
      type: 'date',
      options: { dateFormat: 'DD.MM.YYYY' },
      validation: Rule => Rule.required(),
    }),
    defineField({
      /* Проверяющий в разметке — сигнал, который поисковик и языковая модель
         читают как ответственность за факты. Поле необязательное и пустым
         остаётся пустым: `reviewedBy` с выдуманным именем хуже отсутствующего,
         потому что это заявление о проверке, которой не было. */
      name: 'reviewedBy',
      title: 'Кто проверял (необязательно)',
      description:
        'Участник, сверявший данные с источниками регулятора. Попадёт в разметку страницы как reviewedBy. ' +
        'Оставьте пустым, если страну ведёт редакция без одного ответственного.',
      type: 'reference',
      to: [{ type: 'author' }],
    }),
  ],
  orderings: [
    { title: 'По названию', name: 'nameRu', by: [{ field: 'name.ru', direction: 'asc' }] },
    { title: 'Давно не проверяли', name: 'stale', by: [{ field: 'checkedAt', direction: 'asc' }] },
  ],
  preview: {
    select: { title: 'name.ru', subtitle: 'iso2', status: 'status', checkedAt: 'checkedAt', hasPage: 'hasPage' },
    prepare({ title, subtitle, status, checkedAt, hasPage }) {
      const label: Record<string, string> = {
        legal: 'Разрешено', restricted: 'С ограничениями',
        banned: 'Запрещено', unclear: 'Серая зона',
      };
      return {
        title: `${title} · ${subtitle}`,
        subtitle: `${label[status] ?? status} · проверено ${checkedAt ?? '—'}${hasPage ? ' · своя страница' : ''}`,
      };
    },
  },
});
