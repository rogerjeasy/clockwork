import { weekdayOf } from '@clockwork/shared/time';
import {
  FRIDAY,
  SUNDAY,
  fixed,
  fromEaster,
  since,
  until,
  weekdayFrom,
  ymd,
  type HolidayRule,
} from './dateRules';

// Nationwide public holidays of EU Member States, for closed-day relief under
// CDR (EU) 2025/301 Art. 5(4) ("a public holiday in the Member State of the
// financial entity") and for business-day counts. Each list was checked on
// 8 Dec 2026 against the source it cites, for 2026 to 2028 (ADR-46).
//
// What is in a list: the days national law makes holidays everywhere in the
// country. Left out, because a calendar must never hold a day that is open
// somewhere: regional and local holidays, a national holiday a region or town
// may replace, and days that are official but not general days off. Too few
// closed days only ever ends relief earlier, never later, and a site adds a
// missing day as a closure; a wrong closed day could not be taken away. Holidays
// that always fall on a weekend (Easter Sunday, Whit Sunday) are not listed.

// Germany: the nine days every Land's holiday law protects; only 3 October is
// federal law (Einigungsvertrag Art. 2(2)). Epiphany, Corpus Christi,
// Reformation Day and the rest are Land holidays.
// https://www.bmi.bund.de/DE/themen/verfassung/staatliche-symbole/nationale-feiertage/nationale-feiertage-node.html
export const DE_NATIONAL: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Good Friday', fromEaster(-2)],
  ['Easter Monday', fromEaster(1)],
  ['Labour Day', fixed(5, 1)],
  ['Ascension Day', fromEaster(39)],
  ['Whit Monday', fromEaster(50)],
  ['Day of German Unity', fixed(10, 3)],
  ['Christmas Day', fixed(12, 25)],
  ['Second Day of Christmas', fixed(12, 26)],
];

// France: Code du travail art. L3133-1. Whit Monday stays a public holiday
// where a firm works it as its solidarity day. Alsace-Moselle's Good Friday
// and 26 December, and the overseas abolition days, are regional.
// https://www.service-public.gouv.fr/particuliers/vosdroits/F2405
export const FR_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Easter Monday', fromEaster(1)],
  ['Labour Day', fixed(5, 1)],
  ['Victory in Europe Day', fixed(5, 8)],
  ['Ascension Day', fromEaster(39)],
  ['Whit Monday', fromEaster(50)],
  ['Bastille Day', fixed(7, 14)],
  ['Assumption', fixed(8, 15)],
  ["All Saints' Day", fixed(11, 1)],
  ['Armistice Day', fixed(11, 11)],
  ['Christmas Day', fixed(12, 25)],
];

// Netherlands: the official holidays, without Good Friday and Liberation Day
// (5 May). The government lists both, but says they are days off only where a
// collective agreement makes them so, and most of the economy works them; the
// Algemene termijnenwet art. 3, which extends national statutory deadlines on
// them, does not reach an EU regulation's hours. King's Day moves to Saturday
// 26 April when 27 April is a Sunday.
// https://www.rijksoverheid.nl/onderwerpen/arbeidsovereenkomst-en-cao/vraag-en-antwoord/officiele-feestdagen
// https://www.rijksoverheid.nl/onderwerpen/arbeidsovereenkomst-en-cao/vraag-en-antwoord/bevrijdingsdag-5-mei-vrije-dag
// https://www.rijksoverheid.nl/onderwerpen/arbeidsovereenkomst-en-cao/vraag-en-antwoord/koningsdag-27-april-vrije-dag
export const NL_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Easter Monday', fromEaster(1)],
  [
    "King's Day",
    (year) => (weekdayOf(ymd(year, 4, 27)) === SUNDAY ? ymd(year, 4, 26) : ymd(year, 4, 27)),
  ],
  ['Ascension Day', fromEaster(39)],
  ['Whit Monday', fromEaster(50)],
  ['Christmas Day', fixed(12, 25)],
  ['Second Day of Christmas', fixed(12, 26)],
];

