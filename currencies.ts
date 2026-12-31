/*
 * Currency support for international wallet transfers.
 *
 * Each country maps to a primary currency (ISO 4217). The exchange_rates
 * table in Supabase stores rates with XAF as the base. The frontend uses
 * this map to let the user pick the recipient's country and auto-select
 * the target currency, then fetches the live rate from the database.
 */

export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  nameAr: string;
  decimals: number;
}

export const CURRENCIES: Record<string, CurrencyInfo> = {
  XAF: { code: 'XAF', symbol: 'FCFA', name: 'Central African CFA Franc', nameAr: 'فرنك وسط أفريقي', decimals: 0 },
  XOF: { code: 'XOF', symbol: 'CFA', name: 'West African CFA Franc', nameAr: 'فرنك غرب أفريقي', decimals: 0 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', nameAr: 'اليورو', decimals: 2 },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', nameAr: 'الدولار الأمريكي', decimals: 2 },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', nameAr: 'الجنيه الإسترليني', decimals: 2 },
  NGN: { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', nameAr: 'النايرا النيجيري', decimals: 2 },
  GHS: { code: 'GHS', symbol: '₵', name: 'Ghanaian Cedi', nameAr: 'السيدي الغاني', decimals: 2 },
  KES: { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling', nameAr: 'الشلن الكيني', decimals: 2 },
  MAD: { code: 'MAD', symbol: 'DH', name: 'Moroccan Dirham', nameAr: 'الدرهم المغربي', decimals: 2 },
  TND: { code: 'TND', symbol: 'DT', name: 'Tunisian Dinar', nameAr: 'الدينار التونسي', decimals: 3 },
  EGP: { code: 'EGP', symbol: 'E£', name: 'Egyptian Pound', nameAr: 'الجنيه المصري', decimals: 2 },
  ZAR: { code: 'ZAR', symbol: 'R', name: 'South African Rand', nameAr: 'الراند الجنوب أفريقي', decimals: 2 },
  DZD: { code: 'DZD', symbol: 'DA', name: 'Algerian Dinar', nameAr: 'الدينار الجزائري', decimals: 2 },
  LYD: { code: 'LYD', symbol: 'LD', name: 'Libyan Dinar', nameAr: 'الدينار الليبي', decimals: 3 },
  SDG: { code: 'SDG', symbol: '£', name: 'Sudanese Pound', nameAr: 'الجنيه السوداني', decimals: 2 },
  AED: { code: 'AED', symbol: 'AED', name: 'UAE Dirham', nameAr: 'الدرهم الإماراتي', decimals: 2 },
  SAR: { code: 'SAR', symbol: 'SR', name: 'Saudi Riyal', nameAr: 'الريال السعودي', decimals: 2 },
  QAR: { code: 'QAR', symbol: 'QR', name: 'Qatari Riyal', nameAr: 'الريال القطري', decimals: 2 },
  CAD: { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', nameAr: 'الدولار الكندي', decimals: 2 },
  CNY: { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', nameAr: 'اليوان الصيني', decimals: 2 },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', nameAr: 'الين الياباني', decimals: 0 },
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', nameAr: 'الروبية الهندية', decimals: 2 },
  TRY: { code: 'TRY', symbol: '₺', name: 'Turkish Lira', nameAr: 'الليرة التركية', decimals: 2 },
  CHF: { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', nameAr: 'الفرنك السويسري', decimals: 2 },
  BRL: { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', nameAr: 'الريال البرازيلي', decimals: 2 },
  RUB: { code: 'RUB', symbol: '₽', name: 'Russian Ruble', nameAr: 'الروبل الروسي', decimals: 2 },
  ZMW: { code: 'ZMW', symbol: 'ZK', name: 'Zambian Kwacha', nameAr: 'الكواشا الزامبية', decimals: 2 },
  RWF: { code: 'RWF', symbol: 'RF', name: 'Rwandan Franc', nameAr: 'الفرنك الرواندي', decimals: 0 },
  UGX: { code: 'UGX', symbol: 'USh', name: 'Ugandan Shilling', nameAr: 'الشلن الأوغندي', decimals: 0 },
  ETB: { code: 'ETB', symbol: 'Br', name: 'Ethiopian Birr', nameAr: 'البر الإثيوبي', decimals: 2 },
  TZS: { code: 'TZS', symbol: 'TSh', name: 'Tanzanian Shilling', nameAr: 'الشلن التنزاني', decimals: 0 },
  GNF: { code: 'GNF', symbol: 'FG', name: 'Guinean Franc', nameAr: 'الفرنك الغيني', decimals: 0 },
  BIF: { code: 'BIF', symbol: 'FBu', name: 'Burundian Franc', nameAr: 'الفرنك البوروندي', decimals: 0 },
  CDF: { code: 'CDF', symbol: 'FC', name: 'Congolese Franc', nameAr: 'الفرنك الكونغولي', decimals: 2 },
  XAG: { code: 'XAG', symbol: 'XAG', name: 'Silver', nameAr: 'الفضة', decimals: 4 },
};

// ISO 3166-1 alpha-2 country code → primary currency code
export const COUNTRY_CURRENCY: Record<string, string> = {
  TD: 'XAF', CM: 'XAF', CF: 'XAF', GA: 'XAF', CG: 'XAF', CD: 'CDF', GQ: 'XAF', BE: 'XAF', BJ: 'XOF',
  BF: 'XOF', CI: 'XOF', GW: 'XOF', ML: 'XOF', NE: 'XOF', SN: 'XOF', TG: 'XOF',
  FR: 'EUR', DE: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', PT: 'EUR', IE: 'EUR', AT: 'EUR', FI: 'EUR', GR: 'EUR',
  US: 'USD', EC: 'USD', SV: 'USD', PA: 'USD',
  GB: 'GBP',
  NG: 'NGN', GH: 'GHS', KE: 'KES', MA: 'MAD', TN: 'TND', EG: 'EGP', ZA: 'ZAR',
  DZ: 'DZD', LY: 'LYD', SD: 'SDG', AE: 'AED', SA: 'SAR', QA: 'QAR',
  CA: 'CAD', CN: 'CNY', JP: 'JPY', IN: 'INR', TR: 'TRY', CH: 'CHF', BR: 'BRL', RU: 'RUB',
  ZM: 'ZMW', RW: 'RWF', UG: 'UGX', ET: 'ETB', TZ: 'TZS', GN: 'GNF', BI: 'BIF',
  AU: 'AUD', NZ: 'NZD', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', BG: 'BGN',
  MX: 'MXN', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', VE: 'VES', UY: 'UYU',
  KR: 'KRW', ID: 'IDR', MY: 'MYR', PH: 'PHP', SG: 'SGD', TH: 'THB', VN: 'VND', PK: 'PKR', BD: 'BDT',
  IQ: 'IQD', JO: 'JOD', KW: 'KWD', BH: 'BHD', OM: 'OMR', LB: 'LBP', SY: 'SYP', YE: 'YER',
  MR: 'MRU', MU: 'MUR', MG: 'MGA', MW: 'MWK', MZ: 'MZN', AO: 'AOA', NA: 'NAD', BW: 'BWP', SZ: 'SZL', LS: 'LSL',
  SL: 'SLE', LR: 'LRD', GM: 'GMD', CV: 'CVE', ST: 'STN', KM: 'KMF', SC: 'SCR',
  AF: 'AFN', IR: 'IRR', KZ: 'KZT', UZ: 'UZS', AZ: 'AZN', AM: 'AMD', GE: 'GEL',
  UA: 'UAH', BY: 'BYN', MD: 'MDL', RS: 'RSD', BA: 'BAM', HR: 'HRK', SI: 'EUR', SK: 'EUR', LT: 'EUR', LV: 'EUR', EE: 'EUR',
  IS: 'ISK', LU: 'EUR', MT: 'EUR', CY: 'EUR', LI: 'CHF', MC: 'EUR', SM: 'EUR', VA: 'EUR',
};

export function currencyForCountry(countryCode: string): string {
  return COUNTRY_CURRENCY[countryCode] ?? 'XAF';
}

export function currencyInfo(code: string): CurrencyInfo {
  return CURRENCIES[code] ?? { code, symbol: code, name: code, nameAr: code, decimals: 2 };
}

export function formatCurrency(amount: number, currencyCode: string): string {
  const info = currencyInfo(currencyCode);
  const formatted = info.decimals === 0
    ? Math.round(amount).toLocaleString('fr-FR')
    : amount.toLocaleString('en-US', { minimumFractionDigits: info.decimals, maximumFractionDigits: info.decimals });
  return `${formatted} ${info.symbol}`;
}

// Countries most relevant for transfers from Chad, sorted by relevance.
export const TRANSFER_DESTINATION_COUNTRIES = [
  'TD', 'CM', 'NG', 'CI', 'FR', 'US', 'GB', 'DE', 'BE', 'SN', 'ML', 'BF', 'GA', 'CG',
  'GH', 'KE', 'MA', 'TN', 'EG', 'DZ', 'SD', 'AE', 'SA', 'QA', 'TR', 'CA', 'CN', 'IN',
  'IT', 'ES', 'NL', 'PT', 'NE', 'GN', 'TG', 'BJ', 'RW', 'CD', 'ET', 'ZA', 'LB', 'JO',
].filter((c, i, arr) => arr.indexOf(c) === i);
