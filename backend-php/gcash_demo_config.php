<?php
declare(strict_types=1);

// Demo payment mode - enabled via environment variable for testing/staging
// Set MITHI_DEMO_PAYMENTS=1 to enable simulated GCash/Maya payments
// In production, replace with real payment provider integration
function gcashDemoEnabled(): bool
{
    return getenv('MITHI_DEMO_PAYMENTS') === '1'
        || (getenv('MITHI_GCASH_DEMO') === '1'
            && getenv('APP_ENV') === 'local'
            && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true));
}
