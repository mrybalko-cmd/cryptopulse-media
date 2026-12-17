import type { AdminCalendarEventDoc } from '@/lib/admin/data';
import { CATEGORY_LABELS, CATEGORY_ORDER } from '@/lib/calendarMeta';
import SlugInput from '../_shared/SlugInput';
import ImageField from '../_shared/ImageField';
import SubmitButton from '../_shared/SubmitButton';
import SavedMark from '../_shared/SavedMark';

const inputCls = 'w-full bg-[var(--admin-input)] border border-[var(--admin-border)] rounded-lg px-3 py-2.5 text-[13px]';
const labelCls = 'text-[11.5px] font-bold text-[var(--admin-text-secondary)] mb-1.5 block';
const hintCls = 'text-[10.5px] text-[var(--admin-text-muted)] mt-1.5 leading-snug';

const IMPORTANCE_OPTIONS = [
  { value: 'low', label: 'Низкая' },
  { value: 'medium', label: 'Средняя' },
  { value: 'high', label: 'Высокая' },
];

export default function CalendarEventForm({
  event,
  action,
}: {
  event?: AdminCalendarEventDoc;
  action: (formData: FormData) => void;
}) {
  return (
    <form action={action} className="max-w-2xl">
      <div className="grid grid-cols-2 gap-4 mb-5">
        <div>
          <label className={labelCls}>Заголовок (RU)</label>
          <input name="titleRu" defaultValue={event?.titleRu} required className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Title (EN)</label>
          <input name="titleEn" defaultValue={event?.titleEn} required className={inputCls} />
        </div>
      </div>

      <div className="mb-5">
        <SlugInput name="slug" titleInputName="titleEn" defaultValue={event?.slug} />
      </div>

      <div className="grid grid-cols-3 gap-4 mb-5">
        <div>
          <label className={labelCls}>Дата</label>
          <input name="date" type="date" defaultValue={event?.date} required className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Время (необязательно)</label>
          <input
            name="time"
            defaultValue={event?.time}
            placeholder="14:00 UTC"
            className={inputCls}
          />
          <p className={hintCls}>Свободная строка: «14:00 UTC», «после закрытия рынка».</p>
        </div>
        <div>
          <label className={labelCls}>Последний день (необязательно)</label>
          <input name="endDate" type="date" defaultValue={event?.endDate} className={inputCls} />
          <p className={hintCls}>Для конференций на несколько дней. Пусто — событие на один день.</p>
        </div>
      </div>

      <div className="mb-5">
        <label className={labelCls}>Категория</label>
        <select name="category" defaultValue={event?.category ?? CATEGORY_ORDER[0]} className={inputCls}>
          {CATEGORY_ORDER.map(cat => (
            <option key={cat} value={cat}>{CATEGORY_LABELS[cat].ru} / {CATEGORY_LABELS[cat].en}</option>
          ))}
        </select>
      </div>

      <div className="mb-5">
        <div className={labelCls}>Важность</div>
        <div className="flex gap-4 pt-1">
          {IMPORTANCE_OPTIONS.map(opt => (
            <label key={opt.value} className="flex items-center gap-1.5 text-[12.5px]">
              <input type="radio" name="importance" value={opt.value} defaultChecked={(event?.importance ?? 'medium') === opt.value} />
              {opt.label}
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 mb-5">
        <div>
          <label className={labelCls}>Описание, RU (необязательно)</label>
          <textarea name="descriptionRu" defaultValue={event?.descriptionRu} rows={3} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Description, EN (optional)</label>
          <textarea name="descriptionEn" defaultValue={event?.descriptionEn} rows={3} className={inputCls} />
        </div>
      </div>

      {/* Итог нужен только тому событию, которое уже прошло: до даты писать
          в него нечего, и в форме нового события он только мешал бы. */}
      <div className="grid grid-cols-2 gap-4 mb-5">
        <div>
          <label className={labelCls}>Итог, RU (необязательно)</label>
          <input
            name="outcomeRu"
            defaultValue={event?.outcomeRu}
            placeholder="ARB упал на 6% за двое суток"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Outcome, EN (optional)</label>
          <input
            name="outcomeEn"
            defaultValue={event?.outcomeEn}
            placeholder="ARB fell 6% in 48h"
            className={inputCls}
          />
        </div>
      </div>
      <p className={`${hintCls} -mt-3 mb-6`}>
        Чем кончилось событие. Показывается читателю только в архиве, после даты.
      </p>

      <div className="grid grid-cols-2 gap-4 mb-6">
        <div>
          <label className={labelCls}>Ссылка на источник (необязательно)</label>
          <input name="sourceUrl" type="url" defaultValue={event?.sourceUrl} className={inputCls} />
        </div>
        <ImageField name="icon" label="Свой значок (необязательно — иначе эмодзи категории)" currentUrl={event?.icon} size={72} hint="Квадрат 1:1, рекомендуется 128×128 px, PNG или SVG с прозрачным фоном." />
      </div>

      <div className="grid grid-cols-3 gap-4 mb-2">
        <div>
          <label className={labelCls}>Площадка (необязательно)</label>
          <input name="venueName" defaultValue={event?.venueName} placeholder="O2 Universum" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Город, EN</label>
          <input name="venueCity" defaultValue={event?.venueCity} placeholder="Prague" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Страна, код из 2 букв</label>
          <input name="venueCountry" defaultValue={event?.venueCountry} placeholder="CZ" maxLength={2} className={inputCls} />
        </div>
      </div>
      <p className={`${hintCls} mb-6`}>
        Только для офлайн-конференций. Без города и страны событие не размечается для поисковиков как Event.
      </p>

      {event && (
        <div className="flex gap-4 mb-6 text-[12px] text-[var(--admin-text-muted)]">
          <span>❤ {event.likes} лайков</span>
          <span>👎 {event.dislikes} дизлайков</span>
          <span className="text-[var(--admin-text-dim)]">— считаются голосами читателей, недоступны для редактирования</span>
        </div>
      )}

      <SubmitButton className="bg-[#22c55e] text-[#06210f] font-extrabold text-[12.5px] rounded-lg px-5 py-2.5">
        {event ? 'Сохранить' : 'Создать событие'}
      </SubmitButton>
          <SavedMark />
    </form>
  );
}
