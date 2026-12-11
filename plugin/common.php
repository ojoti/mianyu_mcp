<?php

if (!function_exists('mianyu_mcp_db_prefix')) {
    function mianyu_mcp_db_prefix()
    {
        $connection = (string) (config('database.default') ?: 'mysql');
        $prefix = config('database.connections.' . $connection . '.prefix');
        if ($prefix === null || $prefix === '') {
            $prefix = config('database.connections.mysql.prefix');
        }
        if ($prefix === null || $prefix === '') {
            $prefix = config('database.prefix');
        }
        return (string) ($prefix ?: '');
    }
}

if (!function_exists('mianyu_mcp_table')) {
    function mianyu_mcp_table($name)
    {
        return mianyu_mcp_db_prefix() . 'addon_mianyu_mcp_' . $name;
    }
}

if (!function_exists('mianyu_mcp_lang')) {
    function mianyu_mcp_lang($key, $replace = [])
    {
        if (function_exists('lang_plugins')) {
            return lang_plugins($key, $replace);
        }
        return $key;
    }
}
