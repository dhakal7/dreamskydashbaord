const AppError = require("../utils/apiError");

/**
 * Parses an optional positive integer ranking (>= 1).
 * Returns:
 *  - undefined when field was not provided in payload
 *  - null when explicitly cleared (null or empty string)
 *  - integer >= 1 when valid
 */
function parseOptionalRanking(raw) {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;

  const num = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1) {
    throw new AppError("`ranking` must be a positive integer (>= 1) when provided.", 400);
  }
  return num;
}

/**
 * Parses an optional acceptance / visa success rate percentage (0..100).
 * Accepts either `visaSuccessRate` or `acceptanceRate` from the request body.
 * Returns:
 *  - undefined when neither field was provided in payload
 *  - null when explicitly cleared (null or empty string)
 *  - number in [0, 100] when valid
 */
function parseOptionalRate(body = {}) {
  const hasVisaRate = Object.prototype.hasOwnProperty.call(body, "visaSuccessRate");
  const hasAcceptanceRate = Object.prototype.hasOwnProperty.call(body, "acceptanceRate");

  if (!hasVisaRate && !hasAcceptanceRate) return undefined;

  const raw = hasVisaRate ? body.visaSuccessRate : body.acceptanceRate;
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;

  const num = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new AppError("`acceptanceRate` / `visaSuccessRate` must be between 0 and 100 when provided.", 400);
  }
  return num;
}

function parseOptionalWebsite(body = {}) {
  const hasWebsite = Object.prototype.hasOwnProperty.call(body, "website");
  const hasWebsiteUrl = Object.prototype.hasOwnProperty.call(body, "websiteUrl");
  if (!hasWebsite && !hasWebsiteUrl) return undefined;

  const raw = hasWebsite ? body.website : body.websiteUrl;
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  const trimmed = String(raw).trim();
  return trimmed ? trimmed : null;
}

function validateCreateUniversity(body = {}) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const countryId = typeof body.countryId === "string" ? body.countryId.trim() : "";
  const city = typeof body.city === "string" ? body.city.trim() : "";

  if (!name || !countryId || !city) {
    throw new AppError("Fields `name`, `countryId`, and `city` are required.", 400);
  }

  const ranking = parseOptionalRanking(body.ranking);
  const visaSuccessRate = parseOptionalRate(body);
  const website = parseOptionalWebsite(body);

  return {
    name,
    countryId,
    city,
    website: website ?? null,
    ranking: ranking ?? null,
    visaSuccessRate: visaSuccessRate ?? null,
  };
}

function validateUpdateUniversity(body = {}) {
  const data = {};

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) throw new AppError("`name` cannot be empty.", 400);
    data.name = name;
  }

  if (body.countryId !== undefined) {
    const countryId = typeof body.countryId === "string" ? body.countryId.trim() : "";
    if (!countryId) throw new AppError("`countryId` cannot be empty.", 400);
    data.countryId = countryId;
  }

  if (body.city !== undefined) {
    const city = typeof body.city === "string" ? body.city.trim() : "";
    data.city = city || null;
  }

  const website = parseOptionalWebsite(body);
  if (website !== undefined) {
    data.website = website;
  }

  const ranking = parseOptionalRanking(body.ranking);
  if (ranking !== undefined) {
    data.ranking = ranking;
  }

  const visaSuccessRate = parseOptionalRate(body);
  if (visaSuccessRate !== undefined) {
    data.visaSuccessRate = visaSuccessRate;
  }

  return data;
}

module.exports = {
  parseOptionalRanking,
  parseOptionalRate,
  validateCreateUniversity,
  validateUpdateUniversity,
};
