(function () {
  const EN = {
    'emoticon pet': 'emoticon pet',
    '+ 新建': '+ New',
    '设置': 'Settings',
    '消息': 'Messages',
    '设定': 'Profile',
    '打开': 'Open',
    '已开': 'On',
    '关闭': 'Close',
    '看屏幕': 'Read Screen',
    '摘要': 'Summary',
    'Prompt': 'Prompt',
    '压缩': 'Compress',
    '清空': 'Clear',
    '保存': 'Save',
    '发送': 'Send',
    '停止': 'Stop',
    '发': 'Send',
    '停': 'Stop',
    '编辑': 'Edit',
    '重说': 'Retry',
    '删除': 'Delete',
    '取消': 'Cancel',
    '刷新': 'Refresh',
    '复制': 'Copy',
    '撤销': 'Undo',
    '选择': 'Browse',
    '显示': 'Show',
    '隐藏': 'Hide',
    '拉取': 'Fetch',
    '测试连接': 'Test Connection',
    '测试读取': 'Test Read',
    '打开目录': 'Open Folder',
    '打开文件夹': 'Open Folder',
    '创建快捷方式': 'Create Shortcut',
    '管理器快捷方式': 'Manager Shortcut',
    '删除角色': 'Delete Character',
    '确认删除': 'Confirm Delete',
    '确认清空': 'Confirm Clear',
    '说点什么…': 'Say something…',
    '暂无消息': 'No messages yet',
    '暂无摘要': 'No summary yet',
    '暂无 Prompt': 'No prompt yet',
    '名字': 'Name',
    '默认表情': 'Default Emoticon',
    '角色设定': 'Character Prompt',
    '用户设定': 'User Prompt',
    '单独模型': 'Model Override',
    '留空用默认': 'Empty = global model',
    '自动搭话': 'Auto Talk',
    '开启': 'Enable',
    '每': 'Every',
    '分钟': 'min',
    '模型': 'Model',
    '服务商': 'Provider',
    '地址': 'Endpoint URL',
    '密钥': 'API Key',
    '本地可留空': 'Optional for local',
    '请输入 API 密钥': 'Enter API key',
    '温度': 'Temperature',
    '最大字数': 'Max Tokens',
    '关闭思考': 'Disable Thinking',
    '自动压缩': 'Auto Compress',
    '开关': 'Status',
    '触发条数': 'Trigger At',
    '保留条数': 'Keep Recent',
    '屏幕感知': 'Screen Sensing',
    '读取当前窗口': 'Read active window title',
    '识别屏幕文字': 'Local Windows OCR text',
    '发消息时自动看屏': 'Auto OCR on send',
    '快捷方式': 'Shortcuts',
    '存放目录': 'Target Folder',
    '主题': 'Theme',
    '黑白': 'Monochrome',
    '语言': 'Language',
    '你': 'You',
    '角色': 'Character',
    '正在说…': 'typing…',
    '看屏幕中…': 'Reading screen…',
    '删除上一条': 'Delete Last',
    '打开管理器': 'Open Manager',
    '置顶': 'Always on Top',
    '置顶 ✓': 'Always on Top ✓',
    '戳一下说话': 'Click to poke',
    '点击输入': 'Click to type',
    '收起': 'Dismiss',
    '已保存': 'Saved',
    '已删除': 'Deleted',
    '已恢复': 'Restored',
    '已清空': 'Cleared',
    '已复制': 'Copied',
    '复制失败': 'Copy failed',
    '已创建新角色': 'Character created',
    '角色已删除': 'Character deleted',
    '正在压缩…': 'Compressing…',
    '当前消息还不多': 'Not enough messages to compress',
    '拉取中…': 'Fetching…',
    '测试中…': 'Testing…',
    '读取中…': 'Reading…',
    '生成失败': 'Failed',
    '实际 Prompt': 'Actual Prompt',
    '上次真实发送': 'Last Sent',
    '当前预览（尚未发送）': 'Preview (not sent yet)',
    '发送记录': 'Sent Log',
    '新角色': 'New Character',
    '关于': 'About',
    'credit.line1': 'created by KKeist',
    'credit.line2': '',
    'credit.linkText': 'Personal site',
    'credit.url': 'https://kb.kkeist.com/?lang=en',
    'credit.avatar': '../../assets/credit/kkeist-avatar.png'
  };

  const ZH_CREDIT = {
    'credit.line1': '哐哐哐況 制作。',
    'credit.line2': '全网同名，更多好玩的请前往→',
    'credit.linkText': '哐哐的个人站。',
    'credit.url': 'https://kb.kkeist.com/?lang=zh',
    'credit.avatar': '../../assets/credit/kk-avatar.png'
  };

  let currentLang = 'zh';

  function setLang(lang) {
    currentLang = lang === 'en' ? 'en' : 'zh';
    document.documentElement.lang = currentLang === 'en' ? 'en' : 'zh-CN';
  }

  function getLang() {
    return currentLang;
  }

  function t(key) {
    if (currentLang === 'en') {
      if (Object.prototype.hasOwnProperty.call(EN, key)) return EN[key];
      return key;
    }
    if (Object.prototype.hasOwnProperty.call(ZH_CREDIT, key)) return ZH_CREDIT[key];
    return key;
  }

  function applyDom(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
    });
    root.querySelectorAll('[data-i18n-title]').forEach((el) => {
      el.title = t(el.getAttribute('data-i18n-title'));
    });
  }

  window.rpI18n = { setLang, getLang, t, applyDom };
})();
