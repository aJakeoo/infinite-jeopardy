// Infinite Jeopardy match feedback -> Google Sheet. Setup: SETUP.md, "Feedback to Google Drive".
// Paste this into the Apps Script editor of an empty Sheet (Extensions > Apps Script), add a script property
// FEEDBACK_KEY, and deploy it as a web app. It makes two tabs:
//   Responses: one row per screen per game (updated as more questions are answered)
//   Clues:     one row per clue per rated game, with how it actually played

var RESPONSE_HEAD = ['id', 'time', 'gameId', 'from', 'stars', 'level', 'tooHard', 'tooEasy', 'fun', 'problems', 'comment',
  'boardCode', 'title', 'topic', 'age', 'band', 'difficulty', 'styles', 'size', 'players', 'finalRight', 'finalPlayed', 'demo'];
var CLUE_HEAD = ['gameId', 'band', 'difficulty', 'topic', 'category', 'value', 'clue', 'response', 'result', 'wrong', 'dailyDouble'];

function doPost(e) {
  var body = JSON.parse(e.postData.contents);
  var key = PropertiesService.getScriptProperties().getProperty('FEEDBACK_KEY');
  if (!key || body.key !== key) return reply({ ok: false, err: 'bad key' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var responses = tab('Responses', RESPONSE_HEAD);
    var clues = tab('Clues', CLUE_HEAD);
    var ids = column(responses, 1);
    var games = column(clues, 1);
    body.records.forEach(function (r) {
      var g = r.game;
      var row = [r.id, r.at, r.gameId, r.from, r.stars, r.level, r.tooHard.join('; '), r.tooEasy.join('; '), r.fun.join('; '),
        r.problems.join('; '), r.comment, g.boardCode, g.title, g.topic, g.age, g.band, g.difficulty, g.styles.join('; '),
        g.size, g.players, g.finalRight, g.finalPlayed, g.demo].map(safe);
      var at = ids.indexOf(r.id);
      if (at >= 0) responses.getRange(at + 2, 1, 1, row.length).setValues([row]);
      else { responses.appendRow(row); ids.push(r.id); }
      if (games.indexOf(r.gameId) < 0) {
        var rows = r.clues.map(function (c) {
          return [r.gameId, g.band, g.difficulty, g.topic, c.category, c.value, c.clue, c.response, c.result, c.wrong, c.dd].map(safe);
        });
        clues.getRange(clues.getLastRow() + 1, 1, rows.length, CLUE_HEAD.length).setValues(rows);
        games.push(r.gameId);
      }
    });
  } finally {
    lock.releaseLock();
  }
  return reply({ ok: true });
}

// Typed text must never run as a spreadsheet formula.
function safe(v) { return typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v; }

function tab(name, head) {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = book.getSheetByName(name) || book.insertSheet(name);
  if (sheet.getLastRow() === 0) sheet.appendRow(head);
  return sheet;
}

function column(sheet, n) {
  var last = sheet.getLastRow();
  return last < 2 ? [] : sheet.getRange(2, n, last - 1, 1).getValues().map(function (r) { return String(r[0]); });
}

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
