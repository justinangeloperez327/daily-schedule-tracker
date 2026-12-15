-- Substation trackers now have one row per substation, with the Excel
-- tracker's column groups stored in "details".
ALTER TABLE "ProjectTrackerItem" ADD COLUMN "details" JSONB NOT NULL DEFAULT '{}';

-- Remove the old fixed component rows (Door 1, Door 2, Grating Support,
-- Grating Panel) where nothing was ever entered. Rows with data are kept.
DELETE FROM "ProjectTrackerItem"
WHERE "trackerType" = 'substation'
  AND "code" IN ('SUB-DOOR-1', 'SUB-DOOR-2', 'SUB-GRATING-SUPPORT', 'SUB-GRATING-PANEL')
  AND "siteMeasurementDate" = '' AND "drawingToProductionDate" = '' AND "deliveryDate" = ''
  AND "installationDate" = '' AND "wirDate" = '' AND "wirStatus" = 'Not submitted'
  AND "wirReference" = '' AND "remarks" = '';
