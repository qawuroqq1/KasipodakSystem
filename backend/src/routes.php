<?php
declare(strict_types=1);

/** Карта API. Все пути — относительно API_BASE_PATH (по умолчанию /api). */

use KS\Controllers\{AdminController as AD, ArchiveController as AR, AuthController as A, BirthdaysController as B, ContentController as C, FinanceController as F, MembersController as M,
    RefController as R, RequestsController as Q, RolesController as RL, StructureController as S, SubmissionsController as SB, SystemController as SY, TwoFactorController as TF, UnionOrgsController as UO};

/** @var KS\Core\Router $router */
$router->get('/health', [SY::class, 'health']);

// Авторизация
$router->post('/auth/register', [A::class, 'register']);
$router->post('/auth/login', [A::class, 'login']);
$router->post('/auth/login/code', [TF::class, 'verify']);
$router->post('/auth/login/mail', [TF::class, 'sendMail']);
$router->post('/auth/2fa/setup', [TF::class, 'setup']);
$router->post('/auth/2fa/enable', [TF::class, 'enable']);
$router->post('/auth/2fa/disable', [TF::class, 'disable']);
$router->post('/auth/logout', [A::class, 'logout']);
$router->get('/auth/me', [A::class, 'me']);
$router->post('/auth/password/forgot', [A::class, 'forgot']);
$router->post('/auth/password/reset', [A::class, 'reset']);
$router->post('/auth/password/change', [A::class, 'changePassword']);

// Справочники (публичные)
$router->get('/ref', [R::class, 'all']);
$router->get('/ref/territories', [R::class, 'territories']);
$router->get('/ref/organizations', [R::class, 'organizations']);

// Профиль
$router->get('/profile', [M::class, 'profile']);
$router->patch('/profile', [M::class, 'updateProfile']);
$router->post('/profile/rejoin', [M::class, 'rejoin']);

// Члены профсоюза
$router->get('/members', [M::class, 'index']);
$router->post('/members', [M::class, 'create']);
$router->post('/members/import', [M::class, 'import']);
$router->get('/members/{id}', [M::class, 'show']);
$router->patch('/members/{id}', [M::class, 'update']);
$router->post('/members/{id}/approve', [M::class, 'approve']);
$router->post('/members/{id}/reject', [M::class, 'reject']);
$router->post('/members/{id}/exclude', [M::class, 'exclude']);
$router->post('/members/{id}/block', [M::class, 'block']);
$router->post('/members/{id}/unblock', [M::class, 'unblock']);

// Структура и организации
$router->get('/structure', [S::class, 'node']);
$router->post('/territories', [S::class, 'createTerritory']);
$router->patch('/territories/{id}', [S::class, 'updateTerritory']);
$router->delete('/territories/{id}', [S::class, 'deleteTerritory']);
$router->get('/organizations', [S::class, 'organizations']);
$router->post('/organizations', [S::class, 'createOrganization']);
$router->post('/organizations/import', [S::class, 'importOrganizations']);
$router->get('/organizations/{id}', [S::class, 'organization']);
$router->patch('/organizations/{id}', [S::class, 'updateOrganization']);
$router->patch('/organizations/{id}/director', [S::class, 'setDirector']);
$router->delete('/organizations/{id}', [S::class, 'deleteOrganization']);

// Страницы профорганизаций (Горком, Обком, Райком, ЦК) — поправки 18.12
$router->get('/union-orgs', [UO::class, 'index']);
$router->post('/union-orgs', [UO::class, 'create']);
$router->get('/union-orgs/{id}', [UO::class, 'show']);
$router->patch('/union-orgs/{id}', [UO::class, 'update']);
$router->post('/union-orgs/{id}/logo', [UO::class, 'uploadLogo']);
$router->get('/union-orgs/{id}/logo', [UO::class, 'logo']);
$router->post('/union-orgs/{id}/accounts', [UO::class, 'setAccount']);
$router->get('/structure/summary', [UO::class, 'summary']);
$router->get('/organizations/deleted', [S::class, 'deletedOrganizations']);
$router->get('/organizations/{id}/history', [S::class, 'history']);
$router->post('/organizations/{id}/restore', [S::class, 'restore']);
$router->post('/organizations/{id}/history/{hid}/revert', [S::class, 'revert']);

