<?php
declare(strict_types=1);
final class Api
{
    private const MAX_EVIDENCE_BYTES = 2 * 1024 * 1024;

    private function upload(string $field): ?array
    {
        $file = $_FILES[$field] ?? null;
        if ($file === null || ($file['error'] ?? null) === UPLOAD_ERR_NO_FILE) {
            return null;
        }
        $path = $file['tmp_name'] ?? null;
        $size = $file['size'] ?? null;
        if (($file['error'] ?? null) !== UPLOAD_ERR_OK || !is_int($size) ||
            $size > self::MAX_EVIDENCE_BYTES || !is_string($path) || !is_uploaded_file($path)) {
            throw new HttpError('Choose a JPEG or PNG up to 2 MB.', 422);
        }
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($path);
        if (!in_array($mime, ['image/jpeg', 'image/png'], true) || !@getimagesize($path)) {
            throw new HttpError('Choose a valid JPEG or PNG image.', 422);
        }
        $image = file_get_contents($path);
        if ($image === false) {
            throw new HttpError('Could not read the evidence photo. Choose it again and retry.', 422);
        }
        return [$mime, $image];
    }

    public function run(bool $marketplace = false): void
    {
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        header('Content-Type: application/json; charset=utf-8');
        $marketplace ? MarketplaceSession::start() : SessionAuth::startSession();
        try {
            $_SESSION['token'] ??= bin2hex(random_bytes(32));
            $route=$_GET['route'] ?? 'session';
            if ($marketplace && !in_array($route,['session','logout','overview','detail','submit','action','photo'],true)) {
                throw new HttpError('Unknown route.',404);
            }
            $post=in_array($route,['login','logout','submit','action','staff-create','staff-password','staff-delete','portal-update'],true);
            if ($_SERVER['REQUEST_METHOD']!==($post?'POST':'GET')) throw new HttpError('Unsupported method.',405);
            if ($post && !hash_equals($_SESSION['token'],$_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) throw new HttpError('Refresh the page and try again.',403);
            $db=new Database();
            $auth=new SessionAuth($db);
            if ($route==='login') {
                $area = $_POST['portal'] ?? '';
                if (!isset($_POST['portal']) && in_array($_POST['loginRole'] ?? '', ['customer', 'seller'], true)) {
                    $area = $_POST['loginRole'];
                }
                $auth->login((string)($_POST['email'] ?? ''), (string)($_POST['password'] ?? ''), is_string($area) ? $area : '');
            }
            if ($route==='logout') {
                if ($marketplace) {
                    MarketplaceSession::destroy();
                } else {
                    $_SESSION=[]; session_destroy();
                }
                echo '{}'; return;
            }
            if (in_array($route, ['portal','portal-list','portal-update'], true)) {
                $actor = $auth->user();
                $portal = new PortalService($db, $actor);
                $module = (string)($_GET['module'] ?? '');
                $result = match ($route) {
                    'portal' => PortalAccess::info($actor['role']),
                    'portal-list' => $portal->records($module),
                    'portal-update' => $portal->update($module, $_POST),
                };
                echo json_encode($result, JSON_THROW_ON_ERROR);
                return;
            }
            if (in_array($route,['staff','staff-create','staff-password','staff-delete'],true)) {
                $actor=$auth->user();
                if ($actor['role']!=='admin') throw new HttpError('Administrator access required.',403);
                if ($route==='staff') {
                    $rows=$db->query("SELECT u.id,u.name,u.email,s.duty AS role,u.status FROM users u JOIN m10_staff s ON s.user_id=u.id ORDER BY s.duty,u.name")->fetchAll();
                    $roles = PortalAccess::employeeRoles();
                    echo json_encode(['staff' => $rows, 'roles' => $roles, 'staffRoles' => $roles]); return;
                }
                if ($route==='staff-create') {
                    $first=trim((string)($_POST['first_name'] ?? '')); $last=trim((string)($_POST['last_name'] ?? ''));
                    $name=trim($first.' '.$last); $email=strtolower(trim((string)($_POST['email'] ?? '')));
                    $password=(string)($_POST['password'] ?? ''); $duty=(string)($_POST['role'] ?? '');
                    $roleTitle = PortalAccess::employeeRoles()[$duty] ?? null;
                    if ($first==='' || $last==='' || strlen($first)>60 || strlen($last)>60 || strlen($name)>120 ||
                        !filter_var($email,FILTER_VALIDATE_EMAIL) || strlen($email)>190 || $roleTitle === null ||
                        strlen($password)<12 || strlen($password)>200)
                        throw new HttpError('Enter first name, last name, a valid email, an employee role, and a password of at least 12 characters.',422);
                    $suffix = strtolower(str_replace(' ', '', $roleTitle)).'@email.com';
                    if (strlen($email) <= strlen($suffix) || !str_ends_with($email, $suffix)) {
                        throw new HttpError('Use a name followed by the role in the email, for example name'.$suffix.'.', 422);
                    }
                    $db->transaction(function() use ($db,$name,$email,$password,$duty) {
                        $db->query("INSERT INTO users(name,email,password_hash,role,status) VALUES (?,?,?,'customer','active')",[$name,$email,password_hash($password,PASSWORD_DEFAULT)]);
                        $db->query('INSERT INTO m10_staff(user_id,duty) VALUES (?,?)',[$db->id(),$duty]);
                    });
                    echo json_encode(['success'=>true]); return;
                }
                if ($route==='staff-password') {
                    $id=(int)($_POST['id'] ?? 0); $password=(string)($_POST['password'] ?? '');
                    if ($id<1 || strlen($password)<12 || strlen($password)>200) throw new HttpError('Choose a staff account and enter a password of at least 12 characters.',422);
                    $changed=$db->query("UPDATE users u JOIN m10_staff s ON s.user_id=u.id SET u.password_hash=? WHERE u.id=? AND u.status='active'",[password_hash($password,PASSWORD_DEFAULT),$id])->rowCount();
                    if (!$changed) throw new HttpError('Staff account not found or password unchanged.',404);
                    echo json_encode(['success'=>true]); return;
                }
                if ($route==='staff-delete') {
                    $id=(int)($_POST['id'] ?? 0);
                    if ($id<1) throw new HttpError('Choose a staff account to deactivate.',422);
                    $changed=$db->query("UPDATE users u JOIN m10_staff s ON s.user_id=u.id SET u.status='suspended' WHERE u.id=? AND u.status='active'",[$id])->rowCount();
                    if (!$changed) throw new HttpError('Active staff account not found.',404);
                    echo json_encode(['success'=>true,'status'=>'suspended']); return;
                }
            }
            if ($route==='session' || $route==='login') {
                $u=$marketplace ? $auth->marketplaceUser() : $auth->currentUser();
                echo json_encode(['user'=>$u,'token'=>$_SESSION['token'],'landing'=>$u ? PortalAccess::landing($u['role']) : null]); return;
            }
            $actor = $marketplace ? $auth->marketplaceUser() : $auth->currentUser();
            if (!$actor) throw new HttpError('Sign in to continue.',401);
            $cases=new CaseService($db,$actor);
            $id=(int)($_GET['id'] ?? 0);
            if ($route==='photo') {
                $f=$cases->photo($id,(int)($_GET['photo'] ?? 0));
                header('Content-Type: '.$f['mime']); echo $f['image_data']; return;
            }
            $data=match ($route) {
                'overview'=>$cases->overview(),'detail'=>$cases->detail($id),
                'submit'=>$cases->submit($_POST,$this->upload('evidence'),$this->upload('packaging_evidence')),
                'action'=>$cases->transition($id,(string)($_POST['action'] ?? ''),$_POST),
                default=>throw new HttpError('Unknown route.',404),
            };
            echo json_encode($data,JSON_THROW_ON_ERROR);
        } catch (Throwable $error) {
            if (!$error instanceof HttpError) error_log((string)$error);
            http_response_code($error instanceof HttpError?$error->getCode():500);
            echo json_encode(['error'=>$error instanceof HttpError?$error->getMessage():'Service unavailable. Check the database connection and migration.']);
        }
    }
}
