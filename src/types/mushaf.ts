import mushafIndexRaw from '../data/mushafIndex.json';

export interface SurahInfo {
  number: number;
  nameArabic: string;
  nameEnglish: string;
  nameTranslation: string;
  ayahCount: number;
  startPage: number;
  juzNumber: number;
  revelationType: string;
}

export interface JuzInfo {
  number: number;
  startSurah: number;
  startAyah: number;
  startPage: number;
}

export interface HizbInfo {
  number: number;
  startSurah: number;
  startAyah: number;
  startPage: number;
}

export interface PageMeta {
  page: number;
  startSurah: number;
  startAyah: number;
  juz: number;
  hizb: number;
  hizbQuarter: number;
}

export interface MushafIndexData {
  edition: string;
  totalPages: number;
  surahs: SurahInfo[];
  juzs: JuzInfo[];
  hizbs: HizbInfo[];
  pages: PageMeta[];
}

export interface RawAyahEntry {
  surahNumber: number;
  ayahNumber: number;
  x: number;
  y: number;
  polygon: string;
}

export interface MushafPagePayload {
  page: number;
  edition?: MushafEditionId;
  svg: string;
  ayahs: RawAyahEntry[];
  sha256Svg: string;
  sha256Json: string;
  cached?: boolean;
}

export interface TafsirAyahItem {
  globalNumber: number;
  surahNumber: number;
  surahName: string;
  ayahNumber: number;
  text: string;
  tafsirMuyassar: string;
  audioUrl?: string;
}

export interface TafsirPagePayload {
  page: number;
  edition: string;
  ayahs: TafsirAyahItem[];
  sha256: string;
}

export type MushafThemeId = 'classic-dark' | 'classic-light';

export interface MushafThemeConfig {
  id: MushafThemeId;
  label: string;
  sublabel: string;
  previewGradient: string;
  bg: string;
  bgGradient?: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  ink: string;
  muted: string;
  ornament: string;
  highlight: string;
  isDark: boolean;
  hasAnimatedGradient?: boolean;
}

export const MUSHAF_THEMES: Record<MushafThemeId, MushafThemeConfig> = {
  'classic-dark': {
    id: 'classic-dark',
    label: 'الداكن الكلاسيكي',
    sublabel: 'فحم عتيق وعاجي مرجعي',
    previewGradient: 'radial-gradient(circle at 50% 50%, #22211C 0%, #141412 100%)',
    bg: '#141412',
    bgGradient:
      'radial-gradient(ellipse 92% 82% at 50% 42%, #1D1C19 0%, #141412 58%, #0E0E0C 100%)',
    surface: '#191916',
    surfaceElevated: '#1F1E1A',
    border: '#2B2A24',
    ink: '#E5DEC9',
    muted: '#8E8878',
    ornament: '#A98B45',
    highlight: '#B8984C',
    isDark: true,
    hasAnimatedGradient: false,
  },
  'classic-light': {
    id: 'classic-light',
    label: 'النهاري الكلاسيكي',
    sublabel: 'مصحف المدينة المنورة الأصلي',
    previewGradient: 'linear-gradient(135deg, #FFFDF8 0%, #F5ECDB 100%)',
    bg: '#FAF4E6',
    bgGradient: 'linear-gradient(180deg, #FDF9EE 0%, #F8F1DF 100%)',
    surface: '#F2E9D5',
    surfaceElevated: '#FFFDF7',
    border: '#DECFA9',
    ink: '#1A1611',
    muted: '#6E614B',
    ornament: '#15705D',
    highlight: '#B88C34',
    isDark: false,
    hasAnimatedGradient: false,
  },
};

// Backward-compatibility aliases for existing saved settings
(MUSHAF_THEMES as unknown as Record<string, MushafThemeConfig>)['aged-parchment'] =
  MUSHAF_THEMES['classic-light'];
(MUSHAF_THEMES as unknown as Record<string, MushafThemeConfig>)['amoled-emerald'] =
  MUSHAF_THEMES['classic-dark'];
(MUSHAF_THEMES as unknown as Record<string, MushafThemeConfig>)['dark-gold'] =
  MUSHAF_THEMES['classic-dark'];
(MUSHAF_THEMES as unknown as Record<string, MushafThemeConfig>)['dark-silver'] =
  MUSHAF_THEMES['classic-dark'];
