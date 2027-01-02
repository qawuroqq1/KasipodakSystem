#!/usr/bin/env python3
"""
Интеграционные тесты API KasipodakSystem.
Запуск: backend/tests/run.sh — поднимает PHP-сервер на SQLite, применяет миграции и прогоняет сценарии.
"""
import base64, hashlib, hmac, struct, subprocess, time
import re, json, os, re, sys, uuid, urllib.parse, urllib.request, urllib.error

BASE = os.environ.get('KS_API', 'http://127.0.0.1:8099/api')
MAIL_LOG = os.environ.get('KS_MAIL_LOG')
passed = failed = 0

def call(method, path, body=None, token=None, files=None, expect=None):
    url = BASE + urllib.parse.quote(path, safe='/?=&:%')
    headers = {}
    data = None
    if token: headers['Authorization'] = 'Bearer ' + token
    if files is not None:
        boundary = uuid.uuid4().hex
        parts = []
        for k, v in (body or {}).items():
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
        for field, (name, content, mime) in files.items():
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="{name}"\r\nContent-Type: {mime}\r\n\r\n'.encode() + content + b'\r\n')
        data = b''.join(parts) + f'--{boundary}--\r\n'.encode()
        headers['Content-Type'] = 'multipart/form-data; boundary=' + boundary
    elif body is not None:
        data = json.dumps(body).encode(); headers['Content-Type'] = 'application/json'
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read(); status = r.status; ctype = r.headers.get('Content-Type', '')
    except urllib.error.HTTPError as e:
        raw = e.read(); status = e.code; ctype = e.headers.get('Content-Type', '')
    res = json.loads(raw) if 'json' in ctype and raw else raw
    if expect is not None and status != expect:
        raise AssertionError(f'{method} {path}: ожидался {expect}, получен {status}: {res}')
    return status, res

def check(name, fn):
    global passed, failed
    try:
        fn(); passed += 1; print('  ✓', name)
    except Exception as e:
        failed += 1; print('  ✗', name, '—', repr(e)); import traceback, os; os.environ.get('KS_TB') and traceback.print_exc()

PDF = b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'
S = {}

def login(login_, pw='Secret123'):
    r = call('POST', '/auth/login', {'login': login_, 'password': pw}, expect=200)[1]
    if 'token' in r: return r['token']
    # ЦК, Горком и председатель ППО входят ещё и с кодом
    code = totp(S['totp'][login_]) if r['step'] == 'totp' else mail_code(login_)
    return call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': code}, expect=200)[1]['token']

def mail_code(email):
    log = open(MAIL_LOG, encoding='utf8').read()
    return re.findall(r'TO:' + re.escape(email) + r' SUBJ:Код[^\n]*\nКод для входа в ЦСП: (\d{6})', log)[-1]

