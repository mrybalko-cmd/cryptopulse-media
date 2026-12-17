import { defineField, defineType } from 'sanity';

export const calendarEventType = defineType({
  name: 'calendarEvent',
  title: 'Calendar Event',
  type: 'document',
  fields: [
    defineField({
      name: 'title',
      title: 'Title',
      type: 'object',
      fields: [
        { name: 'ru', title: 'Russian', type: 'string', validation: (Rule) => Rule.required() },
        { name: 'en', title: 'English', type: 'string', validation: (Rule) => Rule.required() },
      ],
    }),
    defineField({
      name: 'slug',
      title: 'Slug (for the share link anchor)',
      type: 'slug',
      options: { source: 'title.en', maxLength: 96 },
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'description',
      title: 'Description (optional)',
      type: 'object',
      fields: [
        { name: 'ru', title: 'Russian', type: 'text', rows: 3 },
        { name: 'en', title: 'English', type: 'text', rows: 3 },
      ],
    }),
    defineField({
      name: 'date',
      title: 'Date',
      type: 'date',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'time',
      title: 'Time (optional)',
      type: 'string',
      description: 'Как показывать читателю: «14:00 UTC», «после закрытия рынка». Свободная строка, а не время: у половины событий точного часа не бывает.',
    }),
    defineField({
      name: 'endDate',
      title: 'End date (optional)',
      type: 'date',
      description: 'Для многодневных событий — конференций. Пусто означает «один день».',
      validation: (Rule) => Rule.min(Rule.valueOfField('date')).warning('Конец раньше начала'),
    }),
    defineField({
      name: 'outcome',
      title: 'Outcome (optional)',
      type: 'object',
      description: 'Чем кончилось. Заполняется после даты и показывается только в архиве.',
      fields: [
        { name: 'ru', title: 'Russian', type: 'string' },
        { name: 'en', title: 'English', type: 'string' },
      ],
    }),
    defineField({
      name: 'category',
      title: 'Category',
      type: 'string',
      options: {
        list: [
          { title: 'Отчётность / Reports', value: 'report' },
          { title: 'Разлоки / Token Unlocks', value: 'unlock' },
          { title: 'Токенсейлы / Token Sales', value: 'sale' },
          { title: 'Листинги / Listings', value: 'listing' },
          { title: 'Хардфорки и обновления / Forks & Upgrades', value: 'fork' },
          { title: 'Конференции / Conferences', value: 'conference' },
          { title: 'Регулирование / Regulation', value: 'regulation' },
          { title: 'Другое / Other', value: 'other' },
        ],
      },
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'importance',
      title: 'Importance',
      type: 'string',
      options: {
        list: [
          { title: 'Низкая / Low', value: 'low' },
          { title: 'Средняя / Medium', value: 'medium' },
          { title: 'Высокая / High', value: 'high' },
        ],
        layout: 'radio',
      },
      initialValue: 'medium',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'icon',
      title: 'Custom icon (optional)',
      type: 'image',
      description: 'Overrides the default category emoji — e.g. a project logo or country flag, like in the reference screenshot.',
      options: { hotspot: true },
    }),
    defineField({
      name: 'sourceUrl',
      title: 'Source URL (optional)',
      type: 'url',
    }),
    defineField({
      name: 'venue',
      title: 'Место проведения (для конференций)',
      type: 'object',
      description: 'Город и страна офлайн-события. Без них конференция не размечается как Event: поисковик не примет событие без места.',
      fields: [
        { name: 'name', title: 'Площадка (необязательно)', type: 'string' },
        { name: 'city', title: 'Город (EN)', type: 'string' },
        { name: 'country', title: 'Страна, код ISO из 2 букв (CZ, AE, US)', type: 'string', validation: (Rule) => Rule.length(2).uppercase() },
      ],
    }),
    defineField({
      name: 'likes',
      title: 'Likes',
      type: 'number',
      readOnly: true,
      initialValue: 0,
    }),
    defineField({
      name: 'dislikes',
      title: 'Dislikes',
      type: 'number',
      readOnly: true,
      initialValue: 0,
    }),
  ],
  preview: {
    select: { title: 'title.ru', date: 'date', category: 'category' },
    prepare({ title, date, category }) {
      return { title, subtitle: `${date} · ${category}` };
    },
  },
});
