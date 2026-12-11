<?php

namespace addon\mianyu_mcp\logic;

use think\facade\Cache;
use think\facade\Db;

require_once dirname(__DIR__) . '/common.php';

/**
 * @title MCP 令牌逻辑
 * @desc 令牌生成、校验、换发、限速与审计
 * @author 免域云
 * @version v1.0.0
 */
class TokenLogic
{
    const JWT_TTL       = 43200;
    const RATE_LIMIT    = 10;
    const LOCK_FAILS    = 20;
    const LOCK_TTL      = 600;

    public static function generatePlainToken()
    {
        return 'mymcp_' . bin2hex(random_bytes(20));
    }

    public static function hashToken($plain)
    {
        return hash('sha256', (string) $plain);
    }

    /**
     * @title 创建令牌
     * @desc 明文只返回一次，数据库仅存 SHA-256
     * @param int $adminId 绑定管理员
     * @param string $name 备注名
     * @param int $expireDays 有效天数，0=永久
     * @return array{id:int,token:string,expire_time:int}
     */
    public function create($adminId, $name, $expireDays)
    {
        $plain = self::generatePlainToken();
        $now = time();
        $days = (int) $expireDays;
        $expireTime = $days > 0 ? $now + $days * 86400 : 0;

        $id = Db::name('addon_mianyu_mcp_token')->insertGetId([
            'admin_id'     => (int) $adminId,
            'name'         => mb_substr(trim((string) $name), 0, 100),
            'token_prefix' => substr($plain, 0, 8),
            'token_hash'   => self::hashToken($plain),
            'expire_time'  => $expireTime,
            'status'       => 1,
            'create_time'  => $now,
            'update_time'  => $now,
        ]);

        return ['id' => (int) $id, 'token' => $plain, 'expire_time' => $expireTime];
    }

    /**
     * @title 令牌列表
     * @param int $adminId 当前管理员
     * @param bool $isSuper 是否超管
     * @return array{list:array,count:int}
     */
    public function tokenList($adminId, $isSuper)
    {
        $query = Db::name('addon_mianyu_mcp_token')->order('id', 'desc');
        if (!$isSuper) {
            $query->where('admin_id', (int) $adminId);
        }
        $list = $query->select()->toArray();

        $adminIds = array_values(array_unique(array_map('intval', array_column($list, 'admin_id'))));
        $names = [];
        if (!empty($adminIds)) {
            $rows = Db::name('admin')->whereIn('id', $adminIds)->field('id,name')->select()->toArray();
            foreach ($rows as $row) {
                $names[(int) $row['id']] = (string) $row['name'];
            }
        }

        foreach ($list as &$row) {
            unset($row['token_hash']);
            $row['admin_id'] = (int) $row['admin_id'];
            $row['admin_name'] = $names[(int) $row['admin_id']] ?? '';
            $row['status'] = (int) $row['status'];
            $row['expire_time'] = (int) $row['expire_time'];
            $row['last_exchange_time'] = (int) $row['last_exchange_time'];
        }
        unset($row);

        return ['list' => $list, 'count' => count($list)];
    }

    /**
     * @title 换发审计
     * @param int $limit 条数
     * @return array{list:array,count:int}
     */
    public function exchangeLog($limit = 50)
    {
        $limit = max(1, min(200, (int) $limit));
        $list = Db::name('addon_mianyu_mcp_exchange_log')
            ->order('id', 'desc')
            ->limit($limit)
            ->select()
            ->toArray();
        foreach ($list as &$row) {
            $row['result'] = (int) $row['result'];
            $row['create_time'] = (int) $row['create_time'];
        }
        unset($row);
        return ['list' => $list, 'count' => count($list)];
    }

    /**
     * @title 启用/停用令牌
     * @return array{status:int,msg:string}
     */
    public function toggle($id, $status, $adminId, $isSuper)
    {
        $token = Db::name('addon_mianyu_mcp_token')->where('id', (int) $id)->find();
        if (empty($token) || (!$isSuper && (int) $token['admin_id'] !== (int) $adminId)) {
            return ['status' => 400, 'msg' => mianyu_mcp_lang('mcp_token_not_exist')];
        }
        Db::name('addon_mianyu_mcp_token')->where('id', (int) $id)->update([
            'status'      => (int) $status === 1 ? 1 : 0,
            'update_time' => time(),
        ]);
        return ['status' => 200, 'msg' => mianyu_mcp_lang('success_message')];
    }

    /**
     * @title 删除令牌
     * @return array{status:int,msg:string}
     */
    public function delete($id, $adminId, $isSuper)
    {
        $token = Db::name('addon_mianyu_mcp_token')->where('id', (int) $id)->find();
        if (empty($token) || (!$isSuper && (int) $token['admin_id'] !== (int) $adminId)) {
            return ['status' => 400, 'msg' => mianyu_mcp_lang('mcp_token_not_exist')];
        }
        Db::name('addon_mianyu_mcp_token')->where('id', (int) $id)->delete();
        return ['status' => 200, 'msg' => mianyu_mcp_lang('success_message')];
    }

