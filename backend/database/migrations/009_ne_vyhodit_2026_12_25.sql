-- 25.12.2026: «Не выходить из системы» — вход на 30 дней; без отметки сеанс закрывается через 12 часов бездействия
ALTER TABLE sessions ADD remember INT NOT NULL DEFAULT 0;