(MUSHAF_THEMES as unknown as Record<string, MushafThemeConfig>)['madinah-reference'] =
  MUSHAF_THEMES['classic-light'];
(MUSHAF_THEMES as unknown as Record<string, MushafThemeConfig>)['aurora-dawn'] =
  MUSHAF_THEMES['classic-light'];
(MUSHAF_THEMES as unknown as Record<string, MushafThemeConfig>)['celestial-prism'] =
  MUSHAF_THEMES['classic-light'];
(MUSHAF_THEMES as unknown as Record<string, MushafThemeConfig>)['cosmic-violet'] =
  MUSHAF_THEMES['classic-dark'];
(MUSHAF_THEMES as unknown as Record<string, MushafThemeConfig>)['neon-sunset'] =
  MUSHAF_THEMES['classic-dark'];

export interface ProgressBookmark {
  id: string;
  surahNumber: number;
  surahName: string;
  ayahNumber: number;
  page: number;
  juz: number;
  createdAt: number;
}

export type TafsirLanguageMode = 'arabic' | 'foreign';

export interface TrustedTranslationEdition {
  identifier: string;
  languageCode: string;
  languageNameAr: string;
  translatorAr: string;
  dir: 'ltr' | 'rtl';
}

export const TRUSTED_QURAN_TRANSLATIONS: TrustedTranslationEdition[] = [
  {
    identifier: 'en.sahih',
    languageCode: 'en',
    languageNameAr: 'الإنجليزية (English)',
    translatorAr: 'صحيح إنترناشونال — Saheeh International',
    dir: 'ltr',
  },
  {
    identifier: 'en.hilali',
    languageCode: 'en',
    languageNameAr: 'الإنجليزية (الهلالي ومحسن خان)',
    translatorAr: 'د. تقي الدين الهلالي ومحسن خان (مجمع الملك فهد)',
    dir: 'ltr',
  },
  {
    identifier: 'de.bubenheim',
    languageCode: 'de',
    languageNameAr: 'الألمانية (Deutsch)',
    translatorAr: 'بوبنهايم وإلياس — Bubenheim & Elyas (مجمع الملك فهد)',
    dir: 'ltr',
  },
  {
    identifier: 'it.piccardo',
    languageCode: 'it',
    languageNameAr: 'الإيطالية (Italiano)',
    translatorAr: 'حمزة روبرتو بيكاردو — Hamza Roberto Piccardo',
    dir: 'ltr',
  },
  {
    identifier: 'fr.hamidullah',
    languageCode: 'fr',
    languageNameAr: 'الفرنسية (Français)',
    translatorAr: 'د. محمد حميد الله — Muhammad Hamidullah',
    dir: 'ltr',
  },
  {
    identifier: 'es.garcia',
    languageCode: 'es',
    languageNameAr: 'الإسبانية (Español)',
    translatorAr: 'عيسى غارسيا — Isa García (مراجعة مجمع الملك فهد)',
    dir: 'ltr',
  },
  {
    identifier: 'tr.diyanet',
    languageCode: 'tr',
    languageNameAr: 'التركية (Türkçe)',
    translatorAr: 'رئاسة الشؤون الدينية التركية — Diyanet İşleri',
    dir: 'ltr',
  },
  {
    identifier: 'id.indonesian',
    languageCode: 'id',
    languageNameAr: 'الإندونيسية (Bahasa Indonesia)',
    translatorAr: 'وزارة الشؤون الدينية الإندونيسية — Kemenag RI',
    dir: 'ltr',
  },
  {
    identifier: 'ur.junagarhi',
    languageCode: 'ur',
    languageNameAr: 'الأردية (اردو)',
    translatorAr: 'مولانا محمد جوناغرهي (مجمع الملك فهد)',
    dir: 'rtl',
  },
  {
    identifier: 'ru.kuliev',
    languageCode: 'ru',
    languageNameAr: 'الروسية (Русский)',
    translatorAr: 'إلمير كولييف — Elmir Kuliev',
    dir: 'ltr',
  },
  {
    identifier: 'nl.siregar',
    languageCode: 'nl',
    languageNameAr: 'الهولندية (Nederlands)',
    translatorAr: 'سفيان سيريجار — Sofian S. Siregar',
    dir: 'ltr',
  },
  {
    identifier: 'pt.elhayek',
    languageCode: 'pt',
    languageNameAr: 'البرتغالية (Português)',
    translatorAr: 'سمير الحايك — Samir El-Hayek',
    dir: 'ltr',
  },
  {
    identifier: 'bn.bengali',
    languageCode: 'bn',
    languageNameAr: 'البنغالية (বাংলা)',
    translatorAr: 'محيي الدين خان (مجمع الملك فهد)',
    dir: 'ltr',
  },
];

