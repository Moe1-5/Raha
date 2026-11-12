BEGIN;
DO $guard$
BEGIN
  IF current_database()<>'raha_review' THEN RAISE EXCEPTION 'Only isolated raha_review may be changed'; END IF;
  PERFORM 1 FROM site_media WHERE slot='hero' AND language='ar'
    AND photos->0->>'src'='/v1/hotel-images/a99dfcbd-6484-43a2-9892-bc35290e5aa7' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The selected test hero has changed; refusing to overwrite another choice'; END IF;
END $guard$;
INSERT INTO audit_events(actor_user_id,action,target_type,target_id,details)
SELECT updated_by,'dev.restore_production_hero','site_media','hero:ar',
  jsonb_build_object('previousPhotos',photos,'previousUpdatedAt',updated_at,'reason','User requested removal of the manually uploaded test image; file retained')
FROM site_media WHERE slot='hero' AND language='ar';
UPDATE site_media SET photos='[{"src":"/assets/production-posters/verta-ar.png","label":["فندق فيرتا المحبس","Verta Hotel Mahbas","Verta Hotel Mahbas"]}]',updated_at=clock_timestamp()
WHERE slot='hero' AND language='ar';
COMMIT;
