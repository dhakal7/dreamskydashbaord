/**
 * phone.util.js — Shared Phone Normalization & WhatsApp Click-to-Chat URL Builder
 *
 * - Normalizes Nepal (+977) local and international numbers to E.164.
 * - Supports international E.164 numbers (8–15 digits).
 * - Rejects invalid, incomplete, or non-phone strings without ever fabricating a URL.
 * - Preserves `normalizePhoneDigits` (last-10-digit key) for existing duplicate detection.
 */

const ALLOWED_PHONE_CHARS_RE = /^[+\d\s().-]+$/;
const NEPAL_MOBILE_RE = /^(98|97|96)\d{8}$/;
const NEPAL_LANDLINE_RE = /^[1-9]\d{6,8}$/;
const ALL_ZEROS_RE = /^0+$/;

/**
 * Legacy-compatible last-10-digit phone normalizer used by duplicate detection
 * in student.service.js. Preserves exact existing behavior.
 *
 * @param {string} value
 * @returns {string}
 */
function normalizePhoneDigits(value) {
    if (typeof value !== "string") return "";
    const digits = value.replace(/\D/g, "");
    if (!digits) return "";
    if (digits.length >= 10) return digits.slice(-10);
    return digits;
}

/**
 * Normalizes a Nepal or international phone number to strict E.164 format.
 *
 * @param {string} rawPhone
 * @param {{ defaultCountryCode?: string }} [options]
 * @returns {{ valid: boolean, e164: string|null, waDigits: string|null, isNepal: boolean, error: string|null }}
 */
