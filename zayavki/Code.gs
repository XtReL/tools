/**
 * Журнал заявок 2. Telegram бот, который пишет заявки в вашу Google Таблицу.
 * https://xtrel.github.io/tools/zayavki/  MIT License, XtReL/tools
 *
 * Что делает
 *   Пересланное боту сообщение клиента, текст, голосовое или файл становится строкой в листе "Заявки".
 *   Голосовые расшифровываются в текст, если задан STT_KEY. Файлы и фото сохраняются в папку Drive,
 *   ссылка ложится в столбец "Файлы". Ответ файлом на карточку заявки прикрепляет файл к ней.
 *   Через Telegram Business бот сам видит новые сообщения клиентов в личке владельца и заводит заявку,
 *   ответ владельца клиенту считается движением по заявке.
 *   Под заявкой кнопки "В работу" и "Закрыть". При закрытии бот спрашивает итог и сумму, можно голосом.
 *   Раз в день бот присылает заявки, которые давно стоят без движения.
 *   /list открытые заявки, /report итоги за сегодня, /help подсказка.
 *
 * Установка коротко (подробно на странице выше)
 *   1. Таблица, Расширения, Apps Script, вставить этот файл.
 *   2. Настройки проекта, Свойства скрипта, добавить BOT_TOKEN (токен от @BotFather).
 *   3. Выполнить функцию setup один раз и разрешить доступ. Развертывание веб-приложения не нужно,
 *      бот забирает сообщения раз в минуту, ответ приходит с задержкой до минуты.
 *   4. Написать боту /start. Первый, кто это сделал, становится владельцем.
 */

var SHEET_NAME = 'Заявки';
var HEAD = ['№', 'Создана', 'Кто записал', 'Клиент и суть', 'Статус', 'Ответственный',
  'Взята в работу', 'Закрыта', 'Итог', 'Сумма', 'Файлы', 'Последнее движение',
  'chat_id', 'message_id', 'client_chat'];
var C = { N: 0, CREATED: 1, BY: 2, TEXT: 3, STATUS: 4, WHO: 5, TAKEN: 6, CLOSED: 7,
  RESULT: 8, SUM: 9, FILES: 10, MOVED: 11, CHAT: 12, MSG: 13, CLIENT: 14 };
var ST_NEW = 'новая', ST_WORK = 'в работе', ST_DONE = 'закрыта';
var STT_URL_DEFAULT = 'https://api.groq.com/openai/v1/audio/transcriptions';
var STT_MODEL_DEFAULT = 'whisper-large-v3';

/* ---------- настройки ---------- */

function props_() { return PropertiesService.getScriptProperties(); }
function prop_(k, d) { var v = props_().getProperty(k); return v === null || v === '' ? d : v; }
function token_() {
  var t = props_().getProperty('BOT_TOKEN');
  if (!t) throw new Error('Нет BOT_TOKEN в свойствах скрипта');
  return t;
}
function staleHours_() { return Number(prop_('STALE_HOURS', 24)) || 24; }
function remindHour_() { return Number(prop_('REMIND_HOUR', 9)); }
function chats_() {
  var s = props_().getProperty('CHATS');
  return s ? s.split(',').filter(String) : [];
}
function addChat_(id) {
  var list = chats_();
  if (list.indexOf(String(id)) < 0) list.push(String(id));
  props_().setProperty('CHATS', list.join(','));
}
function mainChat_() { return chats_()[0]; }

/* ---------- установка ---------- */

var POLL_ALLOWED = ['message', 'callback_query', 'business_connection', 'business_message'];

