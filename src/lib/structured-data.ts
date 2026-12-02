// schema.org JSON-LD builders. Rendered by <StructuredData> in the page <head>.

import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { SITE } from '../site.config';
import { LOCALES, LOCALE_META, type Locale } from '../i18n/locales';
import { navLabel, useTranslations } from '../i18n/ui';
import { PARENT_ROUTES, type RouteKey } from '../i18n/routes';
import { CLUB_TIME_ZONE, formatTime, weekdayName } from './format';
import { canonicalUrl, publicUrl } from './urls';

type JsonLd = Record<string, unknown>;

const ORGANIZATION_ID = `${SITE.url}/#organization`;
const WEBSITE_ID = `${SITE.url}/#website`;

const postalAddress = {
  '@type': 'PostalAddress',
  streetAddress: `${SITE.address.street}, ${SITE.address.extended}`,
  addressLocality: SITE.address.locality,
  postalCode: SITE.address.postalCode,
  addressRegion: SITE.address.region,
  addressCountry: SITE.address.country,
};

/** The club, as a sports organisation (schema.org subtype of Organization). */
export function organization(locale: Locale): JsonLd {
  const t = useTranslations(locale);
  return {
    '@type': 'SportsOrganization',
    '@id': ORGANIZATION_ID,
    name: SITE.name,
    alternateName: ['Ziggles', SITE.legalName],
    description: t('site.tagline'),
    url: publicUrl('/'),
    logo: { '@type': 'ImageObject', url: publicUrl('/icons/icon-512.png'), width: 512, height: 512 },
    image: publicUrl('/social-card.jpg'),
    email: SITE.email,
    foundingDate: String(SITE.foundingYear),
    sport: ['Ultimate', 'Disc golf'],
    address: postalAddress,
    areaServed: { '@type': 'AdministrativeArea', name: SITE.address.region },
    memberOf: { '@type': 'SportsOrganization', name: SITE.federation.name, alternateName: SITE.federation.shortName, url: SITE.federation.url },
    sameAs: [SITE.social.facebook, SITE.social.instagram],
  };
}

export function website(): JsonLd {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    url: publicUrl('/'),
    name: SITE.name,
    inLanguage: LOCALES.map((l) => LOCALE_META[l].htmlLang),
    publisher: { '@id': ORGANIZATION_ID },
  };
}

export function webPage(key: RouteKey, locale: Locale, name: string, description: string): JsonLd {
  const url = canonicalUrl(key, locale);
  return {
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name,
    description,
    inLanguage: LOCALE_META[locale].htmlLang,
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': ORGANIZATION_ID },
  };
}

export function breadcrumb(key: RouteKey, locale: Locale, name: string): JsonLd {
  const t = useTranslations(locale);
  const parent = PARENT_ROUTES[key];
  const trail = [
    { name: t('nav.home'), item: canonicalUrl('home', locale) },
    ...(parent ? [{ name: t(navLabel(parent)), item: canonicalUrl(parent, locale) }] : []),
    { name, item: canonicalUrl(key, locale) },
  ];
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((step, index) => ({ '@type': 'ListItem', position: index + 1, ...step })),
  };
}

const ISO_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** UTC offset (`+01:00` / `+02:00`) of Antibes time for a local wall-clock date and time. */
function parisOffset(year: number, month: number, day: number, hour: number, minute: number): string {
  const offsetAt = (date: Date) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: CLUB_TIME_ZONE, timeZoneName: 'longOffset' })
      .formatToParts(date)
      .find((p) => p.type === 'timeZoneName')
      ?.value.match(/GMT([+-]\d{2}:\d{2})/)?.[1] ?? '+00:00';
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = offsetAt(new Date(guess));
  const sign = first.startsWith('-') ? -1 : 1;
  const [oh, om] = first.slice(1).split(':').map(Number);
  return offsetAt(new Date(guess - sign * (oh * 60 + om) * 60_000));
}

function parisDateTime(ymd: string, time: string): string {
  const [year, month, day] = ymd.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return `${ymd}T${time}:00${parisOffset(year, month, day, hour, minute)}`;
}

/** Next YYYY-MM-DD of a weekly session in Antibes time, never earlier than `resumesOn`. */
function nextSessionDate(weekday: number, cutoffTime: string, resumesOn?: Date, now = new Date()): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLUB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const nowTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: CLUB_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  const resumesYmd = resumesOn?.toISOString().slice(0, 10);
  const baseYmd = resumesYmd && resumesYmd > today ? resumesYmd : today;
  const [year, month, day] = baseYmd.split('-').map(Number);
  const base = new Date(Date.UTC(year, month - 1, day, 12));
  const baseWeekday = base.getUTCDay() || 7;
  let delta = (weekday - baseWeekday + 7) % 7;
  if (delta === 0 && baseYmd === today && nowTime >= cutoffTime) delta = 7;
  base.setUTCDate(base.getUTCDate() + delta);
  return base.toISOString().slice(0, 10);
}

