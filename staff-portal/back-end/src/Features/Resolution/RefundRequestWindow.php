<?php
declare(strict_types=1);

final class RefundRequestWindow
{
    public const DAYS = 7;

    public static function deadlineSql(): string
    {
        $days = self::DAYS;

        // A recorded delivery event keeps a later status update from restarting the window.
        return "DATE_ADD(COALESCE(
            (SELECT MIN(h.created_at) FROM order_status_history h WHERE h.order_id = o.id AND h.status = 'delivered'),
            (SELECT MIN(d.delivered_at) FROM deliveries d WHERE d.order_id = o.id),
            o.created_at
        ), INTERVAL $days DAY)";
    }
}
