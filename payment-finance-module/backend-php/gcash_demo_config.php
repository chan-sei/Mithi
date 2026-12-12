<?php
declare(strict_types=1);

// The demo must be explicitly enabled only on a local development server.
function gcashDemoEnabled(): bool
{
    return getenv('MITHI_GCASH_DEMO') === '1'
        && getenv('APP_ENV') === 'local'
        && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true);
}
