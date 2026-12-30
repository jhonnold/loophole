-- Single sign-on is gone (DECISIONS, WT33): nothing logs in through a provider's identity any more.
-- Accounts it made keep has_password = 0 until a password reset gives them one.
DROP TABLE identities;
