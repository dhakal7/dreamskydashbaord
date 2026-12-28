"use strict";

process.env.NODE_ENV = "test";

const test = require("node:test");
const assert = require("node:assert/strict");

let mockCountries = {};
let mockUniversities = {};

const mockPrisma = {
    country: {
        findUnique: async ({ where }) => mockCountries[where.id] || null,
        findFirst: async ({ where }) => {
            return Object.values(mockCountries).find((c) => {
                if (where.OR) {
                    return where.OR.some(
                        (clause) =>
                            (clause.name && c.name === clause.name) ||
                            (clause.code && c.code === clause.code)
                    );
                }
                if (where.code && c.code !== where.code) return false;
                return true;
            }) || null;
        },
        findMany: async () => Object.values(mockCountries),
        create: async ({ data }) => {
            const created = { id: `c-${data.code.toLowerCase()}`, ...data };
            mockCountries[created.id] = created;
            return created;
        },
    },
    university: {
        findUnique: async ({ where }) => mockUniversities[where.id] || null,
        findMany: async () => Object.values(mockUniversities),
        create: async ({ data }) => {
            const created = {
                id: `uni-${Object.keys(mockUniversities).length + 1}`,
                isActive: true,
                ranking: null,
                visaSuccessRate: null,
                website: null,
                ...data,
                country: mockCountries[data.countryId] || null,
            };
            mockUniversities[created.id] = created;
            return created;
        },
        update: async ({ where, data }) => {
            const existing = mockUniversities[where.id];
            if (!existing) throw new Error("University not found");
            const updated = {
                ...existing,
                ...data,
                country: mockCountries[data.countryId || existing.countryId] || null,
            };
            mockUniversities[where.id] = updated;
            return updated;
        },
    },
    student: {
        findMany: async () => [],
    },
};

const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: mockPrisma,
};

const universityController = require("../controllers/university.controller");

function invokeController(fn, req) {
    return new Promise((resolve, reject) => {
        const res = {
            statusCode: 200,
            body: null,
            status(code) {
                this.statusCode = code;
                return this;
            },
            json(payload) {
                this.body = payload;
                resolve({ statusCode: this.statusCode, body: payload });
                return this;
            },
        };
        fn(req, res, (err) => {
            if (err) reject(err);
        });
    });
}

function resetMocks() {
    mockCountries = {
        "c-mt": { id: "c-mt", name: "Malta", code: "MT", _count: { universities: 0 } },
    };
    mockUniversities = {};
}

test("Issue 2 — University Ranking & Acceptance Rate Optional on Backend", async (t) => {
    await t.test("createUniversity succeeds when ranking and visaSuccessRate/acceptanceRate are omitted or null", async () => {
        resetMocks();

        const res1 = await invokeController(universityController.createUniversity, {
            body: {
                name: "University of Malta",
                countryId: "c-mt",
                city: "Msida",
            },
        });

        assert.equal(res1.statusCode, 201);
        assert.equal(res1.body.data.name, "University of Malta");
        assert.equal(res1.body.data.ranking, null);
        assert.equal(res1.body.data.visaSuccessRate, null);

        const res2 = await invokeController(universityController.createUniversity, {
            body: {
                name: "MCAST",
                countryId: "c-mt",
                city: "Paola",
                ranking: "",
                acceptanceRate: null,
                website: "",
            },
        });

        assert.equal(res2.statusCode, 201);
        assert.equal(res2.body.data.ranking, null);
        assert.equal(res2.body.data.visaSuccessRate, null);

        const res3 = await invokeController(universityController.createUniversity, {
            body: {
                name: "Global College Malta",
                countryId: "c-mt",
                website: "https://gcm.edu.mt",
            },
        });

        assert.equal(res3.statusCode, 201);
        assert.equal(res3.body.data.city, null);
        assert.equal(res3.body.data.website, "https://gcm.edu.mt");
    });

    await t.test("createUniversity accepts acceptanceRate alias and validates ranges when provided", async () => {
        resetMocks();

        const ok = await invokeController(universityController.createUniversity, {
            body: {
                name: "European University Cyprus",
                countryId: "c-mt",
                city: "Nicosia",
                ranking: "801",
                acceptanceRate: "72",
            },
        });
        assert.equal(ok.statusCode, 201);
        assert.equal(ok.body.data.ranking, 801);
        assert.equal(ok.body.data.visaSuccessRate, 72);

        await assert.rejects(
            () =>
                invokeController(universityController.createUniversity, {
                    body: {
                        name: "Invalid Rank Uni",
                        countryId: "c-mt",
                        city: "Valletta",
                        ranking: 0,
                    },
                }),
            (err) => err.statusCode === 400
        );

        await assert.rejects(
            () =>
                invokeController(universityController.createUniversity, {
                    body: {
                        name: "Invalid Rate Uni",
                        countryId: "c-mt",
                        city: "Valletta",
                        acceptanceRate: 120,
                    },
                }),
            (err) => err.statusCode === 400
        );
    });

    await t.test("updateUniversity allows clearing existing ranking and acceptanceRate/visaSuccessRate to null", async () => {
        resetMocks();
        mockUniversities["uni-1"] = {
            id: "uni-1",
            name: "Sorbonne University",
            countryId: "c-mt",
            city: "Paris",
            ranking: 59,
            visaSuccessRate: 65,
            website: "https://sorbonne-universite.fr",
        };

        const updated = await invokeController(universityController.updateUniversity, {
            params: { id: "uni-1" },
            body: {
                ranking: null,
                acceptanceRate: "",
            },
        });

        assert.equal(updated.statusCode, 200);
        assert.equal(updated.body.data.ranking, null);
        assert.equal(updated.body.data.visaSuccessRate, null);
    });
});

