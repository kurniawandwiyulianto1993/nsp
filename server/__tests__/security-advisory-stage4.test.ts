import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { sign, decode } from "hono/jwt";
import server from "../index";
import db from "../db";
import { secretKey, refreshSecretKey } from "../middleware";

const NativeRequest = (globalThis as any).NativeRequest || Request;

describe("Security Advisory GHSA-29wq-2776-wrm2 — Stage 4 (#7 & #8)", () => {
  const ts = Date.now();
  const memberAId = `mem_sec4a_${ts}`;
  const memberBId = `mem_sec4b_${ts}`;
  const adminTargetId = `adm_sec4_target_${ts}`;
  const adminTargetEmail = `sec4-target-${ts}@example.com`;
  const adminDelId = `adm_sec4_del_${ts}`;
  const adminDelEmail = `sec4-del-${ts}@example.com`;
  const superadminId = `adm_sec4_super_${ts}`;
  const superadminEmail = `sec4-super-${ts}@example.com`;
  const passwordPlain = "StrongPass123!@#";

  let memberAToken = "";
  let memberBToken = "";
  let superadminToken = "";
  let loanAId = "";

  beforeAll(async () => {
    await import("../db");
    const hashed = await Bun.password.hash(passwordPlain);

    await db.run(
      `INSERT INTO members (id, name, email, role, status, joinDate, simpananPokok, simpananWajib, simpananSukarela, totalSavings)
       VALUES (?, ?, ?, 'Anggota', 'Aktif', '2026-01-01', 100000, 50000, 0, 150000)`,
      [memberAId, "Member Sec4 A", `${memberAId}@example.com`]
    );
    await db.run(
      `INSERT INTO members (id, name, email, role, status, joinDate, simpananPokok, simpananWajib, simpananSukarela, totalSavings)
       VALUES (?, ?, ?, 'Anggota', 'Aktif', '2026-01-01', 100000, 50000, 0, 150000)`,
      [memberBId, "Member Sec4 B", `${memberBId}@example.com`]
    );

    await db.run(
      `INSERT INTO admins (id, email, password, role, auth_provider, token_version)
       VALUES (?, ?, ?, 'superadmin', 'local', 0)`,
      [superadminId, superadminEmail, hashed]
    );
    await db.run(
      `INSERT INTO admins (id, email, password, role, auth_provider, token_version)
       VALUES (?, ?, ?, 'admin', 'local', 0)`,
      [adminTargetId, adminTargetEmail, hashed]
    );
    await db.run(
      `INSERT INTO admins (id, email, password, role, auth_provider, token_version)
       VALUES (?, ?, ?, 'admin', 'local', 0)`,
      [adminDelId, adminDelEmail, hashed]
    );

    const exp = Math.floor(Date.now() / 1000) + 3600;
    memberAToken = await sign(
      { sub: memberAId, email: `${memberAId}@example.com`, role: "member", typ: "access", jti: crypto.randomUUID(), exp },
      secretKey
    );
    memberBToken = await sign(
      { sub: memberBId, email: `${memberBId}@example.com`, role: "member", typ: "access", jti: crypto.randomUUID(), exp },
      secretKey
    );
    superadminToken = await sign(
      { sub: superadminId, email: superadminEmail, role: "superadmin", typ: "access", ver: 0, jti: crypto.randomUUID(), exp },
      secretKey
    );
  });

  afterAll(async () => {
    await db.run("DELETE FROM loan_attachments WHERE loan_id IN (SELECT id FROM loans WHERE memberId IN (?, ?))", [memberAId, memberBId]);
    await db.run("DELETE FROM loans WHERE memberId IN (?, ?)", [memberAId, memberBId]);
    await db.run("DELETE FROM savings_deposits WHERE member_id IN (?, ?)", [memberAId, memberBId]);
    await db.run("DELETE FROM members WHERE id IN (?, ?)", [memberAId, memberBId]);
    await db.run("DELETE FROM refresh_token_blacklist WHERE admin_id IN (?, ?, ?, ?)", [
      superadminId,
      adminTargetId,
      adminDelId,
      memberAId,
    ]);
    await db.run("DELETE FROM admins WHERE id IN (?, ?, ?)", [superadminId, adminTargetId, adminDelId]);
    await db.run("DELETE FROM rate_limits");
  });

  // =========================================================================
  // Finding #7: Attachment & Proof URL Validation + Uploader Binding
  // =========================================================================
  describe("Finding #7: Server-side Upload URL & Owner Validation", () => {
    test("rejects javascript:, https:, protocol-relative, and path traversal attachmentUrl on loan apply", async () => {
      const maliciousUrls = [
        "javascript:alert(document.domain)",
        "https://evil.example/steal.pdf",
        "//evil.example/steal.pdf",
        "/uploads/loans/../../etc/passwd",
        "/uploads/savings/1700000000000_" + memberAId + "_a1b2c3d4_wrongdir.png",
        "data:text/html,<script>alert(1)</script>",
      ];

      for (const badUrl of maliciousUrls) {
        const res = await server.fetch(
          new NativeRequest("http://localhost/api/v1/portal/loans/apply", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${memberAToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              amount: 1000000,
              tenor: 6,
              purpose: "Test URL validation",
              attachmentUrl: badUrl,
              attachmentName: "doc.pdf",
            }),
          })
        );
        expect(res.status).toBe(400);
      }
    });

    test("rejects attaching another member's uploaded file (cross-member upload binding)", async () => {
      const memberBFile = `/uploads/loans/1700000000000_${memberBId}_deadbeef_slip.pdf`;
      const res = await server.fetch(
        new NativeRequest("http://localhost/api/v1/portal/loans/apply", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${memberAToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            amount: 1000000,
            tenor: 6,
            purpose: "Hijack attempt",
            attachmentUrl: memberBFile,
            attachmentName: "slip.pdf",
          }),
        })
      );
      expect(res.status).toBe(400);
    });

    test("accepts valid owner-bound loan attachment and rejects invalid supplemental attachment URL", async () => {
      const validLoanFile = `/uploads/loans/1700000000000_${memberAId}_1234abcd_slip.pdf`;
      const res = await server.fetch(
        new NativeRequest("http://localhost/api/v1/portal/loans/apply", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${memberAToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            amount: 1500000,
            tenor: 6,
            purpose: "Renovasi",
            attachmentUrl: validLoanFile,
            attachmentName: "slip.pdf",
          }),
        })
      );
      expect(res.status).toBe(200);
      const json = (await res.json()) as any;
      expect(json.success).toBe(true);
      loanAId = json.data.id;

      // Supplemental attachment with javascript: URL must be rejected
      const badSup = await server.fetch(
        new NativeRequest(`http://localhost/api/v1/portal/loans/${loanAId}/attachments`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${memberAToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            url: "javascript:alert(1)",
            name: "xss.pdf",
          }),
        })
      );
      expect(badSup.status).toBe(400);
    });

    test("rejects malicious or foreign proofUrl on savings deposit and accepts owner-bound proofUrl", async () => {
      const badDeposit = await server.fetch(
        new NativeRequest("http://localhost/api/v1/portal/savings/deposit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${memberAToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            savingsType: "sukarela",
            amount: 100000,
            transferDate: "2026-12-01",
            proofUrl: "https://evil.example/proof.png",
            proofName: "proof.png",
          }),
        })
      );
      expect(badDeposit.status).toBe(400);

      const foreignProof = await server.fetch(
        new NativeRequest("http://localhost/api/v1/portal/savings/deposit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${memberAToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            savingsType: "sukarela",
            amount: 100000,
            transferDate: "2026-12-01",
            proofUrl: `/uploads/savings/1700000000000_${memberBId}_abcd1234_proof.png`,
            proofName: "proof.png",
          }),
        })
      );
      expect(foreignProof.status).toBe(400);

      const validDeposit = await server.fetch(
        new NativeRequest("http://localhost/api/v1/portal/savings/deposit", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${memberAToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            savingsType: "sukarela",
            amount: 100000,
            transferDate: "2026-12-01",
            proofUrl: `/uploads/savings/1700000000000_${memberAId}_abcd1234_proof.png`,
            proofName: "proof.png",
          }),
        })
      );
      expect(validDeposit.status).toBe(201);
    });

    test("rejects external attachmentUrl on admin POST /api/v1/letters", async () => {
      const res = await server.fetch(
        new NativeRequest("http://localhost/api/v1/letters", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${superadminToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            category: "SK",
            letterDate: "2026-12-01",
            partyName: "Test Party",
            subject: "Test Subject",
            attachmentUrl: "https://evil.example/file.pdf",
          }),
        })
      );
      expect(res.status).toBe(400);
    });
  });

  // =========================================================================
  // Finding #8: Session Revocation & Access/Refresh Token Separation
  // =========================================================================
  describe("Finding #8: Session Revocation & Token Separation", () => {
    test("admin logout blacklists refreshToken so it cannot be reused on /auth/refresh", async () => {
      await db.run("DELETE FROM rate_limits");
      const refreshJti = crypto.randomUUID();
      const adminRefreshToken = await sign(
        {
          sub: superadminId,
          email: superadminEmail,
          role: "superadmin",
          typ: "refresh",
          ver: 0,
          jti: refreshJti,
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        refreshSecretKey
      );

      const logoutRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/auth/logout", {
          method: "POST",
          headers: {
            Cookie: `refreshToken=${adminRefreshToken}`,
          },
        })
      );
      expect(logoutRes.status).toBe(200);

      // Refresh token must now be blacklisted in DB
      const row = await db
        .query("SELECT 1 FROM refresh_token_blacklist WHERE jti_token = ?")
        .get(refreshJti);
      expect(row).not.toBeNull();

      // Reusing the logged-out refresh token must fail with 401
      const refreshRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/auth/refresh", {
          method: "POST",
          headers: {
            Cookie: `refreshToken=${adminRefreshToken}`,
            "x-forwarded-for": `sec4-logout-refresh-${Date.now()}`,
          },
        })
      );
      expect(refreshRes.status).toBe(401);
    });

    test("member refresh checks blacklist and rejects reused/logged-out refresh token", async () => {
      await db.run("DELETE FROM rate_limits");
      const memberRefreshJti = crypto.randomUUID();
      const memberRefreshToken = await sign(
        {
          sub: memberAId,
          email: `${memberAId}@example.com`,
          role: "member",
          typ: "refresh",
          jti: memberRefreshJti,
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        refreshSecretKey
      );

      // First refresh succeeds and blacklists old jti
      const first = await server.fetch(
        new NativeRequest("http://localhost/api/v1/member-auth/refresh", {
          method: "POST",
          headers: {
            Cookie: `memberRefreshToken=${memberRefreshToken}`,
            "x-forwarded-for": `sec4-mem-ref1-${Date.now()}`,
          },
        })
      );
      expect(first.status).toBe(200);
      const firstJson = (await first.json()) as any;
      const newAccessDecoded = decode(firstJson.data.token);
      expect(newAccessDecoded.payload.typ).toBe("access");

      // Reusing the rotated refresh token must fail with 401
      const second = await server.fetch(
        new NativeRequest("http://localhost/api/v1/member-auth/refresh", {
          method: "POST",
          headers: {
            Cookie: `memberRefreshToken=${memberRefreshToken}`,
            "x-forwarded-for": `sec4-mem-ref2-${Date.now()}`,
          },
        })
      );
      expect(second.status).toBe(401);

      // Logout must also blacklist member refresh token
      const logoutJti = crypto.randomUUID();
      const logoutRefreshToken = await sign(
        {
          sub: memberAId,
          email: `${memberAId}@example.com`,
          role: "member",
          typ: "refresh",
          jti: logoutJti,
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        refreshSecretKey
      );
      const logoutRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/member-auth/logout", {
          method: "POST",
          headers: {
            Cookie: `memberRefreshToken=${logoutRefreshToken}`,
          },
        })
      );
      expect(logoutRes.status).toBe(200);

      const afterLogout = await server.fetch(
        new NativeRequest("http://localhost/api/v1/member-auth/refresh", {
          method: "POST",
          headers: {
            Cookie: `memberRefreshToken=${logoutRefreshToken}`,
            "x-forwarded-for": `sec4-mem-ref3-${Date.now()}`,
          },
        })
      );
      expect(afterLogout.status).toBe(401);
    });

    test("refresh tokens cannot be used as Bearer access tokens and access tokens cannot refresh", async () => {
      const refreshSignedWithRefreshSecret = await sign(
        {
          sub: superadminId,
          email: superadminEmail,
          role: "superadmin",
          typ: "refresh",
          ver: 0,
          jti: crypto.randomUUID(),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        refreshSecretKey
      );
      const res1 = await server.fetch(
        new NativeRequest("http://localhost/api/v1/stats", {
          headers: { Authorization: `Bearer ${refreshSignedWithRefreshSecret}` },
        })
      );
      expect(res1.status).toBe(401);

      // Even if a token with typ=refresh were signed with access secretKey, middleware must still reject it
      const refreshWithAccessSecret = await sign(
        {
          sub: superadminId,
          email: superadminEmail,
          role: "superadmin",
          typ: "refresh",
          ver: 0,
          jti: crypto.randomUUID(),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        secretKey
      );
      const res2 = await server.fetch(
        new NativeRequest("http://localhost/api/v1/stats", {
          headers: { Authorization: `Bearer ${refreshWithAccessSecret}` },
        })
      );
      expect(res2.status).toBe(401);

      // Member access token cannot be used on /member-auth/refresh
      const res3 = await server.fetch(
        new NativeRequest("http://localhost/api/v1/member-auth/refresh", {
          method: "POST",
          headers: {
            Cookie: `memberRefreshToken=${memberAToken}`,
            "x-forwarded-for": `sec4-cross-typ-${Date.now()}`,
          },
        })
      );
      expect(res3.status).toBe(401);
    });

    test("changing admin role immediately revokes existing access and refresh tokens", async () => {
      await db.run("DELETE FROM rate_limits");
      // Ensure superadmin has latest token_version (since earlier test may have bumped it on reuse)
      const superRow = await db
        .query("SELECT token_version FROM admins WHERE id = ?")
        .get<{ token_version: number }>(superadminId);
      const freshSuperToken = await sign(
        {
          sub: superadminId,
          email: superadminEmail,
          role: "superadmin",
          typ: "access",
          ver: Number(superRow?.token_version ?? 0),
          jti: crypto.randomUUID(),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        secretKey
      );

      // Target admin logs in to get valid access token
      const loginRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": `sec4-role-login-${Date.now()}`,
          },
          body: JSON.stringify({ email: adminTargetEmail, password: passwordPlain }),
        })
      );
      expect(loginRes.status).toBe(200);
      const loginJson = (await loginRes.json()) as any;
      const targetAccessToken = loginJson.data.token as string;
      const targetRefreshToken = await sign(
        {
          sub: adminTargetId,
          email: adminTargetEmail,
          role: "admin",
          typ: "refresh",
          ver: 0,
          jti: crypto.randomUUID(),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        refreshSecretKey
      );

      // Before role change, access token works
      const beforeRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/stats", {
          headers: { Authorization: `Bearer ${targetAccessToken}` },
        })
      );
      expect(beforeRes.status).toBe(200);

      // Superadmin demotes target admin to viewer
      const roleRes = await server.fetch(
        new NativeRequest(`http://localhost/api/v1/admins/${adminTargetId}`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${freshSuperToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ role: "viewer" }),
        })
      );
      expect(roleRes.status).toBe(200);

      // Existing access token must immediately fail with 401
      const afterAccessRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/stats", {
          headers: { Authorization: `Bearer ${targetAccessToken}` },
        })
      );
      expect(afterAccessRes.status).toBe(401);

      // Existing refresh token must also fail with 401
      const afterRefreshRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/auth/refresh", {
          method: "POST",
          headers: {
            Cookie: `refreshToken=${targetRefreshToken}`,
            "x-forwarded-for": `sec4-role-refresh-${Date.now()}`,
          },
        })
      );
      expect(afterRefreshRes.status).toBe(401);
    });

    test("deleting admin immediately revokes existing access and refresh tokens", async () => {
      await db.run("DELETE FROM rate_limits");
      const superRow = await db
        .query("SELECT token_version FROM admins WHERE id = ?")
        .get<{ token_version: number }>(superadminId);
      const freshSuperToken = await sign(
        {
          sub: superadminId,
          email: superadminEmail,
          role: "superadmin",
          typ: "access",
          ver: Number(superRow?.token_version ?? 0),
          jti: crypto.randomUUID(),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        secretKey
      );

      const loginRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": `sec4-del-login-${Date.now()}`,
          },
          body: JSON.stringify({ email: adminDelEmail, password: passwordPlain }),
        })
      );
      expect(loginRes.status).toBe(200);
      const loginJson = (await loginRes.json()) as any;
      const delAccessToken = loginJson.data.token as string;
      const delRefreshToken = await sign(
        {
          sub: adminDelId,
          email: adminDelEmail,
          role: "admin",
          typ: "refresh",
          ver: 0,
          jti: crypto.randomUUID(),
          exp: Math.floor(Date.now() / 1000) + 3600,
        },
        refreshSecretKey
      );

      // Before deletion, access token works
      const beforeRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/stats", {
          headers: { Authorization: `Bearer ${delAccessToken}` },
        })
      );
      expect(beforeRes.status).toBe(200);

      // Superadmin deletes the admin
      const delRes = await server.fetch(
        new NativeRequest(`http://localhost/api/v1/admins/${adminDelId}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${freshSuperToken}` },
        })
      );
      expect(delRes.status).toBe(200);

      // Deleted admin's access token must immediately fail with 401
      const afterAccessRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/stats", {
          headers: { Authorization: `Bearer ${delAccessToken}` },
        })
      );
      expect(afterAccessRes.status).toBe(401);

      // Deleted admin's refresh token must also fail with 401
      const afterRefreshRes = await server.fetch(
        new NativeRequest("http://localhost/api/v1/auth/refresh", {
          method: "POST",
          headers: {
            Cookie: `refreshToken=${delRefreshToken}`,
            "x-forwarded-for": `sec4-del-refresh-${Date.now()}`,
          },
        })
      );
      expect(afterRefreshRes.status).toBe(401);
    });
  });
});
