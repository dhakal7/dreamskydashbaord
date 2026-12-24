/**
 * Server-side mirror of eplanetdashboard/src/lib/country-currency.ts
 * Dynamically resolves native tuition currencies for existing and newly added countries.
 */

const CURRENCIES = Object.freeze({
    GBP: { code: "GBP", symbol: "£", spaceAfterSymbol: false },
    AUD: { code: "AUD", symbol: "A$", spaceAfterSymbol: false },
    CAD: { code: "CAD", symbol: "C$", spaceAfterSymbol: false },
    NZD: { code: "NZD", symbol: "NZ$", spaceAfterSymbol: false },
    USD: { code: "USD", symbol: "$", spaceAfterSymbol: false },
    EUR: { code: "EUR", symbol: "€", spaceAfterSymbol: false },
    JPY: { code: "JPY", symbol: "¥", spaceAfterSymbol: false },
    KRW: { code: "KRW", symbol: "₩", spaceAfterSymbol: false },
    DKK: { code: "DKK", symbol: "DKK", spaceAfterSymbol: true },
    SEK: { code: "SEK", symbol: "SEK", spaceAfterSymbol: true },
    NOK: { code: "NOK", symbol: "NOK", spaceAfterSymbol: true },
    CHF: { code: "CHF", symbol: "CHF", spaceAfterSymbol: true },
    PLN: { code: "PLN", symbol: "PLN", spaceAfterSymbol: true },
    CZK: { code: "CZK", symbol: "CZK", spaceAfterSymbol: true },
    HUF: { code: "HUF", symbol: "HUF", spaceAfterSymbol: true },
    SGD: { code: "SGD", symbol: "S$", spaceAfterSymbol: false },
    MYR: { code: "MYR", symbol: "RM", spaceAfterSymbol: true },
    AED: { code: "AED", symbol: "AED", spaceAfterSymbol: true },
    CNY: { code: "CNY", symbol: "¥", spaceAfterSymbol: false },
    THB: { code: "THB", symbol: "฿", spaceAfterSymbol: false },
    INR: { code: "INR", symbol: "₹", spaceAfterSymbol: false },
    NPR: { code: "NPR", symbol: "NPR", spaceAfterSymbol: true },
});

const CODE_TO_CURRENCY = Object.freeze({
    GB: "GBP", UK: "GBP", GBR: "GBP",
    AU: "AUD", AUS: "AUD",
    CA: "CAD", CAN: "CAD",
    NZ: "NZD", NZL: "NZD",
    US: "USD", USA: "USD",
    DE: "EUR", DEU: "EUR",
    FR: "EUR", FRA: "EUR",
    IE: "EUR", IRL: "EUR",
    NL: "EUR", NLD: "EUR",
    IT: "EUR", ITA: "EUR",
    ES: "EUR", ESP: "EUR",
    AT: "EUR", AUT: "EUR",
    BE: "EUR", BEL: "EUR",
    FI: "EUR", FIN: "EUR",
    PT: "EUR", PRT: "EUR",
    CY: "EUR", CYP: "EUR",
    MT: "EUR", MLT: "EUR",
    EE: "EUR", EST: "EUR",
    LV: "EUR", LVA: "EUR",
    LT: "EUR", LTU: "EUR",
    GR: "EUR", GRC: "EUR",
    LU: "EUR", LUX: "EUR",
    SK: "EUR", SVK: "EUR",
    SI: "EUR", SVN: "EUR",
    HR: "EUR", HRV: "EUR",
    EU: "EUR",
    JP: "JPY", JPN: "JPY",
    KR: "KRW", KOR: "KRW",
    DK: "DKK", DNK: "DKK",
    SE: "SEK", SWE: "SEK",
    NO: "NOK", NOR: "NOK",
    CH: "CHF", CHE: "CHF",
    PL: "PLN", POL: "PLN",
    CZ: "CZK", CZE: "CZK",
    HU: "HUF", HUN: "HUF",
    SG: "SGD", SGP: "SGD",
    MY: "MYR", MYS: "MYR",
    AE: "AED", ARE: "AED",
    CN: "CNY", CHN: "CNY",
    TH: "THB", THA: "THB",
    IN: "INR", IND: "INR",
    NP: "NPR", NPL: "NPR",
});

const NAME_TO_CURRENCY = Object.freeze({
    "united kingdom": "GBP", uk: "GBP", "great britain": "GBP", britain: "GBP", england: "GBP",
    australia: "AUD", canada: "CAD", "new zealand": "NZD",
    "united states": "USD", "united states of america": "USD", usa: "USD", us: "USD",
    germany: "EUR", france: "EUR", ireland: "EUR", netherlands: "EUR", italy: "EUR",
    spain: "EUR", austria: "EUR", belgium: "EUR", finland: "EUR", portugal: "EUR",
    cyprus: "EUR", "republic of cyprus": "EUR",
    malta: "EUR", "republic of malta": "EUR",
    estonia: "EUR", latvia: "EUR", lithuania: "EUR",
    greece: "EUR", luxembourg: "EUR", slovakia: "EUR", slovenia: "EUR", croatia: "EUR",
    europe: "EUR",
    japan: "JPY", "south korea": "KRW", korea: "KRW", denmark: "DKK", sweden: "SEK",
    norway: "NOK", switzerland: "CHF", poland: "PLN", "czech republic": "CZK", czechia: "CZK",
    hungary: "HUF", singapore: "SGD", malaysia: "MYR", dubai: "AED", uae: "AED",
    "united arab emirates": "AED", china: "CNY", thailand: "THB", india: "INR", nepal: "NPR",
});

const DEFAULT_TUITION_CURRENCY = CURRENCIES.USD;

function resolveCountryCurrency(input) {
    if (!input) return DEFAULT_TUITION_CURRENCY;

    if (typeof input === "string") {
        const trimmed = input.trim();
        if (!trimmed) return DEFAULT_TUITION_CURRENCY;
        const byName = NAME_TO_CURRENCY[trimmed.toLowerCase()];
        if (byName && CURRENCIES[byName]) return CURRENCIES[byName];
        const byCode = CODE_TO_CURRENCY[trimmed.toUpperCase()];
        if (byCode && CURRENCIES[byCode]) return CURRENCIES[byCode];
        const upper = trimmed.toUpperCase();
        if (CURRENCIES[upper]) return CURRENCIES[upper];
        return DEFAULT_TUITION_CURRENCY;
    }

    if (input.currency) {
        const explicit = String(input.currency).trim().toUpperCase();
        if (CURRENCIES[explicit]) return CURRENCIES[explicit];
        if (/^[A-Z]{3}$/.test(explicit)) {
            return { code: explicit, symbol: explicit, spaceAfterSymbol: true };
        }
    }

    if (input.code) {
        const byCode = CODE_TO_CURRENCY[String(input.code).trim().toUpperCase()];
        if (byCode && CURRENCIES[byCode]) return CURRENCIES[byCode];
    }

    if (input.name) {
        const byName = NAME_TO_CURRENCY[String(input.name).trim().toLowerCase()];
        if (byName && CURRENCIES[byName]) return CURRENCIES[byName];
    }

    return DEFAULT_TUITION_CURRENCY;
}

module.exports = {
    CURRENCIES,
    DEFAULT_TUITION_CURRENCY,
    resolveCountryCurrency,
};
