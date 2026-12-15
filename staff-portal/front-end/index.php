<?php
declare(strict_types=1);
require_once __DIR__ . '/../back-end/src/Features/Portals/PortalAccess.php';
$portal = PortalAccess::localPortal() ?? 'employee';
header('Cache-Control: no-store');
header('Location: ' . $portal . '-login.php');
exit;
