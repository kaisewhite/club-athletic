ALTER TABLE "Shuttle" ADD COLUMN "dropoffManifest" JSONB;
ALTER TABLE "Trip" ADD COLUMN "shuttleFareUsdCents" INTEGER;

UPDATE "Trip" SET "shuttleFareUsdCents" = 12500 WHERE "seedKey" = 'meribel-2027';

UPDATE "Shuttle" AS shuttle
SET "seats" = 49,
    "dropoffManifest" = '{
      "269 Rte de l''Altiport": {"chalet": "Chalet Falcon", "passengers": 19},
      "181 Imp. des Fontaines": {"chalet": "Chalet Chouette", "passengers": 14}
    }'::jsonb
FROM "Trip" AS trip
WHERE shuttle."tripId" = trip."id"
  AND trip."seedKey" = 'meribel-2027'
  AND shuttle."direction" = 'INBOUND';