function setup() {
  var sh = sheet_();
  var mode = props_().getProperty('UPDATES_MODE') || 'poll';
  var r;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'remind' || f === 'poll') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('remind').timeBased().everyDays(1).atHour(remindHour_()).create();
  if (mode === 'webhook') {
    var url = props_().getProperty('WEBAPP_URL') || ScriptApp.getService().getUrl();
    if (!url) throw new Error('Для режима webhook нужен адрес веб-приложения');
    var key = props_().getProperty('HOOK_KEY');
    if (!key) { key = Utilities.getUuid().replace(/-/g, ''); props_().setProperty('HOOK_KEY', key); }
    r = tg_('setWebhook', { url: url + '?k=' + key, allowed_updates: POLL_ALLOWED, drop_pending_updates: true });
  } else {
    // бот сам забирает сообщения раз в минуту, развертывание веб-приложения не нужно
    ScriptApp.newTrigger('poll').timeBased().everyMinutes(1).create();
    r = tg_('deleteWebhook', { drop_pending_updates: false });
    props_().deleteProperty('HOOK_KEY');
  }
  folder_();
  Logger.log('Лист: ' + sh.getName() + '. Режим: ' + mode + '. Telegram: ' + JSON.stringify(r) +
    '. Расшифровка голоса: ' + (props_().getProperty('STT_KEY') ? 'включена' : 'выключена, нет STT_KEY') +
    '. Теперь напишите боту /start');
}

// забирает новые сообщения из Telegram, запускается триггером раз в минуту
function poll() {
  var offset = Number(props_().getProperty('OFFSET')) || 0;
  var res = tg_('getUpdates', { offset: offset, timeout: 0, limit: 100, allowed_updates: POLL_ALLOWED });
  if (!res || !res.ok || !res.result || !res.result.length) return;
  res.result.forEach(function (u) {
    process_(u);
    props_().setProperty('OFFSET', String(u.update_id + 1));
  });
}

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.hideColumns(C.CHAT + 1, 3);
  }
  return sh;
}

function folder_() {
  var id = props_().getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  var f = DriveApp.createFolder('Заявки, файлы');
  props_().setProperty('FOLDER_ID', f.getId());
  return f;
}

/* ---------- вход от Telegram ---------- */

function doPost(e) {
  try {
    if (!e || !e.parameter || !props_().getProperty('HOOK_KEY') || e.parameter.k !== props_().getProperty('HOOK_KEY')) return ok_();
    process_(JSON.parse(e.postData.contents));
  } catch (err) {
    console.error(err && err.stack || err);
  }
  return ok_();
}

function process_(u) {
  try {
    var cache = CacheService.getScriptCache();
    // одно обновление обрабатываем один раз
    if (cache.get('u' + u.update_id)) return;
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      if (cache.get('u' + u.update_id)) return;
      handle_(u);
      // отметка ставится только после успешной записи
      cache.put('u' + u.update_id, '1', 21600);
    } finally { lock.releaseLock(); }
  } catch (err) {
    console.error(err && err.stack || err);
    failed_(u, err);
  }
}

// заявка не должна пропасть молча, при сбое владелец получает текст, а строка уходит на лист "Сбои"
function failed_(u, err) {
  var text = '';
  try {
    if (!u) return;
    var m = u.message || u.business_message || (u.callback_query && u.callback_query.message) || {};
    text = m.text || m.caption || (u.callback_query ? 'нажатие ' + u.callback_query.data : 'без текста');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('Сбои') || ss.insertSheet('Сбои');
    sh.appendRow([new Date(), String(err && err.message || err), text, JSON.stringify(u).slice(0, 45000)]);
  } catch (e2) { console.error(e2); }
  try {
    if (mainChat_()) send_(mainChat_(), 'Не удалось записать в таблицу, сообщение сохранено на листе "Сбои". Текст ' + short_(text || ''));
  } catch (e3) { console.error(e3); }
}
function ok_() { return ContentService.createTextOutput('ok'); }

