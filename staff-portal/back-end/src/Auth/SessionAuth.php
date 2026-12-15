<?php
declare(strict_types=1);

final class SessionAuth
{
    public function __construct(private Database $db) {}

    private const MARKETPLACE_ROLES = ['customer', 'seller'];

    public static function startSession(): void
    {
        $portal = PortalAccess::localPortal();
        session_name($portal === null ? 'm10_session' : 'm10_'.$portal.'_session');
        session_start([
            'use_strict_mode' => 1,
            'cookie_httponly' => 1,
            'cookie_samesite' => 'Strict',
            'cookie_secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        ]);
    }

    public function login(string $email, string $password, string $area): void
    {
        $marketplace = in_array($area, self::MARKETPLACE_ROLES, true);
        if (!$marketplace && !in_array($area, ['administrator', 'employee'], true)) {
            throw new HttpError('Open a Mithi sign-in page to continue.', 403);
        }
        if (!PortalAccess::allowsLocalPortal($marketplace ? 'employee' : $area)) {
            throw new HttpError('Use the sign-in page for this portal.', 403);
        }
        $email = strtolower(trim($email));
        $bucket=hash('sha256','m10:'.($_SERVER['REMOTE_ADDR'] ?? '').':'.$email);
        $u=$this->db->transaction(function () use ($email,$password,$bucket,$area,$marketplace) {
            $this->db->query("INSERT INTO login_attempts(bucket_key,attempts,window_started_at)
                VALUES (?,0,NOW()) ON DUPLICATE KEY UPDATE bucket_key=VALUES(bucket_key)",[$bucket]);
            $limit=$this->db->query("SELECT attempts,window_started_at < NOW()-INTERVAL 10 MINUTE AS expired,
                locked_until>NOW() AS locked FROM login_attempts WHERE bucket_key=? FOR UPDATE",[$bucket])->fetch();
            if ($limit['locked']) throw new HttpError('Too many attempts. Try again in ten minutes.',429);
            if ($limit['expired']) $this->db->query("UPDATE login_attempts SET attempts=0,locked_until=NULL,window_started_at=NOW() WHERE bucket_key=?",[$bucket]);
            $user=$this->db->query("SELECT u.id,u.password_hash,COALESCE(s.duty,u.role) AS role
                FROM users u LEFT JOIN m10_staff s ON s.user_id=u.id WHERE u.status='active' AND u.email=?",[$email])->fetch();
            $accountArea = $user ? ($marketplace ? $user['role'] : PortalAccess::portal($user['role'])) : null;
            if (!$user || !password_verify($password,$user['password_hash']) || $accountArea !== $area) {
                $this->db->query("UPDATE login_attempts SET locked_until=IF(attempts>=4,NOW()+INTERVAL 10 MINUTE,NULL),attempts=attempts+1 WHERE bucket_key=?",[$bucket]);
                return null;
            }
            $this->db->query('DELETE FROM login_attempts WHERE bucket_key=?',[$bucket]);
            return $user;
        });
        if (!$u) throw new HttpError('Check your email and password for this sign-in page.',401);
        session_regenerate_id(true);
        $_SESSION = ['id' => $u['id'], 'token' => bin2hex(random_bytes(32))];
    }

    public function currentUser(): ?array
    {
        if (!isset($_SESSION['id'])) {
            return null;
        }
        $user = $this->db->query("SELECT u.id,u.name,COALESCE(s.duty,u.role) AS role
            FROM users u LEFT JOIN m10_staff s ON s.user_id=u.id
            WHERE u.id=? AND u.status='active'", [$_SESSION['id']])->fetch();
        $portal = $user ? PortalAccess::portal($user['role']) : null;
        if (!$user ||
            ($portal === null && !in_array($user['role'], self::MARKETPLACE_ROLES, true)) ||
            !PortalAccess::allowsLocalPortal($portal ?? 'employee')) {
            unset($_SESSION['id']);
            return null;
        }
        return $user;
    }

    public function marketplaceUser(): ?array
    {
        if (empty($_SESSION['user_id'])) {
            return null;
        }
        $user = $this->db->query("SELECT u.id,u.name,u.role
            FROM users u LEFT JOIN m10_staff s ON s.user_id=u.id
            WHERE u.id=? AND u.status='active' AND u.role IN ('customer','seller') AND s.user_id IS NULL",
            [$_SESSION['user_id']])->fetch();
        return $user ?: null;
    }

    public function user(): array
    {
        return $this->currentUser() ?? throw new HttpError('Sign in to continue.', 401);
    }
}
