<?php
declare(strict_types=1);

require_once __DIR__.'/../bootstrap.php';

PortalAccess::requireLocalPage($portal ?? null);

header('Cache-Control: no-store');
SessionAuth::startSession();
try {
    $user = isset($_SESSION['id']) ? (new SessionAuth(new Database()))->currentUser() : null;
} catch (Throwable $error) {
    error_log((string)$error);
    http_response_code(503);
    exit('The portal is temporarily unavailable.');
} finally {
    session_write_close();
}

if ($user === null || PortalAccess::portal($user['role']) !== $portal) {
    header('Location: '.$portal.'-login.php');
    exit;
}
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#3B4F66">
  <title><?= htmlspecialchars($portalTitle, ENT_QUOTES, 'UTF-8') ?> · Mithi</title>
  <link rel="icon" href="assets/brand/previous-mark.png" type="image/png">
  <link rel="stylesheet" href="assets/styles/brand.css">
  <link rel="stylesheet" href="assets/styles/portal.css">
  <script defer src="assets/scripts/portal.js"></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <div class="shell">
    <aside class="sidebar" aria-label="Workspace navigation">
      <a class="brand" href="#overview">
        <img class="brand-logo" src="assets/brand/previous-mark.png" height="42" width="42" alt="">
        <span><strong class="wordmark">Mithi</strong><small><?= htmlspecialchars($portalTitle, ENT_QUOTES, 'UTF-8') ?></small></span>
      </a>
      <button id="menuToggle" class="menu-toggle" type="button" aria-expanded="false" aria-controls="portalNav">Menu</button>
      <nav id="portalNav" aria-label="Portal sections" hidden></nav>
      <div class="sidebar-footer" id="profile" hidden>
        <span id="avatar" class="avatar" aria-hidden="true"></span>
        <span><strong id="profileName"></strong><small id="profileRole"></small></span>
      </div>
    </aside>

    <main id="main" tabindex="-1">
      <header class="topbar">
        <div class="breadcrumb">
          <a href="#overview"><?= htmlspecialchars($portalTitle, ENT_QUOTES, 'UTF-8') ?></a>
          <span aria-hidden="true">/</span><span id="breadcrumbCurrent">Overview</span>
        </div>
        <button id="signout" class="button" type="button" hidden>Sign out</button>
      </header>

      <div class="content">
        <p id="loading" class="startup" role="status">Opening portal…</p>
        <section id="overview" hidden aria-labelledby="overviewTitle">
          <div class="hero">
            <div class="hero-decoration" aria-hidden="true"></div>
            <div>
              <p class="hero-greeting" id="welcome"></p>
              <h1 id="overviewTitle"><?= htmlspecialchars($portalTitle, ENT_QUOTES, 'UTF-8') ?></h1>
              <p class="hero-caption" id="overviewDescription"></p>
            </div>
          </div>

          <div class="section-heading">
            <h2>Your workspace</h2>
            <span id="workspaceRole" class="role-label"></span>
          </div>
          <div id="moduleCards" class="module-grid"></div>

          <section id="roleSection" class="panel access-panel" aria-labelledby="rolesTitle">
            <div class="panel-heading">
              <h2 id="rolesTitle">Role access</h2>
              <div class="segmented">
                <button id="copyRoles" type="button" title="Copy role access" aria-label="Copy role access"></button>
                <button id="expandRoles" type="button" title="Expand role access" aria-label="Expand role access"></button>
              </div>
            </div>
            <p class="sr-only" id="copyStatus" role="status"></p>
            <div class="table-scroll">
              <table class="access-table">
                <thead><tr><th scope="col">Role</th><th scope="col">Accessible Features</th></tr></thead>
                <tbody id="roleRows"></tbody>
              </table>
            </div>
          </section>
        </section>

        <section id="moduleView" hidden aria-labelledby="moduleTitle">
          <div class="module-heading">
            <div>
              <h1 id="moduleTitle"></h1>
              <p id="moduleDescription"></p>
            </div>
            <button id="createRecord" class="button primary" type="button" hidden></button>
          </div>
          <section class="panel" aria-label="Records">
            <div class="toolbar">
              <input id="search" type="search" aria-label="Search records" placeholder="Search records">
              <select id="staffRoleFilter" aria-label="Filter staff by role" hidden></select>
              <select id="filter" aria-label="Filter records by status" hidden></select>
              <button id="export" class="button" type="button" hidden>Export CSV</button>
              <button id="refresh" class="button icon-button" type="button" title="Refresh records" aria-label="Refresh records"></button>
            </div>
            <p id="recordStatus" class="record-status" role="status"></p>
            <div class="table-scroll">
              <table id="recordsTable">
                <thead><tr id="recordColumns"></tr></thead>
                <tbody id="recordRows"></tbody>
              </table>
            </div>
            <footer class="table-footer">
              <span id="recordCount"></span>
              <div class="pagination">
                <button id="prev" class="button icon-button" type="button" aria-label="Previous page"></button>
                <button id="next" class="button icon-button" type="button" aria-label="Next page"></button>
              </div>
            </footer>
          </section>
        </section>
      </div>
    </main>
  </div>

  <dialog id="dialog" aria-labelledby="dialogTitle">
    <div class="dialog-heading">
      <h2 id="dialogTitle"></h2>
      <form method="dialog"><button id="closeDialog" class="button icon-button" aria-label="Close dialog"></button></form>
    </div>
    <div id="dialogBody"></div>
    <p id="dialogError" class="error" role="alert"></p>
  </dialog>
</body>
</html>