function handle_(u) {
  if (u.callback_query) return onButton_(u.callback_query);
  if (u.business_connection) return onBizConnection_(u.business_connection);
  if (u.business_message) return onBizMessage_(u.business_message);
  var m = u.message;
  if (!m || !m.chat) return;
  var chat = String(m.chat.id);
  var text = (m.text || m.caption || '').trim();
  var cmd = (text.match(/^\/(\w+)(@\w+)?/) || [])[1];

  if (cmd === 'start') return onStart_(m);
  if (chats_().indexOf(chat) < 0) {
    if (m.chat.type === 'private') send_(chat, 'Этот бот работает только для своего владельца.');
    return;
  }
  if (cmd === 'help') return send_(chat, help_());
  if (cmd === 'list') return send_(chat, listText_());
  if (cmd === 'report') return send_(chat, reportText_());

  var media = media_(m);

  if (m.reply_to_message) {
    var rid = m.reply_to_message.message_id;
    // ответ на вопрос "чем закончилось"
    var n = pendingNum_(props_().getProperty('close:' + chat + ':' + rid), true);
    if (n) {
      var said = text;
      if (media && media.voice) said = [said, transcribe_(media)].filter(Boolean).join(' ');
      return closeWith_(Number(n), said, chat, rid);
    }
    // файл или голосовое ответом на карточку прикрепляется к заявке
    var row = media ? rowByCard_(chat, rid) : 0;
    if (row) return attach_(row, m, media, text, chat);
  }

  var group = m.chat.type !== 'private';
  // в личке итог закрытия можно написать обычным сообщением, если ждёт ответа ровно одна свежая заявка
  if (!group && !cmd && !m.reply_to_message && !forwarded_(m) && (text || (media && media.voice))) {
    var pend = freshPending_(chat);
    if (pend) {
      var said2 = text;
      if (media && media.voice) said2 = [said2, transcribe_(media)].filter(Boolean).join(' ');
      return closeWith_(pend.n, said2, chat, pend.askId);
    }
  }
  var body = null;
  if (cmd === 'new') body = text.replace(/^\/new(@\w+)?\s*/, '');
  else if (!cmd && !group) body = text;
  else if (!cmd && /^\+/.test(text)) body = text.replace(/^\+\s*/, '');
  if (body === null) return;

  var link = '';
  if (media) {
    if (media.voice) body = [body, transcribe_(media)].filter(Boolean).join(' ');
    link = saveFile_(media, 'заявка');
    if (!body) body = media.voice ? 'голосовое без расшифровки' : media.label;
  }
  if (!body && !forwarded_(m)) {
    return send_(chat, 'Напишите суть заявки после /new, например /new Айгуль, замена масла в пятницу');
  }
  var client = forwardName_(m);
  createOrder_(client ? client + '. ' + body : body, who_(m.from), chat, link, '');
}

function forwarded_(m) { return !!(m.forward_origin || m.forward_from || m.forward_sender_name); }
function forwardName_(m) {
  var o = m.forward_origin;
  if (o) {
    if (o.sender_user) return fullName_(o.sender_user);
    if (o.sender_user_name) return o.sender_user_name;
    if (o.chat) return o.chat.title || '';
  }
  if (m.forward_from) return fullName_(m.forward_from);
  if (m.forward_sender_name) return m.forward_sender_name;
  return '';
}
function fullName_(p) {
  var s = [p.first_name, p.last_name].filter(Boolean).join(' ');
  return p.username ? s + ' @' + p.username : s;
}
function who_(p) { return p ? ([p.first_name, p.last_name].filter(Boolean).join(' ') || p.username || String(p.id)) : ''; }

function onStart_(m) {
  var chat = String(m.chat.id), owner = props_().getProperty('OWNER_ID');
  if (!owner) {
    props_().setProperty('OWNER_ID', String(m.from.id));
    addChat_(chat);
    return send_(chat, 'Вы владелец журнала. ' + help_());
  }
  if (String(m.from.id) === owner) {
    addChat_(chat);
    return send_(chat, 'Чат подключён к журналу. ' + help_());
  }
  if (chats_().indexOf(chat) >= 0) return send_(chat, help_());
  send_(chat, 'Этот бот работает только для своего владельца.');
}

function help_() {
  return 'Перешлите сюда сообщение клиента, напишите текст или запишите голосовое, и заявка появится в таблице. ' +
    'В группе начинайте с /new или с плюса, у голосового и файла плюс ставится в подписи. ' +
    'Файл или голосовое ответом на карточку заявки прикрепляется к ней. ' +
    'Под заявкой кнопки "В работу" и "Закрыть", при закрытии бот спросит итог и сумму, ответить можно голосом. ' +
    '/list открытые заявки, /report итоги за сегодня.';
}

/* ---------- Telegram Business, личка владельца ---------- */

function onBizConnection_(c) {
  var owner = props_().getProperty('OWNER_ID');
  if (!owner || String(c.user.id) !== owner) return; // подключить может только владелец журнала
  if (c.is_enabled) {
    props_().setProperty('biz:' + c.id, String(c.user.id));
    if (mainChat_()) send_(mainChat_(), 'Личка подключена. Новые сообщения клиентов будут попадать в журнал сами.');
  } else {
    props_().deleteProperty('biz:' + c.id);
    if (mainChat_()) send_(mainChat_(), 'Личка отключена от журнала.');
  }
}

