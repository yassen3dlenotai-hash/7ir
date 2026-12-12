import {getTrustedTranslationById, TRUSTED_QURAN_TRANSLATIONS, type TafsirLanguageMode} from '../types/mushaf';

export type AppLanguage =
  | 'ar'
  | 'en'
  | 'fr'
  | 'de'
  | 'es'
  | 'it'
  | 'pt'
  | 'nl'
  | 'ru'
  | 'tr'
  | 'id'
  | 'ur'
  | 'bn';

export interface AppStrings {
  dir: 'rtl' | 'ltr';
  nativeName: string;
  englishName: string;
  dock: {
    bookmarks: string;
    reciteTrack: string;
    tasmee: string;
    autoscroll: string;
    search: string;
    settings: string;
    ariaLabel: string;
  };
  margins: {
    surahPrefix: string;
    hizbPrefix: string;
    juzPrefix: string;
    loadingPage: string;
    retry: string;
    offlineNotice: string;
  };
  ayahActions: {
    saveBookmark: string;
    tafsirLabel: string;
    copyAyah: string;
    copiedToast: string;
    reciteFromHere: string;
    reciteStartedToast: string;
    shareAyah: string;
    copyErrorToast: string;
  };
  quickSettings: {
    title: string;
    allSettingsBtn: string;
    displayModeLabel: string;
    themeLabel: string;
    zoomLabel: string;
    nightDimLabel: string;
    openPopoverAria: string;
    adaptiveZoomLabel: string;
    adaptiveZoomDesc: string;
    adaptiveZoomActiveBadge: string;
  };
  readingProgress: {
    title: string;
    juzLabel: string;
    hizbLabel: string;
    pageProgress: string;
    quickJumpPlaceholder: string;
    jumpBtn: string;
    saveSpotBtn: string;
    khatmahTodayLabel: string;
    khatmahDoneLabel: string;
    completeTodayBtn: string;
    setupKhatmahBtn: string;
  };
  reciteCapsule: {
    listening: string;
    connecting: string;
    loading: string;
    error: string;
    restartBtn: string;
    stopBtn: string;
    expandAria: string;
    collapseAria: string;
  };
  tafsir: {
    surahPrefix: string;
    ayahPrefix: string;
    closeAria: string;
    loadingArabic: string;
    loadingForeign: string;
    notFoundArabic: string;
    notFoundForeign: string;
    errorArabic: string;
    errorForeign: string;
    tafsirTitle: string;
    wordMeaningsTab: string;
    wordMeaningsSource: string;
    translationPrefix: string;
  };
  search: {
    title: string;
    subtitle: string;
    closeAria: string;
    jumpSurahAyahTitle: string;
    selectSurahAria: string;
    ayahInputPlaceholder: string;
    goPagePrefix: string;
    pageNumberPlaceholder: string;
    openPage: string;
    surahSearchPlaceholder: string;
    noSurahMatch: string;
    ayahUnit: string;
    fullTextTitle: string;
    fullTextDesc: string;
    ayahTextTab: string;
    surahDirTab: string;
    ayahTextPlaceholder: string;
    ayahTextHint: string;
    ayahTextNoResults: string;
    ayahTextSearching: string;
    ayahTextError: string;
    ayahTextCountSuffix: string;
  };
  bookmarks: {
    titleBookmarks: string;
    titleKhatmah: string;
    titleTasmee: string;
    subtitleBookmarksCount: string;
    subtitleBookmarksEmpty: string;
    subtitleKhatmah: string;
    subtitleTasmee: string;
    closeAria: string;
    tabBookmarks: string;
    tabKhatmah: string;
    tabTasmee: string;
    currentPositionLabel: string;
    savePositionBtn: string;
    emptyTitle: string;
    emptyDesc: string;
    ayahLabel: string;
    pageShort: string;
    juzLabel: string;
    khatmahDaysQuestion: string;
    khatmahCustomDays: string;
    startFromPage1: string;
    startFromCurrent: string;
    confirmPlanBtn: string;
    cancelBtn: string;
    editPlanBtn: string;
    deletePlanBtn: string;
    completeTodayBtn: string;
    goToPageBtn: string;
    continueReadingBtn: string;
    todayDoneTitle: string;
    planDeletedToast: string;
    savedToastPrefix: string;
    tasmeeSurahLabel: string;
    tasmeeFromAyahPlaceholder: string;
    tasmeeToAyahPlaceholder: string;
    tasmeeOptionalNote: string;
    tasmeeStartBtn: string;
    tasmeeStopBtn: string;
    tasmeeRevealNextBtn: string;
    tasmeeEndBtn: string;
    tasmeeAllSurahLabel: string;
    swipeOpenBtn: string;
    swipeDeleteBtn: string;
  };
  autoscroll: {
    pauseAria: string;
    resumeAria: string;
    closeAria: string;
  };
  settings: {
    title: string;
    closeAria: string;
    sectionThemes: string;
    themeDarkLabel: string;
    themeDarkSub: string;
    themeLightLabel: string;
    themeLightSub: string;
    themeMintLabel: string;
    themeMintSub: string;
    themeSkyLabel: string;
    themeSkySub: string;
    focusedNight: string;
    enabled: string;
    disabled: string;
    dimLevel: string;
    sectionMushaf: string;
    cleanMushafTitle: string;
    cleanMushafDesc: string;
    tajweedMushafTitle: string;
    tajweedMushafDesc: string;
    tajweedLegendTitle: string;
    sectionDevice: string;
    deviceStrong: string;
    deviceStrongDesc: string;
    deviceWeak: string;
    deviceWeakDesc: string;
    sectionDisplay: string;
    marginalIndicators: string;
    notificationsLabel: string;
    notifDenied: string;
    notifUnsupported: string;
    notifActivate: string;
    fitContain: string;
    fitFillWidth: string;
    modeSingle: string;
    modeSpread: string;
    modeVertical: string;
    sectionZoom: string;
    sectionOffline: string;
    tabSurahs: string;
    tabJuzs: string;
    tabPage: string;
    surahSearchPlaceholder: string;
    goBtn: string;
    offlineTitle: string;
    pagesLabel: string;
    tafsirLabel: string;
    btnPause: string;
    btnDone: string;
    btnResume: string;
    btnDownloadAll: string;
    installPwaBtn: string;
    sectionAppLanguage: string;
    sectionTafsirLang: string;
    tafsirArabicBtn: string;
    tafsirForeignBtn: string;
    tafsirForeignHint: string;
    restartIntroBtn: string;
    sectionDownloadOnly: string;
    advancedBtn: string;
    advancedTitle: string;
    backAria: string;
    advGroupQuran: string;
    advGroupApp: string;
    advGroupSystem: string;
    advZoomRow: string;
    advAppLangRow: string;
    advTafsirLangRow: string;
    clearOfflineAria: string;
    downloadingPageHint: string;
    customizeColorsBtn: string;
    customizeColorsSub: string;
    expandSheetAria: string;
    collapseSheetAria: string;
  };
  colorModal: {
    title: string;
    subtitle: string;
    closeAria: string;
    previewLabel: string;
    previewSampleVerse: string;
    previewSurahMeta: string;
    paperSection: string;
    inkSection: string;
    highlightSection: string;
    customColorLabel: string;
    contrastGood: string;
    contrastLow: string;
    autoFixContrastBtn: string;
    resetDefaultBtn: string;
    doneBtn: string;
    enabledBadge: string;
  };
  onboarding: {
    stepTag: string;
    pickCountryShort: string;
    globeTitle: string;
    globeSubtitle: string;
    languageMenuTitle: string;
    languageMenuSubtitle: string;
    lightRegionTitle: string;
    lightRegionSubtitle: string;
    coverageNote: string;
    dragHint: string;
    webglFallbackNote: string;
    selectedCountryLabel: string;
    selectedLanguageLabel: string;
    backBtn: string;
    confirmBtn: string;
    confirmLanguageBtn: string;
    nextBtn: string;
    step2Prompt: string;
    step2ReadyTitle: string;
    step2Words: [string, string, string, string];
    regions: {
      'middle-east': string;
      europe: string;
      asia: string;
      english: string;
    };
  };
  banner: {
    dismissAria: string;
  };
}

