import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';

const require = createRequire(import.meta.url);
const BASE_DIR = process.env.VERCEL ? '/tmp' : process.cwd();
const DATA_DIR = path.resolve(BASE_DIR, 'data');
const UPLOADS_DIR = path.resolve(BASE_DIR, 'uploads');

// Lazy-loaded SQLite instance so `node:sqlite` is never imported when Supabase is active
let _db: { exec: (sql: string) => void; prepare: (sql: string) => any } | null = null;

export const db = new Proxy({} as { exec: (sql: string) => void; prepare: (sql: string) => any }, {
  get(_target, prop) {
    if (!_db) {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      const { DatabaseSync } = require('node:sqlite');
      _db = new DatabaseSync(path.join(DATA_DIR, 'reclaim.db'));
    }
    const val = (_db as Record<string | symbol, unknown>)[prop];
    return typeof val === 'function' ? val.bind(_db) : val;
  },
});

export function initDatabase() {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      department TEXT NOT NULL DEFAULT 'General',
      phone TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      private_details TEXT NOT NULL DEFAULT '',
      storage_location TEXT,
      images TEXT NOT NULL DEFAULT '[]',
      location_name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      occurred_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      ai_mode TEXT NOT NULL DEFAULT 'mock',
      ai_image_analysis TEXT,
      ai_text_analysis TEXT,
      embedding TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      lost_item_id TEXT NOT NULL,
      found_item_id TEXT NOT NULL,
      image_score REAL NOT NULL,
      description_score REAL NOT NULL,
      category_visual_score REAL NOT NULL,
      time_score REAL NOT NULL,
      location_score REAL NOT NULL,
      overall_confidence REAL NOT NULL,
      distance_meters REAL NOT NULL,
      time_diff_hours REAL NOT NULL,
      ai_comparison TEXT NOT NULL,
      recommended_action TEXT NOT NULL,
      ai_mode TEXT NOT NULL DEFAULT 'mock',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      UNIQUE(lost_item_id, found_item_id),
      FOREIGN KEY (lost_item_id) REFERENCES items(id),
      FOREIGN KEY (found_item_id) REFERENCES items(id)
    );

    CREATE TABLE IF NOT EXISTS verifications (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      claimant_id TEXT NOT NULL,
      questions TEXT NOT NULL,
      answers TEXT,
      confidence_score REAL,
      evaluation_summary TEXT,
      status TEXT NOT NULL DEFAULT 'pending_answers',
      ai_mode TEXT NOT NULL DEFAULT 'mock',
      reviewed_by TEXT,
      admin_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id),
      FOREIGN KEY (claimant_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS recoveries (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      verification_id TEXT NOT NULL,
      lost_item_id TEXT NOT NULL,
      found_item_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      finder_id TEXT NOT NULL,
      suggested_location TEXT NOT NULL,
      pickup_code TEXT NOT NULL,
      scheduled_time TEXT,
      status TEXT NOT NULL DEFAULT 'coordinating',
      messages TEXT NOT NULL DEFAULT '[]',
      confirmed_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES matches(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS agent_logs (
      id TEXT PRIMARY KEY,
      agent_name TEXT NOT NULL,
      action TEXT NOT NULL,
      status TEXT NOT NULL,
      ai_mode TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      related_item_id TEXT,
      related_match_id TEXT,
      input_summary TEXT NOT NULL,
      decision_summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function writeSeedSvg(filename: string, label: string, bg: string, accent: string, iconType: 'phone' | 'earbuds' | 'laptop' | 'bottle' | 'wallet') {
  const filePath = path.join(UPLOADS_DIR, filename);
  if (fs.existsSync(filePath)) return `/uploads/${filename}`;

  const iconSvg =
    iconType === 'phone'
      ? `<rect x="145" y="55" width="110" height="190" rx="16" fill="#1e293b" stroke="${accent}" stroke-width="4"/>
         <rect x="155" y="72" width="90" height="150" rx="6" fill="#0f172a"/>
         <path d="M170 95 L220 155 M195 110 L175 165 M215 130 L235 180" stroke="#94a3b8" stroke-width="2.5" stroke-linecap="round"/>
         <circle cx="200" cy="233" r="5" fill="#64748b"/>`
      : iconType === 'earbuds'
      ? `<rect x="130" y="90" width="140" height="120" rx="34" fill="#f8fafc" stroke="${accent}" stroke-width="4"/>
         <line x1="130" y1="138" x2="270" y2="138" stroke="#cbd5e1" stroke-width="3"/>
         <circle cx="200" cy="160" r="6" fill="#22c55e"/>`
      : iconType === 'laptop'
      ? `<rect x="95" y="75" width="210" height="145" rx="14" fill="#334155" stroke="${accent}" stroke-width="4"/>
         <rect x="115" y="95" width="170" height="105" rx="6" fill="#1e293b"/>
         <text x="200" y="154" text-anchor="middle" fill="#94a3b8" font-size="14" font-family="sans-serif">14" Sleeve</text>`
      : iconType === 'bottle'
      ? `<rect x="160" y="75" width="80" height="165" rx="18" fill="${accent}" stroke="#0f172a" stroke-width="3"/>
         <rect x="172" y="52" width="56" height="26" rx="6" fill="#0f172a"/>
         <circle cx="200" cy="145" r="18" fill="#ffffff" fill-opacity="0.25"/>`
      : `<rect x="120" y="95" width="160" height="110" rx="12" fill="#451a03" stroke="${accent}" stroke-width="4"/>
         <rect x="140" y="120" width="55" height="35" rx="4" fill="#fef3c7"/>
         <line x1="140" y1="175" x2="255" y2="175" stroke="#d97706" stroke-width="3"/>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg}"/>
        <stop offset="100%" stop-color="#e2e8f0"/>
      </linearGradient>
    </defs>
    <rect width="400" height="300" fill="url(#g)"/>
    ${iconSvg}
    <rect x="20" y="255" width="360" height="30" rx="8" fill="#0f172a" fill-opacity="0.82"/>
    <text x="200" y="275" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="600" font-family="Inter, Arial, sans-serif">${label}</text>
  </svg>`;

  fs.writeFileSync(filePath, svg, 'utf8');
  return `/uploads/${filename}`;
}

export function seedDatabaseIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();

  const passwordHash = bcrypt.hashSync('Demo@1234', 10);

  const users = [
    {
      id: 'usr-maya',
      name: 'Maya Chen',
      email: 'maya.chen@university.edu',
      role: 'user',
      department: 'Computer Science',
      phone: '+1 (555) 234-8811',
    },
    {
      id: 'usr-alex',
      name: 'Alex Rivera',
      email: 'alex.rivera@university.edu',
      role: 'user',
      department: 'Mechanical Engineering',
      phone: '+1 (555) 876-4410',
    },
    {
      id: 'usr-admin',
      name: 'Dr. Elena Vance',
      email: 'admin@university.edu',
      role: 'admin',
      department: 'Campus Security & Operations',
      phone: '+1 (555) 900-1100',
    },
  ];

  const insertUser = db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, department, phone, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`
  );
  for (const u of users) {
    insertUser.run(u.id, u.name, u.email, passwordHash, u.role, u.department, u.phone, hoursAgo(120));
  }

  // Generate crisp SVG images for seeded items
  const imgLostPhone = writeSeedSvg('seed-lost-samsung.svg', 'Black Samsung Galaxy S23 • Cracked Screen', '#dbeafe', '#3b82f6', 'phone');
  const imgFoundPhone = writeSeedSvg('seed-found-samsung.svg', 'Found Black Smartphone • Damaged Screen', '#e0f2fe', '#0284c7', 'phone');
  const imgLostAirpods = writeSeedSvg('seed-lost-airpods.svg', 'White Wireless Earbuds Case • Blue Sticker', '#f1f5f9', '#6366f1', 'earbuds');
  const imgFoundAirpods = writeSeedSvg('seed-found-airpods.svg', 'Found White Earbuds Charging Case', '#eef2ff', '#4f46e5', 'earbuds');
  const imgLostSleeve = writeSeedSvg('seed-lost-sleeve.svg', 'Charcoal 14" Laptop Sleeve + Charger', '#f1f5f9', '#475569', 'laptop');
  const imgFoundBottle = writeSeedSvg('seed-found-bottle.svg', 'Navy Insulated Steel Bottle 32oz', '#dbeafe', '#1d4ed8', 'bottle');
  const imgLostWallet = writeSeedSvg('seed-lost-wallet.svg', 'Brown Leather Bifold Wallet • Student ID', '#fef3c7', '#b45309', 'wallet');
  const imgFoundWallet = writeSeedSvg('seed-found-wallet.svg', 'Found Brown Leather Wallet • Engineering Hall', '#ffedd5', '#c2410c', 'wallet');

  const items = [
    {
      id: 'itm-lost-1',
      user_id: 'usr-maya',
      type: 'lost',
      title: 'Black Samsung smartphone',
      category: 'Electronics',
      description: 'Black Samsung smartphone with a cracked screen on the bottom-left corner, lost near the college library study tables.',
      private_details: 'Lockscreen wallpaper is a golden retriever at the beach; matte black Spigen case has a small "MC" silver sticker inside.',
      storage_location: null,
      images: [imgLostPhone],
      location_name: 'Main College Library — 2nd Floor',
      latitude: 37.8719,
      longitude: -122.2595,
      occurred_at: hoursAgo(6),
      status: 'matched',
      ai_image_analysis: {
        objectType: 'Smartphone',
        primaryColor: 'Black',
        brand: 'Samsung',
        condition: 'Cracked screen (bottom-left)',
        visibleCharacteristics: ['black body', 'cracked display', 'protective case'],
        confidence: 95,
        mode: 'mock',
        summary: 'Detected black smartphone with visible screen fracture lines and dark protective bezel.',
      },
      ai_text_analysis: {
        category: 'Electronics',
        brand: 'Samsung',
        color: 'Black',
        keywords: ['black', 'samsung', 'smartphone', 'cracked', 'screen', 'library'],
        distinguishingFeatures: ['cracked screen', 'black smartphone', 'near college library'],
        verificationClues: ['lockscreen wallpaper', 'sticker inside case'],
        mode: 'mock',
        summary: 'Black Samsung smartphone with cracked screen lost near the college library.',
      },
    },
    {
      id: 'itm-found-1',
      user_id: 'usr-alex',
      type: 'found',
      title: 'Black smartphone with damaged screen',
      category: 'Electronics',
      description: 'Black smartphone with a damaged screen and dark case, discovered near the library entrance steps.',
      private_details: 'Wallpaper shows a dog on sand; case has initials MC inside.',
      storage_location: 'Main Library Front Security Desk (Locker B4)',
      images: [imgFoundPhone],
      location_name: 'College Library Entrance',
      latitude: 37.8721,
      longitude: -122.2592,
      occurred_at: hoursAgo(4.5),
      status: 'matched',
      ai_image_analysis: {
        objectType: 'Smartphone',
        primaryColor: 'Black',
        brand: 'Samsung (Likely)',
        condition: 'Damaged / cracked screen',
        visibleCharacteristics: ['black body', 'damaged screen', 'dark case'],
        confidence: 93,
        mode: 'mock',
        summary: 'Detected black smartphone with screen damage and dark protective casing.',
      },
      ai_text_analysis: {
        category: 'Electronics',
        brand: 'Unknown',
        color: 'Black',
        keywords: ['black', 'smartphone', 'damaged', 'screen', 'library', 'entrance'],
        distinguishingFeatures: ['damaged screen', 'dark case', 'library entrance'],
        verificationClues: ['dog wallpaper', 'initials inside case'],
        mode: 'mock',
        summary: 'Black smartphone with damaged screen found at library entrance.',
      },
    },
    {
      id: 'itm-lost-2',
      user_id: 'usr-maya',
      type: 'lost',
      title: 'White Apple AirPods Pro Case',
      category: 'Accessories',
      description: 'White wireless earbuds charging case lost in Science Auditorium Room 104.',
      private_details: 'Has a tiny blue star sticker on the back hinge and left earbud has a small scuff.',
      storage_location: null,
      images: [imgLostAirpods],
      location_name: 'Science Auditorium — Room 104',
      latitude: 37.8732,
      longitude: -122.2578,
      occurred_at: hoursAgo(18),
      status: 'verifying',
      ai_image_analysis: {
        objectType: 'Wireless Earbuds Case',
        primaryColor: 'White',
        brand: 'Apple',
        condition: 'Good with minor scuff',
        visibleCharacteristics: ['white charging case', 'LED indicator'],
        confidence: 91,
        mode: 'mock',
        summary: 'White compact wireless earbuds charging case.',
      },
      ai_text_analysis: {
        category: 'Accessories',
        brand: 'Apple',
        color: 'White',
        keywords: ['white', 'airpods', 'pro', 'earbuds', 'case', 'science', 'auditorium'],
        distinguishingFeatures: ['white charging case', 'science auditorium'],
        verificationClues: ['blue star sticker on back hinge', 'scuff on left earbud'],
        mode: 'mock',
        summary: 'White Apple AirPods Pro case lost in Science Auditorium.',
      },
    },
    {
      id: 'itm-found-2',
      user_id: 'usr-alex',
      type: 'found',
      title: 'White Earbuds Charging Case',
      category: 'Accessories',
      description: 'Found white wireless earbuds case under row C seats in Science Auditorium.',
      private_details: 'Blue star sticker on the back near the hinge.',
      storage_location: 'Student Union Lost & Found Counter',
      images: [imgFoundAirpods],
      location_name: 'Science Auditorium — Row C',
      latitude: 37.8733,
      longitude: -122.2577,
      occurred_at: hoursAgo(16),
      status: 'verifying',
      ai_image_analysis: {
        objectType: 'Wireless Earbuds Case',
        primaryColor: 'White',
        brand: 'Apple',
        condition: 'Clean',
        visibleCharacteristics: ['white charging case', 'green LED'],
        confidence: 90,
        mode: 'mock',
        summary: 'White wireless earbuds charging case.',
      },
      ai_text_analysis: {
        category: 'Accessories',
        brand: 'Apple',
        color: 'White',
        keywords: ['white', 'earbuds', 'charging', 'case', 'science', 'auditorium'],
        distinguishingFeatures: ['under row C seats', 'science auditorium'],
        verificationClues: ['blue star sticker on back'],
        mode: 'mock',
        summary: 'White earbuds charging case found in Science Auditorium.',
      },
    },
    {
      id: 'itm-lost-3',
      user_id: 'usr-alex',
      type: 'lost',
      title: 'Charcoal 14-inch Laptop Sleeve',
      category: 'Bags & Sleeves',
      description: 'Charcoal grey padded 14-inch laptop sleeve with a USB-C charger inside, left at Campus Cafe.',
      private_details: 'Contains a 65W Anker GaN charger and a green sticky note with my lab locker code 419.',
      storage_location: null,
      images: [imgLostSleeve],
      location_name: 'Campus Central Cafe',
      latitude: 37.8705,
      longitude: -122.2608,
      occurred_at: hoursAgo(28),
      status: 'open',
      ai_image_analysis: {
        objectType: 'Laptop Sleeve',
        primaryColor: 'Charcoal Grey',
        brand: 'Generic',
        condition: 'Good',
        visibleCharacteristics: ['grey fabric', 'zippered pouch'],
        confidence: 88,
        mode: 'mock',
        summary: 'Charcoal padded 14-inch laptop sleeve.',
      },
      ai_text_analysis: {
        category: 'Bags & Sleeves',
        brand: 'Anker',
        color: 'Charcoal',
        keywords: ['charcoal', 'grey', 'laptop', 'sleeve', 'usb-c', 'charger', 'cafe'],
        distinguishingFeatures: ['14-inch padded sleeve', 'USB-C charger inside'],
        verificationClues: ['65W Anker charger', 'green sticky note'],
        mode: 'mock',
        summary: 'Charcoal laptop sleeve with charger left at Campus Cafe.',
      },
    },
    {
      id: 'itm-found-3',
      user_id: 'usr-maya',
      type: 'found',
      title: 'Navy Insulated Steel Water Bottle',
      category: 'Personal Items',
      description: 'Navy blue 32oz stainless steel water bottle found on the Engineering Quad bench.',
      private_details: 'Has a small dent near the bottom rim and a robotics club decal.',
      storage_location: 'Engineering Building Reception',
      images: [imgFoundBottle],
      location_name: 'Engineering Quad Bench',
      latitude: 37.8741,
      longitude: -122.2588,
      occurred_at: hoursAgo(10),
      status: 'open',
      ai_image_analysis: {
        objectType: 'Water Bottle',
        primaryColor: 'Navy Blue',
        brand: 'Hydro Flask',
        condition: 'Minor dent',
        visibleCharacteristics: ['navy cylinder', 'black screw cap'],
        confidence: 92,
        mode: 'mock',
        summary: 'Navy blue insulated stainless steel water bottle.',
      },
      ai_text_analysis: {
        category: 'Personal Items',
        brand: 'Hydro Flask',
        color: 'Navy Blue',
        keywords: ['navy', 'blue', '32oz', 'steel', 'water', 'bottle', 'engineering', 'quad'],
        distinguishingFeatures: ['engineering quad bench', '32oz bottle'],
        verificationClues: ['dent near bottom rim', 'robotics club decal'],
        mode: 'mock',
        summary: 'Navy 32oz steel water bottle found at Engineering Quad.',
      },
    },
    {
      id: 'itm-lost-4',
      user_id: 'usr-alex',
      type: 'lost',
      title: 'Brown Leather Bifold Wallet',
      category: 'Wallets & IDs',
      description: 'Brown leather bifold wallet lost near the North Engineering Courtyard.',
      private_details: 'Contains student transit pass ending in 7742 and a folded receipt from BookStore.',
      storage_location: null,
      images: [imgLostWallet],
      location_name: 'North Engineering Courtyard',
      latitude: 37.8744,
      longitude: -122.2582,
      occurred_at: hoursAgo(50),
      status: 'recovered',
      ai_image_analysis: {
        objectType: 'Wallet',
        primaryColor: 'Brown',
        brand: 'Generic Leather',
        condition: 'Worn leather',
        visibleCharacteristics: ['bifold', 'brown leather'],
        confidence: 90,
        mode: 'mock',
        summary: 'Brown leather bifold wallet.',
      },
      ai_text_analysis: {
        category: 'Wallets & IDs',
        brand: 'Generic',
        color: 'Brown',
        keywords: ['brown', 'leather', 'bifold', 'wallet', 'engineering', 'courtyard'],
        distinguishingFeatures: ['bifold leather', 'north engineering'],
        verificationClues: ['transit pass 7742', 'bookstore receipt'],
        mode: 'mock',
        summary: 'Brown leather wallet lost near North Engineering Courtyard.',
      },
    },
    {
      id: 'itm-found-4',
      user_id: 'usr-maya',
      type: 'found',
      title: 'Brown Leather Wallet',
      category: 'Wallets & IDs',
      description: 'Found brown leather wallet outside Engineering Hall east doors.',
      private_details: 'Transit card ending 7742 inside.',
      storage_location: 'Campus Security Central Office',
      images: [imgFoundWallet],
      location_name: 'Engineering Hall East Doors',
      latitude: 37.8743,
      longitude: -122.2584,
      occurred_at: hoursAgo(48),
      status: 'recovered',
      ai_image_analysis: {
        objectType: 'Wallet',
        primaryColor: 'Brown',
        brand: 'Generic Leather',
        condition: 'Worn',
        visibleCharacteristics: ['brown leather', 'bifold'],
        confidence: 89,
        mode: 'mock',
        summary: 'Brown leather wallet.',
      },
      ai_text_analysis: {
        category: 'Wallets & IDs',
        brand: 'Generic',
        color: 'Brown',
        keywords: ['brown', 'leather', 'wallet', 'engineering', 'hall'],
        distinguishingFeatures: ['east doors', 'engineering hall'],
        verificationClues: ['transit card 7742'],
        mode: 'mock',
        summary: 'Brown leather wallet found outside Engineering Hall.',
      },
    },
  ];

  const insertItem = db.prepare(
    `INSERT INTO items (
      id, user_id, type, title, category, description, private_details, storage_location,
      images, location_name, latitude, longitude, occurred_at, status, ai_mode,
      ai_image_analysis, ai_text_analysis, embedding, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'mock', ?, ?, ?, ?, ?)`
  );

  for (const it of items) {
    insertItem.run(
      it.id,
      it.user_id,
      it.type,
      it.title,
      it.category,
      it.description,
      it.private_details,
      it.storage_location,
      JSON.stringify(it.images),
      it.location_name,
      it.latitude,
      it.longitude,
      it.occurred_at,
      it.status,
      JSON.stringify(it.ai_image_analysis),
      JSON.stringify(it.ai_text_analysis),
      JSON.stringify([]),
      it.occurred_at,
      it.occurred_at
    );
  }

  // Seed Matches (including the 94% Samsung Smartphone match from the prompt!)
  const insertMatch = db.prepare(
    `INSERT INTO matches (
      id, lost_item_id, found_item_id, image_score, description_score, category_visual_score,
      time_score, location_score, overall_confidence, distance_meters, time_diff_hours,
      ai_comparison, recommended_action, ai_mode, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'mock', ?, ?)`
  );

  insertMatch.run(
    'mtc-1',
    'itm-lost-1',
    'itm-found-1',
    92,
    95,
    94,
    93,
    97,
    94,
    34,
    1.5,
    'Strong multimodal alignment: Both reports describe a black smartphone with a cracked/damaged screen, discovered 34m from the Main College Library within 90 minutes of the loss report.',
    'Initiate Ownership Verification (ask claimant about lockscreen wallpaper and inner case sticker).',
    'pending',
    hoursAgo(4)
  );

  insertMatch.run(
    'mtc-2',
    'itm-lost-2',
    'itm-found-2',
    90,
    92,
    93,
    91,
    98,
    92,
    14,
    2.0,
    'High confidence match: White wireless earbuds charging case found in Science Auditorium Row C, matching loss report in Room 104.',
    'Verification in progress — awaiting claimant answers.',
    'verifying',
    hoursAgo(15)
  );

  insertMatch.run(
    'mtc-3',
    'itm-lost-4',
    'itm-found-4',
    91,
    93,
    95,
    94,
    98,
    94,
    21,
    2.0,
    'Verified & recovered: Brown leather bifold wallet matched at North Engineering Courtyard / Engineering Hall.',
    'Recovery completed and confirmed by Campus Security.',
    'recovered',
    hoursAgo(47)
  );

  // Seed Verification for mtc-2 (pending_answers) and mtc-3 (passed)
  const insertVerif = db.prepare(
    `INSERT INTO verifications (
      id, match_id, claimant_id, questions, answers, confidence_score, evaluation_summary,
      status, ai_mode, reviewed_by, admin_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'mock', ?, ?, ?, ?)`
  );

  insertVerif.run(
    'ver-2',
    'mtc-2',
    'usr-maya',
    JSON.stringify([
      { id: 'q1', question: 'Is there any sticker or mark on the back hinge of the charging case? If so, describe it.' },
      { id: 'q2', question: 'Which earbud (left or right) has a noticeable scuff or wear mark?' },
      { id: 'q3', question: 'Approximately which row or area in Science Auditorium were you sitting in?' },
    ]),
    null,
    null,
    null,
    'pending_answers',
    null,
    null,
    hoursAgo(14),
    hoursAgo(14)
  );

  insertVerif.run(
    'ver-3',
    'mtc-3',
    'usr-alex',
    JSON.stringify([
      { id: 'q1', question: 'What are the last 4 digits of the student transit pass inside the wallet?' },
      { id: 'q2', question: 'What store receipt was folded inside the bill compartment?' },
    ]),
    JSON.stringify({ q1: '7742', q2: 'Campus BookStore receipt' }),
    96,
    'Claimant accurately identified transit card ending in 7742 and the Campus BookStore receipt.',
    'passed',
    'usr-admin',
    'Handover verified with photo ID at Campus Security Central Office.',
    hoursAgo(46),
    hoursAgo(40)
  );

  // Seed Recovery for mtc-3
  db.prepare(
    `INSERT INTO recoveries (
      id, match_id, verification_id, lost_item_id, found_item_id, owner_id, finder_id,
      suggested_location, pickup_code, scheduled_time, status, messages, confirmed_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'rec-3',
    'mtc-3',
    'ver-3',
    'itm-lost-4',
    'itm-found-4',
    'usr-alex',
    'usr-maya',
    'Campus Security Central Office (24/7 Safe Handover Desk)',
    'REC-7742',
    hoursAgo(41),
    'handover_confirmed',
    JSON.stringify([
      {
        id: 'msg-1',
        sender_id: 'system',
        sender_name: 'Recovery Coordination Agent',
        sender_role: 'ai',
        text: 'Verification passed (96%). Suggested safe handover location: Campus Security Central Office. Pickup code: REC-7742.',
        created_at: hoursAgo(45),
      },
      {
        id: 'msg-2',
        sender_id: 'usr-admin',
        sender_name: 'Dr. Elena Vance',
        sender_role: 'admin',
        text: 'Handover confirmed with Student ID check. Both reports marked as recovered.',
        created_at: hoursAgo(40),
      },
    ]),
    'usr-admin',
    hoursAgo(45),
    hoursAgo(40)
  );

  // Seed Notifications
  const insertNotif = db.prepare(
    `INSERT INTO notifications (id, user_id, type, title, message, link, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertNotif.run(
    'ntf-1',
    'usr-maya',
    'match_found',
    '94% AI Match Found: Black Samsung smartphone',
    'Our Matching Agent found a 94% match near College Library Entrance. Review the side-by-side comparison and start ownership verification.',
    '/matches',
    0,
    hoursAgo(4)
  );
  insertNotif.run(
    'ntf-2',
    'usr-maya',
    'verification_required',
    'Verification Questions Ready: White AirPods Pro Case',
    'Please answer 3 AI-generated ownership verification questions to claim your earbuds case.',
    '/verification',
    0,
    hoursAgo(14)
  );
  insertNotif.run(
    'ntf-3',
    'usr-alex',
    'recovery_update',
    'Item Recovered: Brown Leather Bifold Wallet',
    'Handover confirmed at Campus Security Central Office. Case closed.',
    '/my-reports',
    1,
    hoursAgo(40)
  );

  // Seed AI Agent Activity Logs
  const insertLog = db.prepare(
    `INSERT INTO agent_logs (id, agent_name, action, status, ai_mode, duration_ms, related_item_id, related_match_id, input_summary, decision_summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const seedLogs = [
    ['log-1', 'Image Analysis Agent', 'Analyze Found Item Image', 'completed', 'mock', 142, 'itm-found-1', null, 'Uploaded image seed-found-samsung.svg', 'Identified: Black Smartphone, damaged screen, dark case (93% confidence)', hoursAgo(4.4)],
    ['log-2', 'Description Analysis Agent', 'Extract Semantic Features', 'completed', 'mock', 95, 'itm-found-1', null, 'Black smartphone with a damaged screen near library entrance', 'Extracted attributes: category=Electronics, color=Black, clue=library entrance', hoursAgo(4.3)],
    ['log-3', 'Matching Agent', 'Compute Multimodal Similarity', 'completed', 'mock', 184, 'itm-found-1', 'mtc-1', 'Compare itm-lost-1 vs itm-found-1', 'Ranked Match #1: 94% overall confidence (Image 92%, Desc 95%, Geo 97% @ 34m, Time 93%)', hoursAgo(4.2)],
    ['log-4', 'Notification Agent', 'Dispatch Match Alert', 'completed', 'mock', 38, 'itm-lost-1', 'mtc-1', 'Notify owner usr-maya of mtc-1 (94%)', 'Sent in-app match alert to Maya Chen with link to AI Match Center', hoursAgo(4.1)],
    ['log-5', 'Ownership Verification Agent', 'Generate Verification Questions', 'completed', 'mock', 165, 'itm-lost-2', 'mtc-2', 'Private details from itm-lost-2 & itm-found-2', 'Generated 3 non-revealing questions about sticker, scuff, and seating row', hoursAgo(14.5)],
    ['log-6', 'Recovery Coordination Agent', 'Confirm Handover & Close Case', 'completed', 'mock', 52, 'itm-lost-4', 'mtc-3', 'Admin handover confirmation for rec-3', 'Marked itm-lost-4 and itm-found-4 as recovered; audit trail updated', hoursAgo(40)],
  ];
  for (const l of seedLogs) {
    insertLog.run(...(l as [string, string, string, string, string, number, string | null, string | null, string, string, string]));
  }
}