function onBizMessage_(m) {
  var bizUser = props_().getProperty('biz:' + m.business_connection_id);
  if (!bizUser || !m.chat || !m.from) return;
  var clientChat = String(m.chat.id);
  var sh = sheet_(), r = openByClient_(sh, clientChat);
  var now = new Date();

  if (String(m.from.id) === bizUser) {
    // владелец ответил клиенту, это движение по заявке
    if (r) sh.getRange(r, C.MOVED + 1).setValue(now);
    return;
  }

  var media = media_(m);
  var text = (m.text || m.caption || '').trim();
  if (media && media.voice) text = [text, transcribe_(media)].filter(Boolean).join(' ');
  var link = media ? saveFile_(media, 'клиент') : '';
  if (!text) text = media ? (media.voice ? 'голосовое без расшифровки' : media.label) : '';
  if (!text && !link) return;

  if (r) {
    // клиент дописал в открытую заявку
    var row = sh.getRange(r, 1, 1, HEAD.length).getValues()[0];
    row[C.TEXT] = String(row[C.TEXT] + ' | ' + text).slice(0, 2000);
    if (link) row[C.FILES] = row[C.FILES] ? row[C.FILES] + '\n' + link : link;
    sh.getRange(r, 1, 1, HEAD.length).setValues([row]);
    return;
  }
  if (!mainChat_()) return;
  createOrder_(fullName_(m.from) + '. ' + text, 'личка, автоматически', mainChat_(), link, clientChat);
}

function openByClient_(sh, clientChat) {
  var data = sh.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][C.CLIENT]) === clientChat && data[i][C.STATUS] !== ST_DONE) return i + 1;
  }
  return 0;
}

/* ---------- голос и файлы ---------- */

function media_(m) {
  if (m.voice) return { id: m.voice.file_id, voice: true, ext: 'ogg', label: 'голосовое' };
  if (m.audio) return { id: m.audio.file_id, voice: true, ext: ext_(m.audio.file_name, 'mp3'), label: 'аудио' };
  if (m.video_note) return { id: m.video_note.file_id, voice: false, ext: 'mp4', label: 'видеосообщение' };
  if (m.video) return { id: m.video.file_id, voice: false, ext: 'mp4', label: 'видео' };
  if (m.photo && m.photo.length) return { id: m.photo[m.photo.length - 1].file_id, voice: false, ext: 'jpg', label: 'фото' };
  if (m.document) return { id: m.document.file_id, voice: false, ext: ext_(m.document.file_name, 'bin'),
    label: 'файл ' + (m.document.file_name || ''), name: m.document.file_name };
  return null;
}
function ext_(name, d) { var x = String(name || '').match(/\.(\w{1,5})$/); return x ? x[1].toLowerCase() : d; }