const EN_STRINGS: AppStrings = {
  dir: 'ltr',
  nativeName: 'English',
  englishName: 'English',
  dock: {
    bookmarks: 'Progress',
    reciteTrack: 'Follow Recite',
    tasmee: 'Recite',
    autoscroll: 'Scroll',
    search: 'Search',
    settings: 'Settings',
    ariaLabel: 'Bottom Control Dock',
  },
  margins: {
    surahPrefix: 'Surah',
    hizbPrefix: 'Hizb',
    juzPrefix: 'Juz',
    loadingPage: 'Loading page',
    retry: 'Retry',
    offlineNotice: 'Offline mode — reading saved pages',
  },
  ayahActions: {
    saveBookmark: 'Save reading position',
    tafsirLabel: 'Tafsir & Translation',
    copyAyah: 'Copy Ayah',
    copiedToast: 'Ayah copied',
    reciteFromHere: 'Recite from here',
    reciteStartedToast: 'Recitation tracking anchored to Ayah',
    shareAyah: 'Share Ayah',
    copyErrorToast: 'Could not copy Ayah text right now',
  },
  quickSettings: {
    title: 'Quick Settings',
    allSettingsBtn: 'All Settings',
    displayModeLabel: 'Reading Mode',
    themeLabel: 'Theme',
    zoomLabel: 'Zoom',
    nightDimLabel: 'Focused Night',
    openPopoverAria: 'Quick settings popover',
    adaptiveZoomLabel: 'Adaptive Zoom',
    adaptiveZoomDesc: 'Vector calligraphy reflow without page-turn animation',
    adaptiveZoomActiveBadge: 'Reflow On',
  },
  readingProgress: {
    title: 'Reading Progress',
    juzLabel: 'Juz',
    hizbLabel: 'Hizb',
    pageProgress: 'Mushaf Completion',
    quickJumpPlaceholder: 'Page 1–604',
    jumpBtn: 'Go',
    saveSpotBtn: 'Save Position',
    khatmahTodayLabel: "Today's Khatmah Wird",
    khatmahDoneLabel: "Today's wird completed",
    completeTodayBtn: 'Mark Done',
    setupKhatmahBtn: 'Khatmah Plan',
  },
  reciteCapsule: {
    listening: 'Listening to recitation',
    connecting: 'Connecting microphone...',
    loading: 'Loading model',
    error: 'Microphone error',
    restartBtn: 'Retry',
    stopBtn: 'Stop',
    expandAria: 'Expand recite controls',
    collapseAria: 'Minimize recite controls',
  },
  tafsir: {
    surahPrefix: 'Surah',
    ayahPrefix: 'Ayah',
    closeAria: 'Close Tafsir',
    loadingArabic: 'Loading Tafsir Al-Muyassar...',
    loadingForeign: 'Loading trusted translation...',
    notFoundArabic: 'Tafsir text not found for this ayah.',
    notFoundForeign: 'Translation text not found for this ayah.',
    errorArabic: 'Could not load Tafsir.',
    errorForeign: 'Could not load translation.',
    tafsirTitle: 'Al-Tafsir Al-Muyassar',
    wordMeaningsTab: 'Word Meanings',
    wordMeaningsSource: 'Al-Muyassar fi Gharib Al-Quran',
    translationPrefix: 'Translation',
  },
  search: {
    title: 'Quran Search & Quick Jump',
    subtitle: 'Jump directly by Surah & Ayah or page number',
    closeAria: 'Close search',
    jumpSurahAyahTitle: 'Jump to Surah & Ayah',
    selectSurahAria: 'Choose Surah',
    ayahInputPlaceholder: 'Ayah',
    goPagePrefix: 'Go · p.',
    pageNumberPlaceholder: 'Page number (1–604)',
    openPage: 'Open Page',
    surahSearchPlaceholder: 'Search Surah by name or number...',
    noSurahMatch: 'No matching Surah found.',
    ayahUnit: 'ayahs',
    fullTextTitle: 'Search inside Quran Ayahs',
    fullTextDesc: 'Search words or phrases across all 6,236 Ayahs and jump directly to the verse.',
    ayahTextTab: 'Search Ayahs',
    surahDirTab: 'Surahs',
    ayahTextPlaceholder: 'Search Quran text (e.g. الرحمن، قل هو الله أحد)...',
    ayahTextHint: 'Type at least 2 characters to search across the entire Quran.',
    ayahTextNoResults: 'No matching Ayahs found.',
    ayahTextSearching: 'Searching the Quran...',
    ayahTextError: 'Could not complete search right now.',
    ayahTextCountSuffix: 'matches',
  },
  bookmarks: {
    titleBookmarks: 'Saved Reading Positions',
    titleKhatmah: 'Quran Khatmah Plan',
    titleTasmee: 'Interactive Tasmee',
    subtitleBookmarksCount: 'saved · Star marks your furthest position in the Quran',
    subtitleBookmarksEmpty: 'Long-press any Ayah to save your reading progress',
    subtitleKhatmah: 'Set your target days to calculate your daily wird and stop page',
    subtitleTasmee: 'Pick a Surah and optional Ayah numbers, then tap Start to recite by mic',
    closeAria: 'Close progress panel',
    tabBookmarks: 'Bookmarks',
    tabKhatmah: 'Khatmah',
    tabTasmee: 'Tasmee',
    currentPositionLabel: 'Current Reading Position',
    savePositionBtn: 'Save Position',
    emptyTitle: 'No saved positions yet',
    emptyDesc: 'Long-press any Ayah on the page and choose Save, or save your current spot above.',
    ayahLabel: 'Ayah',
    pageShort: 'p.',
    juzLabel: 'Juz',
    khatmahDaysQuestion: 'In how many days would you like to complete the Quran?',
    khatmahCustomDays: 'Or enter custom days:',
    startFromPage1: 'Start from Page 1',
    startFromCurrent: 'From current page',
    confirmPlanBtn: 'Start Khatmah Plan',
    cancelBtn: 'Cancel',
    editPlanBtn: 'Edit Plan',
    deletePlanBtn: 'Delete Plan',
    completeTodayBtn: 'Complete Today',
    goToPageBtn: 'Go to p.',
    continueReadingBtn: 'Continue Reading',
    todayDoneTitle: "Today's wird completed!",
    planDeletedToast: 'Khatmah plan removed',
    savedToastPrefix: 'Position saved:',
    tasmeeSurahLabel: 'Choose Surah',
    tasmeeFromAyahPlaceholder: 'From Ayah (optional)',
    tasmeeToAyahPlaceholder: 'To Ayah (optional)',
    tasmeeOptionalNote: 'Leave Ayah numbers empty to test the full Surah, or set Start / End.',
    tasmeeStartBtn: 'Start',
    tasmeeStopBtn: 'Stop current Tasmee',
    tasmeeRevealNextBtn: 'Reveal next',
    tasmeeEndBtn: 'Finish',
    tasmeeAllSurahLabel: 'Full Surah',
    swipeOpenBtn: 'Open',
    swipeDeleteBtn: 'Delete',
  },
  autoscroll: {
    pauseAria: 'Pause auto-scroll',
    resumeAria: 'Resume auto-scroll',
    closeAria: 'Close auto-scroll',
  },
  settings: {
    title: 'Mushaf Settings',
    closeAria: 'Close settings',
    sectionThemes: '1. Mushaf Themes',
    themeDarkLabel: 'Classic Dark',
    themeDarkSub: 'Charcoal & warm ivory ink',
    themeLightLabel: 'Classic Daylight',
    themeLightSub: 'Madinah Mushaf paper',
    themeMintLabel: 'Soft Mint',
    themeMintSub: 'Restful pastel green paper',
    themeSkyLabel: 'Soft Sky',
    themeSkySub: 'Calm pastel sky paper',
    focusedNight: 'Focused Night Dimming',
    enabled: 'Active',
    disabled: 'Off',
    dimLevel: 'Dimming level',
    sectionMushaf: '2. Mushaf Edition',
    cleanMushafTitle: 'Clean Vector Mushaf (SVG)',
    cleanMushafDesc: 'Pure Madinah script rendered cleanly without decorative borders.',
    tajweedMushafTitle: 'Madinah Tajweed Mushaf (SVG)',
    tajweedMushafDesc: 'Authentic Madinah script with color-coded Tajweed rules on each letter.',
    tajweedLegendTitle: 'Tajweed Rules Color Legend',
    sectionDevice: '3. Device Performance Mode',
    deviceStrong: 'Strong Device',
    deviceStrongDesc: 'Full liquid glass refraction & Genie motion',
    deviceWeak: 'Weak / Light Device',
    deviceWeakDesc: 'Fast lightweight rendering without heavy effects',
    sectionDisplay: '4. Display & Reading Mode',
    marginalIndicators: 'Marginal indicators (Surah, Juz, Page)',
    notificationsLabel: 'Reading reminder notifications',
    notifDenied: 'Blocked by browser',
    notifUnsupported: 'Unsupported',
    notifActivate: 'Enable',
    fitContain: 'Fit Full Page',
    fitFillWidth: 'Fill Width (Scroll)',
    modeSingle: 'Single Page',
    modeSpread: 'Two Pages',
    modeVertical: 'Vertical Scroll',
    sectionZoom: '5. Display Zoom',
    sectionOffline: '6. Index & Offline Access',
    tabSurahs: 'Surahs',
    tabJuzs: 'Juzs',
    tabPage: 'Page #',
    surahSearchPlaceholder: 'Search Surah name...',
    goBtn: 'Go',
    offlineTitle: 'Download Full Mushaf & Tafsir (604 pages)',
    pagesLabel: 'Pages',
    tafsirLabel: 'Tafsir',
    btnPause: 'Pause',
    btnDone: 'Complete',
    btnResume: 'Resume',
    btnDownloadAll: 'Download All',
    installPwaBtn: 'Install Mushaf App (PWA)',
    sectionAppLanguage: 'App Language',
    sectionTafsirLang: 'Tafsir & Translation Language',
    tafsirArabicBtn: 'Arabic (Al-Tafsir Al-Muyassar)',
    tafsirForeignBtn: 'Translation (Trusted Editions)',
    tafsirForeignHint: 'Choose the translation shown inside the Ayah Tafsir card:',
    restartIntroBtn: 'Restart Intro from Beginning',
    sectionDownloadOnly: 'Offline Mushaf Download',
    advancedBtn: 'Advanced',
    advancedTitle: 'Advanced',
    backAria: 'Back to settings',
    advGroupQuran: 'Quran & Tafsir',
    advGroupApp: 'App Appearance',
    advGroupSystem: 'App & System',
    advZoomRow: 'Display Zoom',
    advAppLangRow: 'Language',
    advTafsirLangRow: 'Tafsir & Translation Language',
    clearOfflineAria: 'Clear offline Mushaf data',
    downloadingPageHint: 'Downloading & saving page',
    customizeColorsBtn: 'Personalize Paper, Ink & Highlights',
    customizeColorsSub: 'Customize parchment, calligraphy ink & Ayah highlight colors',
    expandSheetAria: 'Expand panel',
    collapseSheetAria: 'Compact panel',
  },
  colorModal: {
    title: 'Personalize Mushaf Colors',
    subtitle: 'Craft your ideal parchment paper, calligraphy ink, and Ayah highlight palette',
    closeAria: 'Close color customizer',
    previewLabel: 'Live Mushaf Preview',
    previewSampleVerse: '﴿ٱللَّهُ لَا إِلَـٰهَ إِلَّا هُوَ ٱلْحَيُّ ٱلْقَيُّومُ﴾',
    previewSurahMeta: 'Al-Baqarah · Ayah 255',
    paperSection: '1. Mushaf Paper Parchment',
    inkSection: '2. Calligraphy Ink Theme',
    highlightSection: '3. Ayah & Word Highlight Color',
    customColorLabel: 'Custom',
    contrastGood: 'Readable contrast',
    contrastLow: 'Low contrast (< 4.5:1)',
    autoFixContrastBtn: 'Auto-fix contrast',
    resetDefaultBtn: 'Reset to Theme Default',
    doneBtn: 'Apply & Done',
    enabledBadge: 'Custom',
  },
  onboarding: {
    stepTag: 'Step 1',
    pickCountryShort: 'Choose your country',
    globeTitle: 'Choose your country on the globe',
    globeSubtitle: 'Drag Earth to rotate, then tap your country to set the app language.',
    languageMenuTitle: 'Choose App Language',
    languageMenuSubtitle: 'Select your preferred language for the interface and translation.',
    lightRegionTitle: 'Choose your country',
    lightRegionSubtitle: 'Select your country to configure the app language.',
    coverageNote: 'Available languages: English (baseline), Arabic (Middle East), Europe & selected Asian languages.',
    dragHint: 'Drag to spin Earth · Tap a marker',
    webglFallbackNote: 'Interactive 3D view unavailable on this browser; choose from the list below.',
    selectedCountryLabel: 'Country',
    selectedLanguageLabel: 'App Language',
    backBtn: 'Back',
    confirmBtn: 'Confirm',
    confirmLanguageBtn: 'Confirm & Continue in English',
    nextBtn: 'Next',
    step2Prompt: 'Drag the words to reveal',
    step2ReadyTitle: 'Boslah',
    step2Words: ['Smoothness', 'Trust', 'Performance', 'Comfort'],
    regions: {
      'middle-east': 'Middle East',
      europe: 'Europe',
      asia: 'Selected Asia',
      english: 'English Baseline',
    },
  },
  banner: {
    dismissAria: 'Dismiss motivation banner',
  },
};

