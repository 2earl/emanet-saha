-- Store OIDC subject and session ID on web sessions for OIDC Back-Channel Logout 1.0.
ALTER TABLE web_sessions ADD COLUMN oidc_sub TEXT;
ALTER TABLE web_sessions ADD COLUMN oidc_sid TEXT;
CREATE INDEX web_sessions_oidc ON web_sessions (oidc_sub, oidc_sid);
