-- Apps and partners as kinds of organisation, how we stand with each of them
-- and with the people in them, a ledger for paid lookups, and the tables the
-- MCP connection's OAuth flow writes to.
--
-- Additive throughout. Every existing company stays a COMPANY with no
-- relationship recorded, because nothing in the old schema says otherwise and
-- guessing it from email volume is the thing this repo does not do.
-- CreateEnum
CREATE TYPE "CompanyKind" AS ENUM ('COMPANY', 'APP', 'PARTNER');

-- CreateEnum
CREATE TYPE "OrgRelationship" AS ENUM ('NONE', 'TALKING', 'ACTIVE', 'DORMANT', 'ENDED');

-- CreateEnum
CREATE TYPE "PersonalRelationship" AS ENUM ('AWARE', 'MET', 'WARM', 'CLOSE');

-- AlterTable
ALTER TABLE "appSetting" ADD COLUMN     "tregDailyCapCents" INTEGER;

-- AlterTable
ALTER TABLE "company" ADD COLUMN     "kind" "CompanyKind" NOT NULL DEFAULT 'COMPANY',
ADD COLUMN     "relationship" "OrgRelationship" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "relationshipNote" TEXT;

-- CreateTable
CREATE TABLE "oauthApplication" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "icon" TEXT,
    "metadata" TEXT,
    "clientId" TEXT NOT NULL,
    "clientSecret" TEXT,
    "redirectUrls" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "disabled" BOOLEAN DEFAULT false,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "oauthApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauthAccessToken" (
    "id" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "refreshTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT,
    "scopes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "oauthAccessToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauthConsent" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scopes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "consentGiven" BOOLEAN NOT NULL,

    CONSTRAINT "oauthConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appProfile" (
    "companyId" TEXT NOT NULL,
    "appStoreId" TEXT,
    "appStoreUrl" TEXT,
    "developerName" TEXT,
    "category" TEXT,
    "price" TEXT,
    "version" TEXT,
    "rating" DOUBLE PRECISION,
    "ratingCount" INTEGER,
    "releasedAt" TIMESTAMP(3),
    "updatedOnStoreAt" TIMESTAMP(3),
    "monthlyRevenueUsd" INTEGER,
    "monthlyRevenueSource" TEXT,
    "monthlyRevenueAsOf" TIMESTAMP(3),
    "candidates" JSONB,
    "checkedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appProfile_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
CREATE TABLE "contactAffiliation" (
    "contactId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "title" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contactAffiliation_pkey" PRIMARY KEY ("contactId","companyId")
);

-- CreateTable
CREATE TABLE "contactRelationship" (
    "contactId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "strength" "PersonalRelationship" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contactRelationship_pkey" PRIMARY KEY ("contactId","userId")
);

-- CreateTable
CREATE TABLE "vendorSpend" (
    "id" TEXT NOT NULL,
    "vendor" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "costMicro" INTEGER NOT NULL,
    "settled" BOOLEAN NOT NULL DEFAULT false,
    "callId" TEXT,
    "contactId" TEXT,
    "companyId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendorSpend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "oauthApplication_userId_idx" ON "oauthApplication"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "oauthApplication_clientId_key" ON "oauthApplication"("clientId");

-- CreateIndex
CREATE INDEX "oauthAccessToken_clientId_idx" ON "oauthAccessToken"("clientId");

-- CreateIndex
CREATE INDEX "oauthAccessToken_userId_idx" ON "oauthAccessToken"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "oauthAccessToken_accessToken_key" ON "oauthAccessToken"("accessToken");

-- CreateIndex
CREATE UNIQUE INDEX "oauthAccessToken_refreshToken_key" ON "oauthAccessToken"("refreshToken");

-- CreateIndex
CREATE INDEX "oauthConsent_clientId_idx" ON "oauthConsent"("clientId");

-- CreateIndex
CREATE INDEX "oauthConsent_userId_idx" ON "oauthConsent"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "appProfile_appStoreId_key" ON "appProfile"("appStoreId");

-- CreateIndex
CREATE INDEX "appProfile_monthlyRevenueUsd_idx" ON "appProfile"("monthlyRevenueUsd");

-- CreateIndex
CREATE INDEX "contactAffiliation_companyId_idx" ON "contactAffiliation"("companyId");

-- CreateIndex
CREATE INDEX "contactRelationship_userId_idx" ON "contactRelationship"("userId");

-- CreateIndex
CREATE INDEX "vendorSpend_vendor_createdAt_idx" ON "vendorSpend"("vendor", "createdAt");

-- CreateIndex
CREATE INDEX "agentTask_companyId_idx" ON "agentTask"("companyId");

-- CreateIndex
CREATE INDEX "company_kind_createdAt_idx" ON "company"("kind", "createdAt");

-- AddForeignKey
ALTER TABLE "oauthApplication" ADD CONSTRAINT "oauthApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauthAccessToken" ADD CONSTRAINT "oauthAccessToken_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauthApplication"("clientId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauthAccessToken" ADD CONSTRAINT "oauthAccessToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauthConsent" ADD CONSTRAINT "oauthConsent_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "oauthApplication"("clientId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauthConsent" ADD CONSTRAINT "oauthConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appProfile" ADD CONSTRAINT "appProfile_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contactAffiliation" ADD CONSTRAINT "contactAffiliation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contactAffiliation" ADD CONSTRAINT "contactAffiliation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contactRelationship" ADD CONSTRAINT "contactRelationship_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contactRelationship" ADD CONSTRAINT "contactRelationship_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

