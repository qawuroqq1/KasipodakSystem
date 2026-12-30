-- 30.12.2026: документы, которые ППО отправляет в Горком: ходатайство о награждении, отчёт по финансам, акт ревизионной комиссии
CREATE TABLE ppo_submissions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kind VARCHAR(16) NOT NULL,               -- award | fin_report | fin_act
  organization_id INT UNSIGNED NOT NULL,
  subject_user_id INT UNSIGNED NULL,       -- кого представляют к награде
  title VARCHAR(255) NOT NULL,
  doc_year INT NULL,                       -- отчётный год финансовых документов
  doc_date DATE NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'draft', -- draft | sent | approved | rejected
  data_json TEXT NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  sent_at DATETIME NULL,
  sent_by INT UNSIGNED NULL,
  decided_at DATETIME NULL,
  decided_by INT UNSIGNED NULL,
  decision_comment VARCHAR(500) NULL,
  deleted_at DATETIME NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_ppo_sub_org ON ppo_submissions(organization_id, kind, status);
CREATE INDEX idx_ppo_sub_subject ON ppo_submissions(subject_user_id);

CREATE TABLE ppo_submission_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  submission_id INT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL,
  comment VARCHAR(500) NULL,
  actor_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_ppo_sub_hist ON ppo_submission_history(submission_id);

-- Председатель (руководитель) профорганизации: ему адресуют ходатайства
ALTER TABLE union_orgs ADD COLUMN head_name VARCHAR(190) NULL;
