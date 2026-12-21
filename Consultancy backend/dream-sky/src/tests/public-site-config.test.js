process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-key-at-least-32-bytes";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");

const authUsers = new Map();
const auditLogs = [];

const mockPrisma = {
  user: {
    findUnique: async (args = {}) => {
      const u = authUsers.get(args?.where?.id);
      return u ? { ...u } : null;
    },
  },
  auditLog: {
    findFirst: async (args = {}) => {
      const where = args?.where || {};
      const matching = auditLogs.filter((row) => {
        if (where.entity && row.entity !== where.entity) return false;
        if (where.entityId && row.entityId !== where.entityId) return false;
        if (where.field && row.field !== where.field) return false;
        return true;
      });
      if (matching.length === 0) return null;
      const latest = matching[matching.length - 1];
      const actor = latest.actorId ? authUsers.get(latest.actorId) || null : null;
      return {
        ...latest,
        actor: actor
          ? {
              id: actor.id,
              firstName: actor.firstName || "Admin",
              lastName: actor.lastName || "User",
              email: actor.email || "admin@dreamsky.com",
            }
          : null,
      };
    },
    create: async (args = {}) => {
      const data = args?.data || {};
      const row = {
        id: `audit-${auditLogs.length + 1}`,
        actorId: data.actorId || null,
        entity: data.entity,
        entityId: data.entityId,
        field: data.field || null,
        oldValue: data.oldValue || null,
        newValue: data.newValue || null,
        timestamp: new Date(),
      };
      auditLogs.push(row);
      const actor = row.actorId ? authUsers.get(row.actorId) || null : null;
      return {
        ...row,
        actor: actor
          ? {
              id: actor.id,
              firstName: actor.firstName || "Admin",
              lastName: actor.lastName || "User",
              email: actor.email || "admin@dreamsky.com",
            }
          : null,
      };
    },
  },
};

const prismaPath = require.resolve("../prisma");
require.cache[prismaPath] = {
  id: prismaPath,
  filename: prismaPath,
  loaded: true,
  exports: mockPrisma,
};

const { signAccessToken } = require("../utils/jwt.util");
const dashboardRoutes = require("../routes/dashboard.routes");
const { publicRouter } = require("../routes/public.routes");
const siteConfigService = require("../services/site-config.service");

const IDENTITIES = {
  SUPER_ADMIN: {
    id: "sa-1",
    role: "SUPER_ADMIN",
    branchId: null,
    firstName: "Ashish",
    lastName: "Shrestha",
    email: "admin@dreamsky.com",
  },
  BRANCH_ADMIN: { id: "ba-1", role: "BRANCH_ADMIN", branchId: "br-1", email: "ba@dreamsky.com" },
  FRONT_DESK: { id: "fd-1", role: "FRONT_DESK", branchId: "br-1", email: "fd@dreamsky.com" },
  COUNSELOR: { id: "co-1", role: "COUNSELOR", branchId: "br-1", email: "co@dreamsky.com" },
  TEACHER: { id: "te-1", role: "TEACHER", branchId: "br-1", email: "te@dreamsky.com" },
  STUDENT: { id: "st-1", role: "STUDENT", branchId: null, studentId: "stu-1", email: "st@dreamsky.com" },
  REFERRAL_AGENT: { id: "ra-1", role: "REFERRAL_AGENT", branchId: null, email: "ra@dreamsky.com" },
};

for (const u of Object.values(IDENTITIES)) {
  authUsers.set(u.id, { ...u, status: "ACTIVE", mustChangePassword: false });
}

function tokenFor(identity) {
  return signAccessToken({
    userId: identity.id,
    role: identity.role,
    branchId: identity.branchId,
    studentId: identity.studentId ?? null,
    mustChangePassword: false,
  });
}

test("siteConfigService defaults to landingPageEnabled=false and fails closed on DB error", async () => {
  auditLogs.length = 0;
  siteConfigService.clearSiteConfigCache();

  const initial = await siteConfigService.getPublicSiteConfig();
  assert.deepEqual(initial, { landingPageEnabled: false });

  const failingPrisma = {
    auditLog: {
      findFirst: async () => {
        throw new Error("Simulated DB outage");
      },
    },
  };
  const failClosed = await siteConfigService.getPublicSiteConfig({
    prismaClient: failingPrisma,
    useCache: false,
  });
  assert.deepEqual(failClosed, { landingPageEnabled: false });
});