const AR_STRINGS: AppStrings = {
  dir: 'rtl',
  nativeName: 'العربية',
  englishName: 'Arabic',
  dock: {
    bookmarks: 'التقدم',
    reciteTrack: 'متابعة التلاوة',
    tasmee: 'تسميع',
    autoscroll: 'التمرير',
    search: 'البحث',
    settings: 'الإعدادات',
    ariaLabel: 'لوحة التحكم السفلية',
  },
  margins: {
    surahPrefix: 'سورة',
    hizbPrefix: 'الحزب',
    juzPrefix: 'الجزء',
    loadingPage: 'جاري عرض الصفحة',
    retry: 'إعادة المحاولة',
    offlineNotice: 'وضع عدم الاتصال — استخدام الصفحات المحفوظة',
  },
  ayahActions: {
    saveBookmark: 'حفظ موضع التقدم',
    tafsirLabel: 'التفسير الميسر',
    copyAyah: 'نسخ الآية',
    copiedToast: 'تم نسخ الآية الكريمة',
    reciteFromHere: 'بدء التتبع من هنا',
    reciteStartedToast: 'بدأت متابعة التلاوة من الآية',
    shareAyah: 'مشاركة الآية',
    copyErrorToast: 'تعذر نسخ نص الآية حالياً',
  },
  quickSettings: {
    title: 'ضبط سريع',
    allSettingsBtn: 'كافة الإعدادات',
    displayModeLabel: 'وضع العرض',
    themeLabel: 'الخلفية',
    zoomLabel: 'التكبير',
    nightDimLabel: 'التعتيم الليلي',
    openPopoverAria: 'قائمة الضبط السريع',
    adaptiveZoomLabel: 'التكبير المتكيف',
    adaptiveZoomDesc: 'تكبير الكلمات الأصلية وإعادة توزيع الأسطر دون تقليب الصفحات',
    adaptiveZoomActiveBadge: 'إعادة توزيع تلقائية',
  },
  readingProgress: {
    title: 'تقدم القراءة والانتقال',
    juzLabel: 'الجزء',
    hizbLabel: 'الحزب',
    pageProgress: 'تقدم الختمة بالمصحف',
    quickJumpPlaceholder: 'صفحة ١–٦٠٤',
    jumpBtn: 'انتقال',
    saveSpotBtn: 'حفظ الموضع',
    khatmahTodayLabel: 'ورد التختيم اليومي',
    khatmahDoneLabel: 'تم إتمام ورد اليوم',
    completeTodayBtn: 'إتمام الورد',
    setupKhatmahBtn: 'خطة التختيم',
  },
  reciteCapsule: {
    listening: 'متابعة التلاوة نشطة',
    connecting: 'جاري تهيئة الميكروفون...',
    loading: 'تحميل النموذج الصوتي',
    error: 'تعذر تشغيل الميكروفون',
    restartBtn: 'إعادة',
    stopBtn: 'إيقاف',
    expandAria: 'توسيع شريط التلاوة',
    collapseAria: 'تصغير شريط التلاوة',
  },
  tafsir: {
    surahPrefix: 'سورة',
    ayahPrefix: 'الآية',
    closeAria: 'إغلاق التفسير',
    loadingArabic: 'جاري تحميل التفسير الميسر...',
    loadingForeign: 'جاري تحميل الترجمة المعتمدة...',
    notFoundArabic: 'لم يتم العثور على نص التفسير لهذه الآية.',
    notFoundForeign: 'لم يتم العثور على نص الترجمة المعتمدة لهذه الآية.',
    errorArabic: 'تعذر تحميل التفسير الميسر.',
    errorForeign: 'تعذر تحميل الترجمة المعتمدة للآية.',
    tafsirTitle: 'التفسير الميسر',
    wordMeaningsTab: 'معاني الكلمات',
    wordMeaningsSource: 'الميسر في غريب القرآن الكريم',
    translationPrefix: 'الترجمة المعتمدة',
  },
  search: {
    title: 'البحث القرآني والانتقال السريع',
    subtitle: 'انتقل مباشرة بالسورة والآية أو برقم الصفحة',
    closeAria: 'إغلاق البحث',
    jumpSurahAyahTitle: 'الانتقال إلى سورة وآية محددة',
    selectSurahAria: 'اختر السورة',
    ayahInputPlaceholder: 'الآية',
    goPagePrefix: 'انتقال · ص',
    pageNumberPlaceholder: 'رقم الصفحة (١–٦٠٤)',
    openPage: 'فتح الصفحة',
    surahSearchPlaceholder: 'ابحث باسم السورة أو رقمها (مثال: الكهف، ١٨)...',
    noSurahMatch: 'لا توجد سورة مطابقة لعبارة البحث.',
    ayahUnit: 'آية',
    fullTextTitle: 'البحث النصي داخل آيات القرآن',
    fullTextDesc: 'ابحث بأي كلمة أو جزء من آية عبر القرآن الكريم كله وانتقل إليها فوراً.',
    ayahTextTab: 'بحث في الآيات',
    surahDirTab: 'السور',
    ayahTextPlaceholder: 'اكتب كلمة أو جملة من الآية (مثال: الرحمن، قل هو الله أحد)...',
    ayahTextHint: 'أدخل حرفين على الأقل للبحث في آيات القرآن الكريم.',
    ayahTextNoResults: 'لا توجد آيات مطابقة لعبارة البحث.',
    ayahTextSearching: 'جاري البحث في القرآن الكريم...',
    ayahTextError: 'تعذر إتمام البحث حالياً.',
    ayahTextCountSuffix: 'نتيجة',
  },
  bookmarks: {
    titleBookmarks: 'مواضع التقدم المحفوظة',
    titleKhatmah: 'خطة تختيم القرآن الكريم',
    titleTasmee: 'التسميع والحفظ التفاعلي',
    subtitleBookmarksCount: 'مواضع · النجمة المميزة لأبعد موضع في الترتيب القرآني',
    subtitleBookmarksEmpty: 'اضغط مطولاً على أي آية لحفظ موضع التقدم',
    subtitleKhatmah: 'حدد مدة الختم ليحسب لك التطبيق وردك اليومي ورقم صفحة التوقف',
    subtitleTasmee: 'حدد السورة ورقم الآيات (اختياري) واضغط بدء لإخفاء الآيات وإظهارها بالمايك',
    closeAria: 'إغلاق المواضع والتختيم',
    tabBookmarks: 'المواضع',
    tabKhatmah: 'التختيم',
    tabTasmee: 'تسميع',
    currentPositionLabel: 'موضع القراءة الحالي',
    savePositionBtn: 'حفظ الموضع',
    emptyTitle: 'لا توجد مواضع محفوظة بعد',
    emptyDesc: 'اضغط ضغطة مطولة على أي آية في صفحة المصحف واختر «حفظ موضع التقدم» أو احفظ موضع القراءة الحالي أعلاه.',
    ayahLabel: 'الآية',
    pageShort: 'ص',
    juzLabel: 'الجزء',
    khatmahDaysQuestion: 'في كم يوم تريد أن تختم القرآن؟',
    khatmahCustomDays: 'أو أدخل عدد الأيام:',
    startFromPage1: 'البدء من الصفحة ١',
    startFromCurrent: 'من الصفحة الحالية',
    confirmPlanBtn: 'اعتماد خطة التختيم',
    cancelBtn: 'إلغاء',
    editPlanBtn: 'تعديل الخطة',
    deletePlanBtn: 'حذف الخطة',
    completeTodayBtn: 'أتممت ورد اليوم',
    goToPageBtn: 'الذهاب لص',
    continueReadingBtn: 'متابعة القراءة',
    todayDoneTitle: 'تم إتمام ورد اليوم بحمد الله',
    planDeletedToast: 'تم حذف خطة التختيم',
    savedToastPrefix: 'تم حفظ موضع التقدم:',
    tasmeeSurahLabel: 'اختر السورة',
    tasmeeFromAyahPlaceholder: 'من الآية (اختياري)',
    tasmeeToAyahPlaceholder: 'إلى الآية (اختياري)',
    tasmeeOptionalNote: 'يمكنك ترك الآيات فارغة لتسميع السورة كاملة أو تحديد البداية فقط أو البداية والنهاية.',
    tasmeeStartBtn: 'بدء',
    tasmeeStopBtn: 'إيقاف التسميع الحالي',
    tasmeeRevealNextBtn: 'كشف التالي',
    tasmeeEndBtn: 'إنهاء',
    tasmeeAllSurahLabel: 'كامل السورة',
    swipeOpenBtn: 'انتقال',
    swipeDeleteBtn: 'حذف',
  },
  autoscroll: {
    pauseAria: 'إيقاف التمرير التلقائي',
    resumeAria: 'استكمال التمرير التلقائي',
    closeAria: 'إغلاق التمرير التلقائي',
  },
  settings: {
    title: 'إعدادات المصحف',
    closeAria: 'إغلاق الإعدادات',
    sectionThemes: '١. خلفيات المصحف الشريف',
    themeDarkLabel: 'الداكن الكلاسيكي',
    themeDarkSub: 'فحم عتيق وعاجي مرجعي',
    themeLightLabel: 'النهاري الكلاسيكي',
    themeLightSub: 'مصحف المدينة المنورة الأصلي',
    themeMintLabel: 'أخضر نعناعي هادئ',
    themeMintSub: 'خلفية خضراء لطيفة للعين',
    themeSkyLabel: 'أزرق سماوي هادئ',
    themeSkySub: 'خلفية سماوية صافية للقراءة',
    focusedNight: 'التعتيم الليلي المركّز',
    enabled: 'مُفعّل',
    disabled: 'متوقف',
    dimLevel: 'درجة التعتيم',
    sectionMushaf: '٢. المصحف المعتمد',
    cleanMushafTitle: 'المصحف الخالي (نظيف · SVG)',
    cleanMushafDesc: 'رسم المصحف الأصلي بصيغة SVG صافية دون إطارات هندسية أو زخارف مضافة.',
    tajweedMushafTitle: 'مصحف المدينة بالتجويد (خالي · SVG)',
    tajweedMushafDesc: 'نفس رسم مصحف المدينة الأصلي خالياً من الإطارات مع تلوين أحكام التجويد للحروف والحركات.',
    tajweedLegendTitle: 'دليل ألوان أحكام التجويد',
    sectionDevice: '٣. أداء الجهاز والرسوميات',
    deviceStrong: 'جهاز قوي',
    deviceStrongDesc: 'زجاج سائل وانكسار حي للخلفية',
    deviceWeak: 'جهاز ضعيف',
    deviceWeakDesc: 'وضع خفيف سريع دون مؤثرات ثقيلة',
    sectionDisplay: '٤. إعدادات عرض المصحف',
    marginalIndicators: 'إظهار المؤشرات الهامشية (السورة، الجزء، الصفحة)',
    notificationsLabel: 'إشعارات التحفيز على القراءة',
    notifDenied: 'مرفوضة من المتصفح',
    notifUnsupported: 'غير مدعومة',
    notifActivate: 'تفعيل',
    fitContain: 'احتواء كامل الصفحة',
    fitFillWidth: 'ملء العرض (مع تمرير عمودي)',
    modeSingle: 'صفحة واحدة',
    modeSpread: 'صفحتان',
    modeVertical: 'تصفح عمودي',
    sectionZoom: '٥. حجم العرض والتكبير',
    sectionOffline: '٦. الفهرس والعمل دون إنترنت',
    tabSurahs: 'السور',
    tabJuzs: 'الأجزاء',
    tabPage: 'رقم الصفحة',
    surahSearchPlaceholder: 'ابحث باسم السورة...',
    goBtn: 'انتقال',
    offlineTitle: 'تنزيل المصحف والتفسير الميسر (٦٠٤ صفحة)',
    pagesLabel: 'الصفحات',
    tafsirLabel: 'التفسير',
    btnPause: 'إيقاف',
    btnDone: 'مكتمل',
    btnResume: 'استكمال',
    btnDownloadAll: 'تنزيل الكل',
    installPwaBtn: 'تثبيت المصحف كتطبيق على الجهاز (PWA)',
    sectionAppLanguage: 'لغة واجهة التطبيق',
    sectionTafsirLang: 'لغة التفسير والترجمة',
    tafsirArabicBtn: 'عربي (تلقائي · التفسير الميسر)',
    tafsirForeignBtn: 'أجنبي (ترجمة معتمدة)',
    tafsirForeignHint: 'اختر لغة الترجمة المعتمدة التي ستظهر داخل بطاقة التفسير عند الضغط على الآية:',
    restartIntroBtn: 'إعادة تشغيل المقدمة من البداية',
    sectionDownloadOnly: 'تنزيل المصحف والعمل دون إنترنت',
    advancedBtn: 'المتقدم',
    advancedTitle: 'المتقدم',
    backAria: 'الرجوع إلى الإعدادات',
    advGroupQuran: 'مظهر القرآن والتفسير',
    advGroupApp: 'مظهر التطبيق',
    advGroupSystem: 'التطبيق والنظام',
    advZoomRow: 'حجم العرض والتكبير',
    advAppLangRow: 'اللغة',
    advTafsirLangRow: 'لغة التفسير والترجمة',
    clearOfflineAria: 'حذف البيانات المحفوظة',
    downloadingPageHint: 'جاري تنزيل وحفظ الصفحة',
    customizeColorsBtn: 'تخصيص ألوان الورق والحبر والتظليل',
    customizeColorsSub: 'اختر لون ورق المصحف، حبر الخط، ولون تحديد الآيات والكلمات',
    expandSheetAria: 'توسيع القائمة',
    collapseSheetAria: 'تصغير القائمة',
  },
  colorModal: {
    title: 'تخصيص ألوان المصحف',
    subtitle: 'اضبط لون ورق المصحف ولون الحبر ولون التظليل بذوقك',
    closeAria: 'إغلاق نافذة الألوان',
    previewLabel: 'معاينة حية للمصحف',
    previewSampleVerse: '﴿ٱللَّهُ لَا إِلَـٰهَ إِلَّا هُوَ ٱلْحَيُّ ٱلْقَيُّومُ﴾',
    previewSurahMeta: 'سورة البقرة · الآية ٢٥٥',
    paperSection: '١. لون ورق المصحف',
    inkSection: '٢. لون حبر الخط',
    highlightSection: '٣. لون تحديد الآية والكلمة',
    customColorLabel: 'مخصص',
    contrastGood: 'تباين مريح للقراءة',
    contrastLow: 'تباين ضعيف (< ٤.٥:١)',
    autoFixContrastBtn: 'تصحيح التباين تلقائياً',
    resetDefaultBtn: 'استعادة ألوان الثيم',
    doneBtn: 'تطبيق وإغلاق',
    enabledBadge: 'مخصص',
  },
  onboarding: {
    stepTag: 'الخطوة ١',
    pickCountryShort: 'اختر بلدك',
    globeTitle: 'حدد دولتك لاختيار لغة التطبيق',
    globeSubtitle: 'اسحب الكوكب للدوران ثم اضغط على الدولة لتعيين اللغة المناسبة.',
    languageMenuTitle: 'اختر لغة التطبيق',
    languageMenuSubtitle: 'حدد اللغة المناسبة لواجهة التطبيق والترجمة.',
    lightRegionTitle: 'اختر دولتك',
    lightRegionSubtitle: 'حدد بلدك لتعيين لغة التطبيق بسرعة وسلاسة.',
    coverageNote: 'اللغات المتوفرة حالياً: العربية (الشرق الأوسط)، الإنجليزية الأساسية، لغات أوروبا، وبعض دول آسيا.',
    dragHint: 'اسحب الكوكب للدوران · المس أي دولة',
    webglFallbackNote: 'تعذر عرض المجسم ثلاثي الأبعاد على هذا المتصفح؛ اختر دولتك من القائمة أدناه.',
    selectedCountryLabel: 'الدولة',
    selectedLanguageLabel: 'لغة التطبيق',
    backBtn: 'رجوع',
    confirmBtn: 'تأكيد',
    confirmLanguageBtn: 'إتمام والبدء بالعربية',
    nextBtn: 'التالي',
    step2Prompt: 'اسحب الكلمات إلى الوسط',
    step2ReadyTitle: 'بوصلة',
    step2Words: ['سلاسة', 'ثقة', 'أداء', 'راحة'],
    regions: {
      'middle-east': 'الشرق الأوسط',
      europe: 'أوروبا',
      asia: 'دول آسيا المتاحة',
      english: 'الإنجليزية الأساسية',
    },
  },
  banner: {
    dismissAria: 'إخفاء رسالة التحفيز',
  },
};