// Luxembourg: the eleven statutory holidays, Europe Day since 2019. A holiday
// on a Sunday gives employees a day in lieu, not a public holiday.
// https://luxembourg.public.lu/en/living/quality-of-life/public-holidays-luxembourg.html
export const LU_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Easter Monday', fromEaster(1)],
  ['Labour Day', fixed(5, 1)],
  ['Europe Day', since(2019, fixed(5, 9))],
  ['Ascension Day', fromEaster(39)],
  ['Whit Monday', fromEaster(50)],
  ['National Day', fixed(6, 23)],
  ['Assumption', fixed(8, 15)],
  ["All Saints' Day", fixed(11, 1)],
  ['Christmas Day', fixed(12, 25)],
  ["St Stephen's Day", fixed(12, 26)],
];

// Belgium: the ten statutory public holidays. One on a Sunday is replaced by
// a day each sector or firm chooses, not a public holiday.
// https://emploi.belgique.be/fr/themes/jours-feries-et-conges/jours-feries
export const BE_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Easter Monday', fromEaster(1)],
  ['Labour Day', fixed(5, 1)],
  ['Ascension Day', fromEaster(39)],
  ['Whit Monday', fromEaster(50)],
  ['National Day', fixed(7, 21)],
  ['Assumption', fixed(8, 15)],
  ["All Saints' Day", fixed(11, 1)],
  ['Armistice Day', fixed(11, 11)],
  ['Christmas Day', fixed(12, 25)],
];

// Austria: Arbeitsruhegesetz § 7(2).
// https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10008541&Paragraf=7
export const AT_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Epiphany', fixed(1, 6)],
  ['Easter Monday', fromEaster(1)],
  ['National Holiday (1 May)', fixed(5, 1)],
  ['Ascension Day', fromEaster(39)],
  ['Whit Monday', fromEaster(50)],
  ['Corpus Christi', fromEaster(60)],
  ['Assumption', fixed(8, 15)],
  ['National Day', fixed(10, 26)],
  ["All Saints' Day", fixed(11, 1)],
  ['Immaculate Conception', fixed(12, 8)],
  ['Christmas Day', fixed(12, 25)],
  ["St Stephen's Day", fixed(12, 26)],
];

// Spain: the national holidays no autonomous community may replace (marked
// "*" in the Dirección General de Trabajo's yearly list, Real Decreto
// 2001/1983 art. 45). Epiphany and Maundy Thursday may be replaced, and a
// community may move a Sunday holiday to the Monday; those are regional.
// https://www.boe.es/diario_boe/txt.php?id=BOE-A-2025-21667 (2026)
// https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-21254 (2027)
export const ES_NATIONAL: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Good Friday', fromEaster(-2)],
  ['Labour Day', fixed(5, 1)],
  ['Assumption', fixed(8, 15)],
  ['National Day of Spain', fixed(10, 12)],
  ["All Saints' Day", fixed(11, 1)],
  ['Constitution Day', fixed(12, 6)],
  ['Immaculate Conception', fixed(12, 8)],
  ['Christmas Day', fixed(12, 25)],
];

// Italy: Legge 27 maggio 1949, n. 260, art. 2, as Legge 5 marzo 1977, n. 54
// and DPR 792/1985 left it, with St Francis of Assisi restored from 2026 by
// Legge 8 ottobre 2025, n. 151. Patron saints' days are local.
// https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:1949-05-27;260~art2
// https://presidenza.governo.it/ufficio_cerimoniale/cerimoniale/giornate.html
export const IT_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Epiphany', fixed(1, 6)],
  ['Easter Monday', fromEaster(1)],
  ['Liberation Day', fixed(4, 25)],
  ['Labour Day', fixed(5, 1)],
  ['Republic Day', fixed(6, 2)],
  ['Assumption', fixed(8, 15)],
  ['St Francis of Assisi', since(2026, fixed(10, 4))],
  ["All Saints' Day", fixed(11, 1)],
  ['Immaculate Conception', fixed(12, 8)],
  ['Christmas Day', fixed(12, 25)],
  ["St Stephen's Day", fixed(12, 26)],
];

// Portugal: Código do Trabalho art. 234(1), without Good Friday, which art.
// 234(2) lets a town keep on another day of the Easter period. Carnival and
// municipal holidays are optional or local.
// https://diariodarepublica.pt/dr/legislacao-consolidada/lei/2009-34546475-73982045
export const PT_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Freedom Day', fixed(4, 25)],
  ['Labour Day', fixed(5, 1)],
  ['Corpus Christi', fromEaster(60)],
  ['Portugal Day', fixed(6, 10)],
  ['Assumption', fixed(8, 15)],
  ['Republic Day', fixed(10, 5)],
  ["All Saints' Day", fixed(11, 1)],
  ['Restoration of Independence', fixed(12, 1)],
  ['Immaculate Conception', fixed(12, 8)],
  ['Christmas Day', fixed(12, 25)],
];