function download_(media) {
  if (media.blob) return media.blob;
  var f = tg_('getFile', { file_id: media.id });
  if (!f.ok || !f.result || !f.result.file_path) return null; // больше 20 МБ бот скачать не может
  var res = UrlFetchApp.fetch('https://api.telegram.org/file/bot' + token_() + '/' + f.result.file_path,
    { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  media.blob = res.getBlob().setName(media.name || ('telegram.' + media.ext));
  return media.blob;
}

function saveFile_(media, prefix) {
  try {
    var blob = download_(media);
    if (!blob) return 'не скачан, файл больше 20 МБ';
    var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH-mm');
    var copy = blob.copyBlob().setName(prefix + ' ' + stamp + ' ' + blob.getName());
    return folder_().createFile(copy).getUrl();
  } catch (e) {
    console.error(e);
    return 'не сохранён';
  }
}

function transcribe_(media) {
  var key = props_().getProperty('STT_KEY');
  if (!key) return '';
  try {
    var blob = download_(media);
    if (!blob) return '';
    var form = { file: blob.copyBlob().setName('voice.' + media.ext), model: prop_('STT_MODEL', STT_MODEL_DEFAULT),
      response_format: 'json' };
    var lang = prop_('STT_LANG', 'ru');
    if (lang !== '-') form.language = lang;
    var res = UrlFetchApp.fetch(prop_('STT_URL', STT_URL_DEFAULT), {
      method: 'post', payload: form, headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) { console.warn('stt ' + res.getResponseCode() + ' ' + res.getContentText()); return ''; }
    return String(JSON.parse(res.getContentText()).text || '').trim();
  } catch (e) {
    console.error(e);
    return '';
  }
}

function rowByCard_(chat, msgId) {
  var data = sheet_().getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) {
    if (String(data[i][C.CHAT]) === chat && Number(data[i][C.MSG]) === Number(msgId)) return i + 1;
  }
  return 0;
}

function attach_(r, m, media, text, chat) {
  var sh = sheet_(), row = sh.getRange(r, 1, 1, HEAD.length).getValues()[0];
  var link = saveFile_(media, 'заявка ' + row[C.N]);
  var note = text;
  if (media.voice) note = [text, transcribe_(media)].filter(Boolean).join(' ');
  row[C.FILES] = row[C.FILES] ? row[C.FILES] + '\n' + link : link;
  if (note) row[C.TEXT] = String(row[C.TEXT] + ' | ' + who_(m.from) + ': ' + note).slice(0, 2000);
  row[C.MOVED] = new Date();
  sh.getRange(r, 1, 1, HEAD.length).setValues([row]);
  send_(chat, 'К заявке №' + row[C.N] + ' добавлено ' + media.label + (note && media.voice ? ', текст ' + short_(note) : ''));
}

/* ---------- заявки ---------- */

function createOrder_(text, by, chat, link, clientChat) {
  var sh = sheet_();
  var data = sh.getDataRange().getValues();
  var n = 0;
  for (var i = 1; i < data.length; i++) n = Math.max(n, Number(data[i][C.N]) || 0);
  n += 1;
  var now = new Date();
  var row = [n, now, by, text, ST_NEW, '', '', '', '', '', link || '', now, chat, '', clientChat || ''];
  sh.appendRow(row);
  var sent = send_(chat, card_(row), buttons_(n, ST_NEW));
  if (sent && sent.result) {
    var r = findRow_(sh, n);
    sh.getRange(r, C.MSG + 1).setValue(sent.result.message_id);
  }
}

function findRow_(sh, n) {
  var col = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (var i = col.length - 1; i >= 1; i--) if (Number(col[i][0]) === n) return i + 1;
  return 0;
}

function onButton_(q) {
  var chat = String(q.message.chat.id);
  if (chats_().indexOf(chat) < 0) return tg_('answerCallbackQuery', { callback_query_id: q.id });
  var p = String(q.data || '').split(':'), act = p[0], n = Number(p[1]);
  var sh = sheet_(), r = findRow_(sh, n);
  if (!r) return tg_('answerCallbackQuery', { callback_query_id: q.id, text: 'Заявка не найдена в таблице' });
  var row = sh.getRange(r, 1, 1, HEAD.length).getValues()[0];
  if (row[C.STATUS] === ST_DONE) {
    return tg_('answerCallbackQuery', { callback_query_id: q.id, text: 'Заявка уже закрыта' });
  }
  if (act === 'w') {
    var now = new Date();
    row[C.STATUS] = ST_WORK; row[C.WHO] = who_(q.from); row[C.TAKEN] = now; row[C.MOVED] = now;
    sh.getRange(r, 1, 1, HEAD.length).setValues([row]);
    tg_('answerCallbackQuery', { callback_query_id: q.id, text: 'Взята в работу' });
    return editCard_(row);
  }
  if (act === 'c') {
    tg_('answerCallbackQuery', { callback_query_id: q.id });
    var priv = String(chat).charAt(0) !== '-';
    var ask = send_(chat, 'Заявка №' + n + '. Чем закончилось и какой чек? ' +
      (priv ? 'Напишите ответом одним сообщением, текстом или голосом' : 'Ответьте на это сообщение текстом или голосом') +
      ', например "сделали, 15000" или "отказ".');
    if (ask && ask.result) props_().setProperty('close:' + chat + ':' + ask.result.message_id, n + ':' + Date.now());
  }
}

var PENDING_MS = 15 * 60 * 1000;

// значение ключа close имеет вид "номер:время", старый вид "номер" тоже читается
function pendingNum_(v, any) {
  if (!v) return 0;
  var p = String(v).split(':'), n = Number(p[0]);
  if (p.length > 1 && !any && Date.now() - Number(p[1]) > PENDING_MS) return 0;
  return n || 0;
}

// единственная не просроченная заявка, ждущая итога в этом чате
function freshPending_(chat) {
  var all = props_().getProperties(), found = [], pre = 'close:' + chat + ':';
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(pre) === 0) {
      var n = pendingNum_(all[k], false);
      if (n) found.push({ n: n, askId: k.slice(pre.length) });
    }
  });
  return found.length === 1 ? found[0] : null;
}