function mergeLocale(
  nativeName: string,
  englishName: string,
  dir: 'rtl' | 'ltr',
  overrides: {
    dock?: Partial<AppStrings['dock']>;
    settings?: Partial<AppStrings['settings']>;
    search?: Partial<AppStrings['search']>;
    bookmarks?: Partial<AppStrings['bookmarks']>;
    onboarding?: Partial<AppStrings['onboarding']>;
  }
): AppStrings {
  return {
    ...EN_STRINGS,
    dir,
    nativeName,
    englishName,
    dock: {...EN_STRINGS.dock, ...overrides.dock},
    ayahActions: EN_STRINGS.ayahActions,
    quickSettings: EN_STRINGS.quickSettings,
    readingProgress: EN_STRINGS.readingProgress,
    reciteCapsule: EN_STRINGS.reciteCapsule,
    settings: {...EN_STRINGS.settings, ...overrides.settings},
    search: {...EN_STRINGS.search, ...overrides.search},
    bookmarks: {...EN_STRINGS.bookmarks, ...overrides.bookmarks},
    colorModal: EN_STRINGS.colorModal,
    onboarding: {
      ...EN_STRINGS.onboarding,
      ...overrides.onboarding,
      regions: {
        ...EN_STRINGS.onboarding.regions,
        ...(overrides.onboarding?.regions ?? {}),
      },
    },
  };
}

