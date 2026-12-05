import type {AppLanguage} from '../lib/i18n';

export type EarthRegion = 'middle-east' | 'europe' | 'asia' | 'english';

export interface EarthCountryOption {
  code: string;
  nameNative: string;
  nameAr: string;
  nameEn: string;
  language: AppLanguage;
  region: EarthRegion;
  lat: number;
  lon: number;
}

/**
 * Curated countries matching supported languages:
 * - English as baseline essential language
 * - Middle East (Arabic)
 * - Europe
 * - Selected Asian countries
 */
export const EARTH_COUNTRIES: EarthCountryOption[] = [
  // Middle East
  {
    code: 'SA',
    nameNative: 'السعودية',
    nameAr: 'المملكة العربية السعودية',
    nameEn: 'Saudi Arabia',
    language: 'ar',
    region: 'middle-east',
    lat: 23.8859,
    lon: 45.0792,
  },
  {
    code: 'EG',
    nameNative: 'مصر',
    nameAr: 'مصر',
    nameEn: 'Egypt',
    language: 'ar',
    region: 'middle-east',
    lat: 26.8206,
    lon: 30.8025,
  },
  {
    code: 'AE',
    nameNative: 'الإمارات',
    nameAr: 'الإمارات',
    nameEn: 'UAE',
    language: 'ar',
    region: 'middle-east',
    lat: 23.9,
    lon: 54.3,
  },
  {
    code: 'JO',
    nameNative: 'الأردن',
    nameAr: 'الأردن',
    nameEn: 'Jordan',
    language: 'ar',
    region: 'middle-east',
    lat: 31.2,
    lon: 36.6,
  },
  {
    code: 'MA',
    nameNative: 'المغرب',
    nameAr: 'المغرب',
    nameEn: 'Morocco',
    language: 'ar',
    region: 'middle-east',
    lat: 31.7917,
    lon: -7.0926,
  },

  // Europe
  {
    code: 'GB',
    nameNative: 'United Kingdom',
    nameAr: 'المملكة المتحدة',
    nameEn: 'United Kingdom',
    language: 'en',
    region: 'europe',
    lat: 54.0,
    lon: -2.4,
  },
  {
    code: 'FR',
    nameNative: 'France',
    nameAr: 'فرنسا',
    nameEn: 'France',
    language: 'fr',
    region: 'europe',
    lat: 46.6,
    lon: 2.3,
  },
  {
    code: 'DE',
    nameNative: 'Deutschland',
    nameAr: 'ألمانيا',
    nameEn: 'Germany',
    language: 'de',
    region: 'europe',
    lat: 51.1,
    lon: 10.4,
  },
  {
    code: 'ES',
    nameNative: 'España',
    nameAr: 'إسبانيا',
    nameEn: 'Spain',
    language: 'es',
    region: 'europe',
    lat: 40.4,
    lon: -3.7,
  },
  {
    code: 'IT',
    nameNative: 'Italia',
    nameAr: 'إيطاليا',
    nameEn: 'Italy',
    language: 'it',
    region: 'europe',
    lat: 42.6,
    lon: 12.6,
  },
  {
    code: 'PT',
    nameNative: 'Portugal',
    nameAr: 'البرتغال',
    nameEn: 'Portugal',
    language: 'pt',
    region: 'europe',
    lat: 39.5,
    lon: -8.1,
  },
  {
    code: 'NL',
    nameNative: 'Nederland',
    nameAr: 'هولندا',
    nameEn: 'Netherlands',
    language: 'nl',
    region: 'europe',
    lat: 52.2,
    lon: 5.3,
  },
  {
    code: 'RU',
    nameNative: 'Россия',
    nameAr: 'روسيا',
    nameEn: 'Russia',
    language: 'ru',
    region: 'europe',
    lat: 57.5,
    lon: 55.0,
  },

  // Selected Asia
  {
    code: 'TR',
    nameNative: 'Türkiye',
    nameAr: 'تركيا',
    nameEn: 'Turkey',
    language: 'tr',
    region: 'asia',
    lat: 39.1,
    lon: 35.2,
  },
  {
    code: 'PK',
    nameNative: 'پاکستان',
    nameAr: 'باكستان',
    nameEn: 'Pakistan',
    language: 'ur',
    region: 'asia',
    lat: 30.37,
    lon: 69.34,
  },
  {
    code: 'BD',
    nameNative: 'বাংলাদেশ',
    nameAr: 'بنغلاديش',
    nameEn: 'Bangladesh',
    language: 'bn',
    region: 'asia',
    lat: 23.8,
    lon: 90.4,
  },
  {
    code: 'ID',
    nameNative: 'Indonesia',
    nameAr: 'إندونيسيا',
    nameEn: 'Indonesia',
    language: 'id',
    region: 'asia',
    lat: -2.3,
    lon: 113.5,
  },

  // English Essential Baseline
  {
    code: 'US',
    nameNative: 'United States',
    nameAr: 'الولايات المتحدة',
    nameEn: 'United States',
    language: 'en',
    region: 'english',
    lat: 39.8,
    lon: -98.5,
  },
  {
    code: 'CA',
    nameNative: 'Canada',
    nameAr: 'كندا',
    nameEn: 'Canada',
    language: 'en',
    region: 'english',
    lat: 56.1,
    lon: -106.3,
  },
  {
    code: 'AU',
    nameNative: 'Australia',
    nameAr: 'أستراليا',
    nameEn: 'Australia',
    language: 'en',
    region: 'english',
    lat: -25.2,
    lon: 133.7,
  },
];

