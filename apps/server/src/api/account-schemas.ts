import { z } from "@hono/zod-openapi";

// Request and response bodies of the account, session and admin account routes (accounts.ts,
// admin-accounts.ts).

/**
 * ASCII letters and digits, and _ . -, with at least one letter or digit; 3 to 20 characters once
 * trimmed. ASCII only, so names that differ only in case, or look alike in another script, can't
 * pass for each other (DECISIONS, WT33 "Accounts by username, approved by an admin").
 */
const NewUsername = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_.-]{3,20}$/, "Use 3 to 20 of A–Z, 0–9, _ . or -.")
  .refine((name) => /[A-Za-z0-9]/.test(name), "Use at least one letter or digit.")
  .openapi({
    description:
      "3 to 20 of A–Z, a–z, 0–9, _ . or -, with at least one letter or digit. Public, and unique ignoring case.",
    example: "kuroneko",
  });

/** A username typed to find an account; one that can't exist just isn't found. */
const Username = z.string().trim().min(1).max(64);

/** Rules for a new password. Login takes any non-empty password up to the same length. */
const NewPassword = z.string().min(8).max(128).openapi({ description: "8 to 128 characters." });

const Password = z.string().min(1).max(128);

export const UserSchema = z
  .object({
    id: z.string(),
    username: z.string(),
    isAdmin: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .openapi("User", { description: "The logged-in player." });

export const SessionSchema = z
  .object({ user: z.union([UserSchema, z.null()]) })
  .openapi("Session", { description: "`user` is null when no one is logged in." });

export const AuthConfigSchema = z
  .object({
    photoImport: z
      .union([
        z.object({
          maxCells: z.int().openapi({ description: "The most cells a grid it reads may have." }),
        }),
        z.null(),
      ])
      .openapi({
        description:
          "Reading puzzles from photos (`/api/puzzle-photos`). Null when it isn't set up.",
      }),
  })
  .openapi("AuthConfig");

export const SignUpRequestSchema = z
  .strictObject({
    username: NewUsername,
    password: NewPassword,
    topic: z.string().max(1000).optional().openapi({
      description:
        "Leave it out. The form hides this field, so only a bot fills it in; such a sign-up gets the usual answer and is dropped.",
    }),
  })
  .openapi("SignUpRequest");

export const LogInRequestSchema = z
  .strictObject({ username: Username, password: Password })
  .openapi("LogInRequest");

export const ResetPasswordRequestSchema = z
  .strictObject({
    token: z
      .string()
      .min(1)
      .max(128)
      .openapi({ description: "The token from the reset link (after `#token=`)." }),
    password: NewPassword,
  })
  .openapi("ResetPasswordRequest");

export const DeleteAccountRequestSchema = z
  .strictObject({ password: Password })
  .openapi("DeleteAccountRequest");

export const SignupListSchema = z
  .object({
    items: z.array(
      z
        .object({
          id: z.string(),
          username: z.string(),
          createdAt: z.iso.datetime(),
        })
        .openapi("Signup"),
    ),
  })
  .openapi("SignupList");

export const CreateResetLinkRequestSchema = z
  .strictObject({ username: Username })
  .openapi("CreateResetLinkRequest");

export const ResetLinkSchema = z
  .object({
    username: z.string(),
    url: z.string().openapi({ description: "Opens the page that sets a new password." }),
    expiresAt: z.iso.datetime(),
  })
  .openapi("ResetLink");
