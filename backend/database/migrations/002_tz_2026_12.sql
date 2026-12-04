-- Доработки по ТЗ (декабрь 2026): профбилеты, двухэтапное рассмотрение матпомощи, архив документов.
-- Существующие данные не удаляются: только новые таблицы и новые столбцы.

-- Уникальные номера профбилетов: номер = id строки, дополненный нулями до 9 цифр (000000001).
-- AUTO_INCREMENT гарантирует, что два одновременных запроса не получат один номер.
CREATE TABLE ticket_numbers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Матпомощь: профком отправляет заявку в горком, горком одобряет или отказывает
ALTER TABLE requests ADD COLUMN petition TEXT NULL;
ALTER TABLE requests ADD COLUMN sent_at DATETIME NULL;
ALTER TABLE requests ADD COLUMN sent_by INT UNSIGNED NULL;
ALTER TABLE requests ADD COLUMN decided_at DATETIME NULL;
ALTER TABLE requests ADD COLUMN decided_by INT UNSIGNED NULL;
ALTER TABLE requests ADD COLUMN reject_reason VARCHAR(500) NULL;
CREATE INDEX idx_requests_user_aid ON requests(user_id, type, aid_type);

-- Архив документов: загруженные файлы (PDF, DOC, DOCX) и документы, сохранённые из конструктора
CREATE TABLE archive_documents (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  scope_type VARCHAR(16) NOT NULL,
  scope_id INT UNSIGNED NULL,
  category VARCHAR(32) NOT NULL,
  title VARCHAR(255) NOT NULL,
  doc_date DATE NULL,
  file_id INT UNSIGNED NOT NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'upload',
  template VARCHAR(32) NULL,
  data_json MEDIUMTEXT NULL,
  created_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL,
  deleted_at DATETIME NULL,
  FOREIGN KEY (file_id) REFERENCES files(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX idx_archive_scope ON archive_documents(scope_type, scope_id, deleted_at);