export function getCountryByCode(code: string): EarthCountryOption {
  return EARTH_COUNTRIES.find((c) => c.code === code) ?? EARTH_COUNTRIES[0];
}

/**
 * Matches Three.js SphereGeometry UV mapping (phiStart=0, phiLength=2*PI, flipY=true):
 * equirectangular u = (lon + 180) / 360 -> theta = (lon + 180) * PI/180.
 */
export function latLonToVector3Coords(
  lat: number,
  lon: number,
  radius: number
): [number, number, number] {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const y = radius * Math.cos(phi);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  return [x, y, z];
}

export function vector3CoordsToLatLon(
  x: number,
  y: number,
  z: number
): {lat: number; lon: number} {
  const r = Math.hypot(x, y, z) || 1;
  const clampedY = Math.max(-1, Math.min(1, y / r));
  const phi = Math.acos(clampedY);
  const lat = 90 - (phi * 180) / Math.PI;
  let theta = Math.atan2(z, -x);
  if (theta < 0) theta += Math.PI * 2;
  const lon = (theta * 180) / Math.PI - 180;
  return {lat, lon};
}

function greatCircleDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return (c * 180) / Math.PI;
}

export function findNearestSupportedCountry(
  lat: number,
  lon: number,
  maxAngularDeg = 22
): EarthCountryOption | null {
  let best: EarthCountryOption | null = null;
  let bestDist = Infinity;
  for (const country of EARTH_COUNTRIES) {
    const dist = greatCircleDeg(lat, lon, country.lat, country.lon);
    if (dist <= maxAngularDeg && dist < bestDist) {
      bestDist = dist;
      best = country;
    }
  }
  return best;
}

export interface LandmassPolygon {
  id: string;
  biome: 'temperate' | 'arid' | 'tropical' | 'boreal' | 'polar';
  coords: Array<[number, number]>; // [lat, lon]
}

/**
 * Multi-vertex continental & island coastline polygons for crisp procedural 2048x1024 Earth texture.
 */
