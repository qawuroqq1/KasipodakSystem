-- Поправки заказчика от 18.12.2026.
-- 1) Профсоюзные организации выше ППО (Райком, Горком, Обком, ЦК, ФПРК) — отдельные субъекты со своей страницей
--    и двумя входами: Админ-1 (управление) и Админ-2 (только просмотр, для аппарата).
CREATE TABLE union_orgs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  level VARCHAR(16) NOT NULL,              -- central (ЦК) | oblast (Обком, в т.ч. Астана/Алматы/Шымкент) | city (Горком) | district (Райком)
  territory_id INT UNSIGNED NULL,          -- NULL — ЦК (вся республика)
  name VARCHAR(255) NOT NULL,              -- полное наименование: ОО «Профсоюз работников образования города Астаны»
  short_name VARCHAR(255) NULL,            -- как показывать в шапке и приветствии
  bin VARCHAR(12) NULL,
  kind_label VARCHAR(255) NULL,            -- «Вид организации»
  city VARCHAR(100) NULL,
  street VARCHAR(255) NULL,
  house VARCHAR(32) NULL,
  office VARCHAR(32) NULL,
  phone VARCHAR(32) NULL,
  email VARCHAR(190) NULL,
  member_since DATE NULL,                  -- дата начала членства в ЦК (для ЦК — пусто)
  member_text VARCHAR(500) NULL,           -- текст под номером (для ЦК — членство в ФПРК)
  logo_path VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_union_terr ON union_orgs(territory_id);

-- Учётная запись — «страница профорганизации», а не человек
ALTER TABLE users ADD COLUMN union_org_id INT UNSIGNED NULL;

-- 2) Место работы: офис, телефон и почта организации
ALTER TABLE organizations ADD COLUMN office VARCHAR(32) NULL;
ALTER TABLE organizations ADD COLUMN phone VARCHAR(32) NULL;
ALTER TABLE organizations ADD COLUMN email VARCHAR(190) NULL;

-- 3) Объявления: дата проведения (после неё объявление удаляется автоматически)
ALTER TABLE announcements ADD COLUMN event_date DATE NULL;

-- 4) Предложения идут на уровень выше: ЧП → ППО → Горком → ЦК → ФПРК
ALTER TABLE proposals ADD COLUMN to_type VARCHAR(16) NOT NULL DEFAULT 'organization';
ALTER TABLE proposals ADD COLUMN to_id INT UNSIGNED NULL;
ALTER TABLE proposals ADD COLUMN author_union_id INT UNSIGNED NULL;
UPDATE proposals SET to_id = organization_id WHERE to_type = 'organization' AND to_id IS NULL;

-- 5) Восстановление изменённых и удалённых ППО: снимок организации до каждого изменения
CREATE TABLE organization_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  organization_id INT UNSIGNED NOT NULL,
  action VARCHAR(16) NOT NULL,             -- update | delete | restore | revert
  snapshot TEXT NOT NULL,                  -- JSON-копия строки организации до изменения
  actor_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_orghist_org ON organization_history(organization_id);