test("Issue 3 — Study Destination Countries Seed, Non-Destructive Catalog & EUR Currency Resolution", async (t) => {
    const fs = require("node:fs");
    const path = require("node:path");
    const { resolveCountryCurrency } = require("../utils/country-currency.util");

    await t.test("seedStudyDestinationCountries idempotently adds Malta, Cyprus, France, Spain without deleting existing countries", async () => {
        const {
            STUDY_DESTINATION_COUNTRIES,
            seedStudyDestinationCountries,
        } = require("../scripts/seed-study-countries");

        const codes = STUDY_DESTINATION_COUNTRIES.map((c) => c.code);
        for (const requiredCode of ["MT", "CY", "FR", "ES", "AU", "UK", "CA", "US", "NZ"]) {
            assert.ok(codes.includes(requiredCode), `Expected ${requiredCode} in STUDY_DESTINATION_COUNTRIES`);
        }

        resetMocks();
        // Pre-populate Australia and custom country
        mockCountries = {
            "c-au": { id: "c-au", name: "Australia", code: "AU" },
            "c-custom": { id: "c-custom", name: "Norway", code: "NO" },
        };

        const firstRun = await seedStudyDestinationCountries(mockPrisma);
        assert.ok(firstRun.created.length >= 4);
        const allNames = Object.values(mockCountries).map((c) => c.name);
        assert.ok(allNames.includes("Malta"));
        assert.ok(allNames.includes("Cyprus"));
        assert.ok(allNames.includes("France"));
        assert.ok(allNames.includes("Spain"));
        assert.ok(allNames.includes("Norway"), "Existing custom countries must not be deleted");

        // Second run is a pure no-op
        const secondRun = await seedStudyDestinationCountries(mockPrisma);
        assert.equal(secondRun.created.length, 0);
    });

    await t.test("seed-universities-courses.js includes Malta, Cyprus, France, Spain and never deletes countries", () => {
        const seedScript = fs.readFileSync(
            path.resolve(__dirname, "../../scripts/seed-universities-courses.js"),
            "utf8"
        );
        assert.ok(!seedScript.includes("country.deleteMany"), "seed script must not delete existing countries");
        for (const name of ["Malta", "Cyprus", "France", "Spain"]) {
            assert.ok(seedScript.includes(`"${name}"`), `seed script must include ${name}`);
        }
    });

    await t.test("resolveCountryCurrency resolves EUR for Malta, Cyprus, France, and Spain (ISO-2, ISO-3, and names)", () => {
        for (const input of [
            "Malta",
            "Republic of Malta",
            { code: "MT" },
            { code: "MLT" },
            "Cyprus",
            "Republic of Cyprus",
            { code: "CY" },
            { code: "CYP" },
            "France",
            { code: "FR" },
            { code: "FRA" },
            "Spain",
            { code: "ES" },
            { code: "ESP" },
        ]) {
            const resolved = resolveCountryCurrency(input);
            assert.equal(resolved.code, "EUR", `Expected EUR for ${JSON.stringify(input)}`);
            assert.equal(resolved.symbol, "€");
        }
    });
});
