-- Поправки 16.12: порядок должностей как в справочнике (новый перечень должностей учителей вместо «Учителя всех специальностей»).
ALTER TABLE positions ADD COLUMN sort_order INT NOT NULL DEFAULT 0;
