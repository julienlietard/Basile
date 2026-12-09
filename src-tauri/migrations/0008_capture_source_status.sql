-- The capture data source was created "enabled" whatever the setting: align it with the
-- capture option (off by default). From now on the setting keeps it in step.
UPDATE data_sources
SET status = CASE
        WHEN (SELECT value FROM user_settings WHERE key = 'capture_enabled') = 'true' THEN 'enabled'
        ELSE 'disabled'
    END
WHERE id = 'albion_capture';