// Роли и права
$router->get('/roles', [RL::class, 'catalog']);
$router->get('/role-assignments', [RL::class, 'assignments']);
$router->post('/role-assignments', [RL::class, 'assign']);
$router->delete('/role-assignments/{id}', [RL::class, 'revoke']);

// Панель главного администратора
$router->get('/admin/overview', [AD::class, 'overview']);
$router->post('/admin/me/phone', [AD::class, 'myPhone']);
$router->get('/admin/users', [AD::class, 'users']);
$router->patch('/admin/users/{id}', [AD::class, 'update']);
$router->post('/admin/users/{id}/password', [AD::class, 'password']);
$router->post('/admin/users/{id}/reset-link', [AD::class, 'resetLink']);
$router->post('/admin/users/{id}/2fa-reset', [AD::class, 'resetTwoFactor']);
$router->post('/admin/users/{id}/block', [AD::class, 'block']);
$router->post('/admin/users/{id}/unblock', [AD::class, 'unblock']);

// Дни рождения
$router->get('/birthdays', [B::class, 'index']);

// Финансы
$router->get('/finance/units', [F::class, 'units']);
$router->get('/finance/categories', [F::class, 'categories']);
$router->post('/finance/categories', [F::class, 'createCategory']);
$router->get('/finance/transactions', [F::class, 'list']);
$router->post('/finance/transactions', [F::class, 'create']);
$router->patch('/finance/transactions/{id}', [F::class, 'update']);
$router->delete('/finance/transactions/{id}', [F::class, 'delete']);
$router->get('/finance/summary', [F::class, 'summary']);

// Заявки
$router->get('/requests', [Q::class, 'index']);
$router->get('/requests/aid-eligibility', [Q::class, 'aidEligibility']);
$router->post('/requests', [Q::class, 'create']);
$router->get('/requests/{id}', [Q::class, 'show']);
$router->post('/requests/{id}/status', [Q::class, 'setStatus']);
$router->get('/requests/{id}/files/{fid}', [Q::class, 'file']);

// Документы ППО для Горкома: ходатайства о награждении, отчёт по финансам, акт ревкомиссии (30.12)
$router->get('/submissions', [SB::class, 'index']);
$router->get('/submissions/people', [SB::class, 'people']);
$router->get('/submissions/stats', [SB::class, 'stats']);
$router->post('/submissions', [SB::class, 'create']);
$router->get('/submissions/{id}', [SB::class, 'show']);
$router->patch('/submissions/{id}', [SB::class, 'update']);
$router->delete('/submissions/{id}', [SB::class, 'delete']);
$router->post('/submissions/{id}/send', [SB::class, 'send']);
$router->post('/submissions/{id}/decision', [SB::class, 'decide']);

// Контент ППО
$router->get('/announcements', [C::class, 'announcements']);
$router->post('/announcements', [C::class, 'saveAnnouncement']);
$router->patch('/announcements/{id}', [C::class, 'saveAnnouncement']);
$router->delete('/announcements/{id}', [C::class, 'deleteAnnouncement']);
$router->get('/events', [C::class, 'events']);
$router->post('/events', [C::class, 'createEvent']);
$router->delete('/events/{id}', [C::class, 'deleteEvent']);
$router->post('/events/{id}/rsvp', [C::class, 'rsvp']);
$router->get('/events/{id}/participants', [C::class, 'participants']);
$router->get('/proposals', [C::class, 'proposals']);
$router->post('/proposals', [C::class, 'createProposal']);
$router->post('/proposals/{id}/vote', [C::class, 'vote']);
$router->post('/proposals/{id}/reply', [C::class, 'reply']);
$router->get('/documents', [C::class, 'documents']);
$router->post('/documents', [C::class, 'uploadDocument']);
$router->get('/documents/{id}/file', [C::class, 'documentFile']);
$router->delete('/documents/{id}', [C::class, 'deleteDocument']);

// Система
$router->get('/notifications', [SY::class, 'notifications']);
$router->post('/notifications/read', [SY::class, 'readNotifications']);
$router->get('/analytics', [SY::class, 'analytics']);
$router->get('/audit', [SY::class, 'audit']);

// Архив документов
$router->get('/archive', [AR::class, 'index']);
$router->post('/archive', [AR::class, 'create']);
$router->get('/archive/{id}', [AR::class, 'show']);
$router->get('/archive/{id}/file', [AR::class, 'file']);
$router->delete('/archive/{id}', [AR::class, 'delete']);