export const WORLD_LANDMASSES: LandmassPolygon[] = [
  // North America + Central America
  {
    id: 'north-america',
    biome: 'temperate',
    coords: [
      [71, -156], [70, -140], [69, -125], [70, -110], [68, -94], [63, -82], [60, -78],
      [62, -65], [58, -62], [52, -55], [47, -53], [45, -61], [44, -66], [42, -70],
      [40, -74], [36, -75], [32, -80], [25, -80], [26, -82], [30, -85], [29, -90],
      [27, -97], [21, -97], [21, -87], [18, -88], [15, -83], [11, -83], [9, -78],
      [8, -82], [11, -86], [14, -92], [16, -98], [20, -105], [24, -108], [31, -114],
      [32, -117], [38, -123], [43, -124], [48, -125], [54, -131], [59, -138], [60, -148],
      [56, -160], [60, -166], [65, -167], [68, -166],
    ],
  },
  // Greenland
  {
    id: 'greenland',
    biome: 'polar',
    coords: [
      [83, -34], [81, -18], [76, -19], [70, -22], [65, -39], [60, -44], [64, -52],
      [70, -54], [76, -68], [80, -66], [82, -48],
    ],
  },
  // Cuba / Caribbean
  {
    id: 'cuba',
    biome: 'tropical',
    coords: [[23, -83], [22, -79], [20, -74], [20, -77], [22, -84]],
  },
  // South America
  {
    id: 'south-america',
    biome: 'tropical',
    coords: [
      [11, -75], [12, -71], [10, -63], [8, -59], [5, -52], [1, -49], [-4, -40],
      [-6, -35], [-13, -38], [-22, -41], [-25, -48], [-32, -52], [-37, -57], [-42, -64],
      [-48, -66], [-54, -68], [-55, -71], [-49, -75], [-42, -74], [-33, -72], [-20, -70],
      [-14, -76], [-5, -81], [2, -78], [7, -77],
    ],
  },
  // UK & Ireland
  {
    id: 'great-britain',
    biome: 'temperate',
    coords: [
      [58.5, -5.0], [58.4, -3.0], [56.0, -2.5], [54.5, -1.0], [52.5, 1.7], [51.1, 1.3],
      [50.1, -5.4], [52.0, -5.0], [54.2, -3.5], [56.2, -5.6],
    ],
  },
  {
    id: 'ireland',
    biome: 'temperate',
    coords: [[55.2, -7.4], [54.6, -5.6], [52.2, -6.4], [51.6, -9.8], [53.6, -10.0]],
  },
  {
    id: 'iceland',
    biome: 'polar',
    coords: [[66.2, -23.0], [66.2, -15.0], [64.0, -14.0], [63.8, -22.5]],
  },
  // Continental Europe + Eurasia + Arabian Peninsula + Africa connected via landmasses
  {
    id: 'eurasia',
    biome: 'temperate',
    coords: [
      // Western Europe (Iberia -> France -> Low Countries -> Denmark -> Scandinavia -> Russia)
      [36.0, -5.6], [37.0, -9.0], [43.0, -9.2], [43.4, -2.0], [47.5, -4.5], [49.5, -1.5],
      [51.2, 2.5], [53.5, 6.2], [55.0, 8.2], [57.5, 10.0], [55.5, 12.6], [58.0, 11.5],
      [60.0, 5.2], [64.0, 10.0], [69.0, 16.0], [71.0, 26.0], [69.5, 32.0], [66.5, 40.0],
      [68.5, 55.0], [70.0, 68.0], [73.5, 84.0], [76.5, 104.0], [73.0, 125.0], [71.0, 148.0],
      [68.5, 174.0], [66.0, 179.5], [64.5, 174.0], [60.0, 166.0], [52.0, 157.0],
      // East & South-East Asia coast
      [55.0, 138.0], [48.0, 140.0], [42.5, 131.0], [39.0, 128.0], [35.0, 129.0],
      [37.0, 126.5], [39.5, 121.0], [35.0, 119.5], [31.0, 122.0], [24.0, 118.0],
      [21.5, 109.0], [18.0, 106.5], [12.0, 109.3], [9.0, 105.0], [13.5, 100.5],
      [7.0, 101.0], [1.4, 103.8], [5.5, 100.2], [10.0, 98.5], [16.5, 97.5],
      // Indian Subcontinent
      [22.0, 91.8], [21.5, 88.0], [16.0, 81.2], [8.2, 77.6], [13.0, 74.8], [20.5, 72.6],
      [23.0, 68.8], [25.0, 66.5], [25.3, 61.5], [26.5, 56.5],
      // Persian Gulf -> Arabian Peninsula -> Red Sea -> Levant -> Anatolia -> Mediterranean
      [30.0, 48.5], [26.0, 50.5], [24.2, 54.5], [22.5, 59.8], [16.8, 53.5], [12.8, 44.8],
      [13.0, 43.3], [19.5, 40.8], [28.0, 34.8], [29.5, 34.9], [28.0, 34.2],
      // Sinai & Egypt Suez to North Africa? Wait: draw Suez gap delicately & continue Med coast!
      [31.3, 32.3], [33.5, 35.4], [36.8, 35.9], [36.4, 29.0], [38.5, 26.8], [41.0, 29.0],
      [41.5, 28.0], [45.0, 29.5], [46.5, 31.0], [44.5, 34.0], [47.0, 39.0], [43.5, 39.8],
      [41.5, 41.5], [41.1, 29.1], [40.5, 25.5], [37.5, 23.5], [38.0, 20.5], [42.5, 18.0],
      [45.5, 13.7], [43.5, 14.0], [40.2, 18.4], [38.0, 15.8], [40.5, 14.2], [44.3, 9.0],
      [43.3, 5.2], [41.3, 2.2], [38.5, -0.2], [36.5, -4.5],
    ],
  },
  // Africa
  {
    id: 'africa',
    biome: 'arid',
    coords: [
      [35.8, -5.6], [36.8, 3.0], [37.2, 10.2], [32.8, 13.2], [31.2, 20.0], [31.5, 30.0],
      [31.2, 32.3], [27.5, 33.8], [22.0, 36.8], [15.6, 39.5], [12.5, 43.2], [11.8, 51.2],
      [4.5, 48.0], [-1.5, 41.5], [-6.8, 39.3], [-14.0, 40.6], [-20.0, 35.0], [-26.0, 32.8],
      [-34.0, 25.0], [-34.8, 20.0], [-32.0, 18.2], [-22.0, 14.3], [-12.5, 13.3], [-6.0, 12.2],
      [1.0, 9.4], [4.3, 8.5], [6.4, 3.0], [4.8, -4.0], [6.5, -11.0], [11.5, -16.0],
      [14.7, -17.5], [21.0, -17.0], [28.0, -13.0], [33.5, -7.6],
    ],
  },
  // Madagascar
  {
    id: 'madagascar',
    biome: 'tropical',
    coords: [[-12.0, 49.2], [-16.0, 50.0], [-25.0, 47.0], [-25.2, 44.2], [-18.0, 44.0]],
  },
  // Sri Lanka
  {
    id: 'sri-lanka',
    biome: 'tropical',
    coords: [[9.7, 80.2], [7.8, 81.7], [6.0, 80.5], [7.5, 79.8]],
  },
  // Taiwan
  {
    id: 'taiwan',
    biome: 'tropical',
    coords: [[25.1, 121.6], [23.5, 121.5], [22.0, 120.8], [24.0, 120.2]],
  },
  // Japan
  {
    id: 'japan-honshu',
    biome: 'temperate',
    coords: [
      [41.2, 141.0], [38.2, 141.2], [35.6, 140.8], [34.6, 137.0], [33.8, 131.0],
      [35.4, 133.0], [37.5, 137.0], [40.5, 140.0],
    ],
  },
  {
    id: 'japan-hokkaido',
    biome: 'boreal',
    coords: [[45.4, 141.8], [44.0, 145.2], [42.0, 143.2], [41.6, 140.2], [43.5, 141.2]],
  },
  // Indonesia & Philippines archipelago
  {
    id: 'sumatra',
    biome: 'tropical',
    coords: [[5.5, 95.3], [3.5, 99.0], [-1.0, 104.0], [-5.9, 105.7], [-4.5, 102.5], [1.5, 97.5]],
  },
  {
    id: 'java',
    biome: 'tropical',
    coords: [[-6.1, 105.8], [-6.8, 110.8], [-7.9, 114.4], [-8.4, 112.0], [-7.5, 106.5]],
  },
  {
    id: 'borneo',
    biome: 'tropical',
    coords: [[6.9, 117.0], [4.2, 118.6], [1.0, 118.8], [-3.4, 115.8], [-2.8, 110.2], [1.8, 109.6]],
  },
  {
    id: 'sulawesi',
    biome: 'tropical',
    coords: [[1.6, 125.0], [-1.5, 123.5], [-5.4, 122.0], [-5.2, 119.4], [-0.5, 119.8], [1.0, 121.0]],
  },
  {
    id: 'philippines-luzon',
    biome: 'tropical',
    coords: [[18.5, 121.5], [16.0, 122.2], [13.0, 124.0], [14.0, 120.5], [17.0, 120.2]],
  },
  {
    id: 'philippines-mindanao',
    biome: 'tropical',
    coords: [[9.5, 125.5], [7.0, 126.4], [5.7, 125.2], [7.2, 122.2], [8.6, 123.5]],
  },
  {
    id: 'new-guinea',
    biome: 'tropical',
    coords: [[-0.5, 131.0], [-2.5, 138.0], [-6.5, 147.0], [-10.2, 150.5], [-8.5, 138.5], [-4.0, 133.5]],
  },
  // Australia & New Zealand
  {
    id: 'australia',
    biome: 'arid',
    coords: [
      [-11.0, 142.5], [-16.0, 145.6], [-23.0, 151.0], [-28.0, 153.6], [-37.5, 150.0],
      [-38.5, 144.0], [-35.5, 138.5], [-32.0, 132.5], [-34.0, 122.0], [-34.4, 115.1],
      [-28.0, 114.1], [-22.0, 114.0], [-18.0, 122.2], [-14.0, 126.5], [-12.2, 131.0],
      [-12.2, 136.8], [-16.0, 137.0], [-16.8, 141.0],
    ],
  },
  {
    id: 'new-zealand',
    biome: 'temperate',
    coords: [[-34.5, 173.0], [-38.0, 178.2], [-42.0, 174.0], [-46.5, 168.0], [-44.0, 168.5], [-39.0, 174.0]],
  },
  // Antarctica
  {
    id: 'antarctica',
    biome: 'polar',
    coords: [
      [-68, -180], [-72, -135], [-74, -90], [-65, -60], [-71, -30], [-70, 0],
      [-68, 45], [-67, 90], [-66, 135], [-72, 170], [-75, 180], [-90, 180], [-90, -180],
    ],
  },
];
