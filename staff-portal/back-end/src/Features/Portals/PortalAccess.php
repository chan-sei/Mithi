<?php
declare(strict_types=1);

final class PortalAccess
{
    public const ROLES = [
        'support' => ['employee', 'Customer Support Staff', 'Review return/refund evidence, document disputes, add case notes, and escalate cases to the Administrator', ['announcements', 'notifications', 'tickets', 'complaints', 'inquiries', 'disputes']],
        'finance' => ['employee', 'Finance Staff', 'Record COD and payment results, review earnings, process refunds, and generate reports', ['announcements', 'notifications', 'payments', 'commissions', 'earnings', 'refund-processing', 'marketplace-refunds', 'financial-reports']],
        'admin' => ['administrator', 'Administrator', 'Decide escalated refund requests, oversee transactions and financial reports, publish announcements, and manage staff accounts', [
            'payments', 'transactions', 'financial-reports', 'disputes', 'refund-approval', 'marketplace-refunds', 'refund-automation', 'refund-automation-logs',
            'announcements', 'staff-accounts',
        ]],
    ];

    private const MODULES = [
        'announcements' => ['Announcements', 'Read workplace updates and role-specific announcements.', 'bell'],
        'notifications' => ['Notifications', 'Read alerts sent to your account and mark them as read.', 'inbox'],
        'tickets' => ['Support tickets', 'Log and resolve requests from customers.', 'inbox'],
        'complaints' => ['Complaints', 'Record customer complaints and document their resolution.', 'inbox'],
        'inquiries' => ['Inquiries', 'Track customer questions and follow-ups.', 'inbox'],
        'disputes' => ['Disputes', 'Review evidence, respond to customers, and resolve appeals.', 'file'],
        'payments' => ['Payments', 'Review payment status and record eligible payment results.', 'wallet'],
        'commissions' => ['Commissions', 'Review calculated marketplace commissions on delivered, paid orders.', 'wallet'],
        'earnings' => ['Earnings', 'Review delivered order totals, recorded refunds, and marketplace commissions.', 'chart'],
        'refund-processing' => ['Refund processing', 'Review approved requests and record completed payouts.', 'wallet'],
        'marketplace-refunds' => ['Marketplace refunds', 'Review refund requests submitted through marketplace checkout and delivery.', 'wallet'],
        'vouchers' => ['Vouchers', 'Create discount codes and control their availability.', 'ticket'],
        'promotions' => ['Promotions', 'Manage promotion schedules for marketplace offers.', 'ticket'],
        'campaigns' => ['Campaigns', 'Schedule and track marketing campaigns.', 'chart'],
        'flash-sales' => ['Flash sales', 'Schedule time-limited sale events.', 'clock'],
        'reviews' => ['Review moderation', 'Log a review report and track moderation decisions.', 'file'],
        'reported-reviews' => ['Reported reviews', 'Investigate reports and record a decision.', 'flag'],
        'inappropriate-content' => ['Inappropriate content', 'Review reports flagged for inappropriate content.', 'flag'],
        'transactions' => ['Transaction monitoring', 'Review order totals, payment status, and fulfillment status.', 'wallet'],
        'financial-reports' => ['Financial reports', 'Review monthly captures, recorded refunds, and commissions.', 'chart'],
        'refund-automation' => ['Refund Automation Settings', 'Set refund thresholds, eligible reasons, and category profiles.', 'wallet'],
        'refund-automation-logs' => ['Automated Refund Logs', 'Review the original decision and any subsequent staff actions.', 'file'],
        'refund-approval' => ['Refund approval', 'Review disputed refund requests and record an approval or rejection.', 'file'],
        'staff-accounts' => ['Manage staff accounts', 'View employees, create support and finance accounts, reset passwords, or deactivate accounts.', 'people'],
    ];

    public static function employeeRoles(): array
    {
        $roles = array_filter(self::ROLES, static fn(array $role): bool => $role[0] === 'employee');
        return array_map(static fn(array $role): string => $role[1], $roles);
    }

    public static function localPortal(): ?string
    {
        $path = (string) parse_url((string) ($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH);
        if (str_starts_with($path, '/employee/')) return 'employee';
        if (str_starts_with($path, '/administrator/')) return 'administrator';
        $portal = getenv('MITHI_PORTAL', true);
        return in_array($portal, ['administrator', 'employee'], true) ? $portal : null;
    }

    public static function allowsLocalPortal(string $portal): bool
    {
        $local = self::localPortal();
        return $local === null || $local === $portal;
    }

    public static function requireLocalPage(?string $portal): void
    {
        if ($portal === null || !self::allowsLocalPortal($portal)) {
            header('Cache-Control: no-store');
            header('Content-Type: text/plain; charset=utf-8');
            http_response_code(404);
            exit('Page not found.');
        }
    }

    public static function portal(string $role): ?string
    {
        return self::ROLES[$role][0] ?? null;
    }

    public static function landing(string $role): string
    {
        $portal = self::portal($role);
        return $portal === null ? 'index.html' : $portal.'.php';
    }

    public static function info(string $role): array
    {
        if (!isset(self::ROLES[$role])) {
            throw new HttpError('A staff account is required.', 403);
        }

        [$portal, $title, , $access] = self::ROLES[$role];
        $modules = [];
        foreach ($access as $key) {
            [$name, $description, $icon] = self::MODULES[$key];
            $modules[] = ['key' => $key, 'name' => $name, 'description' => $description, 'icon' => $icon];
        }

        $roleRows = [];
        foreach (self::ROLES as $code => [$area, $name, $features]) {
            if ($area === $portal) {
                $roleRows[] = ['key' => $code, 'name' => $name, 'features' => $features];
            }
        }

        return ['title' => $title, 'roles' => $roleRows, 'modules' => $modules, 'landing' => self::landing($role)];
    }

    public static function requireModule(string $role, string $module): void
    {
        if (!in_array($module, self::ROLES[$role][3] ?? [], true)) {
            throw new HttpError('This feature is unavailable to your role.', 403);
        }
    }
}
