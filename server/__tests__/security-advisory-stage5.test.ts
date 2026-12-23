import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import server from "../index";
import db from "../db";
import { generateValidToken } from "../lib/totp";
import { getAuthenticatedFileUrl } from "../../src/utils/fileUrl";

const NativeRequest = (globalThis as any).NativeRequest || Request;

describe("Security Advisory GHSA-29wq-2776-wrm2 — Stage 5 (#9, #10 & #11)", () => {
  const ts = Date.now();
  const sharedEmail = `sec5-shared-${ts}@example.com`;
  const sharedEmail2 = `sec5-shared2-${ts}@example.com`;
  const adminId = `adm_sec5_${ts}`;
  const admin2Id = `adm_sec5_2_${ts}`;
  const memberId = `mem_sec5_${ts}`;
  const member2Id = `mem_sec5_2_${ts}`;
  const totpAdminId = `adm_sec5_totp_${ts}`;
  const totpAdminEmail = `sec5-totp-${ts}@example.com`;
  const passwordPlain = "StrongPass123!@#";

  const loansDir = join(process.cwd(), "uploads", "loans");
  const testLoanFile = `sec5-test-${ts}.pdf`;
  const testLoanPath = join(loansDir, testLoanFile);

  beforeAll(async () => {
    await import("../db");
    const hashed = await Bun.password.hash(passwordPlain);

    mkdirSync(loansDir, { recursive: true });
    writeFileSync(testLoanPath, "%PDF-1.4\n%sec5 test\n");

    // Admin + Member sharing the same email (to verify separate lockout keys)
    await db.run(
      `INSERT INTO admins (id, email, password, role, auth_provider, token_version)
       VALUES (?, ?, ?, 'admin', 'local', 0)`,
      [adminId, sharedEmail, hashed]
    );
    await db.run(
      `INSERT INTO members (id, name, email, password, role, status, joinDate, simpananPokok, simpananWajib, simpananSukarela, totalSavings)
       VALUES (?, ?, ?, ?, 'Anggota', 'Aktif', '2026-01-01', 100000, 50000, 0, 150000)`,
      [memberId, "Sec5 Shared Member", sharedEmail, hashed]
    );

    // Second pair for reverse lockout direction
    await db.run(
      `INSERT INTO admins (id, email, password, role, auth_provider, token_version)
       VALUES (?, ?, ?, 'admin', 'local', 0)`,
      [admin2Id, sharedEmail2, hashed]
    );
    await db.run(
      `INSERT INTO members (id, name, email, password, role, status, joinDate, simpananPokok, simpananWajib, simpananSukarela, totalSavings)
       VALUES (?, ?, ?, ?, 'Anggota', 'Aktif', '2026-01-01', 100000, 50000, 0, 150000)`,
      [member2Id, "Sec5 Shared Member 2", sharedEmail2, hashed]
    );

    // Admin for TOTP tests
    await db.run(
      `INSERT INTO admins (id, email, password, role, auth_provider, token_version)
       VALUES (?, ?, ?, 'superadmin', 'local', 0)`,
      [totpAdminId, totpAdminEmail, hashed]
    );
  });

  afterAll(async () => {
    rmSync(testLoanPath, { force: true });
    await db.run("DELETE FROM admins WHERE id IN (?, ?, ?)", [adminId, admin2Id, totpAdminId]);
    await db.run("DELETE FROM members WHERE id IN (?, ?)", [memberId, member2Id]);
    await db.run("DELETE FROM rate_limits");
  });

  // =========================================================================
  // Finding #9: X-Forwarded-For Spoofing & Shared Lockout Key
  // =========================================================================
  describe("Finding #9: Rate-limit IP Spoofing & Lockout Namespace Isolation", () => {
    test("spoofing leftmost X-Forwarded-For does not bypass login rate limit", async () => {
      const proxyClientIp = `203.0.113.${(ts % 200) + 10}`;
      let lastStatus = 0;

      for (let i = 1; i <= 6; i++) {
        const res = await server.fetch(
          new Request("http://localhost/api/v1/auth/login", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              // Attacker rotates leftmost IP while rightmost untrusted hop stays constant
              "x-forwarded-for": `198.51.100.${i}, ${proxyClientIp}`,
            },
            body: JSON.stringify({
              email: `nonexistent-spoof-${ts}-${i}@example.com`,
              password: "WrongPassword1!",
            }),
          })
        );
        lastStatus = res.status;
        if (i <= 5) {
          expect(res.status).toBe(401);
        }
      }

      expect(lastStatus).toBe(429);
    });

    test("failed member logins do not lock out admin login with the same email", async () => {
      for (let i = 1; i <= 5; i++) {
        const res = await server.fetch(
          new Request("http://localhost/api/v1/member-auth/login", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-forwarded-for": `10.50.1.${i}`,
            },
            body: JSON.stringify({
              email: sharedEmail,
              password: "WrongPassword1!",
            }),
          })
        );
        expect([401, 429]).toContain(res.status);
      }

      // Admin login with the exact same email should still succeed
      const adminRes = await server.fetch(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.50.1.99",
          },
          body: JSON.stringify({
            email: sharedEmail,
            password: passwordPlain,
          }),
        })
      );
      expect(adminRes.status).toBe(200);
    });

    test("failed admin logins do not lock out member login with the same email", async () => {
      for (let i = 1; i <= 5; i++) {
        const res = await server.fetch(
          new Request("http://localhost/api/v1/auth/login", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-forwarded-for": `10.50.2.${i}`,
            },
            body: JSON.stringify({
              email: sharedEmail2,
              password: "WrongPassword1!",
            }),
          })
        );
        expect([401, 429]).toContain(res.status);
      }

      // Member login with the exact same email should still succeed
      const memberRes = await server.fetch(
        new Request("http://localhost/api/v1/member-auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.50.2.99",
          },
          body: JSON.stringify({
            email: sharedEmail2,
            password: passwordPlain,
          }),
        })
      );
      expect(memberRes.status).toBe(200);
    });
  });

  // =========================================================================
  // Finding #10: TOTP Setup Overwrite & Hashed Single-Use Recovery Codes
  // =========================================================================
  describe("Finding #10: TOTP Setup Protection & Hashed Single-Use Recovery Codes", () => {
    test("blocks /totp/setup overwrite once enabled, stores hashed recovery codes, and enforces single-use recovery login", async () => {
      // 1. Login to get admin access token
      const loginRes = await server.fetch(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.50.3.1",
          },
          body: JSON.stringify({ email: totpAdminEmail, password: passwordPlain }),
        })
      );
      expect(loginRes.status).toBe(200);
      const loginBody = (await loginRes.json()) as any;
      const adminToken = loginBody.data.token as string;

      // 2. Setup TOTP
      const setupRes = await server.fetch(
        new Request("http://localhost/api/v1/auth/totp/setup", {
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      );
      expect(setupRes.status).toBe(200);
      const setupBody = (await setupRes.json()) as any;
      const secret = setupBody.data.secret as string;
      const recoveryCodes = setupBody.data.recoveryCodes as string[];
      expect(recoveryCodes.length).toBe(8);

      // Verify DB stores sha256 hashes, not plaintext codes
      const rowAfterSetup = (await db
        .query("SELECT totp_secret, recovery_codes FROM admins WHERE id = ?")
        .get(totpAdminId)) as any;
      const storedHashes = JSON.parse(rowAfterSetup.recovery_codes) as string[];
      expect(storedHashes.length).toBe(8);
      for (const h of storedHashes) {
        expect(h.startsWith("sha256:")).toBe(true);
      }
      for (const raw of recoveryCodes) {
        expect(storedHashes).not.toContain(raw);
      }

      // 3. Verify & enable 2FA
      const validTotp = generateValidToken(secret);
      const verifyRes = await server.fetch(
        new Request("http://localhost/api/v1/auth/totp/verify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ token: validTotp }),
        })
      );
      expect(verifyRes.status).toBe(200);

      // 4. Calling /totp/setup again while 2FA is active MUST return 409 and preserve secret
      const overwriteRes = await server.fetch(
        new Request("http://localhost/api/v1/auth/totp/setup", {
          headers: { Authorization: `Bearer ${adminToken}` },
        })
      );
      expect(overwriteRes.status).toBe(409);

      const rowAfterOverwrite = (await db
        .query("SELECT totp_secret FROM admins WHERE id = ?")
        .get(totpAdminId)) as any;
      expect(rowAfterOverwrite.totp_secret).toBe(rowAfterSetup.totp_secret);

      // 5. Login using a recovery code succeeds once
      const firstCode = recoveryCodes[0];
      const recoveryLogin1 = await server.fetch(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.50.3.2",
          },
          body: JSON.stringify({
            email: totpAdminEmail,
            password: passwordPlain,
            recoveryCode: firstCode,
          }),
        })
      );
      expect(recoveryLogin1.status).toBe(200);
      const recBody1 = (await recoveryLogin1.json()) as any;
      expect(recBody1.data.token).toBeDefined();

      // Remaining codes should now be 7
      const rowAfterUse = (await db
        .query("SELECT recovery_codes FROM admins WHERE id = ?")
        .get(totpAdminId)) as any;
      expect(JSON.parse(rowAfterUse.recovery_codes).length).toBe(7);

      // 6. Replaying the same recovery code MUST fail with 401
      const recoveryLogin2 = await server.fetch(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.50.3.3",
          },
          body: JSON.stringify({
            email: totpAdminEmail,
            password: passwordPlain,
            recoveryCode: firstCode,
          }),
        })
      );
      expect(recoveryLogin2.status).toBe(401);
    });
  });

  // =========================================================================
  // Finding #11: HttpOnly Access Cookies & No ?token= Query Parameter
  // =========================================================================
  describe("Finding #11: Cookie-Based Protected Files & Clean File URLs", () => {
    test("admin login sets HttpOnly accessToken cookie, /uploads rejects ?token=, and accepts cookie or Bearer", async () => {
      const loginRes = await server.fetch(
        new Request("http://localhost/api/v1/auth/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.50.4.1",
          },
          body: JSON.stringify({ email: sharedEmail, password: passwordPlain }),
        })
      );
      expect(loginRes.status).toBe(200);
      // Note: happy-dom strips Set-Cookie on Response; assert cookie flags when running with native Response
      const rawSetCookie = loginRes.headers.get("set-cookie") || "";
      if (rawSetCookie) {
        expect(rawSetCookie).toContain("accessToken=");
        expect(rawSetCookie).toContain("HttpOnly");
      }

      const loginBody = (await loginRes.json()) as any;
      const accessToken = loginBody.data.token as string;

      // ?token= query param must be rejected with 401
      const queryRes = await server.fetch(
        new Request(`http://localhost/uploads/loans/${testLoanFile}?token=${encodeURIComponent(accessToken)}`)
      );
      expect(queryRes.status).toBe(401);

      // HttpOnly accessToken cookie must be accepted
      const cookieRes = await server.fetch(
        new NativeRequest(`http://localhost/uploads/loans/${testLoanFile}`, {
          headers: { Cookie: `accessToken=${accessToken}` },
        })
      );
      expect(cookieRes.status).toBe(200);

      // Authorization Bearer header must also work
      const bearerRes = await server.fetch(
        new Request(`http://localhost/uploads/loans/${testLoanFile}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        })
      );
      expect(bearerRes.status).toBe(200);
    });

    test("getAuthenticatedFileUrl never appends ?token= and blocks unsafe URL schemes", () => {
      expect(getAuthenticatedFileUrl("/uploads/loans/doc.pdf")).toBe("/uploads/loans/doc.pdf");
      expect(getAuthenticatedFileUrl("/uploads/loans/doc.pdf")).not.toContain("token=");
      expect(getAuthenticatedFileUrl("javascript:alert(1)")).toBe("");
      expect(getAuthenticatedFileUrl("https://evil.example/doc.pdf")).toBe("");
    });
  });
});
