export type TajweedRuleCategory =
  | 'ghunnah'
  | 'ikhfa'
  | 'idgham_ghunnah'
  | 'idgham_no_ghunnah'
  | 'iqlab'
  | 'qalqalah'
  | 'madd_long'
  | 'madd_medium'
  | 'madd_normal'
  | 'silent'
  | 'plain';

export interface TajweedSegment {
  text: string;
  rule: TajweedRuleCategory;
  code?: string;
}

export interface TajweedRuleStyle {
  labelAr: string;
  lightColor: string;
  darkColor: string;
}

export const TAJWEED_RULE_STYLES: Record<Exclude<TajweedRuleCategory, 'plain'>, TajweedRuleStyle> = {
  ghunnah: {
    labelAr: 'غنة (حركتان)',
    lightColor: '#15803D',
    darkColor: '#4ADE80',
  },
  ikhfa: {
    labelAr: 'إخفاء',
    lightColor: '#B45309',
    darkColor: '#FBBF24',
  },
  idgham_ghunnah: {
    labelAr: 'إدغام بغنة',
    lightColor: '#1D4ED8',
    darkColor: '#60A5FA',
  },
  idgham_no_ghunnah: {
    labelAr: 'إدغام بلا غنة',
    lightColor: '#6B7280',
    darkColor: '#9CA3AF',
  },
  iqlab: {
    labelAr: 'إقلاب',
    lightColor: '#0E7490',
    darkColor: '#22D3EE',
  },
  qalqalah: {
    labelAr: 'قلقلة',
    lightColor: '#047857',
    darkColor: '#34D399',
  },
  madd_long: {
    labelAr: 'مد لازم / متصل (٤–٦)',
    lightColor: '#991B1B',
    darkColor: '#F87171',
  },
  madd_medium: {
    labelAr: 'مد جائز / عارض',
    lightColor: '#C2410C',
    darkColor: '#FB923C',
  },
  madd_normal: {
    labelAr: 'مد طبيعي',
    lightColor: '#A16207',
    darkColor: '#EAB308',
  },
  silent: {
    labelAr: 'حرف صامت / وصل',
    lightColor: '#78716C',
    darkColor: '#A8A29E',
  },
};

export const TAJWEED_LEGEND_ITEMS: Array<{
  rule: Exclude<TajweedRuleCategory, 'plain'>;
  labelAr: string;
  lightColor: string;
  darkColor: string;
}> = [
  {rule: 'madd_long', ...TAJWEED_RULE_STYLES.madd_long},
  {rule: 'madd_medium', ...TAJWEED_RULE_STYLES.madd_medium},
  {rule: 'ghunnah', ...TAJWEED_RULE_STYLES.ghunnah},
  {rule: 'ikhfa', ...TAJWEED_RULE_STYLES.ikhfa},
  {rule: 'qalqalah', ...TAJWEED_RULE_STYLES.qalqalah},
  {rule: 'idgham_ghunnah', ...TAJWEED_RULE_STYLES.idgham_ghunnah},
  {rule: 'silent', ...TAJWEED_RULE_STYLES.silent},
];

function mapCodeToRule(code: string): TajweedRuleCategory {
  const normalized = code.trim().toLowerCase();
  switch (normalized) {
    case 'g':
      return 'ghunnah';
    case 'f':
    case 'c':
      return 'ikhfa';
    case 'a':
    case 'w':
      return 'idgham_ghunnah';
    case 'u':
    case 'd':
      return 'idgham_no_ghunnah';
    case 'i':
      return 'iqlab';
    case 'q':
      return 'qalqalah';
    case 'm':
    case 'o':
      return 'madd_long';
    case 'p':
      return 'madd_medium';
    case 'n':
      return 'madd_normal';
    case 'h':
    case 'l':
    case 's':
      return 'silent';
    default:
      return 'plain';
  }
}

/**
 * Parses AlQuran Cloud `quran-tajweed` bracket annotations such as:
 * `بِسْمِ [h:1[ٱ]للَّهِ [h:2[ٱ][l[ل]رَّحْمَ[n[ـٰ]نِ [h:3[ٱ][l[ل]رَّح[p[ِي]مِ`
 * Never leaves stray `[` or `]` tag syntax visible in rendered output.
 */
export function parseTajweedTaggedText(taggedText: string): TajweedSegment[] {
  if (!taggedText) return [];

  const segments: TajweedSegment[] = [];
  const stack: Array<{rule: TajweedRuleCategory; code?: string}> = [{rule: 'plain'}];
  let buffer = '';
  let i = 0;

  const flush = () => {
    if (!buffer) return;
    const top = stack[stack.length - 1] ?? {rule: 'plain'};
    const prev = segments[segments.length - 1];
    if (prev && prev.rule === top.rule && prev.code === top.code) {
      prev.text += buffer;
    } else {
      segments.push({text: buffer, rule: top.rule, code: top.code});
    }
    buffer = '';
  };

  while (i < taggedText.length) {
    const ch = taggedText[i];

    if (ch === '[') {
      // Match `[code[:num][` opening marker
      const rest = taggedText.slice(i);
      const openMatch = rest.match(/^\[([a-zA-Z]+)(?::\d+)?\[/);
      if (openMatch) {
        flush();
        const code = openMatch[1];
        stack.push({rule: mapCodeToRule(code), code});
        i += openMatch[0].length;
        continue;
      }
    }

    if (ch === ']' && stack.length > 1) {
      flush();
      stack.pop();
      i += 1;
      continue;
    }

    buffer += ch;
    i += 1;
  }

  flush();
  return segments;
}

export function stripTajweedTags(taggedText: string): string {
  return parseTajweedTaggedText(taggedText)
    .map((s) => s.text)
    .join('');
}
