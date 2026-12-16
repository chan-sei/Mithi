<?php
declare(strict_types=1);

require_once __DIR__.'/../src/Features/Portals/PortalAccess.php';

PortalAccess::requireLocalPage($portal ?? null);
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#3B4F66">
  <meta name="description" content="Sign in to the Mithi <?= $portalTitle ?>.">
  <title><?= $portalTitle ?> Login · Mithi</title>
  <link rel="icon" href="assets/brand/previous-mark.png" type="image/png">
  <link rel="stylesheet" href="assets/styles/brand.css">
  <link rel="stylesheet" href="assets/styles/sign-in.css">
  <script defer src="assets/scripts/login.js"></script>
</head>
<body>
  <main class="login-layout">
    <aside class="login-brand" aria-label="Mithi Marketplace">
      <p class="wordmark login-wordmark">
        <img class="brand-logo" width="48" height="48" src="assets/brand/previous-mark.png" alt="">
        Mithi
      </p>
      <p class="wordmark login-brand-title">Tara na, <span>Sis!</span></p>
      <p class="login-brand-footer">Mithi Marketplace</p>
    </aside>

    <section class="login-panel" aria-labelledby="loginTitle">
      <div class="login-card">
        <h1 class="login-title" id="loginTitle"><?= $portalTitle ?></h1>
        <p class="login-description" id="login-description">Sign in with your Mithi staff email and password.</p>

        <div class="login-alert" id="login-alert" role="alert" hidden>
          <svg aria-hidden="true" class="icon" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="10"></circle>
            <path d="M12 8v4m0 4h.01"></path>
          </svg>
          <div>
            <p class="login-alert-title">We couldn't sign you in</p>
            <p class="login-alert-text"></p>
          </div>
        </div>

        <form class="login-form" id="login-form" data-portal="<?= $portal ?>" aria-describedby="login-description">
          <div class="field">
            <label for="email">Email address</label>
            <input id="email" name="email" type="email" autocomplete="username" required>
          </div>
          <div class="field">
            <label for="password">Password</label>
            <div class="password-wrap">
              <input id="password" name="password" type="password" autocomplete="current-password" required>
              <button class="password-toggle" type="button" id="togglePassword" aria-label="Show password" aria-pressed="false" title="Show password">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>
              </button>
            </div>
          </div>
          <button class="login-submit" type="submit">Sign in</button>
        </form>
        <nav aria-label="Choose a sign-in page" style="margin-top: 20px; text-align: center; font-size: 13px; line-height: 1.8">
          <p style="color: #667085; margin-bottom: 4px">Sign in as</p>
          <div style="display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 14px">
            <a href="/login">Customer</a>
            <a href="/seller/login">Seller</a>
            <a href="/staff/login" <?= $portal === 'employee' ? 'aria-current="page"' : '' ?>>Finance staff</a>
            <a href="/admin/login" <?= $portal === 'administrator' ? 'aria-current="page"' : '' ?>>Administrator</a>
          </div>
        </nav>
      </div>
    </section>
  </main>
</body>
</html>
