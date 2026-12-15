<?php
declare(strict_types=1);

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path !== '/' && $path !== '/login.html') {
    return false;
}

require_once __DIR__.'/src/Features/Portals/PortalAccess.php';

$portal = PortalAccess::localPortal() ?? 'employee';
$requested = $_GET['portal'] ?? null;
if (in_array($requested, ['administrator', 'employee'], true)) {
    PortalAccess::requireLocalPage($requested);
    $portal = $requested;
}
header('Cache-Control: no-store');
header('Location: '.$portal.'-login.php');
