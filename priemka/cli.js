#!/usr/bin/env node
// Приёмка выгрузки парсера, версия для командной строки. Node 18+, без зависимостей.
// Использование
//   node cli.js out.json [--required name,url] [--key url] [--expected 100] [--start startDate] [--end endDate] [--past] [--json]
// Код выхода 0 если ошибок нет, 1 если есть ошибки, 2 если файл не прочитан.
// Тот же код проверки, что на странице https://xtrel.github.io/tools/priemka/

// Ядро приёмки выгрузки. Один и тот же код работает в браузере и в Node.
var Priemka = (function () {
  var ISO = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
  var HTML = /<\/?(p|br|div|span|a|li|ul|ol|strong|em|b|i|h[1-6]|img|table|tr|td)\b[^>]*>|&(amp|nbsp|quot|lt|gt|#\d+|#x[0-9a-f]+);/i;
  var MOJI = /Ã[\u0080-¿]|â€|Â[ -¿]|Ð[\u0080-¿]Ð|Ñ[\u0080-¿]Ñ|�/;
  var START = ['startDate', 'start_date', 'start', 'dateStart', 'date_start', 'begin', 'from', 'starts_at', 'startTime', 'start_time'];
  var END = ['endDate', 'end_date', 'end', 'dateEnd', 'date_end', 'finish', 'to', 'ends_at', 'endTime', 'end_time'];

  function typeOf(v) { return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v; }

  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    return JSON.stringify(v);
  }

  function strings(v, out) {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(function (x) { strings(x, out); });
    else if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { strings(v[k], out); });
    return out;
  }

  function empty(v) {
    return v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);
  }

  function parseDate(s) {
    if (typeof s !== 'string' || !s.trim()) return null;
    var t = s.trim();
    if (!ISO.test(t)) return { bad: true };
    var ms = Date.parse(t.replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    if (isNaN(ms)) return { bad: true };
    return { ms: ms };
  }

  // Находит массив записей. Верх файла массив, или объект с массивом объектов внутри.
  function findRecords(data) {
    if (Array.isArray(data)) return { records: data, path: '(корень)' };
    if (data && typeof data === 'object') {
      var best = null;
      Object.keys(data).forEach(function (k) {
        var v = data[k];
        if (Array.isArray(v) && (!best || v.length > best.records.length)) best = { records: v, path: k };
      });
      if (best) return best;
      return { records: [data], path: '(один объект)' };
    }
    return { records: [], path: '(не объект и не массив)' };
  }

  function name(r, i) {
    if (r && typeof r === 'object') {
      var n = r.name || r.title || r.id || r.url;
      if (typeof n === 'string' || typeof n === 'number') return '#' + i + ' ' + String(n).slice(0, 60);
    }
    return '#' + i;
  }

  function pick(keys, list) {
    for (var i = 0; i < list.length; i++) if (keys[list[i]]) return list[i];
    return '';
  }

  // opts: required (массив полей), key (массив полей для дублей), start, end, expected (число), now (мс), past (bool)
  function check(text, opts) {
    opts = opts || {};
    var rep = { errors: [], warnings: [], info: [], stats: {} };
    function add(level, code, msg, where) { rep[level].push({ code: code, msg: msg, where: where || '' }); }
    var data;
    try { data = JSON.parse(text); } catch (e) {
      add('errors', 'PARSE', 'файл не читается как JSON', String(e.message).slice(0, 120));
      return rep;
    }
    var found = findRecords(data);
    var recs = found.records;
    rep.stats.path = found.path;
    rep.stats.records = recs.length;
    if (!recs.length) {
      add('warnings', 'EMPTY', 'записей ноль, по самому файлу не отличить пустой источник от сломанного парсера', '');
    }
    if (opts.expected && recs.length < opts.expected) add('errors', 'COUNT', 'записей меньше ожидаемого, пришло ' + recs.length + ' из ' + opts.expected + ', не хватает ' + (opts.expected - recs.length), '');

    var keys = {}, types = {}, nonObj = 0;
    recs.forEach(function (r) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) { nonObj++; return; }
      Object.keys(r).forEach(function (k) {
        keys[k] = (keys[k] || 0) + 1;
        if (!empty(r[k])) { types[k] = types[k] || {}; var t = typeOf(r[k]); types[k][t] = (types[k][t] || 0) + 1; }
      });
    });
    if (nonObj) add('errors', 'NOT_OBJECT', nonObj + ' записей не являются объектами', '');
    var s = opts.start || pick(keys, START);
    var e = opts.end || pick(keys, END);
    rep.stats.start = s; rep.stats.end = e;
    var objs = recs.length - nonObj;

    var seen = {}, seenKey = {};
    recs.forEach(function (r, i) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) return;
      var who = name(r, i);
      (opts.required || []).forEach(function (f) { if (empty(r[f])) add('errors', 'MISSING', 'нет обязательного поля ' + f, who); });
      var sd = s ? parseDate(r[s]) : null, ed = e ? parseDate(r[e]) : null;
      if (s && !empty(r[s]) && (typeof r[s] !== 'string' || (sd && sd.bad))) add('errors', 'BAD_DATE', s + ' не похоже на дату ISO 8601, значение ' + JSON.stringify(r[s]), who);
      if (e && !empty(r[e]) && (typeof r[e] !== 'string' || (ed && ed.bad))) add('errors', 'BAD_DATE', e + ' не похоже на дату ISO 8601, значение ' + JSON.stringify(r[e]), who);
      if (sd && ed && sd.ms !== undefined && ed.ms !== undefined && ed.ms < sd.ms) add('errors', 'END_BEFORE_START', 'конец раньше начала, ' + r[s] + ' и ' + r[e], who);
      if (opts.past && opts.now && sd && sd.ms !== undefined) {
        var last = ed && ed.ms !== undefined ? ed.ms : sd.ms;
        if (last < opts.now) add('info', 'PAST', 'событие уже прошло, ' + (r[e] || r[s]), who);
      }
      var full = stable(r);
      if (seen[full] !== undefined) add('warnings', 'DUP_FULL', 'полный дубль записи #' + seen[full], who); else seen[full] = i;
      if (opts.key && opts.key.length) {
        var kv = stable(opts.key.map(function (k) { return r[k]; }));
        if (seenKey[kv] !== undefined) add('warnings', 'DUP_KEY', 'дубль по полям ' + opts.key.join(', ') + ' с записью #' + seenKey[kv], who); else seenKey[kv] = i;
      }
      var strs = strings(r, []), h = null, m = null;
      for (var j = 0; j < strs.length && (!h || !m); j++) {
        if (!h && HTML.test(strs[j])) h = strs[j].match(HTML)[0];
        if (!m && MOJI.test(strs[j])) { var p = strs[j].search(MOJI); m = strs[j].slice(Math.max(0, p - 15), p + 15); }
      }
      if (h) add('warnings', 'HTML_LEFT', 'остался HTML в тексте, ' + h, who);
      if (m) add('warnings', 'MOJIBAKE', 'похоже на сломанную кодировку, ' + JSON.stringify(m), who);
    });

    var fill = [];
    Object.keys(keys).forEach(function (k) {
      var filled = 0;
      recs.forEach(function (r) { if (r && typeof r === 'object' && !empty(r[k])) filled++; });
      fill.push({ field: k, filled: filled, of: objs });
      var miss = objs - filled;
      if (objs >= 5 && miss > 0 && filled / objs >= 0.8 && (opts.required || []).indexOf(k) < 0) add('warnings', 'SPARSE', 'поле ' + k + ' пустое или отсутствует в ' + miss + ' из ' + objs + ' записей, у остальных заполнено', '');
      var tk = Object.keys(types[k] || {});
      if (tk.length > 1) add('warnings', 'TYPE_MIX', 'поле ' + k + ' разного типа, ' + tk.map(function (t) { return t + ' ' + types[k][t]; }).join(', '), '');
    });
    fill.sort(function (a, b) { return a.filled - b.filled; });
    rep.stats.fill = fill;
    return rep;
  }

  function verdict(rep) {
    if (rep.errors.length) return 'есть ошибки';
    if (rep.warnings.length) return 'ошибок нет, есть предупреждения';
    return 'ошибок и предупреждений нет';
  }

  function toMarkdown(rep, meta) {
    meta = meta || {};
    var L = [];
    L.push('# Приёмка выгрузки');
    L.push('');
    if (meta.file) L.push('Файл ' + meta.file + (meta.bytes !== undefined ? ', ' + meta.bytes + ' байт' : ''));
    if (meta.sha256) L.push('SHA-256 ' + meta.sha256);
    if (meta.when) L.push('Проверено ' + meta.when);
    L.push('Записей ' + (rep.stats.records || 0) + ', путь к массиву ' + (rep.stats.path || ''));
    if (rep.stats.start || rep.stats.end) L.push('Поля дат ' + (rep.stats.start || 'нет') + ' и ' + (rep.stats.end || 'нет'));
    L.push('Итог ' + verdict(rep) + ', ошибок ' + rep.errors.length + ', предупреждений ' + rep.warnings.length);
    [['errors', 'Ошибки'], ['warnings', 'Предупреждения'], ['info', 'Для сведения']].forEach(function (p) {
      if (!rep[p[0]].length) return;
      L.push(''); L.push('## ' + p[1]);
      rep[p[0]].forEach(function (x) { L.push('- ' + (x.where ? x.where + ', ' : '') + x.msg); });
    });
    L.push('');
    L.push('Проверка показывает противоречия внутри файла. Что запись верна на сайте источника, она не доказывает, это сверяется отдельно.');
    return L.join('\n');
  }

  return { check: check, verdict: verdict, toMarkdown: toMarkdown, parseDate: parseDate, findRecords: findRecords };
})();
if (typeof module !== 'undefined') module.exports = Priemka;


