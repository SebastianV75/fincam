CREATE UNIQUE INDEX "Account_single_primary_per_user_idx"
ON "Account" ("userId")
WHERE "isPrimary" = true;
