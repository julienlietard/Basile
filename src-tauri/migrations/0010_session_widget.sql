-- Home page widget for the current play session, right after the profile.
UPDATE dashboard_widgets SET position = position + 1 WHERE position >= 1;
INSERT INTO dashboard_widgets (widget_key, position, enabled, updated_at)
VALUES ('session', 1, 1, '2026-12-09T00:00:00Z');