(function main() {
  var fs = require('fs'), crypto = require('crypto');
  var args = process.argv.slice(2), file = null, opts = { required: [], key: [] }, asJson = false;
  for (var i = 0; i < args.length; i++) {
    var a = args[i];
    if (a === '--required') opts.required = args[++i].split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    else if (a === '--key') opts.key = args[++i].split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    else if (a === '--expected') opts.expected = parseInt(args[++i], 10) || 0;
    else if (a === '--start') opts.start = args[++i];
    else if (a === '--end') opts.end = args[++i];
    else if (a === '--past') { opts.past = true; opts.now = Date.now(); }
    else if (a === '--json') asJson = true;
    else if (a === '-h' || a === '--help') { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 6).join('\n')); process.exit(0); }
    else file = a;
  }
  var buf;
  try { buf = file && file !== '-' ? fs.readFileSync(file) : fs.readFileSync(0); }
  catch (e) { console.error('не удалось прочитать файл, ' + e.message); process.exit(2); }
  var text = buf.toString('utf8');
  var rep = Priemka.check(text, opts);
  var meta = { file: file || 'stdin', bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), when: new Date().toISOString() };
  if (asJson) console.log(JSON.stringify({ meta: meta, verdict: Priemka.verdict(rep), errors: rep.errors, warnings: rep.warnings, info: rep.info, stats: rep.stats }, null, 1));
  else console.log(Priemka.toMarkdown(rep, meta));
  process.exit(rep.errors.some(function (x) { return x.code === 'PARSE'; }) ? 2 : rep.errors.length ? 1 : 0);
})();