export const APP_LOCALES: Record<AppLanguage, AppStrings> = {
  ar: AR_STRINGS,
  en: EN_STRINGS,
  fr: mergeLocale('Français', 'French', 'ltr', {
    dock: {bookmarks: 'Progrès', reciteTrack: 'Suivi vocal', autoscroll: 'Défiler', search: 'Chercher', settings: 'Réglages'},
    settings: {
      title: 'Paramètres du Mushaf',
      sectionAppLanguage: 'Langue de l’application',
      deviceStrong: 'Appareil puissant',
      deviceWeak: 'Appareil léger',
      modeSingle: 'Une page',
      modeSpread: 'Deux pages',
      modeVertical: 'Vertical',
      restartIntroBtn: 'Relancer l’introduction',
    },
    search: {title: 'Recherche & Accès rapide', openPage: 'Ouvrir'},
    bookmarks: {tabBookmarks: 'Signets', tabKhatmah: 'Khatmah', savePositionBtn: 'Enregistrer'},
    onboarding: {
      stepTag: 'Étape 1',
      pickCountryShort: 'Votre pays',
      globeTitle: 'Choisissez votre pays',
      globeSubtitle: 'Faites tourner la Terre puis touchez un pays pour choisir la langue.',
      languageMenuTitle: 'Choisir la langue de l’application',
      languageMenuSubtitle: 'Sélectionnez votre langue préférée pour l’interface et la traduction.',
      confirmBtn: 'Confirmer',
      confirmLanguageBtn: 'Confirmer et continuer en Français',
      backBtn: 'Retour',
      nextBtn: 'Suivant',
      step2Prompt: 'Glissez les mots au centre',
      step2ReadyTitle: 'Boslah',
      step2Words: ['Fluidité', 'Confiance', 'Performance', 'Confort'],
      selectedCountryLabel: 'Pays',
      selectedLanguageLabel: 'Langue',
    },
  }),
  de: mergeLocale('Deutsch', 'German', 'ltr', {
    dock: {bookmarks: 'Fortschritt', reciteTrack: 'Mitlesen', autoscroll: 'Scrollen', search: 'Suche', settings: 'Optionen'},
    settings: {
      title: 'Mushaf-Einstellungen',
      sectionAppLanguage: 'App-Sprache',
      deviceStrong: 'Starkes Gerät',
      deviceWeak: 'Einfaches Gerät',
      modeSingle: 'Einzelne Seite',
      modeSpread: 'Zwei Seiten',
      modeVertical: 'Vertikal',
      restartIntroBtn: 'Einführung neu starten',
    },
    search: {title: 'Suche & Schnellzugriff', openPage: 'Öffnen'},
    bookmarks: {tabBookmarks: 'Lesezeichen', tabKhatmah: 'Khatmah', savePositionBtn: 'Speichern'},
    onboarding: {
      stepTag: 'Schritt 1',
      pickCountryShort: 'Land wählen',
      globeTitle: 'Land auf dem Globus wählen',
      globeSubtitle: 'Drehen Sie die Erde und tippen Sie auf Ihr Land für die App-Sprache.',
      languageMenuTitle: 'App-Sprache wählen',
      languageMenuSubtitle: 'Wählen Sie Ihre bevorzugte Sprache für Oberfläche und Übersetzung.',
      confirmBtn: 'Bestätigen',
      confirmLanguageBtn: 'Bestätigen & weiter auf Deutsch',
      backBtn: 'Zurück',
      nextBtn: 'Weiter',
      step2Prompt: 'Wörter in die Mitte ziehen',
      step2ReadyTitle: 'Boslah',
      step2Words: ['Flüssig', 'Vertrauen', 'Leistung', 'Komfort'],
      selectedCountryLabel: 'Land',
      selectedLanguageLabel: 'Sprache',
    },
  }),
  es: mergeLocale('Español', 'Spanish', 'ltr', {
    dock: {bookmarks: 'Progreso', reciteTrack: 'Seguir voz', autoscroll: 'Desplazar', search: 'Buscar', settings: 'Ajustes'},
    settings: {
      title: 'Ajustes del Mushaf',
      sectionAppLanguage: 'Idioma de la aplicación',
      deviceStrong: 'Dispositivo potente',
      deviceWeak: 'Dispositivo ligero',
      restartIntroBtn: 'Reiniciar introducción',
    },
    search: {title: 'Búsqueda rápida', openPage: 'Abrir'},
    bookmarks: {tabBookmarks: 'Marcadores', tabKhatmah: 'Khatmah', savePositionBtn: 'Guardar'},
    onboarding: {
      stepTag: 'Paso 1',
      pickCountryShort: 'Elige tu país',
      globeTitle: 'Elige tu país en el globo',
      globeSubtitle: 'Gira la Tierra y toca un país para seleccionar el idioma.',
      languageMenuTitle: 'Elegir idioma de la aplicación',
      languageMenuSubtitle: 'Selecciona tu idioma preferido para la interfaz y traducción.',
      confirmBtn: 'Confirmar',
      confirmLanguageBtn: 'Confirmar y continuar en Español',
      backBtn: 'Atrás',
      nextBtn: 'Siguiente',
      step2Prompt: 'Arrastra las palabras al centro',
      step2ReadyTitle: 'Boslah',
      step2Words: ['Fluidez', 'Confianza', 'Rendimiento', 'Comodidad'],
      selectedCountryLabel: 'País',
      selectedLanguageLabel: 'Idioma',
    },
  }),
  it: mergeLocale('Italiano', 'Italian', 'ltr', {
    dock: {bookmarks: 'Progresso', reciteTrack: 'Segui voce', autoscroll: 'Scorri', search: 'Cerca', settings: 'Imposta'},
    settings: {
      title: 'Impostazioni Mushaf',
      sectionAppLanguage: 'Lingua dell’app',
      deviceStrong: 'Dispositivo potente',
      deviceWeak: 'Dispositivo leggero',
      restartIntroBtn: 'Riavvia introduzione',
    },
    search: {title: 'Ricerca rapida', openPage: 'Apri'},
    bookmarks: {tabBookmarks: 'Segnalibri', tabKhatmah: 'Khatmah', savePositionBtn: 'Salva'},
    onboarding: {
      stepTag: 'Passo 1',
      pickCountryShort: 'Il tuo paese',
      globeTitle: 'Scegli il tuo paese',
      globeSubtitle: 'Ruota il globo e tocca un paese per scegliere la lingua.',
      languageMenuTitle: 'Scegli la lingua dell’app',
      languageMenuSubtitle: 'Seleziona la tua lingua preferita per l’interfaccia e la traduzione.',
      confirmBtn: 'Conferma',
      confirmLanguageBtn: 'Conferma e continua in Italiano',
      backBtn: 'Indietro',
      nextBtn: 'Avanti',
      step2Prompt: 'Trascina le parole al centro',
      step2ReadyTitle: 'Boslah',
      step2Words: ['Fluidità', 'Fiducia', 'Prestazioni', 'Comfort'],
      selectedCountryLabel: 'Paese',
      selectedLanguageLabel: 'Lingua',
    },
  }),
  pt: mergeLocale('Português', 'Portuguese', 'ltr', {
    dock: {bookmarks: 'Progresso', reciteTrack: 'Seguir voz', autoscroll: 'Rolar', search: 'Buscar', settings: 'Ajustes'},
    settings: {
      title: 'Configurações do Mushaf',
      sectionAppLanguage: 'Idioma do app',
      deviceStrong: 'Dispositivo forte',
      deviceWeak: 'Dispositivo leve',
      restartIntroBtn: 'Reiniciar introdução',
    },
    search: {title: 'Busca rápida', openPage: 'Abrir'},
    bookmarks: {tabBookmarks: 'Marcadores', tabKhatmah: 'Khatmah', savePositionBtn: 'Salvar'},
    onboarding: {
      stepTag: 'Passo 1',
      pickCountryShort: 'Seu país',
      globeTitle: 'Escolha seu país',
      globeSubtitle: 'Gire o globo e toque no país para escolher o idioma.',
      languageMenuTitle: 'Escolher idioma do aplicativo',
      languageMenuSubtitle: 'Selecione o idioma preferido para a interface e tradução.',
      confirmBtn: 'Confirmar',
      confirmLanguageBtn: 'Confirmar e continuar em Português',
      backBtn: 'Voltar',
      nextBtn: 'Próximo',
      step2Prompt: 'Arraste as palavras ao centro',
      step2ReadyTitle: 'Boslah',
      step2Words: ['Fluidez', 'Confiança', 'Desempenho', 'Conforto'],
      selectedCountryLabel: 'País',
      selectedLanguageLabel: 'Idioma',
    },
  }),
  nl: mergeLocale('Nederlands', 'Dutch', 'ltr', {
    dock: {bookmarks: 'Voortgang', reciteTrack: 'Volg recitatie', autoscroll: 'Scrollen', search: 'Zoeken', settings: 'Opties'},
    settings: {
      title: 'Mushaf-instellingen',
      sectionAppLanguage: 'App-taal',
      deviceStrong: 'Krachtig apparaat',
      deviceWeak: 'Licht apparaat',
      restartIntroBtn: 'Introductie opnieuw starten',
    },
    search: {title: 'Snel zoeken', openPage: 'Openen'},
    bookmarks: {tabBookmarks: 'Bladwijzers', tabKhatmah: 'Khatmah', savePositionBtn: 'Opslaan'},
    onboarding: {
      stepTag: 'Stap 1',
      pickCountryShort: 'Kies je land',
      globeTitle: 'Kies je land op de globe',
      globeSubtitle: 'Draai de aarde en tik op je land om de taal te kiezen.',
      languageMenuTitle: 'Kies app-taal',
      languageMenuSubtitle: 'Selecteer uw voorkeurstaal voor de interface en vertaling.',
      confirmBtn: 'Bevestigen',
      confirmLanguageBtn: 'Bevestigen & doorgaan in Nederlands',
      backBtn: 'Terug',
      nextBtn: 'Volgende',
      step2Prompt: 'Sleep de woorden naar het midden',
      step2ReadyTitle: 'Boslah',
      step2Words: ['Soepele flow', 'Vertrouwen', 'Prestaties', 'Comfort'],
      selectedCountryLabel: 'Land',
      selectedLanguageLabel: 'Taal',
    },
  }),
  ru: mergeLocale('Русский', 'Russian', 'ltr', {
    dock: {bookmarks: 'Прогресс', reciteTrack: 'Слежение', autoscroll: 'Прокрутка', search: 'Поиск', settings: 'Настройки'},
    settings: {
      title: 'Настройки Мусхафа',
      sectionAppLanguage: 'Язык приложения',
      deviceStrong: 'Мощное устройство',
      deviceWeak: 'Слабое устройство',
      restartIntroBtn: 'Перезапустить вступление',
    },
    search: {title: 'Поиск и переход', openPage: 'Открыть'},
    bookmarks: {tabBookmarks: 'Закладки', tabKhatmah: 'Хатм', savePositionBtn: 'Сохранить'},
    onboarding: {
      stepTag: 'Шаг 1',
      pickCountryShort: 'Выберите страну',
      globeTitle: 'Выберите страну на глобусе',
      globeSubtitle: 'Вращайте Землю и нажмите на страну для выбора языка.',
      languageMenuTitle: 'Выберите язык приложения',
      languageMenuSubtitle: 'Выберите предпочитаемый язык интерфейса и перевода.',
      confirmBtn: 'Подтвердить',
      confirmLanguageBtn: 'Подтвердить и продолжить на русском',
      backBtn: 'Назад',
      nextBtn: 'Далее',
      step2Prompt: 'Перетяните слова в центр',
      step2ReadyTitle: 'Босла',
      step2Words: ['Плавность', 'Доверие', 'Скорость', 'Уют'],
      selectedCountryLabel: 'Страна',
      selectedLanguageLabel: 'Язык',
    },
  }),
  tr: mergeLocale('Türkçe', 'Turkish', 'ltr', {
    dock: {bookmarks: 'İlerleme', reciteTrack: 'Canlı Takip', autoscroll: 'Kaydır', search: 'Ara', settings: 'Ayarlar'},
    settings: {
      title: 'Mushaf Ayarları',
      sectionAppLanguage: 'Uygulama Dili',
      deviceStrong: 'Güçlü Cihaz',
      deviceWeak: 'Hafif Cihaz',
      restartIntroBtn: 'Tanıtımı baştan başlat',
    },
    search: {title: 'Kuran Arama ve Geçiş', openPage: 'Sayfayı Aç'},
    bookmarks: {tabBookmarks: 'Yer İmleri', tabKhatmah: 'Hatim', savePositionBtn: 'Kaydet'},
    onboarding: {
      stepTag: 'Adım 1',
      pickCountryShort: 'Ülkenizi seçin',
      globeTitle: 'Ülkenizi küreden seçin',
      globeSubtitle: 'Dünyayı döndürün ve uygulama dilini seçmek için ülkenize dokunun.',
      languageMenuTitle: 'Uygulama Dilini Seçin',
      languageMenuSubtitle: 'Arayüz ve çeviri için tercih ettiğiniz dili seçin.',
      confirmBtn: 'Onayla',
      confirmLanguageBtn: 'Onayla ve Türkçe Devam Et',
      backBtn: 'Geri',
      nextBtn: 'İleri',
      step2Prompt: 'Kelimeleri merkeze sürükleyin',
      step2ReadyTitle: 'Boslah',
      step2Words: ['Akıcılık', 'Güven', 'Performans', 'Rahatlık'],
      selectedCountryLabel: 'Ülke',
      selectedLanguageLabel: 'Dil',
    },
  }),
  id: mergeLocale('Bahasa Indonesia', 'Indonesian', 'ltr', {
    dock: {bookmarks: 'Progres', reciteTrack: 'Ikuti Bacaan', autoscroll: 'Gulir', search: 'Cari', settings: 'Setelan'},
    settings: {
      title: 'Pengaturan Mushaf',
      sectionAppLanguage: 'Bahasa Aplikasi',
      deviceStrong: 'Perangkat Kuat',
      deviceWeak: 'Perangkat Ringan',
      restartIntroBtn: 'Mulai ulang pengenalan',
    },
    search: {title: 'Cari & Lompat Halaman', openPage: 'Buka'},
    bookmarks: {tabBookmarks: 'Penanda', tabKhatmah: 'Khatam', savePositionBtn: 'Simpan'},
    onboarding: {
      stepTag: 'Langkah 1',
      pickCountryShort: 'Pilih negara',
      globeTitle: 'Pilih negara Anda di bola dunia',
      globeSubtitle: 'Putar bumi lalu ketuk negara untuk memilih bahasa aplikasi.',
      languageMenuTitle: 'Pilih Bahasa Aplikasi',
      languageMenuSubtitle: 'Pilih bahasa pilihan Anda untuk antarmuka dan terjemahan.',
      confirmBtn: 'Konfirmasi',
      confirmLanguageBtn: 'Konfirmasi & Lanjut (Bahasa Indonesia)',
      backBtn: 'Kembali',
      nextBtn: 'Berikutnya',
      step2Prompt: 'Seret kata ke tengah',
      step2ReadyTitle: 'Boslah',
      step2Words: ['Kehalusan', 'Kepercayaan', 'Performa', 'Kenyamanan'],
      selectedCountryLabel: 'Negara',
      selectedLanguageLabel: 'Bahasa',
    },
  }),
  ur: mergeLocale('اردو', 'Urdu', 'rtl', {
    dock: {bookmarks: 'پیش رفت', reciteTrack: 'تلاوت تعاقب', autoscroll: 'اسکرول', search: 'تلاش', settings: 'ترتیبات'},
    settings: {
      title: 'مصحف کی ترتیبات',
      sectionAppLanguage: 'ایپ کی زبان',
      deviceStrong: 'طاقتور ڈیوائس',
      deviceWeak: 'ہلکی ڈیوائس',
      restartIntroBtn: 'تعارف شروع سے دوبارہ چلائیں',
    },
    search: {title: 'تلاش اور فوری رسائی', openPage: 'صفحہ کھولیں'},
    bookmarks: {tabBookmarks: 'نشانات', tabKhatmah: 'ختم قرآن', savePositionBtn: 'محفوظ کریں'},
    onboarding: {
      stepTag: 'مرحلہ ١',
      pickCountryShort: 'اپنا ملک منتخب کریں',
      globeTitle: 'گلوب پر اپنا ملک منتخب کریں',
      globeSubtitle: 'زمین کو گھمائیں اور ایپ کی زبان منتخب کرنے کے لیے ملک پر ٹیپ کریں۔',
      languageMenuTitle: 'ایپ کی زبان منتخب کریں',
      languageMenuSubtitle: 'انٹرفیس اور ترجمے کے لیے اپنی پسندیدہ زبان منتخب کریں۔',
      confirmBtn: 'تصدیق کریں',
      confirmLanguageBtn: 'تصدیق کریں اور اردو میں شروع کریں',
      backBtn: 'واپس',
      nextBtn: 'اگلا',
      step2Prompt: 'الفاظ کو درمیان میں کھینچیں',
      step2ReadyTitle: 'بوصلہ',
      step2Words: ['روانی', 'اعتماد', 'کارکردگی', 'آرام'],
      selectedCountryLabel: 'ملک',
      selectedLanguageLabel: 'زبان',
    },
  }),
  bn: mergeLocale('বাংলা', 'Bengali', 'ltr', {
    dock: {bookmarks: 'অগ্রগতি', reciteTrack: 'সরাসরি অনুসরণ', autoscroll: 'স্ক্রল', search: 'খুঁজুন', settings: 'সেটিংস'},
    settings: {
      title: 'মুসহাফ সেটিংস',
      sectionAppLanguage: 'অ্যাপের ভাষা',
      deviceStrong: 'শক্তিশালী ডিভাইস',
      deviceWeak: 'হালকা ডিভাইস',
      restartIntroBtn: 'শুরু থেকে ভূমিকা আবার চালু করুন',
    },
    search: {title: 'সূরা ও পৃষ্ঠা খুঁজুন', openPage: 'খুলুন'},
    bookmarks: {tabBookmarks: 'সংরক্ষিত', tabKhatmah: 'খতম', savePositionBtn: 'সংরক্ষণ'},
    onboarding: {
      stepTag: 'ধাপ ১',
      pickCountryShort: 'আপনার দেশ বাছুন',
      globeTitle: 'গ্লোব থেকে আপনার দেশ বেছে নিন',
      globeSubtitle: 'পৃথিবী ঘোরান এবং ভাষা ঠিক করতে দেশে ট্যাপ করুন।',
      languageMenuTitle: 'অ্যাপের ভাষা নির্বাচন করুন',
      languageMenuSubtitle: 'ইন্টারফেস এবং অনুবাদের জন্য আপনার পছন্দের ভাষা বেছে নিন।',
      confirmBtn: 'নিশ্চিত করুন',
      confirmLanguageBtn: 'নিশ্চিত করুন ও বাংলায় শুরু করুন',
      backBtn: 'পেছনে',
      nextBtn: 'পরবর্তী',
      step2Prompt: 'শব্দগুলো কেন্দ্রে টেনে আনুন',
      step2ReadyTitle: 'বোসলাহ',
      step2Words: ['সহজতা', 'আস্থা', 'গতি', 'স্বস্তি'],
      selectedCountryLabel: 'দেশ',
      selectedLanguageLabel: 'ভাষা',
    },
  }),
};