function closeWith_(n, text, chat, askId) {
  var sh = sheet_(), r = findRow_(sh, n);
  props_().deleteProperty('close:' + chat + ':' + askId);
  if (!r) return send_(chat, 'Заявка №' + n + ' не найдена в таблице');
  if (!text) return send_(chat, 'Не разобрал ответ. Нажмите "Закрыть" ещё раз и напишите итог текстом.');
  var row = sh.getRange(r, 1, 1, HEAD.length).getValues()[0];
  var now = new Date(), sum = parseSum_(text);
  row[C.STATUS] = ST_DONE; row[C.CLOSED] = now; row[C.RESULT] = text; row[C.MOVED] = now;
  row[C.SUM] = sum === null ? '' : sum;
  sh.getRange(r, 1, 1, HEAD.length).setValues([row]);
  editCard_(row);
  send_(chat, 'Заявка №' + n + ' закрыта' + (sum === null ? ', сумма не указана' : ', сумма ' + fmt_(sum) +
    '. Если сумма неверная, исправьте её в таблице, в столбце "Сумма"'));
}

// Сумма из ответа "чем закончилось". Числа с единицами вроде "12 месяцев" или "2 раза" не считаются суммой.
// Если рядом есть деньги (тенге, тг, ₸, руб, чек, оплатили, итого), берётся это число, иначе самое большое из оставшихся.
var SUM_SKIP = /^(раз|раза|месяц|месяца|месяцев|мес|год|года|лет|дн|дня|дней|день|час|часа|часов|ч|мин|минут|недел\S*|шт|штук\S*|км|см|мм|м|кг|г|л|%|процент\S*|человек|чел|клиент\S*|этаж\S*|колес\S*|литр\S*)$/i;
var SUM_CUR = /^(тенге|тг|т|₸|руб\S*|р|₽|\$|сом|usd|kzt)$/i;
var SUM_CUE = /(сумм|чек|оплат|заплат|взял|итого|стоим|получил|перевел|перевёл|наличк|налом|каспи)\S*\s*$/i;

function parseSum_(text) {
  var s = String(text).replace(/ /g, ' ');
  var re = /(\d[\d ]*\d|\d)(?:[.,](\d{1,2}))?\s*(тыс\S*|к(?![а-яё])|млн)?\s*([^\s\d,.;]*)/gi, m, cand = [];
  while ((m = re.exec(s)) !== null) {
    var raw = m[1].replace(/ /g, '');
    var v = Number(raw + (m[2] ? '.' + m[2] : ''));
    var mult = m[3] ? (/^м/i.test(m[3]) ? 1e6 : 1000) : 1;
    var unit = (m[4] || '').replace(/[)!?:]+$/, '');
    if (isNaN(v)) continue;
    var before = s.slice(Math.max(0, m.index - 25), m.index);
    cand.push({ v: v * mult, unit: unit, cur: SUM_CUR.test(unit) || /[₸₽$]\s*$/.test(before), cue: SUM_CUE.test(before),
      skip: !m[3] && SUM_SKIP.test(unit) });
  }
  var ok = cand.filter(function (c) { return !c.skip; });
  if (!ok.length) return null;
  var money = ok.filter(function (c) { return c.cur || c.cue; });
  var pool = money.length ? money : ok;
  return pool.reduce(function (a, b) { return b.v > a.v ? b : a; }).v;
}

/* ---------- напоминание, список, отчёт ---------- */

