#!/usr/bin/env python3
"""Справочники KasipodakSystem: backend/database/seeds/reference.json -> assets/reference.js.

  python3 tools/build_reference.py                       # только пересобрать assets/reference.js
  python3 tools/build_reference.py --positions FILE.xlsx # обновить должности из Excel заказчика

Должности берутся из листов-реестров Excel (6 листов: «Управленческий персонал» … «Неквалифицированные
рабочие»). Строка с одним значением без категории — подгруппа (ПЕДАГОГИ, МЕДИЦИНСКИЙ ПЕРСОНАЛ…).
Названия не сокращаются и не придумываются; повтор одной и той же должности внутри реестра и подгруппы
пропускается. id существующих должностей сохраняются (по реестру + подгруппе + названию), новые получают
следующий свободный id — так справочник можно расширять, не ломая профили. После обновления на сервере:
php backend/bin/migrate.php (должности обновятся по id).
"""
import json, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SEED = ROOT / 'backend/database/seeds/reference.json'
JS = ROOT / 'assets/reference.js'


def positions_from_xlsx(path, ref):
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    old = {(p['category_id'], (p.get('group') or '').lower(), p['name']): p['id'] for p in ref['positions']}
    next_id = max(old.values(), default=0) + 1
    out, seen = [], set()
    for cat in ref['position_categories']:
        if cat['name_ru'] not in wb.sheetnames:
            sys.exit(f'В файле нет листа «{cat["name_ru"]}»')
        group = None
        for row in wb[cat['name_ru']].iter_rows(min_row=2, values_only=True):
            vals = [str(v).strip() for v in row if v is not None and str(v).strip()]
            if not vals:
                continue
            if len(vals) == 1:  # заголовок подгруппы
                group = vals[0].capitalize()
                continue
            name = vals[0]
            key = (cat['id'], (group or '').lower(), name)
            if key in seen:
                continue
            seen.add(key)
            pid = old.get(key)
            if pid is None:
                pid, next_id = next_id, next_id + 1
            out.append({'id': pid, 'name': name, 'category_id': cat['id'], 'group': group})
    return out


def main():
    ref = json.loads(SEED.read_text(encoding='utf-8'))
    if '--positions' in sys.argv:
        ref['positions'] = positions_from_xlsx(sys.argv[sys.argv.index('--positions') + 1], ref)
        print('должностей:', len(ref['positions']))
    SEED.write_text(json.dumps(ref, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    JS.write_text('/* Справочники (сгенерировано из документов профсоюза). Источник: backend/database/seeds/reference.json */\n'
                  'window.KS_REF = ' + json.dumps(ref, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    print('готово:', JS.relative_to(ROOT))


if __name__ == '__main__':
    main()
