-- Поправки заказчика от 14.12.2026: номера профбилетов «01 01 000001» — код Профсоюза, код региона, порядковый номер в регионе.
-- Счётчик ведётся отдельно по каждому префиксу (Профсоюз + регион).
CREATE TABLE ticket_seq (
  prefix VARCHAR(8) NOT NULL PRIMARY KEY,
  last_no INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