export const APP_LANGUAGE_STORAGE_KEY = 'boslah_app_language_v1';
export const ONBOARDING_STEP1_STORAGE_KEY = 'boslah_onboarding_step1_v1';
export const INTRO_VIDEO_PLAYED_STORAGE_KEY = 'boslah_intro_video_played_v1';

export function isSupportedAppLanguage(val: unknown): val is AppLanguage {
  return typeof val === 'string' && val in APP_LOCALES;
}

export function getAppStrings(lang: AppLanguage): AppStrings {
  return APP_LOCALES[lang] ?? APP_LOCALES.en;
}

export function loadAppLanguage(): AppLanguage {
  try {
    const raw = localStorage.getItem(APP_LANGUAGE_STORAGE_KEY);
    if (isSupportedAppLanguage(raw)) return raw;
  } catch {
    // Ignore storage read errors
  }
  return 'ar';
}

export function saveAppLanguage(lang: AppLanguage): void {
  try {
    localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage write errors
  }
}

export function hasCompletedOnboardingStep1(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_STEP1_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingStep1Completed(): void {
  try {
    localStorage.setItem(ONBOARDING_STEP1_STORAGE_KEY, '1');
  } catch {
    // Ignore storage write errors
  }
}

export function clearOnboardingStep1(): void {
  try {
    localStorage.removeItem(ONBOARDING_STEP1_STORAGE_KEY);
  } catch {
    // Ignore storage write errors
  }
}

export function hasPlayedFullIntro(): boolean {
  try {
    return localStorage.getItem(INTRO_VIDEO_PLAYED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markFullIntroPlayed(): void {
  try {
    localStorage.setItem(INTRO_VIDEO_PLAYED_STORAGE_KEY, '1');
  } catch {
    // Ignore storage write errors
  }
}

export function clearFullIntroPlayed(): void {
  try {
    localStorage.removeItem(INTRO_VIDEO_PLAYED_STORAGE_KEY);
  } catch {
    // Ignore storage write errors
  }
}

/**
 * Maps an AppLanguage choice to matching Tafsir/Translation settings automatically.
 */
export function resolveTafsirPatchForLanguage(lang: AppLanguage): {
  tafsirLanguageMode: TafsirLanguageMode;
  foreignTranslationEdition: string;
} {
  if (lang === 'ar') {
    return {
      tafsirLanguageMode: 'arabic',
      foreignTranslationEdition: getTrustedTranslationById('en.sahih').identifier,
    };
  }
  const matched =
    TRUSTED_QURAN_TRANSLATIONS.find((tr) => tr.languageCode === lang) ??
    getTrustedTranslationById('en.sahih');
  return {
    tafsirLanguageMode: 'foreign',
    foreignTranslationEdition: matched.identifier,
  };
}