test("siteConfigService validates booleans, persists AuditLog, and updates cache immediately", async () => {
  auditLogs.length = 0;
  siteConfigService.clearSiteConfigCache();

  await assert.rejects(
    () => siteConfigService.updatePublicSiteConfig(IDENTITIES.SUPER_ADMIN, { landingPageEnabled: "yes" }),
    (err) => err.statusCode === 400
  );

  await assert.rejects(
    () => siteConfigService.updatePublicSiteConfig(IDENTITIES.BRANCH_ADMIN, { landingPageEnabled: true }),
    (err) => err.statusCode === 403
  );

  const enabledResult = await siteConfigService.updatePublicSiteConfig(IDENTITIES.SUPER_ADMIN, {
    landingPageEnabled: true,
  });
  assert.equal(enabledResult.landingPageEnabled, true);
  assert.equal(auditLogs.length, 1);
  assert.equal(auditLogs[0].entity, "PublicSiteConfig");
  assert.equal(auditLogs[0].entityId, "global");
  assert.equal(auditLogs[0].field, "landing_page_visibility");
  assert.equal(auditLogs[0].oldValue, JSON.stringify({ landingPageEnabled: false }));
  assert.equal(auditLogs[0].newValue, JSON.stringify({ landingPageEnabled: true }));

  const pub = await siteConfigService.getPublicSiteConfig();
  assert.deepEqual(pub, { landingPageEnabled: true });

  const disabledResult = await siteConfigService.updatePublicSiteConfig(IDENTITIES.SUPER_ADMIN, {
    landingPageEnabled: false,
  });
  assert.equal(disabledResult.landingPageEnabled, false);
  assert.deepEqual(await siteConfigService.getPublicSiteConfig(), { landingPageEnabled: false });
});

test("HTTP RBAC: GET /public/site-config is open & minimal; GET/PATCH /dashboard/site-config are SUPER_ADMIN only", async (t) => {
  auditLogs.length = 0;
  siteConfigService.clearSiteConfigCache();

  const app = express();
  app.use(express.json());
  app.use("/api/public", publicRouter);
  app.use("/api/dashboard", dashboardRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({ success: false, code: err.code, message: err.message });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/api`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  // 1. Public read returns 200 without auth and contains ONLY landingPageEnabled
  const pubInitRes = await fetch(`${base}/public/site-config`);
  assert.equal(pubInitRes.status, 200);
  const pubInitJson = await pubInitRes.json();
  assert.deepEqual(Object.keys(pubInitJson.data), ["landingPageEnabled"]);
  assert.equal(pubInitJson.data.landingPageEnabled, false);

  // 2. Unauthenticated admin config requests fail with 401
  assert.equal((await fetch(`${base}/dashboard/site-config`)).status, 401);
  assert.equal(
    (
      await fetch(`${base}/dashboard/site-config`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ landingPageEnabled: true }),
      })
    ).status,
    401
  );

  // 3. Non-SUPER_ADMIN roles (including BRANCH_ADMIN) are denied with 403
  for (const nonSa of [
    IDENTITIES.BRANCH_ADMIN,
    IDENTITIES.FRONT_DESK,
    IDENTITIES.COUNSELOR,
    IDENTITIES.TEACHER,
    IDENTITIES.STUDENT,
    IDENTITIES.REFERRAL_AGENT,
  ]) {
    const getRes = await fetch(`${base}/dashboard/site-config`, {
      headers: { Authorization: `Bearer ${tokenFor(nonSa)}` },
    });
    assert.equal(getRes.status, 403, `GET /dashboard/site-config must forbid ${nonSa.role}`);

    const patchRes = await fetch(`${base}/dashboard/site-config`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenFor(nonSa)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ landingPageEnabled: true }),
    });
    assert.equal(patchRes.status, 403, `PATCH /dashboard/site-config must forbid ${nonSa.role}`);
  }

  // 4. SUPER_ADMIN invalid payload rejected with 400
  const badPatchRes = await fetch(`${base}/dashboard/site-config`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${tokenFor(IDENTITIES.SUPER_ADMIN)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ landingPageEnabled: "true" }),
  });
  assert.equal(badPatchRes.status, 400);

  // 5. SUPER_ADMIN toggles ON -> public config reflects true -> toggles OFF -> false
  const enableRes = await fetch(`${base}/dashboard/site-config`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${tokenFor(IDENTITIES.SUPER_ADMIN)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ landingPageEnabled: true }),
  });
  assert.equal(enableRes.status, 200);
  const enableJson = await enableRes.json();
  assert.equal(enableJson.data.landingPageEnabled, true);
  assert.equal(enableJson.data.updatedBy.email, "admin@dreamsky.com");

  const pubOnJson = await (await fetch(`${base}/public/site-config`)).json();
  assert.deepEqual(pubOnJson.data, { landingPageEnabled: true });

  const adminGetJson = await (
    await fetch(`${base}/dashboard/site-config`, {
      headers: { Authorization: `Bearer ${tokenFor(IDENTITIES.SUPER_ADMIN)}` },
    })
  ).json();
  assert.equal(adminGetJson.data.landingPageEnabled, true);

  const disableRes = await fetch(`${base}/dashboard/site-config`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${tokenFor(IDENTITIES.SUPER_ADMIN)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ landingPageEnabled: false }),
  });
  assert.equal(disableRes.status, 200);
  const pubOffJson = await (await fetch(`${base}/public/site-config`)).json();
  assert.deepEqual(pubOffJson.data, { landingPageEnabled: false });
});