export function getTrustedTranslationById(identifier: string): TrustedTranslationEdition {
  return (
    TRUSTED_QURAN_TRANSLATIONS.find((e) => e.identifier === identifier) ??
    TRUSTED_QURAN_TRANSLATIONS[0]
  );
}

export type MushafEditionId = 'madinah-clean' | 'maknoon-hafs' | 'madinah-tajweed';

export interface MushafEditionMeta {
  id: MushafEditionId;
  label: string;
  sublabel: string;
  riwayahLabel: string;
  description: string;
  svgSource: 'hafs' | 'maknoon' | 'hafs-tajweed';
}

export const MUSHAF_EDITIONS: MushafEditionMeta[] = [
  {
    id: 'madinah-clean',
    label: 'المصحف الخالي (نظيف)',
    sublabel: 'صفحة صافية بصيغة SVG دون إطارات أو زخرفة',
    riwayahLabel: 'حفص عن عاصم',
    description: 'رسم المصحف الأصلي بصيغة SVG مجرداً من الإطارات الهندسية والزخارف لتركيز تام أثناء القراءة.',
    svgSource: 'hafs',
  },
  {
    id: 'maknoon-hafs',
    label: 'مصحف مكنون (برواية حفص)',
    sublabel: 'نسخة مكنون بالخط العثماني والإطارات المزخرفة',
    riwayahLabel: 'حفص عن عاصم',
    description: 'صفحات المصحف الشريف من مشروع مكنون بصيغة SVG متجهة عالية الدقة مع الزخارف وفواصل السور.',
    svgSource: 'maknoon',
  },
  {
    id: 'madinah-tajweed',
    label: 'مصحف المدينة بالتجويد (خالي · SVG)',
    sublabel: 'تلوين أحكام التجويد على المصحف الخالي دون إطارات',
    riwayahLabel: 'حفص عن عاصم',
    description: 'نفس رسم مصحف المدينة النظيف بصيغة SVG الخالية من الإطارات مع تلوين أحكام التجويد على مستوى الحرف والحركة.',
    svgSource: 'hafs-tajweed',
  },
];

export function getMushafEditionMeta(id: MushafEditionId): MushafEditionMeta {
  return MUSHAF_EDITIONS.find((e) => e.id === id) ?? MUSHAF_EDITIONS[0];
}

export interface TajweedAyahItem {
  surahNumber: number;
  surahName: string;
  ayahNumber: number;
  taggedText: string;
  plainText: string;
}

export interface TajweedPagePayload {
  page: number;
  edition: 'quran-tajweed';
  ayahs: TajweedAyahItem[];
}

export interface PageTranslationAyahItem {
  surahNumber: number;
  ayahNumber: number;
  text: string;
}

export interface PageTranslationPayload {
  page: number;
  edition: string;
  ayahs: PageTranslationAyahItem[];
}

export interface ReadingSettings {
  themeId: MushafThemeId;
  mushafEdition: MushafEditionId;
  zoom: number;
  showMarginalIndicators: boolean;
  fitMode: 'contain' | 'fill-width';
  displayMode: 'single' | 'spread' | 'vertical';
  tasmeeMode: boolean;
  keepScreenAwake: boolean;
  focusedNightMode: boolean;
  nightDimLevel: number;
  tafsirLanguageMode: TafsirLanguageMode;
  foreignTranslationEdition: string;
}

export const mushafIndex: MushafIndexData = mushafIndexRaw as MushafIndexData;

export function toArabicIndic(num: number): string {
  return String(num).replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d)));
}

export function getPageMeta(page: number): PageMeta {
  const clamped = Math.max(1, Math.min(604, page));
  return mushafIndex.pages[clamped - 1];
}

export function getSurah(surahNumber: number): SurahInfo | undefined {
  return mushafIndex.surahs[surahNumber - 1];
}