function sessionDescription(
  data: CollectionEntry<'sessions'>['data'],
  venue: CollectionEntry<'venues'>['data'] | undefined,
  locale: Locale,
): string {
  const day = weekdayName(data.weekday, locale);
  const time = data.end
    ? `${formatTime(data.start, locale)} – ${formatTime(data.end, locale)}`
    : locale === 'fr'
      ? `à partir de ${formatTime(data.start, locale)}`
      : `from ${formatTime(data.start, locale)}`;
  const place = venue ? `${venue.city}, ${venue.name}` : SITE.address.locality;
  const base =
    locale === 'fr'
      ? `Entraînement hebdomadaire ${data.discipline === 'ultimate' ? 'd’Ultimate' : 'de Disc Golf'} chaque ${day} (${time}) à ${place}. ${data.audience.fr}.`
      : `Weekly ${data.discipline === 'ultimate' ? 'Ultimate' : 'Disc Golf'} training every ${day} (${time}) in ${place}. ${data.audience.en}.`;
  return data.note ? `${base} ${data.note[locale]}` : base;
}

/** Weekly sessions as recurring events. */
export async function trainingEvents(locale: Locale, discipline: CollectionEntry<'sessions'>['data']['discipline']): Promise<JsonLd[]> {
  const sessions = (await getCollection('sessions')).filter((s) => s.data.discipline === discipline);
  const pageRoute: RouteKey = discipline === 'ultimate' ? 'trainings' : 'disc-golf';
  const now = new Date();
  return Promise.all(
    sessions.map(async ({ data }) => {
      const venue = await getEntry(data.venue);
      const date = nextSessionDate(data.weekday, data.end ?? data.start, data.resumesOn, now);
      const validFromDate = data.resumesOn?.toISOString().slice(0, 10) ?? date;
      return {
        '@type': 'SportsEvent',
        name: `${data.title[locale]} – ${SITE.name}`,
        description: sessionDescription(data, venue?.data, locale),
        url: canonicalUrl(pageRoute, locale),
        sport: discipline === 'ultimate' ? 'Ultimate' : 'Disc golf',
        image: publicUrl('/social-card.jpg'),
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        startDate: parisDateTime(date, data.start),
        endDate: data.end ? parisDateTime(date, data.end) : date,
        organizer: { '@id': ORGANIZATION_ID },
        performer: { '@id': ORGANIZATION_ID },
        audience: { '@type': 'Audience', audienceType: data.audience[locale] },
        location: {
          '@type': 'Place',
          name: venue?.data.name,
          address: { '@type': 'PostalAddress', addressLocality: venue?.data.city, addressCountry: 'FR' },
        },
        offers: {
          '@type': 'Offer',
          name: locale === 'fr' ? 'Séance d’essai gratuite (3 essais offerts)' : 'Free trial session (3 free trials)',
          price: 0,
          priceCurrency: 'EUR',
          availability: 'https://schema.org/InStock',
          url: canonicalUrl('membership', locale),
          validFrom: parisDateTime(validFromDate, '00:00'),
        },
        eventSchedule: {
          '@type': 'Schedule',
          repeatFrequency: 'P1W',
          byDay: `https://schema.org/${ISO_DAYS[data.weekday - 1]}`,
          startTime: data.start,
          ...(data.end && { endTime: data.end }),
          scheduleTimezone: CLUB_TIME_ZONE,
        },
      };
    }),
  );
}

/** Membership prices as a catalogue of offers. */
export async function membershipOffers(locale: Locale): Promise<JsonLd> {
  const prices = await getCollection('prices');
  return {
    '@type': 'OfferCatalog',
    name: locale === 'fr' ? `Licences ${prices[0]?.data.season}` : `Memberships ${prices[0]?.data.season}`,
    itemListElement: prices.map(({ data }) => ({
      '@type': 'Offer',
      name: data.label[locale],
      price: data.amount,
      priceCurrency: 'EUR',
      seller: { '@id': ORGANIZATION_ID },
      url: canonicalUrl('membership', locale),
    })),
  };
}

/** Wraps nodes into one JSON-LD document. */
export const graph = (nodes: JsonLd[]) => ({ '@context': 'https://schema.org', '@graph': nodes });
