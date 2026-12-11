(function () {
  var lang = localStorage.getItem('backLang');
  if (lang !== 'en-us') { lang = 'zh-cn'; }
  var script = document.createElement('script');
  script.async = false;
  script.src = '/plugins/addon/mianyu_mcp/template/admin/lang/' + lang + '.js?v=1.0.0';
  document.head.appendChild(script);
})();
