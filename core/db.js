// core/db.js - Firebase init & CRUD helpers

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCDT00j5rXt8IeFHHxkDIuwasi2st_NEyM",
  authDomain: "quan-li-laptop24h.firebaseapp.com",
  databaseURL: "https://quan-li-laptop24h-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "quan-li-laptop24h",
  storageBucket: "quan-li-laptop24h.firebasestorage.app",
  messagingSenderId: "716540645874",
  appId: "1:716540645874:web:9c16a779fcc4ffd7e19b6b"
};

let db = null;

export async function initDB() {
  if (!firebase.apps.length) {
    firebase.initializeApp(FIREBASE_CONFIG);
  }
  db = firebase.database();
  return db;
}

export function getDB() {
  return db;
}

// ---- Branch path helper ----
const GLOBAL_COLLECTIONS = ['users'];

function branchPath(collection) {
  if (GLOBAL_COLLECTIONS.includes(collection)) return collection;
  try {
    const session = JSON.parse(sessionStorage.getItem('laptop24h_user') || '{}');
    const branch = session.branch || 'vinhlong';
    if (branch === 'vinhlong') return collection;
    return 'branches/' + branch + '/' + collection;
  } catch(e) {
    return collection;
  }
}

// ---- CRUD helpers ----

export function getAll(collection) {
  return db.ref(branchPath(collection)).once('value').then(snap => {
    const data = snap.val() || {};
    return Object.entries(data).map(([key, val]) => ({ _key: key, ...val }));
  });
}

export function onSnapshot(collection, callback) {
  const ref = db.ref(branchPath(collection));
  ref.on('value', snap => {
    const data = snap.val() || {};
    const items = Object.entries(data).map(([key, val]) => {
      const { _key: storedKey, ...rest } = val;
      return { _key: key, ...rest };
    });
    callback(items);
  });
  return () => ref.off('value');
}

// ---- Nhật ký thay đổi phiếu sửa (ai sửa + sửa gì) ----
function _who() {
  try { const u = JSON.parse(sessionStorage.getItem('laptop24h_user') || '{}'); return u.name || u.username || ''; }
  catch (e) { return ''; }
}
// Các trường của phiếu sửa được theo dõi thay đổi, kèm nhãn hiển thị.
const REPAIR_LOG_FIELDS = {
  status: 'Trạng thái', techName: 'KTV', repairRequest: 'Nội dung sửa',
  initialCondition: 'Tình trạng ban đầu', cost: 'Chi phí', deposit: 'Đặt cọc',
  partsCost: 'Vốn linh kiện', discount: 'Giảm giá', deliveredDate: 'Ngày giao',
  completedDate: 'Ngày hoàn thành', warranty: 'Bảo hành', paymentStatus: 'Thanh toán',
  customerName: 'Khách hàng', phone: 'SĐT', device: 'Thiết bị', serial: 'Serial',
  cpu: 'CPU', ram: 'RAM', ssd: 'SSD', vga: 'VGA', internalNote: 'Ghi chú nội bộ'
};
function _diffRepair(oldObj, data) {
  const out = [];
  oldObj = oldObj || {};
  for (const k in REPAIR_LOG_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
    const a = String(oldObj[k] == null ? '' : oldObj[k]);
    const b = String(data[k] == null ? '' : data[k]);
    if (a !== b) out.push({ f: REPAIR_LOG_FIELDS[k], from: a, to: b });
  }
  return out;
}

export function addItem(collection, data) {
  return db.ref(branchPath(collection)).push({ ...data, createdAt: Date.now(), createdBy: _who() });
}

// Sinh trước một Firebase push id (client-side, CHƯA ghi dữ liệu).
// Dùng để biết trước Key của phiếu mới (cho mã QR tra cứu).
export function newKey(collection) {
  return db.ref(branchPath(collection)).push().key;
}

// Ghi phiếu vào đúng Key đã biết trước (tạo mới hoặc ghi đè toàn bộ).
export function setItem(collection, key, data) {
  return db.ref(branchPath(collection) + '/' + key).set({ ...data, createdAt: data.createdAt || Date.now(), createdBy: data.createdBy || _who() });
}

export async function updateItem(collection, key, data) {
  const ref = db.ref(branchPath(collection) + '/' + key);
  const by = _who();
  const base = { ...data, updatedAt: Date.now(), updatedBy: by };
  // Phiếu sửa: ghi lại AI sửa + SỬA GÌ vào mảng history của phiếu.
  if (collection === 'repairs') {
    try {
      const snap = await ref.once('value');
      const old = snap.val() || {};
      const changes = _diffRepair(old, data);
      if (changes.length) {
        const hist = Array.isArray(old.history) ? old.history.slice(-49) : [];
        hist.push({ at: Date.now(), by: by, ch: changes });
        base.history = hist;
      }
    } catch (e) {}
  }
  return ref.update(base);
}

export function deleteItem(collection, key) {
  return db.ref(branchPath(collection) + '/' + key).remove();
}

export function getItem(collection, key) {
  return db.ref(branchPath(collection) + '/' + key).once('value').then(snap => snap.val());
}

export function queryByField(collection, field, value) {
  return db.ref(branchPath(collection))
    .orderByChild(field)
    .equalTo(value)
    .once('value')
    .then(snap => {
      const data = snap.val() || {};
      return Object.entries(data).map(([key, val]) => ({ _key: key, ...val }));
    });
}

export function formatVND(amount) {
  return Number(amount || 0).toLocaleString('vi-VN') + ' đ';
}

export function parseVND(str) {
  return parseInt((str + '').replace(/[^0-9]/g, '')) || 0;
}
