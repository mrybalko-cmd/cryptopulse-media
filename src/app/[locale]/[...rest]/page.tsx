import { notFound } from 'next/navigation';

// Любой адрес внутри /ru или /en, которого нет среди маршрутов. Без этого
// перехватчика Next отдаёт корневой not-found.tsx с lang="en", и в /ru
// страница ошибки выходит по-английски. notFound() здесь рендерит
// [locale]/not-found.tsx внутри языкового layout: язык раздела и его шапка.
export default function CatchAll() {
  notFound();
}