    /**
     * @title 换发管理员 JWT
     * @desc 校验令牌、限速、锁定、绑定管理员状态，成功返回 12h JWT
     * @param string $plain 明文令牌
     * @param string $ip 客户端 IP
     * @param string $ua User-Agent
     * @return array{status:int,msg:string,data?:array}
     */
    public function exchange($plain, $ip, $ua)
    {
        $ip = (string) $ip;
        $ua = mb_substr((string) $ua, 0, 255);
        $rateKey = 'mianyu_mcp_exchange_rate_' . md5($ip);
        $lockKey = 'mianyu_mcp_exchange_lock_' . md5($ip);

        $rate = (int) Cache::get($rateKey, 0);
        if ($rate >= self::RATE_LIMIT) {
            $this->writeLog(0, 0, $ip, $ua, 0, 'rate_limited');
            return ['status' => 400, 'msg' => mianyu_mcp_lang('mcp_token_invalid')];
        }
        Cache::set($rateKey, $rate + 1, 60);

        $fails = (int) Cache::get($lockKey, 0);
        if ($fails >= self::LOCK_FAILS) {
            $this->writeLog(0, 0, $ip, $ua, 0, 'locked');
            return ['status' => 400, 'msg' => mianyu_mcp_lang('mcp_token_invalid')];
        }

        $plain = trim((string) $plain);
        if (!preg_match('/^mymcp_[a-f0-9]{40}$/', $plain)) {
            return $this->fail($lockKey, $fails, 0, 0, $ip, $ua, 'invalid_format');
        }

        $token = Db::name('addon_mianyu_mcp_token')
            ->where('token_hash', self::hashToken($plain))
            ->find();
        if (empty($token)) {
            return $this->fail($lockKey, $fails, 0, 0, $ip, $ua, 'not_found');
        }
        if ((int) $token['status'] !== 1) {
            return $this->fail($lockKey, $fails, (int) $token['id'], (int) $token['admin_id'], $ip, $ua, 'disabled');
        }
        if ((int) $token['expire_time'] !== 0 && (int) $token['expire_time'] < time()) {
            return $this->fail($lockKey, $fails, (int) $token['id'], (int) $token['admin_id'], $ip, $ua, 'expired');
        }

        $admin = Db::name('admin')->where('id', (int) $token['admin_id'])->find();
        if (empty($admin)) {
            return $this->fail($lockKey, $fails, (int) $token['id'], (int) $token['admin_id'], $ip, $ua, 'admin_not_found');
        }
        if ((int) $admin['status'] !== 1) {
            return $this->fail($lockKey, $fails, (int) $token['id'], (int) $admin['id'], $ip, $ua, 'admin_disabled');
        }

        $adminInfo = [
            'id'                => (int) $admin['id'],
            'name'              => (string) $admin['name'],
            'is_admin'          => true,
            'remember_password' => 1,
        ];
        $jwt = create_jwt($adminInfo, self::JWT_TTL, true);

        Db::name('addon_mianyu_mcp_token')->where('id', (int) $token['id'])->update([
            'last_exchange_time' => time(),
            'last_exchange_ip'   => mb_substr($ip, 0, 64),
            'update_time'        => time(),
        ]);
        Cache::delete($lockKey);
        $this->writeLog((int) $token['id'], (int) $admin['id'], $ip, $ua, 1, 'ok');

        return [
            'status' => 200,
            'msg'    => '',
            'data'   => [
                'jwt'         => $jwt,
                'expire_time' => time() + self::JWT_TTL,
                'admin'       => ['id' => (int) $admin['id'], 'name' => (string) $admin['name']],
            ],
        ];
    }

    private function fail($lockKey, $fails, $tokenId, $adminId, $ip, $ua, $reason)
    {
        Cache::set($lockKey, (int) $fails + 1, self::LOCK_TTL);
        $this->writeLog((int) $tokenId, (int) $adminId, $ip, $ua, 0, $reason);
        return ['status' => 400, 'msg' => mianyu_mcp_lang('mcp_token_invalid')];
    }

    private function writeLog($tokenId, $adminId, $ip, $ua, $result, $msg)
    {
        try {
            Db::name('addon_mianyu_mcp_exchange_log')->insert([
                'token_id'    => (int) $tokenId,
                'admin_id'    => (int) $adminId,
                'ip'          => mb_substr((string) $ip, 0, 64),
                'user_agent'  => mb_substr((string) $ua, 0, 255),
                'result'      => (int) $result,
                'msg'         => mb_substr((string) $msg, 0, 255),
                'create_time' => time(),
            ]);
        } catch (\Throwable $e) {
            // 审计失败不阻断换发
        }
    }
}
