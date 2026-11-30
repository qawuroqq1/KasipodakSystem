-- KasipodakSystem — схема базы данных (MySQL 8 / MariaDB 10.5+, utf8mb4)
-- Применяется командой: php bin/migrate.php
-- Индексы вынесены в отдельные CREATE INDEX, чтобы схему можно было проверить и на SQLite.

CREATE TABLE schema_migrations (
  version VARCHAR(64) NOT NULL PRIMARY KEY,
  applied_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- Справочники
CREATE TABLE position_categories (
  id INT UNSIGNED NOT NULL PRIMARY KEY,
  code VARCHAR(4) NOT NULL,
  name_ru VARCHAR(120) NOT NULL,
  name_kz VARCHAR(120) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE positions (
  id INT UNSIGNED NOT NULL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  group_label VARCHAR(120) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  FOREIGN KEY (category_id) REFERENCES position_categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE organization_types (
  id INT UNSIGNED NOT NULL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  sort INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Административно-территориальная структура: область / город республиканского значения → город → район.
-- path = '/1/4/9/' — материализованный путь для быстрой проверки «входит ли объект в зону доступа».
CREATE TABLE territories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  parent_id INT UNSIGNED NULL,
  level VARCHAR(16) NOT NULL,          -- region | city | district
  kind VARCHAR(32) NOT NULL,           -- oblast | city_republican | city_regional | city_district | district
  name VARCHAR(190) NOT NULL,
  path VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (parent_id) REFERENCES territories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_territories_parent ON territories(parent_id);
CREATE INDEX idx_territories_path ON territories(path);

-- Организации образования, у каждой может быть первичная профсоюзная организация (ППО)
CREATE TABLE organizations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  short_name VARCHAR(190) NULL,
  type_id INT UNSIGNED NOT NULL,
  territory_id INT UNSIGNED NOT NULL,
  bin VARCHAR(12) NULL,
  address VARCHAR(255) NULL,
  has_ppo TINYINT(1) NOT NULL DEFAULT 1,
  ppo_founded_at DATE NULL,
  dues_percent DECIMAL(4,2) NOT NULL DEFAULT 1.00,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  FOREIGN KEY (type_id) REFERENCES organization_types(id),
  FOREIGN KEY (territory_id) REFERENCES territories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_org_territory ON organizations(territory_id);
CREATE INDEX idx_org_name ON organizations(name);
CREATE UNIQUE INDEX uq_org_bin ON organizations(bin);

-- ---------------------------------------------------------------- Пользователи
CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  is_blocked TINYINT(1) NOT NULL DEFAULT 0,
  blocked_reason VARCHAR(255) NULL,
  failed_logins INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  last_login_at DATETIME NULL,
  password_changed_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX uq_users_email ON users(email);
CREATE UNIQUE INDEX uq_users_phone ON users(phone);

-- Профиль члена профсоюза. «Персонал по реестру» не хранится отдельно — он определяется категорией должности.
CREATE TABLE user_profiles (
  user_id INT UNSIGNED NOT NULL PRIMARY KEY,
  last_name VARCHAR(100) NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  middle_name VARCHAR(100) NULL,
  birth_date DATE NOT NULL,
  organization_id INT UNSIGNED NULL,
  position_id INT UNSIGNED NULL,
  member_status VARCHAR(16) NOT NULL DEFAULT 'pending',   -- pending | active | left | rejected
  ticket_number VARCHAR(20) NULL,                          -- профбилет: выдаётся один раз и остаётся за человеком
  union_joined_at DATE NULL,                               -- дата ПЕРВОГО вступления в Профсоюз (непрерывность стажа)
  joined_current_at DATE NULL,                             -- дата вступления в текущую ППО
  left_at DATE NULL,
  previous_member TINYINT(1) NOT NULL DEFAULT 0,
  previous_ticket VARCHAR(20) NULL,                        -- заявленный при регистрации номер прежнего билета (проверяет профком)
  dues_deduction TINYINT(1) NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (position_id) REFERENCES positions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_profiles_org ON user_profiles(organization_id);
CREATE INDEX idx_profiles_status ON user_profiles(member_status);
CREATE UNIQUE INDEX uq_profiles_ticket ON user_profiles(ticket_number);

CREATE TABLE membership_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  organization_id INT UNSIGNED NULL,
  event VARCHAR(32) NOT NULL,            -- applied | joined | transferred | left | rejected | rejoined
  note VARCHAR(255) NULL,
  actor_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_mh_user ON membership_history(user_id);

-- ---------------------------------------------------------------- Роли и права
CREATE TABLE roles (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  level INT NOT NULL DEFAULT 0,          -- для защиты от эскалации: назначать можно только роли ниже своей
  scope_type VARCHAR(16) NOT NULL,       -- global | territory | organization
  is_system TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX uq_roles_code ON roles(code);

CREATE TABLE permissions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(190) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX uq_permissions_code ON permissions(code);

CREATE TABLE role_permissions (
  role_id INT UNSIGNED NOT NULL,
  permission_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Назначение роли пользователю в конкретной зоне: вся система / территория / организация
CREATE TABLE user_roles (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  role_id INT UNSIGNED NOT NULL,
  scope_type VARCHAR(16) NOT NULL,
  scope_id INT UNSIGNED NULL,
  granted_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_user_roles_user ON user_roles(user_id);

-- ---------------------------------------------------------------- Сессии и безопасность
CREATE TABLE sessions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME NOT NULL,
  last_seen_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX uq_sessions_token ON sessions(token_hash);

CREATE TABLE password_resets (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  created_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX uq_resets_token ON password_resets(token_hash);

CREATE TABLE rate_limits (
  bucket VARCHAR(120) NOT NULL PRIMARY KEY,
  hits INT NOT NULL,
  window_start DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_logs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  action VARCHAR(64) NOT NULL,
  entity VARCHAR(64) NULL,
  entity_id INT UNSIGNED NULL,
  details TEXT NULL,
  ip VARCHAR(45) NULL,
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_audit_created ON audit_logs(created_at);
CREATE INDEX idx_audit_user ON audit_logs(user_id);

-- ---------------------------------------------------------------- Финансы
-- Учёт ведётся по «кассе» конкретного подразделения: ППО (organization) или территории (город/республика).
CREATE TABLE financial_categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  type VARCHAR(8) NOT NULL,              -- income | expense
  name VARCHAR(120) NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE financial_transactions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  unit_type VARCHAR(16) NOT NULL,        -- organization | territory | global
  unit_id INT UNSIGNED NULL,
  type VARCHAR(8) NOT NULL,              -- income | expense
  amount DECIMAL(14,2) NOT NULL,
  op_date DATE NOT NULL,
  category_id INT UNSIGNED NOT NULL,
  purpose VARCHAR(255) NOT NULL,
  comment TEXT NULL,
  created_by INT UNSIGNED NOT NULL,
  updated_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  deleted_at DATETIME NULL,
  FOREIGN KEY (category_id) REFERENCES financial_categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_fin_unit ON financial_transactions(unit_type, unit_id, op_date);

-- ---------------------------------------------------------------- Заявки (матпомощь и заявления)
CREATE TABLE requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  organization_id INT UNSIGNED NULL,
  type VARCHAR(16) NOT NULL,             -- aid | dues | leave | rejoin
  aid_type VARCHAR(32) NULL,
  amount DECIMAL(14,2) NULL,
  reason TEXT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',  -- pending | review | approved | paid | rejected
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_requests_org ON requests(organization_id, status);
CREATE INDEX idx_requests_user ON requests(user_id);

CREATE TABLE request_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL,
  comment VARCHAR(500) NULL,
  actor_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Файлы: вложения заявок и документы ППО. Хранятся вне публичной папки, выдаются только через API.
CREATE TABLE files (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  owner_id INT UNSIGNED NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_path VARCHAR(255) NOT NULL,
  mime VARCHAR(100) NOT NULL,
  size INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE request_files (
  request_id INT UNSIGNED NOT NULL,
  file_id INT UNSIGNED NOT NULL,
  doc_label VARCHAR(255) NOT NULL,
  PRIMARY KEY (request_id, file_id),
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Документы: положения, коллективные договоры ППО, документы профкома
CREATE TABLE documents (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  scope_type VARCHAR(16) NOT NULL,       -- global | territory | organization
  scope_id INT UNSIGNED NULL,
  category VARCHAR(32) NOT NULL,         -- regulation | collective_agreement | aid_rules | committee
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  lang VARCHAR(2) NOT NULL DEFAULT 'ru',
  file_id INT UNSIGNED NULL,
  public_url VARCHAR(255) NULL,          -- для официальных документов, лежащих в статике сайта
  signed_at DATE NULL,                   -- КД: дата подписания
  reg_number VARCHAR(64) NULL,           -- КД: № регистрации в местной инспекции труда
  reg_date DATE NULL,                    -- КД: дата регистрации
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (file_id) REFERENCES files(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_documents_scope ON documents(scope_type, scope_id);

-- ---------------------------------------------------------------- Контент ППО
CREATE TABLE announcements (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  scope_type VARCHAR(16) NOT NULL,
  scope_id INT UNSIGNED NULL,
  title VARCHAR(255) NOT NULL,
  body TEXT NOT NULL,
  tag VARCHAR(64) NOT NULL,
  pinned TINYINT(1) NOT NULL DEFAULT 0,
  author_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_ann_scope ON announcements(scope_type, scope_id);

CREATE TABLE events (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  scope_type VARCHAR(16) NOT NULL,
  scope_id INT UNSIGNED NULL,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(64) NOT NULL,
  starts_at DATETIME NOT NULL,
  place VARCHAR(255) NOT NULL,
  description TEXT NULL,
  capacity INT NOT NULL DEFAULT 50,
  author_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_events_scope ON events(scope_type, scope_id, starts_at);

CREATE TABLE event_registrations (
  event_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (event_id, user_id),
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE proposals (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,         -- автор хранится всегда, при anon=1 он не раскрывается в API
  anon TINYINT(1) NOT NULL DEFAULT 0,
  text TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'new',
  reply TEXT NULL,
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_proposals_org ON proposals(organization_id);

CREATE TABLE proposal_votes (
  proposal_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (proposal_id, user_id),
  FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  text VARCHAR(500) NOT NULL,
  link VARCHAR(255) NULL,
  icon VARCHAR(32) NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_notif_user ON notifications(user_id, read_at);
