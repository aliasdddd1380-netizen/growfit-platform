-- Iranian privacy baseline: explicit consent, purpose transparency and deletion requests.
CREATE TABLE privacy_consents (
 account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 policy_version TEXT NOT NULL,
 accepted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 source TEXT NOT NULL DEFAULT 'web'
);
CREATE TABLE privacy_requests (
 id TEXT PRIMARY KEY NOT NULL,
 account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 request_type TEXT NOT NULL CHECK(request_type IN ('delete')),
 reason TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','rejected')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 handled_at TEXT
);
CREATE INDEX privacy_requests_account ON privacy_requests(account_id,created_at DESC);
CREATE UNIQUE INDEX privacy_one_pending_delete ON privacy_requests(account_id,request_type) WHERE status IN ('pending','processing');
