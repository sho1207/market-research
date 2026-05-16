// ============================================================
// ヤフオク販売代行 在庫管理システム - Google Apps Script
// ============================================================
// 設定: 下記2つのIDを実際のものに変更してください
// ============================================================

const CONFIG = {
  SPREADSHEET_ID: 'YOUR_SPREADSHEET_ID',   // スプレッドシートのID
  DRIVE_FOLDER_ID: 'YOUR_DRIVE_FOLDER_ID', // 写真保存用フォルダのID
  SHEET_NAME: '在庫管理',
};

// ============================================================
// HTTP ハンドラー
// ============================================================

function doGet(e) {
  const action = e.parameter.action;
  let result;

  try {
    if (action === 'search') {
      result = searchItems(e.parameter.q || '', e.parameter.status || 'all');
    } else if (action === 'getItem') {
      result = getItem(e.parameter.id);
    } else {
      result = { error: 'Invalid action' };
    }
  } catch (err) {
    result = { error: err.message };
  }

  return respond(result);
}

function doPost(e) {
  let data;
  let result;

  try {
    data = JSON.parse(e.postData.contents);
    const action = data.action;

    if (action === 'addItem') {
      result = addItem(data);
    } else if (action === 'updateItem') {
      result = updateItem(data);
    } else if (action === 'markSold') {
      result = markSold(data.id);
    } else if (action === 'deleteItem') {
      result = deleteItem(data.id);
    } else {
      result = { error: 'Invalid action' };
    }
  } catch (err) {
    result = { error: err.message };
  }

  return respond(result);
}

function respond(data) {
  const output = ContentService.createTextOutput(JSON.stringify(data));
  output.setMimeType(ContentService.MimeType.JSON);
  return output;
}

// ============================================================
// 在庫登録
// ============================================================

function addItem(data) {
  const sheet = getSheet();
  const photoUrl = data.photo ? savePhoto(data.photo, data.name) : '';
  const id = Utilities.getUuid();
  const now = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm:ss');

  sheet.appendRow([
    id,
    now,
    data.name || '',
    data.type || '',
    data.location || '',
    data.price || '',
    photoUrl,
    '在庫あり',
    data.notes || '',
  ]);

  // 書式設定
  const lastRow = sheet.getLastRow();
  formatRow(sheet, lastRow, '在庫あり');

  return { success: true, id, photoUrl };
}

// ============================================================
// 在庫更新
// ============================================================

function updateItem(data) {
  const sheet = getSheet();
  const rows = sheet.getDataRange().getValues();

  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === data.id) {
      const row = i + 1;
      if (data.name !== undefined) sheet.getRange(row, 3).setValue(data.name);
      if (data.type !== undefined) sheet.getRange(row, 4).setValue(data.type);
      if (data.location !== undefined) sheet.getRange(row, 5).setValue(data.location);
      if (data.price !== undefined) sheet.getRange(row, 6).setValue(data.price);
      if (data.notes !== undefined) sheet.getRange(row, 9).setValue(data.notes);
      if (data.photo) {
        const photoUrl = savePhoto(data.photo, data.name || rows[i][2]);
        sheet.getRange(row, 7).setValue(photoUrl);
      }
      return { success: true };
    }
  }

  return { error: 'Item not found' };
}

// ============================================================
// 売却済みにする
// ============================================================

function markSold(id) {
  const sheet = getSheet();
  const rows = sheet.getDataRange().getValues();

  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === id) {
      const row = i + 1;
      sheet.getRange(row, 8).setValue('売却済');
      const soldDate = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm:ss');
      const notes = rows[i][8] ? rows[i][8] + '\n売却日: ' + soldDate : '売却日: ' + soldDate;
      sheet.getRange(row, 9).setValue(notes);
      formatRow(sheet, row, '売却済');
      return { success: true };
    }
  }

  return { error: 'Item not found' };
}

// ============================================================
// 削除
// ============================================================

function deleteItem(id) {
  const sheet = getSheet();
  const rows = sheet.getDataRange().getValues();

  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === id) {
      sheet.deleteRow(i + 1);
      return { success: true };
    }
  }

  return { error: 'Item not found' };
}

// ============================================================
// 検索
// ============================================================

function searchItems(query, statusFilter) {
  const sheet = getSheet();
  const rows = sheet.getDataRange().getValues();
  const results = [];
  const q = query.toLowerCase().trim();

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const status = row[7];

    if (statusFilter !== 'all' && status !== statusFilter) continue;

    const searchTarget = [row[2], row[3], row[4], row[8]].join(' ').toLowerCase();

    if (!q || searchTarget.includes(q)) {
      results.push(rowToItem(row));
    }
  }

  // 登録日時の降順
  results.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));

  return { items: results, total: results.length };
}

// ============================================================
// 1件取得
// ============================================================

function getItem(id) {
  const sheet = getSheet();
  const rows = sheet.getDataRange().getValues();

  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === id) {
      return { item: rowToItem(rows[i]) };
    }
  }

  return { error: 'Item not found' };
}

// ============================================================
// ヘルパー関数
// ============================================================

function rowToItem(row) {
  return {
    id: row[0],
    createdAt: row[1],
    name: row[2],
    type: row[3],
    location: row[4],
    price: row[5],
    photoUrl: row[6],
    status: row[7],
    notes: row[8],
  };
}

function savePhoto(base64Data, name) {
  const base64 = base64Data.replace(/^data:image\/\w+;base64,/, '');
  const ext = base64Data.match(/^data:image\/(\w+);/) ? base64Data.match(/^data:image\/(\w+);/)[1] : 'jpeg';
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), 'image/' + ext, `${Date.now()}_${name}.${ext}`);
  const folder = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return `https://drive.google.com/thumbnail?id=${file.getId()}&sz=w600`;
}

function getSheet() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) {
    sheet = initSheet(ss);
  }
  return sheet;
}

function formatRow(sheet, row, status) {
  const color = status === '売却済' ? '#f8d7da' : '#d4edda';
  sheet.getRange(row, 1, 1, 9).setBackground(color);
}

// ============================================================
// 初期セットアップ（初回のみ手動実行）
// ============================================================

function initSheet(ss) {
  const spreadsheet = ss || SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  let sheet = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(CONFIG.SHEET_NAME);
  }

  const headers = ['ID', '登録日時', '商品名', '種類', '配置場所', '参考価格', '写真URL', '状態', '備考'];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.getRange(1, 1, 1, headers.length)
    .setBackground('#2c3e50')
    .setFontColor('#ffffff')
    .setFontWeight('bold');
  sheet.setFrozenRows(1);

  // 列幅調整
  sheet.setColumnWidth(1, 200); // ID
  sheet.setColumnWidth(2, 150); // 登録日時
  sheet.setColumnWidth(3, 200); // 商品名
  sheet.setColumnWidth(4, 120); // 種類
  sheet.setColumnWidth(5, 150); // 配置場所
  sheet.setColumnWidth(6, 100); // 参考価格
  sheet.setColumnWidth(7, 300); // 写真URL
  sheet.setColumnWidth(8, 100); // 状態
  sheet.setColumnWidth(9, 250); // 備考

  return sheet;
}

function setup() {
  initSheet();
  Logger.log('セットアップ完了！');
}