function openRows_() {
  var data = sheet_().getDataRange().getValues();
  return data.slice(1).filter(function (r) { return r[C.N] !== '' && r[C.STATUS] !== ST_DONE; });
}

function remind() {
  if (!mainChat_()) return;
  var limit = staleHours_() * 3600 * 1000, now = Date.now();
  var stale = openRows_().filter(function (r) {
    var t = r[C.MOVED] || r[C.CREATED];
    return t instanceof Date && now - t.getTime() >= limit;
  });
  if (!stale.length) return;
  var lines = stale.map(function (r) {
    var h = Math.floor((now - (r[C.MOVED] || r[C.CREATED]).getTime()) / 3600000);
    return '№' + r[C.N] + ' ' + short_(r[C.TEXT]) + ', ' + r[C.STATUS] + ', без движения ' + ago_(h);
  });
  send_(mainChat_(), 'Не забыть клиентов, ' + stale.length + ' без движения больше ' + staleHours_() + ' ч\n' + lines.join('\n'));
}

function listText_() {
  var rows = openRows_();
  if (!rows.length) return 'Открытых заявок нет';
  return 'Открыто ' + rows.length + '\n' + rows.map(function (r) {
    return '№' + r[C.N] + ' ' + short_(r[C.TEXT]) + ', ' + r[C.STATUS] + (r[C.WHO] ? ', ' + r[C.WHO] : '');
  }).join('\n');
}

function reportText_() {
  var data = sheet_().getDataRange().getValues().slice(1);
  var tz = Session.getScriptTimeZone(), today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var day = function (d) { return d instanceof Date && Utilities.formatDate(d, tz, 'yyyy-MM-dd') === today; };
  var created = 0, closed = 0, sum = 0, open = 0;
  data.forEach(function (r) {
    if (r[C.N] === '') return;
    if (day(r[C.CREATED])) created++;
    if (day(r[C.CLOSED])) { closed++; sum += Number(r[C.SUM]) || 0; }
    if (r[C.STATUS] !== ST_DONE) open++;
  });
  return 'Сегодня новых ' + created + ', закрыто ' + closed + ' на сумму ' + fmt_(sum) + '. Открыто всего ' + open;
}

/* ---------- карточка в чате ---------- */

function card_(row) {
  var s = 'Заявка №' + row[C.N] + (row[C.CLIENT] ? ' из лички' : '') + '\n' + row[C.TEXT] + '\nСтатус ' + row[C.STATUS];
  if (row[C.WHO]) s += ', ' + row[C.WHO];
  if (row[C.FILES]) s += '\nЕсть файлы в таблице';
  if (row[C.STATUS] === ST_DONE) s += '\nИтог ' + row[C.RESULT];
  return String(s).slice(0, 4000);
}
function buttons_(n, status) {
  if (status === ST_DONE) return { inline_keyboard: [] };
  var b = [];
  if (status === ST_NEW) b.push({ text: 'В работу', callback_data: 'w:' + n });
  b.push({ text: 'Закрыть', callback_data: 'c:' + n });
  return { inline_keyboard: [b] };
}
function editCard_(row) {
  if (!row[C.CHAT] || !row[C.MSG]) return;
  tg_('editMessageText', { chat_id: row[C.CHAT], message_id: row[C.MSG], text: card_(row),
    reply_markup: buttons_(row[C.N], row[C.STATUS]) });
}

/* ---------- мелочи ---------- */

function short_(t) { t = String(t).replace(/\s+/g, ' '); return t.length > 60 ? t.slice(0, 57) + '...' : t; }
function ago_(h) { return h >= 48 ? Math.floor(h / 24) + ' дн' : h + ' ч'; }
function fmt_(v) { return String(Math.round(v * 100) / 100).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }

function send_(chat, text, markup, replyMarkup) {
  var p = { chat_id: chat, text: String(text).slice(0, 4000) };
  if (markup) p.reply_markup = markup;
  if (replyMarkup) p.reply_markup = replyMarkup;
  return tg_('sendMessage', p);
}

function tg_(method, payload) {
  var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token_() + '/' + method, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  var out = {};
  try { out = JSON.parse(res.getContentText()); } catch (e) { out = { ok: false }; }
  if (!out.ok) console.warn(method + ' ' + res.getResponseCode() + ' ' + res.getContentText());
  return out;
}