function normalizeToE164(rawPhone, options = {}) {
    const defaultCountryCode = String(options.defaultCountryCode || "977").replace(/\D/g, "") || "977";

    if (typeof rawPhone !== "string" || !rawPhone.trim()) {
        return { valid: false, e164: null, waDigits: null, isNepal: false, error: "Phone number is required." };
    }

    const trimmed = rawPhone.trim();

    // Reject letters or unexpected symbols; '+' may only appear at index 0
    if (!ALLOWED_PHONE_CHARS_RE.test(trimmed) || trimmed.indexOf("+", 1) !== -1) {
        return {
            valid: false,
            e164: null,
            waDigits: null,
            isNepal: false,
            error: "Phone number contains invalid characters.",
        };
    }

    const hasPlus = trimmed.startsWith("+");
    const hasDoubleZero = !hasPlus && trimmed.startsWith("00");
    const digitsOnly = trimmed.replace(/\D/g, "");

    if (!digitsOnly || ALL_ZEROS_RE.test(digitsOnly)) {
        return { valid: false, e164: null, waDigits: null, isNepal: false, error: "Phone number is invalid." };
    }

    // Strip leading "00" international prefix when present
    const internationalDigits = hasDoubleZero ? digitsOnly.slice(2) : digitsOnly;
    const isExplicitInternational = hasPlus || hasDoubleZero;

    // ── Case 1: Explicit or implicit Nepal country code (977...) ──────────────
    if (
        (isExplicitInternational && internationalDigits.startsWith("977")) ||
        (!isExplicitInternational && digitsOnly.startsWith("977") && digitsOnly.length >= 11)
    ) {
        let national = internationalDigits.slice(3);
        // Strip optional trunk '0' after +977 (e.g., +977 09801234567 -> +9779801234567)
        if (national.startsWith("0")) {
            national = national.slice(1);
        }
        if (NEPAL_MOBILE_RE.test(national) || NEPAL_LANDLINE_RE.test(national)) {
            const waDigits = `977${national}`;
            return { valid: true, e164: `+${waDigits}`, waDigits, isNepal: true, error: null };
        }
        return {
            valid: false,
            e164: null,
            waDigits: null,
            isNepal: true,
            error: "Incomplete or invalid Nepal (+977) phone number.",
        };
    }

    // ── Case 2: Explicit international E.164 number (+CC... or 00CC...) ───────
    if (isExplicitInternational) {
        if (internationalDigits.startsWith("0")) {
            return {
                valid: false,
                e164: null,
                waDigits: null,
                isNepal: false,
                error: "International phone number cannot start with 0 after the country code prefix.",
            };
        }
        if (internationalDigits.length < 8 || internationalDigits.length > 15) {
            return {
                valid: false,
                e164: null,
                waDigits: null,
                isNepal: false,
                error: "International phone number must be between 8 and 15 digits (E.164).",
            };
        }
        return {
            valid: true,
            e164: `+${internationalDigits}`,
            waDigits: internationalDigits,
            isNepal: false,
            error: null,
        };
    }

    // ── Case 3: Local Nepal number without country code ───────────────────────
    if (defaultCountryCode === "977") {
        // 10-digit Nepal mobile: 98XXXXXXXX / 97XXXXXXXX / 96XXXXXXXX
        if (NEPAL_MOBILE_RE.test(digitsOnly)) {
            const waDigits = `977${digitsOnly}`;
            return { valid: true, e164: `+${waDigits}`, waDigits, isNepal: true, error: null };
        }
        // 11-digit Nepal mobile with trunk 0: 098XXXXXXXX
        if (digitsOnly.length === 11 && digitsOnly.startsWith("0") && NEPAL_MOBILE_RE.test(digitsOnly.slice(1))) {
            const waDigits = `977${digitsOnly.slice(1)}`;
            return { valid: true, e164: `+${waDigits}`, waDigits, isNepal: true, error: null };
        }
        // Local Nepal landline with trunk 0 (e.g., 01-4412345 -> 014412345)
        if (digitsOnly.startsWith("0") && digitsOnly.length >= 8 && digitsOnly.length <= 10) {
            const national = digitsOnly.slice(1);
            if (NEPAL_LANDLINE_RE.test(national)) {
                const waDigits = `977${national}`;
                return { valid: true, e164: `+${waDigits}`, waDigits, isNepal: true, error: null };
            }
        }
    }

    // ── Case 4: Bare international E.164 digits without '+' (11–15 digits, non-zero start)
    if (!digitsOnly.startsWith("0") && digitsOnly.length >= 11 && digitsOnly.length <= 15) {
        return {
            valid: true,
            e164: `+${digitsOnly}`,
            waDigits: digitsOnly,
            isNepal: false,
            error: null,
        };
    }

    return {
        valid: false,
        e164: null,
        waDigits: null,
        isNepal: false,
        error: "Invalid or incomplete phone number. Use a valid Nepal number (e.g. 98XXXXXXXX) or include a country code (e.g. +61...).",
    };
}

/**
 * Builds an official WhatsApp Click-to-Chat URL (https://wa.me/<digits>?text=<encoded>).
 * Never silently returns a URL for an invalid phone number.
 *
 * @param {string} rawPhone
 * @param {string} [message]
 * @param {{ defaultCountryCode?: string }} [options]
 * @returns {{ valid: boolean, url: string|null, e164: string|null, waDigits: string|null, error: string|null }}
 */
function buildWhatsAppClickToChatUrl(rawPhone, message = "", options = {}) {
    const normalized = normalizeToE164(rawPhone, options);
    if (!normalized.valid || !normalized.waDigits) {
        return {
            valid: false,
            url: null,
            e164: null,
            waDigits: null,
            error: normalized.error || "Invalid phone number for WhatsApp.",
        };
    }

    const baseUrl = `https://wa.me/${normalized.waDigits}`;
    const trimmedMessage = typeof message === "string" ? message.trim() : "";
    const url = trimmedMessage ? `${baseUrl}?text=${encodeURIComponent(trimmedMessage)}` : baseUrl;

    return {
        valid: true,
        url,
        e164: normalized.e164,
        waDigits: normalized.waDigits,
        error: null,
    };
}

module.exports = {
    normalizePhoneDigits,
    normalizeToE164,
    buildWhatsAppClickToChatUrl,
};
