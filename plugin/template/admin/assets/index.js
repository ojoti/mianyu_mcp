(function (window) {
  var oldOnload = window.onload;

  window.onload = function () {
    var el = document.getElementsByClassName('mcp-token-page')[0];
    if (!el) {
      if (typeof oldOnload === 'function') oldOnload();
      return;
    }

    var lang = Object.assign({}, window.lang || {}, window.plugin_lang || {});
    Vue.prototype.lang = lang;

    function pickMessage(err) {
      if (err && err.data && err.data.msg) return err.data.msg;
      if (err && err.response && err.response.data && err.response.data.msg) return err.response.data.msg;
      if (err && err.message) return err.message;
      return lang.mcp_request_failed;
    }

    new Vue({
      el: el,
      data: function () {
        return {
          loading: false,
          list: [],
          logs: [],
          createVisible: false,
          resultVisible: false,
          createdToken: '',
          createdAdmin: '',
          createdExpire: 0,
          form: { name: '', expire_days: 90 },
          columns: [
            { colKey: 'name', title: '名称', width: 160, ellipsis: true },
            { colKey: 'token_prefix', title: '前缀', cell: 'prefix', width: 150 },
            { colKey: 'admin_name', title: '绑定管理员', width: 120 },
            { colKey: 'expire_time', title: '有效期', cell: 'expire', width: 160 },
            { colKey: 'status', title: '状态', cell: 'status', width: 90 },
            { colKey: 'lastExchange', title: '最近换发', cell: 'lastExchange', width: 190 },
            { colKey: 'op', title: '操作', cell: 'op', width: 150 }
          ],
          logColumns: [
            { colKey: 'create_time', title: '时间', cell: 'logTime', width: 170 },
            { colKey: 'admin_id', title: '管理员 ID', width: 100 },
            { colKey: 'ip', title: 'IP', width: 140 },
            { colKey: 'result', title: '结果', cell: 'logResult', width: 80 },
            { colKey: 'msg', title: '说明', ellipsis: true }
          ]
        };
      },
      mounted: function () {
        this.load();
        this.loadLogs();
      },
      methods: {
        load: function () {
          var self = this;
          self.loading = true;
          Axios.get('/mianyu_mcp/token').then(function (res) {
            var body = res.data || {};
            var data = body.data || {};
            self.list = data.list || [];
          }).catch(function (err) {
            self.$message.error(pickMessage(err));
          }).finally(function () {
            self.loading = false;
          });
        },
        loadLogs: function () {
          var self = this;
          Axios.get('/mianyu_mcp/token/log', { params: { limit: 50 } }).then(function (res) {
            var body = res.data || {};
            var data = body.data || {};
            self.logs = data.list || [];
          }).catch(function (err) {
            self.$message.error(pickMessage(err));
          });
        },
        openCreate: function () {
          this.form = { name: '', expire_days: 90 };
          this.createVisible = true;
        },
        submitCreate: function () {
          var self = this;
          if (!self.form.name.trim()) {
            self.$message.error('请输入令牌名称');
            return;
          }
          Axios.post('/mianyu_mcp/token', self.form).then(function (res) {
            self.createVisible = false;
            var body = res.data || {};
            var data = body.data || {};
            self.createdToken = data.token || '';
            self.createdExpire = data.expire_time || 0;
            self.createdAdmin = (data.admin && data.admin.name) || '';
            self.resultVisible = true;
            self.$message.success(lang.mcp_create_success);
            self.load();
          }).catch(function (err) {
            self.$message.error(pickMessage(err));
          });
        },
        toggle: function (row) {
          var self = this;
          var status = row.status === 1 ? 0 : 1;
          Axios.put('/mianyu_mcp/token/' + row.id + '/toggle', { status: status }).then(function () {
            self.$message.success(lang.mcp_saved);
            self.load();
          }).catch(function (err) {
            self.$message.error(pickMessage(err));
          });
        },
        remove: function (row) {
          var self = this;
          if (!window.confirm(lang.mcp_delete_confirm)) return;
          Axios.delete('/mianyu_mcp/token/' + row.id).then(function () {
            self.$message.success(lang.mcp_saved);
            self.load();
          }).catch(function (err) {
            self.$message.error(pickMessage(err));
          });
        },
        copyToken: function () {
          var self = this;
          var text = self.createdToken;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
              self.$message.success(lang.mcp_copied);
            }).catch(function () {
              window.prompt(lang.mcp_copy_failed, text);
            });
          } else {
            window.prompt(lang.mcp_copy_failed, text);
          }
        },
        formatTime: function (ts) {
          if (!ts) return '-';
          var d = new Date(ts * 1000);
          var p = function (n) { return n < 10 ? '0' + n : '' + n; };
          return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
        },
        expireText: function (ts) {
          if (!ts) return '永久';
          return this.formatTime(ts);
        }
      }
    });
  };
})(window);
