import { BUILD_LOG, LOG_MIN } from '../../content/log';
import type { AboutText } from '../../content/about';
import type { Lang } from '../../i18n';

/** Лента журнала сборки: дата слева, запись справа. Не показывается, пока записей меньше LOG_MIN. */
export function BuildLog({ c, lang }: { c: AboutText['log']; lang: Lang }) {
  if (BUILD_LOG.length < LOG_MIN) return null;
  const date = new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <section className="about-log wrap">
      <h2 className="sec-title reveal">{c.title}</h2>
      <ol className="log">
        {BUILD_LOG.map((item, i) => {
          const d = new Date(`${item.date}T00:00:00`);
          return (
            <li key={i} className={`log-item ${item.status}`}>
              <time dateTime={item.date}>{Number.isNaN(d.getTime()) ? item.date : date.format(d)}</time>
              <div>
                <h3>{item[lang].title}<span className="log-tag">{item.status === 'ok' ? c.ok : c.problem}</span></h3>
                <p>{item[lang].text}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
