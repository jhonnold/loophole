import { describe, expect, test } from "bun:test";
import { loadConfig } from "./config.ts";

const S3 = {
  S3_ENDPOINT: "http://localhost:3900",
  S3_REGION: "garage",
  S3_BUCKET: "loophole-dev",
  S3_ACCESS_KEY_ID: "key",
  S3_SECRET_ACCESS_KEY: "secret",
  PUBLIC_URL: "http://localhost:5173",
};

describe("loadConfig", () => {
  test("fills in defaults", () => {
    const config = loadConfig(S3);
    expect(config).toMatchObject({
      host: "127.0.0.1",
      port: 3000,
      databasePath: "data/loophole.sqlite",
      webDir: undefined,
      s3: {
        endpoint: "http://localhost:3900",
        region: "garage",
        bucket: "loophole-dev",
        accessKeyId: "key",
        secretAccessKey: "secret",
      },
      jobs: { generateTimeoutMs: 1_800_000, verifyTimeoutMs: 45_000 },
      maxPendingGenerations: 3,
      drainMs: 60_000,
      publicUrl: "http://localhost:5173",
      trustProxy: false,
      turnstile: {
        siteKey: "1x00000000000000000000AA",
        secretKey: "1x0000000000000000000000000000000AA",
      },
      smtp: {
        host: "localhost",
        port: 1025,
        secure: false,
        user: undefined,
        password: undefined,
        from: "Loophole <no-reply@loophole.localhost>",
      },
      sessionTtlMs: 30 * 24 * 60 * 60 * 1000,
      dailies: { seedSecret: "loophole-dev-daily-seed-secret", daysAhead: 3, stockMs: 60_000 },
      version: "dev",
      metrics: { host: "127.0.0.1", apiPort: 0, workerPort: 0 },
      photoImport: null,
    });
    expect(config.workerId).toContain(String(process.pid));
  });

  test("photo reading is on once it has a key; Compose's empty values count as unset", () => {
    expect(loadConfig({ ...S3, OPENROUTER_API_KEY: "" }).photoImport).toBeNull();
    expect(
      loadConfig({ ...S3, OPENROUTER_API_KEY: "k", PHOTO_MODEL: "", PHOTO_DAILY_LIMIT: "" })
        .photoImport,
    ).toMatchObject({ apiKey: "k", model: "deepseek/deepseek-v4.1-flash-1214", dailyLimit: 100 });
    expect(
      loadConfig({ ...S3, OPENROUTER_API_KEY: "k", PHOTO_MODEL: "a/b", PHOTO_DAILY_LIMIT: "5" })
        .photoImport,
    ).toMatchObject({ model: "a/b", dailyLimit: 5 });
  });

  test("reads overrides", () => {
    const config = loadConfig({
      ...S3,
      PORT: "8080",
      DATABASE_PATH: "/var/lib/loophole/db.sqlite",
      WEB_DIR: "apps/web/build",
      WORKER_ID: "w1",
      GENERATE_TIMEOUT_MS: "1000",
      MAX_PENDING_GENERATIONS: "5",
      WORKER_DRAIN_MS: "30000",
      APP_VERSION: "4f8cb61",
      METRICS_HOST: "0.0.0.0",
      API_METRICS_PORT: "9464",
      WORKER_METRICS_PORT: "9465",
    });
    expect(config).toMatchObject({
      port: 8080,
      databasePath: "/var/lib/loophole/db.sqlite",
      webDir: "apps/web/build",
      workerId: `w1-${process.pid}`,
      jobs: { generateTimeoutMs: 1000 },
      maxPendingGenerations: 5,
      drainMs: 30_000,
      version: "4f8cb61",
      metrics: { host: "0.0.0.0", apiPort: 9464, workerPort: 9465 },
    });
  });

  test("reads the account and mail settings", () => {
    const config = loadConfig({
      ...S3,
      PUBLIC_URL: "https://loophole.example/",
      TRUST_PROXY: "true",
      TURNSTILE_SITE_KEY: "site",
      TURNSTILE_SECRET_KEY: "secret",
      SMTP_HOST: "smtp.example",
      SMTP_PORT: "465",
      SMTP_SECURE: "true",
      SMTP_USER: "user",
      SMTP_PASSWORD: "pass",
      MAIL_FROM: "Loophole <hi@loophole.example>",
      DAILY_SEED_SECRET: "a-long-random-production-secret",
      DAILY_DAYS_AHEAD: "5",
    });
    expect(config).toMatchObject({
      publicUrl: "https://loophole.example",
      trustProxy: true,
      turnstile: { siteKey: "site", secretKey: "secret" },
      smtp: {
        host: "smtp.example",
        port: 465,
        secure: true,
        user: "user",
        password: "pass",
        from: "Loophole <hi@loophole.example>",
      },
      dailies: { seedSecret: "a-long-random-production-secret", daysAhead: 5 },
    });
  });

  test("SMTP_REQUIRE_TLS is optional and reads as a boolean", () => {
    expect(loadConfig(S3).smtp.requireTls).toBeUndefined();
    expect(loadConfig({ ...S3, SMTP_REQUIRE_TLS: "false" }).smtp.requireTls).toBe(false);
    expect(loadConfig({ ...S3, SMTP_REQUIRE_TLS: "true" }).smtp.requireTls).toBe(true);
  });

  test("refuses Turnstile's test secret for a site that isn't on localhost", () => {
    expect(() => loadConfig({ ...S3, PUBLIC_URL: "https://loophole.example" })).toThrow(
      /TURNSTILE_SECRET_KEY is Cloudflare's always-pass test key/,
    );
    expect(loadConfig({ ...S3, PUBLIC_URL: "http://127.0.0.1:4174" }).turnstile.secretKey).toBe(
      "1x0000000000000000000000000000000AA",
    );
  });

  test("refuses the development daily seed secret for a site that isn't on localhost", () => {
    const site = {
      ...S3,
      PUBLIC_URL: "https://loophole.example",
      TURNSTILE_SITE_KEY: "site",
      TURNSTILE_SECRET_KEY: "secret",
    };
    expect(() => loadConfig(site)).toThrow(/DAILY_SEED_SECRET is the development value/);
    expect(() => loadConfig({ ...site, DAILY_SEED_SECRET: "short" })).toThrow(/DAILY_SEED_SECRET/);
  });

  test("refuses every development default for a site that isn't on localhost, naming each", () => {
    let message = "";
    try {
      loadConfig({
        ...S3,
        S3_ACCESS_KEY_ID: "GK1a2b3c4d5e6f708192a3b4c5",
        PUBLIC_URL: "http://loophole.example",
      });
    } catch (err) {
      message = (err as Error).message;
    }
    for (const name of [
      "TURNSTILE_SECRET_KEY",
      "TURNSTILE_SITE_KEY",
      "DAILY_SEED_SECRET",
      "S3_ACCESS_KEY_ID",
      "PUBLIC_URL must be https",
      "SMTP_HOST",
      "MAIL_FROM",
    ]) {
      expect(message).toContain(name);
    }
  });

  test("a production site with its own settings starts", () => {
    const config = loadConfig({
      ...S3,
      PUBLIC_URL: "https://loophole.example",
      TURNSTILE_SITE_KEY: "site",
      TURNSTILE_SECRET_KEY: "secret",
      DAILY_SEED_SECRET: "a-long-random-production-secret",
      SMTP_HOST: "smtp.example",
      MAIL_FROM: "Loophole <hi@loophole.example>",
    });
    expect(config.publicUrl).toBe("https://loophole.example");
    expect(config.oidc).toBeNull();
  });

  describe("single sign-on", () => {
    const OIDC = {
      OIDC_ISSUER: "https://auth.example",
      OIDC_CLIENT_ID: "loophole",
      OIDC_CLIENT_SECRET: "s3cret",
    };

    test("is off without its settings, also when Compose passes them empty", () => {
      expect(loadConfig(S3).oidc).toBeNull();
      const empty = { OIDC_ISSUER: "", OIDC_CLIENT_ID: "", OIDC_CLIENT_SECRET: "", OIDC_NAME: "" };
      expect(loadConfig({ ...S3, ...empty }).oidc).toBeNull();
    });

    test("reads its settings and builds the redirect URI from PUBLIC_URL", () => {
      expect(loadConfig({ ...S3, PUBLIC_URL: "http://localhost:5173/", ...OIDC }).oidc).toEqual({
        issuer: "https://auth.example",
        clientId: "loophole",
        clientSecret: "s3cret",
        name: "Authelia",
        redirectUri: "http://localhost:5173/api/auth/oidc/callback",
      });
      expect(loadConfig({ ...S3, ...OIDC, OIDC_NAME: "Homelab" }).oidc?.name).toBe("Homelab");
    });

    test("refuses some of its settings without the others", () => {
      expect(() => loadConfig({ ...S3, OIDC_ISSUER: OIDC.OIDC_ISSUER })).toThrow(
        /needs all of OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET; only OIDC_ISSUER is set/,
      );
      expect(() => loadConfig({ ...S3, ...OIDC, OIDC_CLIENT_SECRET: "" })).toThrow(/needs all/);
    });

    test("refuses a plain-http issuer for a site that isn't on localhost", () => {
      expect(() =>
        loadConfig({
          ...S3,
          PUBLIC_URL: "https://loophole.example",
          ...OIDC,
          OIDC_ISSUER: "http://auth.example",
        }),
      ).toThrow(/OIDC_ISSUER must be https/);
    });
  });

  test("requires PUBLIC_URL: there is no default", () => {
    expect(() => loadConfig({ ...S3, PUBLIC_URL: undefined })).toThrow(/PUBLIC_URL/);
  });

  test("names every missing or bad setting", () => {
    expect(() => loadConfig({ PORT: "nope" })).toThrow(/PORT[\s\S]*S3_ENDPOINT/);
  });
});
