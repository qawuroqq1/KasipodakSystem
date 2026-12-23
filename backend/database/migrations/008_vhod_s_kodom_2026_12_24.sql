-- 24.12.2026: вход администраторов с кодом (Google Authenticator, запасной — код на почту)
ALTER TABLE users ADD totp_secret VARCHAR(255) NULL;
ALTER TABLE users ADD totp_enabled_at DATETIME NULL;
ALTER TABLE users ADD totp_last_step INT UNSIGNED NULL;

CREATE TABLE login_challenges (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  purpose VARCHAR(16) NOT NULL,
  ticket_hash CHAR(64) NOT NULL,
  code_hash CHAR(64) NULL,
  secret VARCHAR(255) NULL,
  attempts INT NOT NULL DEFAULT 0,
  mails INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX uq_login_challenges ON login_challenges(ticket_hash);

CREATE TABLE trusted_devices (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  created_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX uq_trusted_devices ON trusted_devices(token_hash);