def totp(secret, shift=0):
    k = base64.b32decode(secret); h = hmac.new(k, struct.pack('>Q', int(time.time()) // 30 + shift), hashlib.sha1).digest(); o = h[19] & 15
    return '%06d' % ((struct.unpack('>I', h[o:o + 4])[0] & 0x7fffffff) % 1000000)

def reg(email, phone, org, last, first, birth='1990-03-15', pos=None, **extra):
    ref = S['ref']
    pos = pos or next(p['id'] for p in ref['positions'] if p['name'] == 'Учитель математики')
    otype = S['org_types'][org]
    cat = next(p['category_id'] for p in ref['positions'] if p['id'] == pos)
    body = dict(last_name=last, first_name=first, middle_name='Тестовна', birth_date=birth, email=email, phone=phone, password='Secret123',
                organization_id=org, organization_type_id=otype, registry_category_id=cat, position_id=pos, consent=True, **extra)
    return call('POST', '/auth/register', body, expect=200)[1]

print('KasipodakSystem API tests →', BASE)

def t_health(): call('GET', '/health', expect=200)
check('сервер отвечает', t_health)

def t_ref():
    s, r = call('GET', '/ref', expect=200)
    assert len(r['positions']) == 272 and not any(p['name'] == 'Учителя всех специальностей' for p in r['positions']) and r['positions'][37]['name'] == 'Педагог группы предшкольной подготовки' and len(r['organization_types']) == 10 and len(r['aid_types']) == 4
    S['ref'] = r
check('справочники: 272 должности (учителя по предметам), 10 видов организаций, 4 вида помощи', t_ref)

def t_setup():
    S['rep'] = login('rep@test.kz')
    terr = call('GET', '/ref/territories', expect=200)[1]['items']
    astana = next(t for t in terr if t['name'] == 'Астана'); almaty = next(t for t in terr if t['name'] == 'Алматы')
    ast_city = call('GET', f'/ref/territories?parent_id={astana["id"]}', expect=200)[1]['items'][0]
    alm_city = call('GET', f'/ref/territories?parent_id={almaty["id"]}', expect=200)[1]['items'][0]
    esil = next(t for t in call('GET', f'/ref/territories?parent_id={ast_city["id"]}')[1]['items'] if 'Есиль' in t['name'])
    S.update(ast_region=astana['id'], ast_city=ast_city['id'], alm_city=alm_city['id'], esil=esil['id'])
    school = 2  # Организации среднего образования (школы)
    # поправки 22.12: ЦК не добавляет ППО в чужие города — это делают Горкомы, входы которым создаёт ЦК
    assert call('POST', '/organizations', {'name': 'Школа от ЦК', 'type_id': school, 'territory_id': esil['id']}, S['rep'])[0] == 403
    uos = call('GET', '/union-orgs', token=S['rep'], expect=200)[1]['items']
    def gorkom(region, slug, phone):
        uo = next((x for x in uos if x['territory_id'] == region['id']), None)
        uid = uo['id'] if uo else call('POST', '/union-orgs', {'territory_id': region['id'], 'name': 'Горком ' + region['name']}, S['rep'], expect=200)[1]['id']
        call('POST', f'/union-orgs/{uid}/accounts', {'slot': 1, 'email': f'{slug}@test.kz', 'phone': phone, 'password': 'Gorkom123'}, S['rep'], expect=200)
        return uid, login(f'{slug}@test.kz', 'Gorkom123')
    S['ast_union'], S['city'] = gorkom(astana, 'gorkom', '+77010009001')
    S['alm_union'], S['alm'] = gorkom(almaty, 'almaty', '+77010009002')
    S['A'] = call('POST', '/organizations', {'name': 'Тестовая школа А', 'type_id': school, 'territory_id': esil['id'], 'bin': '111111111111'}, S['city'], expect=200)[1]['id']
    S['B'] = call('POST', '/organizations', {'name': 'Тестовая школа Б', 'type_id': school, 'territory_id': ast_city['id']}, S['city'], expect=200)[1]['id']
    S['C'] = call('POST', '/organizations', {'name': 'Тестовая школа Алматы', 'type_id': school, 'territory_id': alm_city['id']}, S['alm'], expect=200)[1]['id']
    S['K'] = call('POST', '/organizations', {'name': 'Тестовый детский сад', 'type_id': 1, 'territory_id': esil['id']}, S['city'], expect=200)[1]['id']
    S['org_types'] = {S['A']: school, S['B']: school, S['C']: school, S['K']: 1}
check('ЦК создаёт входы Горкомам, Горкомы создают свои ППО', t_setup)

def t_reg_validation():
    pos = S['ref']['positions'][0]['id']
    base = dict(last_name='Иванова', first_name='Анна', birth_date='1991-01-01', email='x@test.kz', phone='+77011112233', password='Secret123',
                organization_id=S['A'], organization_type_id=2, registry_category_id=S['ref']['positions'][0]['category_id'], position_id=pos, consent=True)
    other_cat = next(p for p in S['ref']['positions'] if p['category_id'] != S['ref']['positions'][0]['category_id'])
    s, r = call('POST', '/auth/register', {**base, 'position_id': other_cat['id']})
    assert s == 422 and 'реестр' in r['error'], r                                          # должность не из выбранного реестра
    assert call('POST', '/auth/register', {**base, 'registry_category_id': ''})[0] == 422   # реестр обязателен
    assert call('POST', '/auth/register', {**base, 'registry_category_id': 99})[0] == 422
    s, r = call('POST', '/auth/register', {**base, 'password': 'abcdefgh'})                 # без цифр
    assert s == 422 and r['error'] == 'Пароль должен содержать не менее 8 символов, включая буквы и цифры', r
    assert call('POST', '/auth/register', {**base, 'password': 'abc123'})[0] == 422          # короче 8
    assert call('POST', '/auth/register', {**base, 'birth_date': ''})[0] == 422
    assert call('POST', '/auth/register', {**base, 'position_id': 'Учитель'})[0] == 422
    assert call('POST', '/auth/register', {**base, 'position_id': 99999})[0] == 422
    assert call('POST', '/auth/register', {**base, 'organization_type_id': 1})[0] == 422   # вид не совпадает с организацией
    assert call('POST', '/auth/register', {**base, 'password': '12345678'})[0] == 422
    assert call('POST', '/auth/register', {**base, 'consent': False})[0] == 422
    assert call('POST', '/auth/register', {**base, 'organization_id': 99999})[0] == 422
check('регистрация: дата рождения, должность и вид организации только из справочников, пароль, согласие', t_reg_validation)

def t_register():
    r = reg('city@test.kz', '+77010000002', S['A'], 'Городская', 'Админ')
    S['city_id'] = r['user']['id']
    assert r['user']['member_status'] == 'pending' and r['user']['position']['category'] == 'Основной персонал'
    assert re.fullmatch(r'0101\d{6}', r['user']['ticket_number'] or ''), r['user']   # профбилет «01 01 000001»: Профсоюз 01, Астана 01, номер — сразу при регистрации
    S['m1'] = reg('m1@test.kz', '+77010000011', S['A'], 'Ахметова', 'Айгуль', birth='1988-%02d-10' % 1)['user']['id']
    S['m2'] = reg('m2@test.kz', '+77010000012', S['B'], 'Борисова', 'Дана')['user']['id']
    S['m3'] = reg('m3@test.kz', '+77010000013', S['C'], 'Алматинская', 'Сауле')['user']['id']
    S['m4'] = reg('m4@test.kz', '+77010000014', S['A'], 'Касымова', 'Жанар', previous_member=True, previous_ticket='01 01 999999', union_joined_at='2015-09-01')['user']['id']
    assert call('POST', '/auth/register', {'email': 'm1@test.kz'})[0] == 422
    s, _ = call('POST', '/auth/register', dict(last_name='Дубль', first_name='Тест', birth_date='1990-01-01', email='m1@test.kz', phone='+77019999999', password='Secret123', organization_id=S['A'], organization_type_id=2, registry_category_id=1, position_id=1, consent=True))
    assert s == 409
    # номера уникальны и идут подряд, даже при параллельной регистрации
    import concurrent.futures as cf
    def one(i): return reg(f'par{i}@test.kz', '+7701555%04d' % i, S['A'], 'Параллельная', 'Тест')['user']['ticket_number']
    with cf.ThreadPoolExecutor(6) as ex: nums = list(ex.map(one, range(6)))
    assert len(set(nums)) == 6 and all(re.fullmatch(r'0101\d{6}', n) for n in nums), nums
check('регистрация ЧП: статус «ожидает», «Персонал по реестру» из категории должности, дубль email → 409', t_register)

def t_approve_and_roles():
    # поправки 18.12: Горком — страница профорганизации; вход Админ-1 заводит ЦК. ЦК сам членов не принимает.
    rep = S['rep']
    assert call('POST', f'/members/{S["city_id"]}/approve', {}, rep)[0] in (403, 404)
    uo = call('GET', f'/union-orgs?territory_id={S["ast_region"]}', token=rep, expect=200)[1]['items'][0]
    assert uo['level'] == 'oblast' and uo['bin'] == '000240005304', uo
    me = call('GET', '/auth/me', token=S['city'], expect=200)[1]['user']
    assert me['union_org']['short_name'] == 'Профсоюз работников образования города Астаны' and me['admin_slot'] == 1, me
    call('POST', f'/members/{S["city_id"]}/approve', {}, S['city'], expect=200)
check('ЦК заводит вход Горкома Астаны (страница профорганизации), Горком принимает членов', t_approve_and_roles)

def t_city_scope():
    c = S['city']
    call('POST', f'/members/{S["m1"]}/approve', {}, c, expect=200)
    call('POST', f'/members/{S["m2"]}/approve', {}, c, expect=200)
    r = call('POST', f'/members/{S["m4"]}/approve', {'use_previous_ticket': True}, c, expect=200)[1]
    assert r['ticket_number'] == '0101999999', r   # прежний билет восстановлен (один на всю жизнь)
    assert call('POST', f'/members/{S["m3"]}/approve', {}, c)[0] == 404       # Алматы — вне зоны
    assert call('GET', f'/members/{S["m3"]}', token=c)[0] == 404
    items = call('GET', '/members?per_page=100', token=c, expect=200)[1]['items']
    orgs = {i['organization_id'] for i in items}
    assert S['C'] not in orgs and S['A'] in orgs, orgs
    root = call('GET', '/structure', token=c, expect=200)[1]
    assert [n['id'] for n in root['children']] == [S['ast_city']], root['children']
    assert call('GET', f'/structure?territory_id={S["alm_city"]}', token=c)[0] == 404
    assert call('POST', '/organizations', {'name': 'Чужая школа', 'type_id': 2, 'territory_id': S['alm_city']}, c)[0] == 403
    call('POST', '/organizations', {'name': 'Новая школа Астаны', 'type_id': 2, 'territory_id': S['esil']}, c, expect=200)
    assert call('POST', '/role-assignments', {'user_id': S['m1'], 'role': 'city_admin', 'scope_type': 'territory', 'scope_id': S['ast_city']}, c)[0] == 403
check('город видит и управляет только Астаной (проверка на сервере, Алматы → 404/403)', t_city_scope)

def t_republic():
    rep = S['rep']
    root = call('GET', '/structure', token=rep, expect=200)[1]
    assert len([n for n in root['children'] if n['kind'] not in ('branches', 'central_ppo')]) == 20 and sum(n['kind'] == 'branches' for n in root['children']) == 1, len(root['children'])
    ast = next(n for n in root['children'] if n['name'] == 'Астана')
    assert ast['organizations'] >= 3 and ast['members'] >= 3, ast
    assert call('POST', f'/members/{S["m3"]}/approve', {}, rep)[0] in (403, 404)        # ЦК — только наблюдатель
    alm = next(n for n in root['children'] if n['name'] == 'Алматы')
    call('POST', f'/members/{S["m3"]}/approve', {}, S['alm'], expect=200)
    an = call('GET', '/analytics', token=rep, expect=200)[1]
    assert an['members'].get('active', 0) >= 5 and an['organizations'] >= 5, an
    # поправки 22.12: внутри области ЦК ничего не добавляет — это делает Обком; ЦК создаёт только регионы
    akm = next(n['id'] for n in root['children'] if n['name'] == 'Акмолинская область')
    assert call('POST', '/territories', {'name': 'г. Косшы', 'parent_id': akm, 'level': 'city', 'kind': 'city_regional'}, rep)[0] == 403
    assert call('GET', f'/structure?territory_id={akm}', token=rep, expect=200)[1]['can_manage'] is False
    t = call('POST', '/territories', {'name': 'Новая область', 'level': 'region', 'kind': 'oblast'}, rep, expect=200)[1]['id']
    call('DELETE', f'/territories/{t}', token=rep, expect=200)
check('республика: 17 областей + 3 города, счётчики по регионам, аналитика, управление структурой', t_republic)

def t_ppo_admin():
    c = S['city']
    call('POST', '/role-assignments', {'user_id': S['m1'], 'role': 'ppo_admin', 'scope_type': 'organization', 'scope_id': S['A']}, c, expect=200)
    S['ppo'] = login('m1@test.kz')
    items = call('GET', '/members?per_page=100', token=S['ppo'], expect=200)[1]['items']
    assert {i['organization_id'] for i in items} == {S['A']}, items
    assert call('GET', f'/members/{S["m2"]}', token=S['ppo'])[0] == 404
    assert call('POST', '/role-assignments', {'user_id': S['m4'], 'role': 'ppo_admin', 'scope_type': 'organization', 'scope_id': S['A']}, S['ppo'])[0] == 403   # равный уровень
    # роль «Финансовый пользователь» упразднена — назначить её нельзя никому
    assert call('POST', '/role-assignments', {'user_id': S['m4'], 'role': 'finance', 'scope_type': 'organization', 'scope_id': S['A']}, S['ppo'])[0] == 422
    assert call('POST', '/role-assignments', {'user_id': S['m4'], 'role': 'finance', 'scope_type': 'organization', 'scope_id': S['A']}, c)[0] == 422
    assert 'finance' not in [r['code'] for r in call('GET', '/roles', token=c, expect=200)[1]['roles']]
    S['mem'] = login('m4@test.kz')
check('администратор ППО: только своя организация, нельзя повысить себя/равного; финансовой роли больше нет', t_ppo_admin)

def t_finance():
    assert call('GET', '/finance/units', token=S['mem'])[0] == 403   # рядовой член профсоюза
    assert call('GET', '/finance/units', token=S['rep'])[0] == 403
    assert call('GET', '/finance/units', token=S['city'])[0] == 403
    units = call('GET', '/finance/units', token=S['ppo'], expect=200)[1]['items']
    unit = units[0]['key']; assert unit == f'organization:{S["A"]}', units
    cats = call('GET', '/finance/categories', token=S['ppo'], expect=200)[1]['items']
    inc = next(c['id'] for c in cats if c['type'] == 'income'); exp = next(c['id'] for c in cats if c['type'] == 'expense')
    import datetime; today = datetime.date.today().isoformat()
    call('POST', '/finance/transactions', {'unit': unit, 'type': 'income', 'amount': 150000, 'op_date': today, 'category_id': inc, 'purpose': 'Взносы за месяц'}, S['ppo'], expect=200)
    tid = call('POST', '/finance/transactions', {'unit': unit, 'type': 'expense', 'amount': 40000, 'op_date': today, 'category_id': exp, 'purpose': 'Матпомощь'}, S['ppo'], expect=200)[1]['id']
    assert call('POST', '/finance/transactions', {'unit': unit, 'type': 'expense', 'amount': 1, 'op_date': today, 'category_id': inc, 'purpose': 'Неверная категория'}, S['ppo'])[0] == 422
    assert call('POST', '/finance/transactions', {'unit': f'organization:{S["B"]}', 'type': 'income', 'amount': 1, 'op_date': today, 'category_id': inc, 'purpose': 'Чужая касса'}, S['ppo'])[0] == 403
    assert call('GET', f'/finance/transactions?unit=organization:{S["B"]}', token=S['ppo'])[0] == 403
    assert call('GET', f'/finance/summary?unit={unit}', token=S['mem'])[0] == 403
    s = call('GET', f'/finance/summary?unit={unit}', token=S['ppo'], expect=200)[1]
    assert s['total'] == {'income': 150000.0, 'expense': 40000.0, 'balance': 110000.0}, s['total']
    assert s['month']['income'] == 150000.0
    call('PATCH', f'/finance/transactions/{tid}', {'type': 'expense', 'amount': 50000, 'op_date': today, 'category_id': exp, 'purpose': 'Матпомощь (исправлено)'}, S['ppo'], expect=200)
    assert call('GET', f'/finance/summary?unit={unit}', token=S['ppo'])[1]['total']['balance'] == 100000.0
    assert len(call('GET', f'/finance/transactions?unit={unit}&type=expense', token=S['ppo'])[1]['items']) == 1
    assert len(call('GET', f'/finance/transactions?unit={unit}&q=Взносы', token=S['ppo'])[1]['items']) == 1
    call('DELETE', f'/finance/transactions/{tid}', token=S['ppo'], expect=200)
    assert call('GET', f'/finance/summary?unit={unit}', token=S['ppo'])[1]['total']['balance'] == 150000.0
check('финансы: касса ППО у председателя ППО (только своя), город/республика/член — нет доступа; расчёт остатка, правка, удаление, фильтры', t_finance)

def t_birthdays():
    import datetime
    m = datetime.date.today().month
    r = call('GET', f'/birthdays?month={m}', token=S['mem'], expect=200)[1]
    r_all = call('GET', '/birthdays', token=S['mem'], expect=200)[1]['items']
    assert {i['organization_id'] for i in r_all} == {S['A']}, r_all
    assert all('birth_date' not in i for i in r_all)          # год рождения не раскрывается
    # поправки 18.12: у Горкома и ЦК раздела «Дни рождения» нет
    assert call('GET', '/birthdays', token=S['city'])[0] == 403 and call('GET', '/birthdays', token=S['rep'])[0] == 403
    assert call('GET', '/birthdays?month=13', token=S['mem'])[0] == 422
check('дни рождения: ЧП — своя ППО, у Горкома и ЦК раздела нет; год не раскрывается', t_birthdays)

def t_profile():
    t = S['mem']
    assert call('PATCH', '/profile', {'last_name': 'Другая'}, t)[0] == 403
    assert call('PATCH', '/profile', {'birth_date': '1999-01-01'}, t)[0] == 403
    p = call('PATCH', '/profile', {'phone': '8 701 000 00 99', 'position_id': S['ref']['positions'][0]['id']}, t, expect=200)[1]['profile']
    assert p['phone'] == '+77010000099' and p['registry_category'] == 'Управленческий персонал', p
    assert call('PATCH', '/profile', {'email': 'm1@test.kz'}, t)[0] == 409
    pr = call('GET', '/profile', token=t, expect=200)[1]['profile']
    assert pr['birth_date'] and pr['organization_full'] == 'Тестовая школа А' and pr['ticket_number'] == '0101999999'
check('профиль: ФИО/дату рождения меняет только Профком, контакты и должность — сам, «Персонал по реестру» пересчитывается', t_profile)

def t_requests():
    aid = S['ref']['aid_types'][0]
    # m2 вступил сегодня → нет стажа 1 год
    t2 = login('m2@test.kz')
    files = {f'files[{i}]': (f'doc{i}.pdf', PDF, 'application/pdf') for i in range(len(aid['docs']))}
    assert call('POST', '/requests', {'type': 'aid', 'aid_type': aid['id']}, t2, files=files)[0] == 422
    # m4 — стаж с 2015 года
    partial = {'files[0]': ('doc0.pdf', PDF, 'application/pdf')}
    s, r = call('POST', '/requests', {'type': 'aid', 'aid_type': aid['id']}, S['mem'], files=partial)
    assert s == 422 and 'Приложите' in r['error'], r
    bad = {f'files[{i}]': (f'doc{i}.exe', b'MZ\x90\x00binary', 'application/octet-stream') for i in range(len(aid['docs']))}
    assert call('POST', '/requests', {'type': 'aid', 'aid_type': aid['id']}, S['mem'], files=bad)[0] == 422
    assert call('POST', '/requests', {'type': 'aid', 'aid_type': aid['id'], 'reason': ' '.join(['слово'] * 101)}, S['mem'], files=files)[0] == 422   # комментарий ≤ 100 слов
    rid = call('POST', '/requests', {'type': 'aid', 'aid_type': aid['id'], 'reason': 'Лечение'}, S['mem'], files=files, expect=200)[1]['id']
    s, r = call('POST', '/requests', {'type': 'aid', 'aid_type': aid['id']}, S['mem'], files=files)
    assert s == 422 and 'Повторно' in r['error'] and 'п. 7' in r['error'], r                  # то же основание — не чаще раза в год
    el = {x['aid_type']: x['problem'] for x in call('GET', '/requests/aid-eligibility', token=S['mem'], expect=200)[1]['items']}
    assert el[aid['id']] and el['oncology'] is None and el['death_relative'] is None, el   # другое основание — можно (п. 7)
    req = call('GET', f'/requests/{rid}', token=S['mem'], expect=200)[1]['request']
    assert req['amount'] == aid['amount'] and len(req['files']) == len(aid['docs'])
    s, body = call('GET', f'/requests/{rid}/files/{req["files"][0]["id"]}', token=S['ppo'])
    assert s == 200 and body.startswith(b'%PDF')
    assert call('GET', f'/requests/{rid}', token=t2)[0] == 404
    assert call('POST', f'/requests/{rid}/status', {'status': 'rejected'}, S['ppo'])[0] == 422   # без причины
    s, r = call('POST', f'/requests/{rid}/status', {'status': 'approved'}, S['ppo'])
    assert s == 403 and 'Горком' in r['error'], r                                            # профком больше не одобряет матпомощь
    assert call('POST', f'/requests/{rid}/status', {'status': 'sent'}, S['city'])[0] == 403   # отправляет профком своей ППО
    assert call('GET', f'/requests/{rid}', token=S['ppo'], expect=200)[1]['request']['actions'] == ['review', 'sent', 'rejected']
    call('POST', f'/requests/{rid}/status', {'status': 'sent', 'comment': 'Рассмотрено на заседании профкома', 'petition': 'Ходатайствуем об оказании помощи'}, S['ppo'], expect=200)
    rq = call('GET', f'/requests/{rid}', token=S['city'], expect=200)[1]['request']
    assert rq['status'] == 'sent' and rq['status_label'] == 'Отправлена в Горком' and rq['actions'] == ['approved', 'rejected'] and rq['petition'], rq
    assert any(i['id'] == rid for i in call('GET', '/requests?scope=org&status=city', token=S['city'], expect=200)[1]['items'])
    assert call('POST', f'/requests/{rid}/status', {'status': 'rejected', 'comment': 'x'}, S['ppo'])[0] == 403   # уже в горкоме
    assert call('POST', f'/requests/{rid}/status', {'status': 'rejected'}, S['city'])[0] == 422               # причина обязательна
    call('POST', f'/requests/{rid}/status', {'status': 'approved', 'comment': 'Одобрено'}, S['city'], expect=200)
    rq = call('GET', f'/requests/{rid}', token=S['mem'], expect=200)[1]['request']
    assert rq['status'] == 'approved' and rq['decided_at'] and rq['decided_by'], rq
    assert call('POST', f'/requests/{rid}/status', {'status': 'approved'}, S['city'])[0] == 400               # повторно не одобрить
    call('POST', f'/requests/{rid}/status', {'status': 'paid'}, S['city'], expect=200)
    assert call('POST', f'/requests/{rid}/status', {'status': 'review'}, S['ppo'])[0] == 400
    assert len(call('GET', '/requests?scope=org', token=S['ppo'], expect=200)[1]['items']) == 1
    # отказ горкома с причиной
    files2 = {f'files[{i}]': (f'doc{i}.pdf', PDF, 'application/pdf') for i in range(len(S['ref']['aid_types'][1]['docs']))}
    rid2 = call('POST', '/requests', {'type': 'aid', 'aid_type': 'oncology'}, S['mem'], files=files2, expect=200)[1]['id']
    call('POST', f'/requests/{rid2}/status', {'status': 'sent'}, S['ppo'], expect=200)
    call('POST', f'/requests/{rid2}/status', {'status': 'rejected', 'comment': 'Не приложено заключение'}, S['city'], expect=200)
    rq = call('GET', f'/requests/{rid2}', token=S['mem'], expect=200)[1]['request']
    assert rq['status_label'] == 'Отказано' and rq['reject_reason'] == 'Не приложено заключение' and rq['history'][-1]['comment'] == 'Не приложено заключение', rq
    # отказанная заявка не блокирует повторную подачу по тому же основанию
    assert call('POST', '/requests', {'type': 'aid', 'aid_type': 'oncology'}, S['mem'], files=files2)[0] == 200
    assert call('GET', '/requests?scope=org', token=t2)[0] == 403
check('матпомощь: стаж, раз в год по одному основанию, документы, профком → горком (одобрить/отказать с причиной), файлы закрыты', t_requests)

WORD = '\ufeff<html><head><meta charset="utf-8"></head><body><p>Заявление</p></body></html>'.encode()

def t_statements():
    ppo, city, mem = S['ppo'], S['city'], S['mem']
    st = {'statement': ('Заявление.doc', WORD, 'application/msword')}
    # заявление о вступлении: ЧП (ожидает) → профком ППО
    j = reg('join1@test.kz', '+77010000077', S['A'], 'Вступающая', 'Асель')['user']['id']
    tj = login('join1@test.kz')
    assert call('POST', '/requests', {'type': 'dues'}, tj)[0] == 403                     # взносы — только после вступления
    rid = call('POST', '/requests', {'type': 'join'}, tj, files=st, expect=200)[1]['id']
    assert call('POST', '/requests', {'type': 'join'}, tj, files=st)[0] == 422           # повторно, пока рассматривается
    rq = call('GET', f'/requests/{rid}', token=ppo, expect=200)[1]['request']
    assert rq['status'] == 'pending' and rq['actions'] == ['review', 'approved', 'rejected'] and rq['files'][0]['mime'] == 'application/msword', rq
    assert call('GET', f'/requests/{rid}', token=mem)[0] == 404
    s, body = call('GET', f'/requests/{rid}/files/{rq["files"][0]["id"]}', token=ppo)
    assert s == 200 and 'Заявление'.encode() in body
    call('POST', f'/requests/{rid}/status', {'status': 'rejected', 'comment': 'Нет подписи'}, ppo, expect=200)
    rq = call('GET', f'/requests/{rid}', token=tj, expect=200)[1]['request']
    assert rq['status_label'] == 'Отказано' and 'Профком вашей организации' in (rq['reviewed_note'] or ''), rq
    assert call('GET', '/auth/me', token=tj)[1]['user']['member_status'] == 'rejected'
    # повторное заявление → снова «ожидает»; приём в «Членах профсоюза» закрывает заявление как «Подтверждено»
    rid2 = call('POST', '/requests', {'type': 'join'}, tj, files=st, expect=200)[1]['id']
    assert call('GET', '/auth/me', token=tj)[1]['user']['member_status'] == 'pending'
    call('POST', f'/members/{j}/approve', {}, ppo, expect=200)
    rq = call('GET', f'/requests/{rid2}', token=tj, expect=200)[1]['request']
    assert rq['status'] == 'approved' and rq['status_label'] == 'Подтверждено' and rq['reviewed_note'], rq
    # одобрение заявления о вступлении в «Заявках» принимает в Профсоюз
    j2 = reg('join2@test.kz', '+77010000078', S['A'], 'Новая', 'Дина')['user']['id']
    tj2 = login('join2@test.kz')
    rid3 = call('POST', '/requests', {'type': 'join'}, tj2, files=st, expect=200)[1]['id']
    call('POST', f'/requests/{rid3}/status', {'status': 'approved'}, ppo, expect=200)
    me2 = call('GET', '/auth/me', token=tj2)[1]['user']
    assert me2['member_status'] == 'active' and re.fullmatch(r'\d{10}', me2['ticket_number'] or ''), me2
    assert call('POST', '/requests', {'type': 'join'}, tj2)[0] == 422                    # уже член Профсоюза
    # заявление на удержание взносов: профком подтверждает
    rid4 = call('POST', '/requests', {'type': 'dues'}, tj2, files=st, expect=200)[1]['id']
    call('POST', f'/requests/{rid4}/status', {'status': 'approved'}, ppo, expect=200)
    assert call('GET', f'/requests/{rid4}', token=tj2)[1]['request']['status_label'] == 'Подтверждено'
    assert call('GET', '/profile', token=tj2)[1]['profile']['dues_deduction']
    # заявление председателя ППО — сразу в горком; профком сам не решает
    rid5 = call('POST', '/requests', {'type': 'dues'}, ppo, files=st, expect=200)[1]['id']
    rq = call('GET', f'/requests/{rid5}', token=ppo, expect=200)[1]['request']
    assert rq['status'] == 'sent' and rq['sent_at'] and rq['actions'] == [], rq
    assert any(i['id'] == rid5 for i in call('GET', '/requests?scope=org&status=city', token=city, expect=200)[1]['items'])
    assert call('GET', f'/requests/{rid5}', token=city, expect=200)[1]['request']['actions'] == ['approved', 'rejected']
    call('POST', f'/requests/{rid5}/status', {'status': 'approved'}, city, expect=200)
    assert call('GET', f'/requests/{rid5}', token=ppo)[1]['request']['status_label'] == 'Подтверждено'
    # руководитель организации — для заявления на удержание взносов
    assert call('PATCH', f'/organizations/{S["A"]}/director', {'director_name': 'Сарсенова Гульмира Ерлановна'}, mem)[0] == 403
    call('PATCH', f'/organizations/{S["A"]}/director', {'director_name': 'Сарсенова Гульмира Ерлановна'}, ppo, expect=200)
    assert call('GET', '/auth/me', token=tj2)[1]['user']['organization']['director_name'] == 'Сарсенова Гульмира Ерлановна'
    assert call('PATCH', f'/organizations/{S["B"]}/director', {'director_name': 'Чужой Директор Тестович'}, ppo)[0] == 403
check('заявления о вступлении и об удержании взносов: ЧП → профком, «Подтверждено»/«Отказано»; заявления председателя ППО → горком; руководитель организации', t_statements)

def t_archive():
    ppo, city, mem = S['ppo'], S['city'], S['mem']
    pdf = {'file': ('protokol.pdf', PDF, 'application/pdf')}
    assert call('POST', '/archive', {'title': 'Протокол №1', 'category': 'protocol'}, mem, files=pdf)[0] == 403
    assert call('POST', '/archive', {'title': 'Скрипт', 'category': 'other'}, ppo, files={'file': ('x.pdf', b'MZ\x90binary', 'application/pdf')})[0] == 422
    a1 = call('POST', '/archive', {'title': 'Протокол заседания №1', 'category': 'protocol', 'doc_date': '2026-01-15'}, ppo, files=pdf, expect=200)[1]['id']
    import io, zipfile
    buf = io.BytesIO(); z = zipfile.ZipFile(buf, 'w'); z.writestr('[Content_Types].xml', '<x/>'); z.writestr('word/document.xml', '<w/>'); z.close()
    a2 = call('POST', '/archive', {'title': 'План работы 2026', 'category': 'plan'}, ppo, files={'file': ('plan.docx', buf.getvalue(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')}, expect=200)[1]['id']
    html = '<html xmlns:w="urn:schemas-microsoft-com:office:word"><body><p>ПРОТОКОЛ</p></body></html>'.encode()
    a3 = call('POST', '/archive', {'title': 'Протокол из конструктора', 'category': 'protocol', 'source': 'builder', 'template': 'meeting', 'data_json': '{"lang":"ru","values":{"no":"5"}}'},
              ppo, files={'file': ('p.doc', html, 'application/msword')}, expect=200)[1]['id']
    lst = call('GET', '/archive', token=ppo, expect=200)[1]
    assert [i['id'] for i in lst['items']][:3] == [a3, a2, a1] and lst['items'][0]['author'], lst
    assert [i['id'] for i in call('GET', '/archive?sort=asc&category=protocol', token=ppo, expect=200)[1]['items']] == [a1, a3]
    assert [i['id'] for i in call('GET', '/archive?q=План', token=ppo, expect=200)[1]['items']] == [a2]
    assert call('GET', f'/archive/{a3}', token=ppo, expect=200)[1]['item']['data']['values']['no'] == '5'
    s, body = call('GET', f'/archive/{a1}/file', token=ppo); assert s == 200 and body.startswith(b'%PDF')
    assert any(i['id'] == a1 for i in call('GET', '/archive', token=city, expect=200)[1]['items'])       # горком видит архив ППО своей территории
    assert call('GET', '/archive', token=mem)[0] == 403
    rep_items = call('GET', '/archive', token=S['rep'], expect=200)[1]['items']; assert any(i['id'] == a1 for i in rep_items)
    call('DELETE', f'/archive/{a2}', token=ppo, expect=200)
    assert call('GET', f'/archive/{a2}', token=ppo)[0] == 404 and all(i['id'] != a2 for i in call('GET', '/archive', token=ppo, expect=200)[1]['items'])
check('архив документов: PDF/DOCX/из конструктора, поиск, категории, сортировка, доступ по зонам, удаление', t_archive)

def t_content():
    call('POST', '/announcements', {'title': 'Собрание ППО', 'body': 'В пятницу в 15:00', 'tag': 'Собрания'}, S['ppo'], expect=200)
    assert len(call('GET', '/announcements', token=S['mem'], expect=200)[1]['items']) == 1
    t3 = login('m3@test.kz')
    assert len(call('GET', '/announcements', token=t3, expect=200)[1]['items']) == 0
    assert call('POST', '/announcements', {'title': 'Взлом', 'body': 'текст', 'tag': 'x'}, S['mem'])[0] == 403
    call('POST', '/announcements', {'title': 'Городская новость', 'body': 'Для всех школ Астаны', 'tag': 'Общее', 'scope_type': 'territory', 'scope_id': S['ast_city']}, S['city'], expect=200)
    # поправки 18.12: ЧП видит объявления своей ППО, ППО — и Горкома, Горком — свои и ЦК
    assert len(call('GET', '/announcements', token=S['mem'])[1]['items']) == 1
    assert len(call('GET', '/announcements', token=S['ppo'])[1]['items']) == 2
    assert len(call('GET', '/announcements', token=t3)[1]['items']) == 0
    assert call('POST', '/proposals', {'text': ' '.join(['идея'] * 201), 'anon': False}, S['mem'])[0] == 422   # предложение ≤ 200 слов
    pid = call('POST', '/proposals', {'text': 'Предлагаю зону отдыха в учительской', 'anon': True}, S['mem'], expect=200)[1]['id']
    items = call('GET', '/proposals', token=S['ppo'], expect=200)[1]['items']
    assert items[0]['author'] is None and items[0]['anon']
    call('POST', f'/proposals/{pid}/reply', {'status': 'review', 'reply': 'Рассмотрим'}, S['ppo'], expect=200)
    fut = '2099-01-10 15:00:00'
    eid = call('POST', '/events', {'title': 'Спартакиада', 'category': 'Спорт', 'starts_at': fut, 'place': 'Спортзал', 'capacity': 1}, S['ppo'], expect=200)[1]['id']
    assert call('POST', f'/events/{eid}/rsvp', {}, S['mem'], expect=200)[1]['going'] is True
    assert call('POST', f'/events/{eid}/rsvp', {}, S['ppo'])[0] == 409   # мест нет
    assert call('POST', f'/events/{eid}/rsvp', {}, t3)[0] == 404         # чужая ППО
check('контент: объявления ППО и города видны только своим, анонимность предложений, мероприятия с лимитом мест', t_content)

def t_documents():
    docs = call('GET', '/documents', token=S['mem'], expect=200)[1]
    assert any(d['category'] == 'aid_rules' and d['public_url'] for d in docs['items'])
    s, r = call('POST', '/documents', {'category': 'collective_agreement', 'title': 'Коллективный договор', 'lang': 'ru'}, S['ppo'], files={'file': ('kd.pdf', PDF, 'application/pdf')})
    assert s == 422, r   # нет даты подписания и регистрации
    did = call('POST', '/documents', {'category': 'collective_agreement', 'title': 'Коллективный договор 2025–2027', 'lang': 'ru', 'signed_at': '2025-01-15', 'reg_number': '12-34', 'reg_date': '2025-02-01'},
               S['ppo'], files={'file': ('kd.pdf', PDF, 'application/pdf')}, expect=200)[1]['id']
    s, body = call('GET', f'/documents/{did}/file', token=S['mem']); assert s == 200 and body.startswith(b'%PDF')
    assert call('GET', f'/documents/{did}/file', token=login('m3@test.kz'))[0] == 404
    assert call('POST', '/documents', {'category': 'regulation', 'title': 'Положение о ППО', 'lang': 'ru'}, S['ppo'], files={'file': ('p.pdf', PDF, 'application/pdf')})[0] == 403
    call('POST', '/documents', {'category': 'regulation', 'title': 'Положение о первичной профсоюзной организации', 'lang': 'ru', 'scope_type': 'global'}, S['rep'], files={'file': ('p.pdf', PDF, 'application/pdf')}, expect=200)
check('документы: КД с датой подписания и регистрацией, PDF закрыт для чужих, Положение о ППО грузит только верхний уровень', t_documents)

def t_security():
    # блокировка
    call('POST', f'/members/{S["m2"]}/block', {'reason': 'Проверка'}, S['city'], expect=200)
    assert call('POST', '/auth/login', {'login': 'm2@test.kz', 'password': 'Secret123'})[0] == 403
    call('POST', f'/members/{S["m2"]}/unblock', {}, S['city'], expect=200)
    assert call('POST', f'/members/{S["m3"]}/block', {'reason': 'x'}, S['ppo'])[0] in (403, 404)
    # неверный токен
    assert call('GET', '/auth/me', token='x' * 43)[0] == 401
    assert call('GET', '/members')[0] == 401
    # блокировка после 5 неудачных попыток
    for _ in range(5): call('POST', '/auth/login', {'login': 'm3@test.kz', 'password': 'wrong-pass1'})
    assert call('POST', '/auth/login', {'login': 'm3@test.kz', 'password': 'Secret123'})[0] == 429
    # выход
    tok = login('m2@test.kz'); call('POST', '/auth/logout', {}, tok, expect=200)
    assert call('GET', '/auth/me', token=tok)[0] == 401
    # журнал
    log = call('GET', '/audit', token=S['rep'], expect=200)[1]['items']
    assert any(i['action'] == 'finance.delete' for i in log) and any(i['action'] == 'role.assign' for i in log)
    assert call('GET', '/audit', token=S['ppo'])[0] == 403
check('безопасность: блокировка аккаунта, неверный токен, лимит попыток входа, выход, журнал действий', t_security)

def t_reset():
    if not MAIL_LOG: raise AssertionError('KS_MAIL_LOG не задан')
    call('POST', '/auth/password/forgot', {'email': 'm2@test.kz'}, expect=200)
    token = re.findall(r'token=([a-f0-9]{64})', open(MAIL_LOG).read())[-1]
    assert call('POST', '/auth/password/reset', {'token': token, 'password': 'short'})[0] == 422
    call('POST', '/auth/password/reset', {'token': token, 'password': 'NewSecret456'}, expect=200)
    assert call('POST', '/auth/password/reset', {'token': token, 'password': 'NewSecret789'})[0] == 400   # одноразовая ссылка
    login('m2@test.kz', 'NewSecret456')
    tok = login('m2@test.kz', 'NewSecret456')
    call('POST', '/auth/password/change', {'current': 'NewSecret456', 'password': 'Third789x'}, tok, expect=200)
    login('m2@test.kz', 'Third789x')
check('восстановление и смена пароля', t_reset)

def t_import():
    csv = ('last_name;first_name;middle_name;birth_date;email;phone;organization_id;position\n'
           f'Сейткали;Аружан;;1993-07-07;imp1@test.kz;+77011230001;{S["A"]};Воспитатель\n'
           f'Неверная;Должность;;1993-07-07;imp2@test.kz;+77011230002;{S["A"]};Космонавт\n'
           f'Чужая;Организация;;1993-07-07;imp3@test.kz;+77011230003;{S["C"]};Воспитатель\n').encode()
    r = call('POST', '/members/import', {}, S['city'], files={'file': ('m.csv', csv, 'text/csv')}, expect=200)[1]
    assert len(r['created']) == 1 and len(r['errors']) == 2, r
    # председатель ППО загружает членов (из Excel) только в свою организацию
    csv2 = ('last_name;first_name;middle_name;birth_date;email;phone;organization_id;position\n'
            f'Ппошная;Дана;;1994-05-05;imp4@test.kz;+77011230004;{S["A"]};Воспитатель\n'
            f'Чужая;Вторая;;1994-05-05;imp5@test.kz;+77011230005;{S["C"]};Воспитатель\n').encode()
    r = call('POST', '/members/import', {}, S['ppo'], files={'file': ('m.csv', csv2, 'text/csv')}, expect=200)[1]
    assert len(r['created']) == 1 and len(r['errors']) == 1, r
    assert call('POST', '/members/import', {}, S['mem'], files={'file': ('m.csv', csv2, 'text/csv')})[0] == 403
check('загрузка членов: горком — в свою зону, председатель ППО — только в свою организацию; неизвестная должность отклоняется', t_import)

def t_corrections_13_12():
    ppo, city, mem = S['ppo'], S['city'], S['mem']
    # структуру видит и роли назначает только горком
    assert call('GET', '/structure', token=ppo)[0] == 403
    assert call('GET', '/structure', token=city, expect=200)[0] == 200
    assert call('POST', '/role-assignments', {'user_id': S['m4'], 'role': 'ppo_admin', 'scope_type': 'organization', 'scope_id': S['A']}, ppo)[0] == 403
    # профком своей ППО по-прежнему открыт председателю
    assert call('GET', f'/organizations/{S["A"]}', token=ppo, expect=200)[1]['organization']['id'] == S['A']
    # горком видит финансы ППО своей зоны (только просмотр), вносить операции не может
    unit = f'organization:{S["A"]}'
    sm = call('GET', f'/finance/summary?unit={unit}', token=city, expect=200)[1]
    assert 'total' in sm
    call('GET', f'/finance/transactions?unit={unit}', token=city, expect=200)
    assert call('POST', '/finance/transactions', {'unit': unit, 'type': 'income', 'amount': 1000, 'op_date': '2026-01-10', 'category_id': 1, 'purpose': 'Тест'}, city)[0] == 403
    assert call('GET', f'/finance/summary?unit=organization:{S["C"]}', token=city)[0] == 403
    assert call('GET', f'/finance/summary?unit={unit}', token=mem)[0] == 403
    cats = call('GET', '/finance/categories', token=city, expect=200)[1]['items']
    assert not any(c['name'] == 'Оздоровление' for c in cats)
    # заявки ППО по годам и по организации
    y = time.strftime('%Y')
    r = call('GET', f'/requests?scope=org&year={y}', token=ppo, expect=200)[1]
    assert int(y) in r['years'] and all(i['created_at'].startswith(y) for i in r['items'])
    assert call('GET', '/requests?scope=org&year=2001', token=ppo, expect=200)[1]['items'] == []
    r = call('GET', f'/requests?scope=org&organization_id={S["A"]}', token=city, expect=200)[1]
    assert all(i['organization_id'] == S['A'] for i in r['items'])
check('поправки 13.12: структура и роли — только горком; горком смотрит финансы ППО; без «Оздоровления»; заявки по годам', t_corrections_13_12)

def t_exclude_rejoin():
    call('POST', f'/members/{S["m2"]}/exclude', {'reason': 'По собственному желанию'}, S['city'], expect=200)
    tok = login('m2@test.kz', 'Third789x')
    me = call('GET', '/auth/me', token=tok)[1]['user']
    assert me['member_status'] == 'left' and me['ticket_number'], me
    call('POST', '/profile/rejoin', {'organization_id': S['A']}, tok, expect=200)
    r = call('POST', f'/members/{S["m2"]}/approve', {}, S['ppo'], expect=200)[1]
    assert r['ticket_number'] == me['ticket_number']
check('выход и повторное вступление: профбилет сохраняется пожизненно', t_exclude_rejoin)

def t_corrections_14_12():
    rep, city = S['rep'], S['city']
    # номер профбилета: код региона — по организации (Алматы → 02)
    alm = call('GET', '/members?q=Алматинская', token=rep, expect=200)[1]['items'][0]
    assert re.fullmatch(r'0102\d{6}', alm['ticket_number'] or ''), alm
    # прежний билет старой нумерации (с буквами) принимается как есть и не подменяет билет ЦСП
    u = reg('old14@test.kz', '+77010001414', S['A'], 'Старобилетная', 'Айгуль', previous_member=True, previous_ticket='ab-12 345', union_joined_at='2012-09-01')['user']
    assert re.fullmatch(r'0101\d{6}', u['ticket_number']), u
    r = call('POST', f'/members/{u["id"]}/approve', {'use_previous_ticket': True}, city, expect=200)[1]
    assert r['ticket_number'] == u['ticket_number'], r
    # новые роли ППО назначает Горком
    roles = {x['code']: x['name'] for x in call('GET', '/roles', token=city, expect=200)[1]['roles']}
    assert roles['ppo_admin'] == 'Председатель Профкома' and {'ppo_committee', 'revision_chair', 'revision_member', 'labor_inspector'} <= set(roles), roles
    call('POST', '/role-assignments', {'user_id': u['id'], 'role': 'revision_chair', 'scope_type': 'organization', 'scope_id': S['A']}, city, expect=200)
    # «Удалить Профком»: без перевода членов — 409; с переводом — члены переходят, организация скрыта
    o = call('POST', '/organizations', {'name': 'Закрываемая школа', 'type_id': 2, 'territory_id': S['ast_city']}, city, expect=200)[1]['id']; S['org_types'][o] = 2
    v = reg('close14@test.kz', '+77010001415', o, 'Переводная', 'Дана')['user']
    assert call('DELETE', f'/organizations/{o}', {}, city)[0] == 409
    assert call('DELETE', f'/organizations/{o}', {}, S['ppo'])[0] == 403
    r = call('DELETE', f'/organizations/{o}', {'transfer_to': S['B']}, city, expect=200)[1]
    assert r['moved'] == 1, r
    assert all(x['id'] != o for x in call('GET', '/organizations', token=city, expect=200)[1]['items'])
    m = call('GET', f'/members/{v["id"]}', token=city, expect=200)[1]
    assert (m.get('member') or m).get('organization_id') == S['B'], m
check('поправки 14.12: профбилет «01 01 000001» с кодом региона, старые билеты с буквами, роли Профкома, удаление Профкома с переводом членов', t_corrections_14_12)

def t_corrections_16_12():
    # Горком не видит роль и права Республиканского профсоюза; республика видит всё
    codes = {r['code'] for r in call('GET', '/roles', token=S['city'], expect=200)[1]['roles']}
    assert 'republic_admin' not in codes and 'city_admin' in codes, codes
    assert 'republic_admin' in {r['code'] for r in call('GET', '/roles', token=S['rep'], expect=200)[1]['roles']}
    # раздел «Филиалы» в структуре и добавление филиала
    roots = call('GET', '/structure', token=S['rep'], expect=200)[1]['children']
    br = next(t for t in roots if t['kind'] == 'branches')
    call('POST', '/territories', {'name': 'Филиал ЦК (тест)', 'level': 'city', 'kind': 'branch', 'parent_id': br['id']}, S['rep'], expect=200)
check('поправки 16.12: Горкому не видна роль Республиканского профсоюза; раздел «Филиалы» в структуре', t_corrections_16_12)

def t_corrections_18_12():
    city, rep, ppo = S['city'], S['rep'], S['ppo']
    # предложения идут на уровень выше: ППО → Горком → ЦК
    call('POST', '/proposals', {'text': 'Предлагаем провести семинар для председателей'}, ppo, expect=200)
    assert any('семинар' in i['text'] for i in call('GET', '/proposals', token=city, expect=200)[1]['items'])
    r = call('POST', '/proposals', {'text': 'Предлагаем обновить положение о матпомощи'}, city, expect=200)[1]
    assert r['to'] == 'ЦК'
    inc = call('GET', '/proposals', token=rep, expect=200)[1]['items']
    pid = next(i['id'] for i in inc if 'положение' in i['text'])
    call('POST', f'/proposals/{pid}/reply', {'status': 'review', 'reply': 'Рассмотрим на пленуме'}, rep, expect=200)
    assert call('GET', '/proposals', token=city, expect=200)[1]['sent'][0]['reply'] == 'Рассмотрим на пленуме'
    # объявления: дата проведения, после неё — автоудаление; ЦК → видит Горком, но не ЧП
    call('POST', '/announcements', {'title': 'Пленум ЦК', 'body': 'Повестка во вложении', 'tag': 'Заседание коллегиального органа', 'event_date': '2099-03-01'}, rep, expect=200)
    assert any(a['title'] == 'Пленум ЦК' for a in call('GET', '/announcements', token=city, expect=200)[1]['items'])
    assert not any(a['title'] == 'Пленум ЦК' for a in call('GET', '/announcements', token=S['mem'], expect=200)[1]['items'])
    call('POST', '/announcements', {'title': 'Прошедшее обучение', 'body': 'Было вчера', 'tag': 'Обучение', 'event_date': '2020-01-01'}, city, expect=200)
    assert not any(a['title'] == 'Прошедшее обучение' for a in call('GET', '/announcements', token=city, expect=200)[1]['items'])
    # Админ-2 Горкома: заводит Админ-1, только просмотр
    call('POST', f'/union-orgs/{S["ast_union"]}/accounts', {'slot': 2, 'email': 'apparat@test.kz', 'phone': '+77010009003', 'password': 'Apparat123'}, city, expect=200)
    v = login('apparat@test.kz', 'Apparat123')
    me = call('GET', '/auth/me', token=v, expect=200)[1]['user']
    assert me['admin_slot'] == 2 and 'members.manage' not in me['permissions'] and 'members.view' in me['permissions'], me['permissions']
    assert call('GET', '/members', token=v, expect=200)[1]['items']
    assert call('GET', '/requests?scope=org', token=v, expect=200)
    assert call('POST', '/organizations', {'name': 'Школа от Админа-2', 'type_id': 2, 'territory_id': S['esil']}, v)[0] == 403
    assert call('PATCH', f'/union-orgs/{S["ast_union"]}', {'name': 'Взлом'}, v)[0] == 403
    # поправки 21.12: Админ-2 видит предложения, отправленные Горкомом в ЦК, но сам не пишет
    pr = call('GET', '/proposals', token=v, expect=200)[1]
    assert pr['can_write'] is False and any('положение' in i['text'] for i in pr['sent']), pr
    assert call('POST', '/proposals', {'text': 'Попытка Админа-2 отправить предложение'}, v)[0] == 403
    assert me['union_org']['upper_name'].startswith('Казахстанский отраслевой')
    cen = call('GET', '/union-orgs?central=1', token=rep, expect=200)[1]['items'][0]
    assert cen['upper_name'] == 'Федерация профсоюзов Республики Казахстан' and cen['name_kz'].startswith('Қазақстандық'), cen
    call('PATCH', f'/union-orgs/{S["ast_union"]}', {'name': 'ОО «Профсоюз работников образования города Астаны»', 'short_name': 'Профсоюз работников образования города Астаны', 'office': '402', 'member_since': '2000-02-20'}, city, expect=200)
    assert call('GET', f'/union-orgs/{S["ast_union"]}', token=city, expect=200)[1]['item']['member_years'] >= 26
    # восстановление удалённой ППО и возврат прежней версии
    o = call('POST', '/organizations', {'name': 'Школа для проверки восстановления', 'type_id': 2, 'territory_id': S['esil']}, city, expect=200)[1]['id']
    call('PATCH', f'/organizations/{o}', {'name': 'Ошибочное название', 'type_id': 2, 'territory_id': S['esil']}, city, expect=200)
    h = call('GET', f'/organizations/{o}/history', token=city, expect=200)[1]['items']
    call('POST', f'/organizations/{o}/history/{h[0]["id"]}/revert', {}, city, expect=200)
    assert call('GET', f'/organizations/{o}', token=city, expect=200)[1]['organization']['name'] == 'Школа для проверки восстановления'
    call('DELETE', f'/organizations/{o}', {}, city, expect=200)
    assert any(x['id'] == o for x in call('GET', '/organizations/deleted', token=city, expect=200)[1]['items'])
    call('POST', f'/organizations/{o}/restore', {}, city, expect=200)
    assert any(x['id'] == o for x in call('GET', '/organizations', token=city, expect=200)[1]['items'])
    # сводка ЦК по республике
    sm = call('GET', '/structure/summary', token=rep, expect=200)[1]
    assert sm['oblast_orgs'] >= 2 and sm['primary_orgs'] >= 3 and sm['members'] >= 3, sm
check('поправки 18.12: страницы Горкома/ЦК, Админ-2 только просмотр, предложения и объявления по уровням, восстановление ППО, сводка ЦК', t_corrections_18_12)

def t_corrections_22_12():
    city, rep, ppo = S['city'], S['rep'], S['ppo']
    import datetime as dt
    day = lambda n: (dt.date.today() + dt.timedelta(days=n)).isoformat()
    # архив объявлений: после даты — в архиве, через год удаляется
    for title, d in (('Прошло вчера', -1), ('Прошло давно', -400), ('Сегодняшнее', 0)):
        call('POST', '/announcements', {'title': title, 'body': 'Текст', 'tag': 'Обучение', 'event_date': day(d)}, city, expect=200)
    cur = call('GET', '/announcements', token=city, expect=200)[1]; arc = call('GET', '/announcements?archive=1', token=city, expect=200)[1]
    assert 'Сегодняшнее' in [a['title'] for a in cur['items']] and 'Прошло вчера' not in [a['title'] for a in cur['items']]
    assert [a['title'] for a in arc['items']] == ['Прошло вчера'] and cur['archive_count'] == 1, arc
    assert not call('GET', '/announcements?archive=1', token=S['mem'], expect=200)[1]['items']          # видимость та же, что у текущих
    call('POST', '/events', {'title': 'Недавний семинар', 'category': 'Обучение', 'starts_at': day(-10) + ' 10:00:00', 'place': 'Зал', 'capacity': 5}, city, expect=200)
    call('POST', '/events', {'title': 'Старый семинар', 'category': 'Обучение', 'starts_at': day(-400) + ' 10:00:00', 'place': 'Зал', 'capacity': 5}, city, expect=200)
    ev = [e['title'] for e in call('GET', '/events', token=city, expect=200)[1]['items']]
    assert 'Недавний семинар' in ev and 'Старый семинар' not in ev, ev
    # ЦК: чужую страницу и вход не меняет, пустой второй вход создать может
    assert call('PATCH', f'/union-orgs/{S["alm_union"]}', {'name': 'Переименовано ЦК'}, rep)[0] == 403
    assert call('POST', f'/union-orgs/{S["alm_union"]}/accounts', {'slot': 1, 'email': 'x22@test.kz', 'phone': '+77010009022', 'password': 'Gorkom999'}, rep)[0] == 403
    call('POST', f'/union-orgs/{S["alm_union"]}/accounts', {'slot': 2, 'email': 'alm2@test.kz', 'phone': '+77010009023', 'password': 'Gorkom999'}, rep, expect=200)
    login('almaty@test.kz', 'Gorkom123')
    it = call('GET', f'/union-orgs/{S["alm_union"]}', token=rep, expect=200)[1]['item']
    assert it['can_manage'] is False and it['can_issue'] is True and len(it['accounts']) == 2, it
    assert call('PATCH', f'/organizations/{S["A"]}', {'name': 'Чужая', 'type_id': 2, 'territory_id': S['esil']}, rep)[0] == 403
    assert call('DELETE', f'/organizations/{S["C"]}', {}, rep)[0] == 403
    assert call('POST', '/role-assignments', {'user_id': S['m2'], 'role': 'ppo_admin', 'scope_type': 'organization', 'scope_id': S['B']}, rep)[0] == 403
    # свои филиалы и ППО ЦК добавляет
    roots = call('GET', '/structure', token=rep, expect=200)[1]['children']
    br = next(t for t in roots if t['kind'] == 'branches'); own = next(t for t in roots if t['kind'] == 'central_ppo')
    assert call('POST', '/organizations', {'name': 'ППО мимо филиала', 'type_id': 2, 'territory_id': br['id']}, rep)[0] in (403, 422)
    b = call('POST', '/territories', {'name': 'Филиал 22', 'level': 'city', 'kind': 'branch', 'parent_id': br['id']}, rep, expect=200)[1]['id']
    call('POST', '/organizations', {'name': 'ППО филиала', 'type_id': 2, 'territory_id': b}, rep, expect=200)
    o = call('POST', '/organizations', {'name': 'ППО ЦК', 'type_id': 9, 'territory_id': own['id']}, rep, expect=200)[1]['id']
    d = call('GET', f'/organizations/{o}', token=rep, expect=200)[1]
    assert d['can_manage'] and d['organization']['upper_name'].startswith('Казахстанский отраслевой'), d
    assert call('GET', '/structure/summary', token=rep, expect=200)[1]['central_ppo'] == 1
    assert call('DELETE', f'/territories/{own["id"]}', token=rep)[0] == 409
    assert call('POST', '/organizations', {'name': 'Горком в ППО ЦК', 'type_id': 2, 'territory_id': own['id']}, city)[0] == 403
    # вышестоящая организация у ППО Астаны — Горком
    assert call('GET', f'/organizations/{S["A"]}', token=city, expect=200)[1]['organization']['upper_name'] == 'Профсоюз работников образования города Астаны'
    # страницы регионов и районов открываются, вышестоящая организация подставляется
    st = call('GET', f'/structure?territory_id={S["esil"]}', token=city, expect=200)[1]
    assert st['can_manage_orgs'] and st['upper_name'] == 'Профсоюз работников образования города Астаны' and st['breadcrumbs'], st
    assert call('GET', f'/structure?territory_id={br["id"]}', token=rep, expect=200)[1]['can_manage'] is True
    # 24.12: в профиле ЧП и председателя — вышестоящая организация его ППО; у Горкома наименование на казахском
    assert call('GET', '/auth/me', token=ppo, expect=200)[1]['user']['organization']['upper_name'] == 'Профсоюз работников образования города Астаны'
    assert call('GET', f'/union-orgs/{S["ast_union"]}', token=city, expect=200)[1]['item']['name_kz'].startswith('Астана қаласының')
    # Обком ведёт свою структуру сам
    akm = next(t for t in roots if t['name'] == 'Акмолинская область')
    uo = call('POST', '/union-orgs', {'territory_id': akm['id'], 'name': 'Акмолинский Обком'}, rep, expect=200)[1]['id']
    call('POST', f'/union-orgs/{uo}/accounts', {'slot': 1, 'email': 'akm@test.kz', 'phone': '+77010009024', 'password': 'Obkom12345'}, rep, expect=200)
    obk = login('akm@test.kz', 'Obkom12345')
    t = call('POST', '/territories', {'name': 'Тестовый район', 'parent_id': akm['id'], 'level': 'district', 'kind': 'district'}, obk, expect=200)[1]['id']
    call('POST', '/union-orgs', {'territory_id': t, 'name': 'Тестовый Райком'}, obk, expect=200)
    p = call('POST', '/organizations', {'name': 'Школа района', 'type_id': 2, 'territory_id': t}, obk, expect=200)[1]['id']
    assert call('GET', f'/organizations/{p}', token=obk, expect=200)[1]['organization']['upper_name'] == 'Тестовый Райком'
    assert call('POST', '/territories', {'name': 'Чужой район', 'parent_id': S['ast_city'], 'level': 'district', 'kind': 'district'}, obk)[0] == 403
    assert call('POST', '/territories', {'name': 'Область от Обкома', 'level': 'region', 'kind': 'oblast'}, obk)[0] == 403
check('поправки 22.12: архив на год, ЦК ведёт только свои филиалы и ППО и не меняет чужие страницы и пароли, Обком сам ведёт область', t_corrections_22_12)

def t_two_factor():
    S['totp'] = {}
    bad = lambda c: '000000' if c != '000000' else '111111'
    # член профсоюза — только пароль, но код может включить сам
    r = call('POST', '/auth/login', {'login': 'm4@test.kz', 'password': 'Secret123'}, expect=200)[1]
    assert 'token' in r and r['user']['two_factor'] == {'enabled': False, 'required': False, 'mail': True}, r
    # Горком: после пароля сеанса ещё нет — только «введите код»
    r = call('POST', '/auth/login', {'login': 'almaty@test.kz', 'password': 'Gorkom123'}, expect=200)[1]
    assert set(r) == {'step', 'ticket', 'to'} and r['step'] == 'mail' and r['to'] == 'al***@test.kz', r
    code = mail_code('almaty@test.kz')
    assert call('GET', '/auth/me', token=r['ticket'])[0] == 401
    assert call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': bad(code)})[0] == 422
    assert call('POST', '/auth/login/code', {'ticket': 'x' * 64, 'code': code})[0] == 410
    ok = call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': code, 'remember': True}, expect=200)[1]
    assert ok['user']['two_factor']['required'] and len(ok['device']) == 64
    assert call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': code})[0] == 410                       # второй раз не срабатывает
    # «не спрашивать на этом компьютере» — только для этого входа
    assert 'token' in call('POST', '/auth/login', {'login': 'almaty@test.kz', 'password': 'Gorkom123', 'device': ok['device']}, expect=200)[1]
    assert 'step' in call('POST', '/auth/login', {'login': 'gorkom@test.kz', 'password': 'Gorkom123', 'device': ok['device']}, expect=200)[1]
    # подключение Authenticator
    tok = ok['token']
    assert call('POST', '/auth/2fa/setup', {'password': 'Wrong1234'}, tok)[0] == 422
    s = call('POST', '/auth/2fa/setup', {'password': 'Gorkom123'}, tok, expect=200)[1]
    assert s['uri'].startswith('otpauth://totp/Kasipodak') and len(s['secret']) == 32, s
    assert call('POST', '/auth/2fa/enable', {'ticket': s['ticket'], 'code': bad(totp(s['secret']))}, tok)[0] == 422
    assert call('POST', '/auth/2fa/enable', {'ticket': s['ticket'], 'code': totp(s['secret'])}, S['mem'])[0] == 403   # чужой запрос
    call('POST', '/auth/2fa/enable', {'ticket': s['ticket'], 'code': totp(s['secret'], -1)}, tok, expect=200)
    assert call('POST', '/auth/2fa/disable', {'password': 'Gorkom123', 'code': totp(s['secret'])}, tok)[0] == 403     # для Горкома обязателен
    r = call('POST', '/auth/login', {'login': 'almaty@test.kz', 'password': 'Gorkom123', 'device': ok['device']}, expect=200)[1]
    assert r['step'] == 'totp' and r['can_mail'], r                                                                 # компьютер забыт, код из приложения
    c = totp(s['secret'])
    S['alm'] = call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': c}, expect=200)[1]['token']
    r = call('POST', '/auth/login', {'login': 'almaty@test.kz', 'password': 'Gorkom123'}, expect=200)[1]
    assert call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': c})[0] == 422                           # тот же код повторно
    call('POST', '/auth/login/mail', {'ticket': r['ticket']}, expect=200)                                           # телефона нет под рукой
    call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': mail_code('almaty@test.kz')}, expect=200)
    # 5 неверных кодов подряд — блокировка
    r = call('POST', '/auth/login', {'login': 'alm2@test.kz', 'password': 'Gorkom999'}, expect=200)[1]
    c = mail_code('alm2@test.kz')
    assert [call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': bad(c)})[0] for _ in range(5)] == [422] * 5
    assert call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': c})[0] == 410
    assert call('POST', '/auth/login', {'login': 'alm2@test.kz', 'password': 'Gorkom999'})[0] == 429
    # после сброса пароля по почте код на ту же почту Authenticator не заменяет
    call('POST', '/auth/password/forgot', {'email': 'almaty@test.kz'}, expect=200)
    tk = re.findall(r'token=([a-f0-9]{64})', open(MAIL_LOG, encoding='utf8').read())[-1]
    call('POST', '/auth/password/reset', {'token': tk, 'password': 'Gorkom777'}, expect=200)
    r = call('POST', '/auth/login', {'login': 'almaty@test.kz', 'password': 'Gorkom777'}, expect=200)[1]
    assert r['step'] == 'totp' and r['can_mail'] is False and call('POST', '/auth/login/mail', {'ticket': r['ticket']})[0] == 403, r
    # Админ-1 задал Админу-2 новый пароль — прежние телефоны и сеансы не действуют
    v = login('apparat@test.kz', 'Apparat123')
    s2 = call('POST', '/auth/2fa/setup', {'password': 'Apparat123'}, v, expect=200)[1]
    call('POST', '/auth/2fa/enable', {'ticket': s2['ticket'], 'code': totp(s2['secret'])}, v, expect=200)
    call('POST', f'/union-orgs/{S["ast_union"]}/accounts', {'slot': 2, 'email': 'apparat@test.kz', 'phone': '+77010009003', 'password': 'Apparat456'}, S['city'], expect=200)
    assert call('GET', '/auth/me', token=v)[0] == 401
    assert call('POST', '/auth/login', {'login': 'apparat@test.kz', 'password': 'Apparat456'}, expect=200)[1]['step'] == 'mail'
check('24.12: вход с кодом — почта, Authenticator, запоминание компьютера, блокировка, повтор кода, смена пароля', t_two_factor)


def session_hours(token, shift=0):
    """Сколько часов осталось сеансу; shift — состарить его на столько часов (как будто человек вошёл раньше)."""
    php = """require 'src/bootstrap.php'; use KS\\Core\\Db; $h = hash('sha256', $argv[1]); $s = Db::one('SELECT * FROM sessions WHERE token_hash = ?', [$h]); $k = (int) $argv[2] * 3600;
        if ($k) { $o = static fn($d) => date('Y-m-d H:i:s', strtotime($d) - $k); Db::update('sessions', ['created_at' => $o($s['created_at']), 'last_seen_at' => $o($s['last_seen_at']), 'expires_at' => $o($s['expires_at'])], 'token_hash = ?', [$h]); $s = Db::one('SELECT * FROM sessions WHERE token_hash = ?', [$h]); }
        echo round((strtotime($s['expires_at']) - time()) / 3600);"""
    return int(subprocess.run(['php', '-r', php, token, str(shift)], cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))), capture_output=True, text=True, check=True).stdout)

def t_storage():
    """На сервере в .env стоит пустой STORAGE_PATH= — файлы должны идти в backend/storage/uploads, а не в корень диска."""
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    run = lambda path: subprocess.run(['php', 'bin/check-files.php'], cwd=root, capture_output=True, text=True, env={**os.environ, 'STORAGE_PATH': path})
    r = run('')
    assert r.returncode == 0 and os.path.realpath(root) + '/storage/uploads' in r.stdout, r.stdout + r.stderr
    assert run('/proc/nowhere').returncode == 1, 'недоступная папка должна быть замечена'

check('25.12: файлы сохраняются и при пустом STORAGE_PATH, как на сервере', t_storage)

def t_stay():
    enter = lambda **k: call('POST', '/auth/login', {'login': 'm4@test.kz', 'password': 'Secret123', **k}, expect=200)[1]['token']
    alive = lambda t: call('GET', '/auth/me', token=t)[0] == 200
    # без отметки: 12 часов бездействия
    t = enter()
    assert session_hours(t) == 12
    session_hours(t, 11); assert alive(t) and session_hours(t) == 12, 'пока человек работает, сеанс продлевается'
    session_hours(t, 13); assert not alive(t)
    # «Не выходить из системы»: 30 дней с последнего захода, но не больше 90 дней подряд
    t = enter(stay=True)
    assert session_hours(t) == 720
    for left in (720, 720, 6 * 24): session_hours(t, 28 * 24); assert alive(t) and session_hours(t) == left, (left, session_hours(t))
    session_hours(t, 7 * 24); assert not alive(t)
    # отметка доходит и через вход с кодом
    r = call('POST', '/auth/login', {'login': 'rep@test.kz', 'password': 'Secret123', 'stay': True}, expect=200)[1]
    code = totp(S['totp']['rep@test.kz']) if r['step'] == 'totp' else mail_code('rep@test.kz')
    assert session_hours(call('POST', '/auth/login/code', {'ticket': r['ticket'], 'code': code, 'stay': True}, expect=200)[1]['token']) == 720
    # выход закрывает и такой сеанс
    t = enter(stay=True); call('POST', '/auth/logout', {}, t, expect=200); assert not alive(t)

check('25.12: «Не выходить из системы» — 30 дней, без отметки 12 часов бездействия', t_stay)

def t_submissions():
    """30.12: ходатайство о награждении, отчёт по финансам, акт ревкомиссии — черновик → Горком → решение."""
    ppo, city = login('m1@test.kz'), S['city']
    mem = login('m4@test.kz')
    ppl = call('GET', '/submissions/people?q=', token=ppo, expect=200)[1]['items']; assert ppl, ppl
    assert call('GET', '/submissions/people?q=Нетакого', token=ppo, expect=200)[1]['items'] == []
    m = ppl[0]; aw = {'member_id': m['id'], 'award': 'gramota', 'occasion': 'mar8', 'date': '2026-12-30', 'member': 'Подмена', 'org': 'Чужая'}
    call('POST', '/submissions', {'kind': 'award', 'data': {**aw, 'member_id': 999999}}, token=ppo, expect=422)   # нет в ЦСП
    call('POST', '/submissions', {'kind': 'award', 'data': {**aw, 'award': 'medal'}}, token=ppo, expect=422)
    call('POST', '/submissions', {'kind': 'award', 'data': aw}, token=city, expect=403)                          # подаёт только Профком
    i = call('POST', '/submissions', {'kind': 'award', 'data': aw}, token=ppo, expect=200)[1]['id']
    it = call('GET', f'/submissions/{i}', token=ppo, expect=200)[1]['item']
    assert it['status'] == 'draft' and it['data']['member'] == m['name'] and it['data']['org'] != 'Чужая' and it['can_edit'] and not it['can_decide'], it
    call('GET', f'/submissions/{i}', token=city, expect=404)                                                       # черновик Горком не видит
    call('POST', f'/submissions/{i}/send', {}, token=ppo, expect=200)
    call('PATCH', f'/submissions/{i}', {'data': aw}, token=ppo, expect=409)
    call('POST', f'/submissions/{i}/decision', {'status': 'approved'}, token=ppo, expect=403)
    call('POST', '/submissions', {'kind': 'award', 'data': aw, 'send': True}, token=ppo, expect=409)               # второе по тому же человеку
    assert any(x['id'] == i for x in call('GET', '/submissions?group=award', token=city, expect=200)[1]['items'])
    call('POST', f'/submissions/{i}/decision', {'status': 'rejected'}, token=city, expect=422)
    call('POST', f'/submissions/{i}/decision', {'status': 'rejected', 'comment': 'Нет наградного листа'}, token=city, expect=200)
    call('PATCH', f'/submissions/{i}', {'data': {**aw, 'award': 'letter', 'occasion': 'age50'}, 'send': True}, token=ppo, expect=200)
    call('POST', f'/submissions/{i}/decision', {'status': 'approved'}, token=city, expect=200)
    call('POST', f'/submissions/{i}/decision', {'status': 'approved'}, token=city, expect=409)
    call('DELETE', f'/submissions/{i}', token=ppo, expect=403)
    y = int(time.strftime('%Y'))
    fin = {'year': y, 'held': '2 460 000', 'paid': '2400000,50', 'culture': '480000', 'director': 'Иванов И.И.'}
    call('POST', '/submissions', {'kind': 'fin_report', 'data': {**fin, 'aid': 'сто'}}, token=ppo, expect=422)
    call('POST', '/submissions', {'kind': 'fin_report', 'data': {'year': y}, 'send': True}, token=ppo, expect=422)
    call('POST', '/submissions', {'kind': 'fin_report', 'data': {**fin, 'year': y + 1}}, token=ppo, expect=422)
    f = call('POST', '/submissions', {'kind': 'fin_report', 'data': fin, 'send': True}, token=ppo, expect=200)[1]['id']
    d = call('GET', f'/submissions/{f}', token=city, expect=200)[1]['item']; assert d['data']['paid'] == 2400000.5 and not d['can_decide'] and not d['can_fix'], d
    S['fin_report'] = f
    call('POST', '/submissions', {'kind': 'fin_report', 'data': fin, 'send': True}, token=ppo, expect=409)         # второй отчёт за тот же год
    a = call('POST', '/submissions', {'kind': 'fin_act', 'data': {**fin, 'regular': 'нерегулярно', 'reason_irregular': 'Задержка', 'krk': 'А\nБ', 'date': '2026-12-30'}}, token=ppo, expect=200)[1]['id']
    assert call('GET', f'/submissions/{a}', token=ppo, expect=200)[1]['item']['data']['reason_irregular'] == 'Задержка'
    call('DELETE', f'/submissions/{a}', token=ppo, expect=200); call('GET', f'/submissions/{a}', token=ppo, expect=404)
    call('GET', '/submissions', token=mem, expect=403); call('GET', f'/submissions/{f}', token=mem, expect=404)
check('30.12: награждение и финансовые документы — черновик, отправка, решение Горкома, только люди из ЦСП', t_submissions)

def t_2027():
    """02.01.2027: награды по видам, отчёт по финансам — бухгалтеру Горкома, статистика с правкой Админ-1, пол."""
    ppo, city = login('m1@test.kz'), S['city']; f = S['fin_report']
    m = call('GET', '/submissions/people?q=', token=ppo, expect=200)[1]['items'][0]
    for award, occ, code in (('gramota', 'age50', 422), ('letter', 'mar8', 422), ('letter', 'pension', 200), ('gramota', 'teacher', 200)):
        i = call('POST', '/submissions', {'kind': 'award', 'data': {'member_id': m['id'], 'award': award, 'occasion': occ}}, token=ppo, expect=code)[1]
        if code == 200: call('DELETE', f"/submissions/{i['id']}", token=ppo, expect=200)
    # Админ-1 отчёт видит, но не принимает и не правит
    call('POST', f'/submissions/{f}/decision', {'status': 'approved'}, token=city, expect=403)
    call('PATCH', f'/submissions/{f}', {'data': {'held': '1', 'paid': '1'}}, token=city, expect=403)
    # бухгалтера назначает Горком; роль действует только на отчёты
    u = reg('buh@test.kz', '+77015999001', S['B'], 'Бухгалтерова', 'Асель'); bid = u['user']['id']
    call('POST', f'/members/{bid}/approve', {}, token=city, expect=200)
    call('POST', '/role-assignments', {'user_id': bid, 'role': 'city_accountant', 'scope_type': 'territory', 'scope_id': S['ast_region']}, ppo, expect=403)
    call('POST', '/role-assignments', {'user_id': bid, 'role': 'city_accountant', 'scope_type': 'territory', 'scope_id': S['alm_city']}, city, expect=403)
    call('POST', '/role-assignments', {'user_id': bid, 'role': 'city_accountant', 'scope_type': 'territory', 'scope_id': S['ast_city']}, city, expect=200)
    buh = login('buh@test.kz')
    assert [x['id'] for x in call('GET', '/submissions', token=buh, expect=200)[1]['items']] == [f]                # только отчёты, без ходатайств и актов
    call('GET', '/members', token=buh, expect=403); call('GET', '/requests?scope=org', token=buh)
    it = call('GET', f'/submissions/{f}', token=buh, expect=200)[1]['item']; assert it['can_fix'] and it['can_decide'] and not it['can_edit'], it
    d = {**it['data'], 'held': '2 500 000', 'org': 'Чужая', 'chair': 'Чужой'}
    call('PATCH', f'/submissions/{f}', {'data': d, 'updated_at': '2000-01-01 00:00:00'}, token=buh, expect=409)
    assert call('PATCH', f'/submissions/{f}', {'data': d, 'updated_at': it['updated_at']}, token=buh, expect=200)[1]['changed']
    n = call('GET', f'/submissions/{f}', token=ppo, expect=200)[1]['item']
    assert n['data']['held'] == 2500000 and n['data']['org'] == it['data']['org'] and n['data']['chair'] == it['data']['chair'] and n['status'] == 'sent', n
    assert n['history'][-1]['status'] == 'fixed' and '2 460 000 → 2 500 000' in n['history'][-1]['comment'], n['history']
    call('PATCH', f'/submissions/{f}', {'data': n['data']}, token=ppo, expect=409)
    call('POST', f'/submissions/{f}/decision', {'status': 'approved'}, token=buh, expect=200)
    assert call('GET', f'/submissions/{f}', token=buh, expect=200)[1]['item']['can_fix']
    # статистика: считается по списку, дополняется вручную, Админ-1 правит и принимает
    day = time.strftime('%Y-%m-%d')
    s = call('GET', f'/submissions/stats?date={day}', token=ppo, expect=200)[1]; v = s['values']
    act = call('GET', '/members?status=active&per_page=100', token=ppo, expect=200)[1]['items']
    assert v['members'] == len(act) == v['pedagogues'] + v['others'] + v['leave'] and v['men'] + v['women'] + s['no_gender'] == v['members'] and v['accepted'] >= 1, s
    assert v['first_time'] >= 1 and v['first_time'] <= v['accepted'], v
    z = call('GET', f"/submissions/stats?date={day}&organization_id={S['A']}", token=city, expect=200)[1]; assert z['values'] == v and z['org'] == 'Тестовая школа А' and z['chair'], z
    call('GET', f"/submissions/stats?date={day}&organization_id={S['C']}", token=city, expect=403); call('GET', f"/submissions/stats?date={day}&organization_id={S['A']}", token=buh, expect=403)
    call('GET', f"/submissions/stats?date={day}&organization_id={S['B']}", token=ppo, expect=403)
    w = act[-1]; call('PATCH', f"/members/{w['id']}", {'on_leave': True, 'gender': 'М'}, token=ppo, expect=200)
    v2 = call('GET', f'/submissions/stats?date={day}', token=ppo, expect=200)[1]['values']; assert v2['leave'] == v['leave'] + 1 and v2['men'] == v['men'] + 1, v2
    call('PATCH', f"/members/{w['id']}", {'on_leave': False, 'gender': 'f'}, token=ppo, expect=200); call('PATCH', f"/members/{w['id']}", {'gender': 'х'}, token=ppo, expect=422)
    call('GET', f'/submissions/stats?date={day}', token=city, expect=403); call('GET', f'/submissions/stats?date={day}', token=buh, expect=403)
    st = {'date': day, **v, 'total': 30, 'first_time': ''}
    call('POST', '/submissions', {'kind': 'stat_form', 'data': st, 'send': True}, token=ppo, expect=422)          # нет впервые вступивших
    call('POST', '/submissions', {'kind': 'stat_form', 'data': {**st, 'men': '-1'}}, token=ppo, expect=422)
    i = call('POST', '/submissions', {'kind': 'stat_form', 'data': {**st, 'first_time': 1, 'exp40': 0}, 'send': True}, token=ppo, expect=200)[1]['id']
    call('POST', '/submissions', {'kind': 'stat_form', 'data': {**st, 'first_time': 1, 'exp40': 0}, 'send': True}, token=ppo, expect=409)
    call('GET', f'/submissions/{i}', token=buh, expect=404)
    it = call('GET', f'/submissions/{i}', token=city, expect=200)[1]['item']; assert it['can_fix'] and it['can_decide'], it
    call('PATCH', f'/submissions/{i}', {'data': {**it['data'], 'total': 31}}, token=city, expect=200)
    assert call('GET', f'/submissions/{i}', token=ppo, expect=200)[1]['item']['data']['total'] == 31
    call('PATCH', f'/submissions/{i}', {'data': it['data']}, token=login('rep@test.kz'), expect=404)
    call('POST', f'/submissions/{i}/decision', {'status': 'approved'}, token=city, expect=200)
    # перевод в другую школу и выход считаются выбытием с причиной
    x = reg('ushel@test.kz', '+77015999002', S['A'], 'Ушедший', 'Арман')['user']['id']; call('POST', f'/members/{x}/approve', {}, token=ppo, expect=200)
    call('PATCH', f'/members/{x}', {'organization_id': S['B']}, token=city, expect=200)
    y = reg('vyshel@test.kz', '+77015999003', S['A'], 'Вышедший', 'Арман')['user']['id']; call('POST', f'/members/{y}/approve', {}, token=ppo, expect=200)
    call('POST', f'/members/{y}/exclude', {'reason': 'Нежелание состоять в Профсоюзе'}, token=ppo, expect=200)
    v3 = call('GET', f'/submissions/stats?date={day}', token=ppo, expect=200)[1]['values']
    assert v3['left_move'] == v['left_move'] + 1 and v3['left_will'] == v['left_will'] + 1 and v3['left'] == v['left'] + 2 and v3['members'] == v['members'], (v, v3)
    assert any('наградах' in x['title'] for x in call('GET', '/documents', token=ppo, expect=200)[1]['items'])
check('02.01.2027: награды по видам, отчёт принимает и правит бухгалтер, статистика с правкой Админ-1, пол', t_2027)

def t_super():
    r = call('POST', '/auth/login', {'login': 'root@test.kz', 'password': 'Secret123'}, expect=200)[1]
    assert r['step'] in ('mail', 'totp'), 'главный администратор обязан входить с кодом'
    root = S['root'] = login('root@test.kz')
    me = call('GET', '/auth/me', token=root, expect=200)[1]['user']
    assert me['is_super'] and me['union_org'] is None and 'system.admin' in me['permissions'], me
    # панель закрыта для всех остальных
    for t in (S['mem'], S['city'], S['rep'], login('apparat@test.kz', 'Apparat456')):
        for m, path in (('GET', '/admin/overview'), ('GET', '/admin/users'), ('POST', '/admin/users/1/password'), ('PATCH', '/admin/users/1'), ('POST', '/admin/users/1/block'), ('POST', '/admin/users/1/2fa-reset'), ('POST', '/admin/users/1/reset-link')):
            assert call(m, path, {} if m != 'GET' else None, t)[0] == 403, path
    o = call('GET', '/admin/overview', token=root, expect=200)[1]
    assert o['counts']['members'] >= 3 and o['server']['two_factor'] == 'admins', o
    # роль нельзя назначить или увидеть снизу
    assert not any(x['code'] == 'super_admin' for x in call('GET', '/roles', token=S['rep'], expect=200)[1]['roles'])
    mid = call('GET', '/auth/me', token=S['mem'], expect=200)[1]['user']['id']
    assert call('POST', '/role-assignments', {'user_id': mid, 'role': 'super_admin', 'scope_type': 'global'}, S['rep'])[0] == 403
    assert call('POST', '/role-assignments', {'user_id': mid, 'role': 'super_admin', 'scope_type': 'global'}, root)[0] == 403
    # управляет тем, что ЦК запрещено: чужая ППО, страница и вход Горкома
    n = call('POST', '/organizations', {'name': 'Школа от главного администратора', 'type_id': 2, 'territory_id': S['esil']}, root, expect=200)[1]['id']
    call('PATCH', f'/organizations/{n}', {'name': 'Школа переименована', 'type_id': 2, 'territory_id': S['esil']}, root, expect=200)
    call('DELETE', f'/organizations/{n}', {}, root, expect=200)
    call('PATCH', f'/union-orgs/{S["alm_union"]}', {'name': 'Горком Алматы', 'phone': '8-727-000-00-00'}, root, expect=200)
    call('POST', f'/union-orgs/{S["alm_union"]}/accounts', {'slot': 1, 'email': 'almaty@test.kz', 'phone': '+77010009002', 'password': 'NewGorkom1'}, root, expect=200)
    assert call('GET', '/auth/me', token=S['alm'])[0] == 401, 'после смены пароля старый сеанс закрыт'
    S['alm'] = login('almaty@test.kz', 'NewGorkom1')
    # видит всех: поиск, смена почты, временный пароль, блокировка
    u = call('GET', '/admin/users?q=almaty@test', token=root, expect=200)[1]['items'][0]
    assert u['is_org'] and u['can_edit']
    assert call('PATCH', f'/admin/users/{u["id"]}', {'email': 'gorkom@test.kz', 'phone': '+77010009002'}, root)[0] == 409
    call('PATCH', f'/admin/users/{u["id"]}', {'email': 'almaty2@test.kz', 'phone': '+77010009002'}, root, expect=200)
    pw = call('POST', f'/admin/users/{u["id"]}/password', {}, root, expect=200)[1]['temp_password']
    S['alm'] = login('almaty2@test.kz', pw)
    call('POST', f'/admin/users/{u["id"]}/reset-link', {}, root, expect=200)
    assert 'TO:almaty2@test.kz SUBJ:Восстановление' in open(MAIL_LOG, encoding='utf8').read()
    call('POST', f'/admin/users/{u["id"]}/block', {'reason': 'Проверка'}, root, expect=200)
    assert call('POST', '/auth/login', {'login': 'almaty2@test.kz', 'password': pw})[0] == 403
    assert any(x['id'] == u['id'] for x in call('GET', '/admin/users?kind=blocked', token=root, expect=200)[1]['items'])
    call('POST', f'/admin/users/{u["id"]}/unblock', {}, root, expect=200)
    # свой телефон: только с текущим паролем, чужой номер занять нельзя, остальным закрыто
    assert call('POST', '/admin/me/phone', {'phone': '+77015550101', 'current': 'nope'}, root)[0] == 422
    assert call('POST', '/admin/me/phone', {'phone': '+77010009002', 'current': 'Secret123'}, root)[0] == 409
    assert call('POST', '/admin/me/phone', {'phone': '+77015550101', 'current': 'Secret123'}, S['city'])[0] == 403
    call('POST', '/admin/me/phone', {'phone': '8 701 555 01 01', 'current': 'Secret123'}, root, expect=200)
    assert call('GET', '/auth/me', token=root, expect=200)[1]['user']['phone'] == '+77015550101'
    # себя и другого главного администратора из панели не трогают
    assert call('POST', f'/admin/users/{me["id"]}/block', {'reason': 'x'}, root)[0] == 403
    for kind in ('all', 'admins', 'orgs', 'members', 'pending', 'blocked', 'never'): call('GET', f'/admin/users?kind={kind}', token=root, expect=200)
    assert call('GET', '/members', token=root, expect=200)[1]['total'] >= 3
    assert len(call('GET', '/announcements', token=root, expect=200)[1]['items']) >= 2
    for path in ('/events', '/proposals', '/documents', '/archive', '/analytics', '/audit', '/structure', '/requests?scope=org', '/role-assignments', '/notifications', '/profile'): call('GET', path, token=root, expect=200)
    assert any(a['action'] == 'admin.password' for a in call('GET', '/audit', token=root, expect=200)[1]['items'])
check('24.12: главный администратор управляет всем, панель закрыта для остальных', t_super)

def t_flow():
    """Один путь целиком: регистрация → приём → заявка с файлами → Профком → Горком → выплата. Файлы сверяются по содержимому."""
    root = S['root']; city = S['city']
    chair_mail = 'chair.flow@test.kz'
    call('POST', '/members', {'last_name': 'Потокова', 'first_name': 'Мария', 'birth_date': '1980-02-02', 'email': chair_mail, 'phone': '+77017770001', 'organization_id': S['B'],
        'position_id': next(p['id'] for p in S['ref']['positions'] if p['name'] == 'Учитель математики'), 'union_joined_at': '2010-01-01'}, city, expect=200)
    cu = call('GET', '/admin/users?q=' + chair_mail, token=root, expect=200)[1]['items'][0]
    pw = call('POST', f'/admin/users/{cu["id"]}/password', {}, root, expect=200)[1]['temp_password']
    old = call('POST', '/auth/login', {'login': chair_mail, 'password': pw, 'stay': True}, expect=200)[1]['token']      # пока обычный член — без кода
    call('POST', '/role-assignments', {'user_id': cu['id'], 'role': 'ppo_admin', 'scope_type': 'organization', 'scope_id': S['B']}, city, expect=200)
    assert call('GET', '/auth/me', token=old)[0] == 401, 'назначен председателем — вход без кода закрылся'
    assert call('POST', '/auth/login', {'login': chair_mail, 'password': pw}, expect=200)[1]['step'] == 'mail'
    chair = login(chair_mail, pw)
    tok = reg('flow@test.kz', '+77017770002', S['B'], 'Сквозной', 'Тест')['token']
    uid = call('GET', '/auth/me', token=tok, expect=200)[1]['user']['id']
    assert any('Сквозной' in n['text'] for n in call('GET', '/notifications', token=chair, expect=200)[1]['items']), 'Профком получил уведомление о заявлении'
    call('POST', f'/members/{uid}/approve', {'union_joined_at': '2015-01-01'}, chair, expect=200)
    pdf = PDF + os.urandom(3000); png = b'\x89PNG\r\n\x1a\n' + base64.b64decode('AAAADUlIRFIAAAABAAAAAQgGAAAAHxXEiQAAAA1JREFUeNpj+M/wHwAEAQH/7yMK/gAAAABJRU5ErkJggg==')
    rid = call('POST', '/requests', {'type': 'aid', 'aid_type': 'death_relative', 'reason': 'Сквозная проверка пути заявки', 'confirm': '1'}, tok,
        files={'files[0]': ('Удостоверение.pdf', pdf, 'application/pdf'), 'files[1]': ('Свидетельство.pdf', pdf[::1], 'application/pdf'), 'files[2]': ('Родство.png', png, 'image/png'), 'files[3]': ('Справка банка.pdf', pdf, 'application/pdf')}, expect=200)[1]['id']
    def same(t, who):
        fs = call('GET', f'/requests/{rid}', token=t, expect=200)[1]['request']['files']
        assert len(fs) == 4, (who, len(fs))
        for f in fs:
            st, raw = call('GET', f'/requests/{rid}/files/{f["id"]}', token=t)
            raw = raw if isinstance(raw, bytes) else b''
            assert st == 200 and raw == (png if f['original_name'].endswith('.png') else pdf), (who, f['original_name'], st, len(raw))
    same(tok, 'член профсоюза'); same(chair, 'председатель ППО')
    call('POST', f'/requests/{rid}/status', {'status': 'review'}, chair, expect=200)
    call('POST', f'/requests/{rid}/status', {'status': 'sent', 'petition': 'Профком ходатайствует об оказании помощи'}, chair, expect=200)
    same(city, 'Горком'); same(root, 'главный администратор')
    fid = call('GET', f'/requests/{rid}', token=city, expect=200)[1]['request']['files'][0]['id']
    for t, who in ((S['alm'], 'Горком другого города'), (S['mem'], 'член другой ППО'), (None, 'без входа')): assert call('GET', f'/requests/{rid}/files/{fid}', token=t)[0] in (401, 403, 404), who
    assert any(f'№{rid}' in n['text'] or 'матпомощь' in n['text'] for n in call('GET', '/notifications', token=city, expect=200)[1]['items']), 'Горком получил уведомление'
    call('POST', f'/requests/{rid}/status', {'status': 'approved'}, city, expect=200)
    call('POST', f'/requests/{rid}/status', {'status': 'paid'}, city, expect=200)
    assert call('GET', f'/requests/{rid}', token=tok, expect=200)[1]['request']['status'] == 'paid'
    assert any(f'№{rid}' in n['text'] and 'выплачено' in n['text'].lower() for n in call('GET', '/notifications', token=tok, expect=200)[1]['items'])
    # объявление и мероприятие ППО → свой член видит, чужой нет
    call('POST', '/announcements', {'title': 'Сквозное объявление', 'body': 'Проверка', 'tag': 'Обучение'}, chair, expect=200)
    see = lambda t: any(a['title'] == 'Сквозное объявление' for a in call('GET', '/announcements', token=t, expect=200)[1]['items'])
    assert see(tok) and see(chair) and see(root) and not see(S['mem'])
    # документ Профкома: загрузил председатель → скачал член своей ППО тот же файл, чужой не может
    did = call('POST', '/documents', {'title': 'Протокол проверки', 'category': 'committee', 'lang': 'ru', 'scope_type': 'organization', 'scope_id': S['B']}, chair, files={'file': ('p.pdf', pdf, 'application/pdf')}, expect=200)[1]['id']
    for t in (tok, chair, root): assert call('GET', f'/documents/{did}/file', token=t) == (200, pdf)
    assert call('GET', f'/documents/{did}/file', token=S['mem'])[0] in (403, 404)
    # предложение: член → Профком, ответ возвращается
    pid = call('POST', '/proposals', {'text': 'Сквозное предложение от члена профсоюза'}, tok, expect=200)[1]['id']
    call('POST', f'/proposals/{pid}/reply', {'status': 'review', 'reply': 'Принято к рассмотрению'}, chair, expect=200)
    assert next(p for p in call('GET', '/proposals', token=tok, expect=200)[1]['items'] if p['id'] == pid)['reply'] == 'Принято к рассмотрению'
check('сквозной путь: регистрация → приём → заявка с файлами → Профком → Горком → выплата; объявления, документы, предложения', t_flow)

print(f'\nИтого: {passed} пройдено, {failed} с ошибками')
sys.exit(1 if failed else 0)