// Finland: the national holidays on which banks close, as the Bank of Finland
// lists them, Midsummer Eve (the Friday from 19 June) and Christmas Eve
// included. Midsummer Day and All Saints' Day are Saturdays.
// https://www.suomenpankki.fi/en/money-and-payments/bank-holidays/
export const FI_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Epiphany', fixed(1, 6)],
  ['Good Friday', fromEaster(-2)],
  ['Easter Monday', fromEaster(1)],
  ['May Day', fixed(5, 1)],
  ['Ascension Day', fromEaster(39)],
  ['Midsummer Eve', weekdayFrom(6, 19, FRIDAY)],
  ['Independence Day', fixed(12, 6)],
  ['Christmas Eve', fixed(12, 24)],
  ['Christmas Day', fixed(12, 25)],
  ['Boxing Day', fixed(12, 26)],
];

// Sweden: the public holidays of Lag (1989:253) om allmänna helgdagar, with
// Midsummer Eve, Christmas Eve and New Year's Eve, which Lag (1930:173) om
// beräkning av lagstadgad tid § 2 treats as holidays for every statutory
// deadline. Midsummer Day and All Saints' Day are Saturdays.
// https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/lag-1989253-om-allmanna-helgdagar_sfs-1989-253/
// https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/lag-1930173-om-berakning-av-lagstadgad-tid_sfs-1930-173/
export const SE_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Epiphany', fixed(1, 6)],
  ['Good Friday', fromEaster(-2)],
  ['Easter Monday', fromEaster(1)],
  ['May Day', fixed(5, 1)],
  ['Ascension Day', fromEaster(39)],
  ['National Day', fixed(6, 6)],
  ['Midsummer Eve', weekdayFrom(6, 19, FRIDAY)],
  ['Christmas Eve', fixed(12, 24)],
  ['Christmas Day', fixed(12, 25)],
  ['Boxing Day', fixed(12, 26)],
  ["New Year's Eve", fixed(12, 31)],
];

// Denmark: the public holidays (helligdage), Great Prayer Day abolished from
// 2024 (Bekendtgørelse nr. 270 af 7. marts 2023). Constitution Day, Christmas
// Eve, New Year's Eve and the Friday after Ascension are bank closing days,
// not public holidays; a bank adds them as closures.
// https://www.nationalbanken.dk/en/what-we-do/stable-prices-monetary-policy-and-the-danish-economy/bank-holidays
// https://www.retsinformation.dk/eli/lta/2023/270
export const DK_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Maundy Thursday', fromEaster(-3)],
  ['Good Friday', fromEaster(-2)],
  ['Easter Monday', fromEaster(1)],
  ['Great Prayer Day', until(2023, fromEaster(26))],
  ['Ascension Day', fromEaster(39)],
  ['Whit Monday', fromEaster(50)],
  ['Christmas Day', fixed(12, 25)],
  ['Second Day of Christmas', fixed(12, 26)],
];

// Poland: Ustawa o dniach wolnych od pracy art. 1, Christmas Eve from 2025
// (Dz.U. 2024 poz. 1965).
// https://isap.sejm.gov.pl/isap.nsf/DocDetails.xsp?id=WDU20250000296
export const PL_PUBLIC: readonly HolidayRule[] = [
  ["New Year's Day", fixed(1, 1)],
  ['Epiphany', fixed(1, 6)],
  ['Easter Monday', fromEaster(1)],
  ['Labour Day', fixed(5, 1)],
  ['Constitution Day', fixed(5, 3)],
  ['Corpus Christi', fromEaster(60)],
  ['Assumption', fixed(8, 15)],
  ["All Saints' Day", fixed(11, 1)],
  ['Independence Day', fixed(11, 11)],
  ['Christmas Eve', since(2025, fixed(12, 24))],
  ['Christmas Day', fixed(12, 25)],
  ['Second Day of Christmas', fixed(12, 26)],
];
