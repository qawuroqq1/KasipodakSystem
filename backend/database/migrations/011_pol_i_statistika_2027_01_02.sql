-- 02.01.2027: пол и декретный отпуск в карточке члена профсоюза (нужны для статистической формы № 1)
ALTER TABLE user_profiles ADD COLUMN gender CHAR(1) NULL;                    -- m | f
ALTER TABLE user_profiles ADD COLUMN on_leave TINYINT(1) NOT NULL DEFAULT 0; -- в декретном отпуске
