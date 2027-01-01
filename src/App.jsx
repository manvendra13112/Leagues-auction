
import React, { useState, useEffect, useRef, useMemo, useCallback, Component } from 'react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, onSnapshot, runTransaction } from 'firebase/firestore';

// ============================================================================
// 1. FIREBASE CONFIGURATION HOOK (PASTE YOUR CONFIG BELOW FOR VERCEL/GITHUB)
// ============================================================================
// When deploying to Vercel/GitHub, replace `null` with your Firebase config object:
// const MANUAL_FIREBASE_CONFIG = { apiKey: "...", authDomain: "...", projectId: "...", ... };
const MANUAL_FIREBASE_CONFIG = {
  apiKey: "AIzaSyCrNHbdN0GSft_uDEuQtjWetpd8jAaHnhA",
  authDomain: "leagues-auction.firebaseapp.com",
  projectId: "leagues-auction",
  storageBucket: "leagues-auction.firebasestorage.app",
  messagingSenderId: "20723065871",
  appId: "1:20723065871:web:3eaf07ba570f1408f52f7a",
  measurementId: "G-R3553RMGGN"
};
const STORAGE_PREFIX = 'ca_v13_';
const BC_CHANNEL_NAME = 'ca_v13_sync';
const APP_ID = typeof __app_id !== 'undefined' && __app_id ? String(__app_id) : 'leagues-auction-v13';

let fbDb = null;
let fbAuth = null;
let fbEnabled = false;

try {
  const rawCanvasCfg = typeof __firebase_config !== 'undefined' ? __firebase_config : null;
  const parsedCanvasCfg = rawCanvasCfg
    ? typeof rawCanvasCfg === 'string'
      ? JSON.parse(rawCanvasCfg)
      : rawCanvasCfg
    : null;
  const activeCfg = parsedCanvasCfg || MANUAL_FIREBASE_CONFIG;

  if (activeCfg && activeCfg.apiKey && activeCfg.projectId) {
    const app = getApps().length ? getApp() : initializeApp(activeCfg);
    fbDb = getFirestore(app);
    fbAuth = getAuth(app);
    fbEnabled = true;
  }
} catch {
  fbDb = null;
  fbAuth = null;
  fbEnabled = false;
}

const getRoomDocRef = (roomCode) => {
  if (!fbEnabled || !fbDb || !roomCode) return null;
  return doc(fbDb, 'artifacts', APP_ID, 'public', 'data', 'cricket_auction_rooms', roomCode);
};

const sanitizeForFirestore = (payload) => {
  try {
    return JSON.parse(JSON.stringify(payload));
  } catch {
    return {};
  }
};

// ============================================================================
// 2. DEFENSIVE LOCAL STORAGE & WEB AUDIO HELPERS
// ============================================================================
const safeGetStorage = (key, fallback = null) => {
  try {
    const v = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    return v !== null ? v : fallback;
  } catch {
    return fallback;
  }
};

const safeSetStorage = (key, val) => {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${key}`, String(val));
  } catch {
    // ignore storage errors in restricted webviews
  }
};

const clearAppStorage = () => {
  try {
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
};

const sfx = (() => {
  let ctx = null;
  let lastBidTs = 0;

  const getCtx = () => {
    try {
      if (typeof window === 'undefined') return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch {
      return null;
    }
  };

  const tone = (freq, dur, type = 'sine', gainVal = 0.07) => {
    try {
      const c = getCtx();
      if (!c) return;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, c.currentTime);
      gain.gain.setValueAtTime(gainVal, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start();
      osc.stop(c.currentTime + dur);
    } catch {
      // ignore audio errors
    }
  };

  return {
    unlock: () => getCtx(),
    bid: () => {
      const now = Date.now();
      if (now - lastBidTs < 80) return;
      lastBidTs = now;
      tone(640, 0.07, 'triangle', 0.08);
    },
    tick: (urgent = false) => {
      tone(urgent ? 920 : 520, 0.04, 'sine', urgent ? 0.06 : 0.035);
    },
    sold: () => {
      tone(523.25, 0.11, 'triangle', 0.08);
      setTimeout(() => tone(659.25, 0.13, 'triangle', 0.08), 85);
      setTimeout(() => tone(783.99, 0.2, 'triangle', 0.09), 170);
    },
    unsold: () => {
      tone(290, 0.16, 'sawtooth', 0.05);
      setTimeout(() => tone(220, 0.22, 'sawtooth', 0.05), 130);
    }
  };
})();

// ============================================================================
// 3. UTILITIES: CURRENCY, OFFICIAL BID INCREMENTS, CLIPBOARD & SHUFFLE
// ============================================================================
const normalizeRoomCode = (raw) =>
  String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);

const generateRoomCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
};

const fisherYatesShuffle = (arr) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
};

const getBidIncrementLakhs = (currentLakhs, league) => {
  if (league === 'PSL') {
    if (currentLakhs < 50) return 5;
    if (currentLakhs < 200) return 10;
    return 15;
  }
  // IPL Official Slabs: +5L (<1Cr), +10L (1-2Cr), +20L (2-5Cr), +25L (>=5Cr)
  if (currentLakhs < 100) return 5;
  if (currentLakhs < 200) return 10;
  if (currentLakhs < 500) return 20;
  return 25;
};

const fmtLakhs = (lakhs, league = 'IPL') => {
  const n = Math.max(0, Math.round(Number(lakhs) || 0));
  const prefix = league === 'PSL' ? 'PKR ' : '₹';
  if (n >= 100) return `${prefix}${(n / 100).toFixed(2)} Cr`;
  return `${prefix}${n} L`;
};

const fmtIncLakhs = (inc, league = 'IPL') => {
  const prefix = league === 'PSL' ? '+PKR ' : '+₹';
  return `${prefix}${inc}L`;
};

const safeCopyText = async (text) => {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback for Instagram WebView
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return Boolean(ok);
  } catch {
    return false;
  }
};

const isSandboxUrl = (url) => {
  if (!url) return true;
  const low = url.toLowerCase();
  return (
    low.startsWith('about:') ||
    low.startsWith('blob:') ||
    low.startsWith('data:') ||
    low.includes('localhost') ||
    low.includes('127.0.0.1') ||
    low.includes('usercontent.goog') ||
    low.includes('srcdoc')
  );
};

// Sliding window of AT MOST 3 bids per active lotId (preserves chat & SOLD cards)
const appendBidWithWindow = (feed, newBidMsg) => {
  const list = Array.isArray(feed) ? [...feed, newBidMsg] : [newBidMsg];
  const targetLotId = newBidMsg.lotId;
  const bidIndices = [];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] && list[i].type === 'bid' && list[i].lotId === targetLotId) {
      bidIndices.push(i);
    }
  }
  if (bidIndices.length <= 3) return list.slice(-180);
  const removeSet = new Set(bidIndices.slice(0, bidIndices.length - 3));
  return list.filter((_, idx) => !removeSet.has(idx)).slice(-180);
};

// ============================================================================
// 4. LEAGUE RULES, ALL 10 IPL FRANCHISES & ALL 8 PSL FRANCHISES
// ============================================================================
const LEAGUE_RULES = {
  IPL: {
    name: 'IPL',
    homeCountry: 'India',
    localLabel: 'Indian',
    minSquad: 18,
    maxSquad: 25,
    maxOverseas: 8,
    megaPurseLakhs: 13000, // ₹130 Cr
    minBaseLakhs: 30
  },
  PSL: {
    name: 'PSL',
    homeCountry: 'Pakistan',
    localLabel: 'Local',
    minSquad: 16,
    maxSquad: 20,
    maxOverseas: 6,
    megaPurseLakhs: 5000, // PKR 50 Cr
    minBaseLakhs: 20
  }
};

// ALL 10 IPL FRANCHISES (CSK, MI, RCB, KKR, SRH, RR, DC, PBKS, GT, LSG)
const IPL_TEAMS = [
  {
    id: 'CSK',
    name: 'Chennai Super Kings',
    short: 'CSK',
    color: '#F9CD05',
    accent: '#004BA0',
    miniPurse: 2805, // ₹28.05 Cr
    retainedNames: ['Ruturaj Gaikwad', 'Sanju Samson', 'Shivam Dube', 'Noor Ahmad', 'Matheesha Pathirana', 'MS Dhoni']
  },
  {
    id: 'MI',
    name: 'Mumbai Indians',
    short: 'MI',
    color: '#004BA0',
    accent: '#D1AB3E',
    miniPurse: 3260, // ₹32.60 Cr
    retainedNames: ['Jasprit Bumrah', 'Suryakumar Yadav', 'Rohit Sharma', 'Tilak Varma', 'Hardik Pandya', 'Naman Dhir']
  },
  {
    id: 'RCB',
    name: 'Royal Challengers Bengaluru',
    short: 'RCB',
    color: '#D1171B',
    accent: '#111827',
    miniPurse: 1415, // ₹14.15 Cr
    retainedNames: ['Virat Kohli', 'Rajat Patidar', 'Phil Salt', 'Josh Hazlewood', 'Jitesh Sharma', 'Yash Dayal']
  },
  {
    id: 'KKR',
    name: 'Kolkata Knight Riders',
    short: 'KKR',
    color: '#3A225D',
    accent: '#F2C029',
    miniPurse: 4165, // ₹41.65 Cr
    retainedNames: ['Sunil Narine', 'Rinku Singh', 'Varun Chakaravarthy', 'Cameron Green', 'Harshit Rana', 'Ramandeep Singh']
  },
  {
    id: 'SRH',
    name: 'Sunrisers Hyderabad',
    short: 'SRH',
    color: '#F26522',
    accent: '#111827',
    miniPurse: 4015, // ₹40.15 Cr
    retainedNames: ['Pat Cummins', 'Heinrich Klaasen', 'Abhishek Sharma', 'Ishan Kishan', 'Travis Head', 'Nitish Kumar Reddy']
  },
  {
    id: 'RR',
    name: 'Rajasthan Royals',
    short: 'RR',
    color: '#EA1A85',
    accent: '#004BA0',
    miniPurse: 2705, // ₹27.05 Cr
    retainedNames: ['Yashasvi Jaiswal', 'Ravindra Jadeja', 'Dhruv Jurel', 'Jofra Archer', 'Riyan Parag', 'Sandeep Sharma']
  },
  {
    id: 'DC',
    name: 'Delhi Capitals',
    short: 'DC',
    color: '#004C93',
    accent: '#EF1B23',
    miniPurse: 3950, // ₹39.50 Cr
    retainedNames: ['KL Rahul', 'Axar Patel', 'Tristan Stubbs', 'Rishabh Pant', 'David Miller', 'Abishek Porel']
  },
  {
    id: 'PBKS',
    name: 'Punjab Kings',
    short: 'PBKS',
    color: '#ED1B24',
    accent: '#D4AF37',
    miniPurse: 2560, // ₹25.60 Cr
    retainedNames: ['Shreyas Iyer', 'Arshdeep Singh', 'Yuzvendra Chahal', 'Marcus Stoinis', 'Prabhsimran Singh', 'Shashank Singh']
  },
  {
    id: 'GT',
    name: 'Gujarat Titans',
    short: 'GT',
    color: '#1B2133',
    accent: '#DBBE6E',
    miniPurse: 875, // ₹8.75 Cr
    retainedNames: ['Shubman Gill', 'Rashid Khan', 'Sai Sudharsan', 'Washington Sundar', 'Prasidh Krishna', 'Rahul Tewatia']
  },
  {
    id: 'LSG',
    name: 'Lucknow Super Giants',
    short: 'LSG',
    color: '#0057E2',
    accent: '#F36F21',
    miniPurse: 4745, // ₹47.45 Cr
    retainedNames: ['Nicholas Pooran', 'Kuldeep Yadav', 'Aiden Markram', 'Mitchell Marsh', 'Mayank Yadav', 'Abdul Samad', 'Ayush Badoni', 'Sam Curran']
  }
];

// ALL 8 PSL FRANCHISES (IU, KK, LQ, MS, PZ, QG, HK, RWP)
const PSL_TEAMS = [
  { id: 'IU', name: 'Islamabad United', short: 'IU', color: '#D91E2A', accent: '#F59E0B', miniPurse: 2600, retainedNames: ['Shadab Khan', 'Naseem Shah', 'Imad Wasim'] },
  { id: 'KK', name: 'Karachi Kings', short: 'KK', color: '#1D4ED8', accent: '#DC2626', miniPurse: 2900, retainedNames: ['Shan Masood', 'Hasan Ali', 'Mir Hamza'] },
  { id: 'LQ', name: 'Lahore Qalandars', short: 'LQ', color: '#84CC16', accent: '#14532D', miniPurse: 2500, retainedNames: ['Shaheen Shah Afridi', 'Fakhar Zaman', 'Haris Rauf'] },
  { id: 'MS', name: 'Multan Sultans', short: 'MS', color: '#059669', accent: '#0EA5E9', miniPurse: 2650, retainedNames: ['Mohammad Rizwan', 'Iftikhar Ahmed', 'Usama Mir'] },
  { id: 'PZ', name: 'Peshawar Zalmi', short: 'PZ', color: '#FACC15', accent: '#111827', miniPurse: 2700, retainedNames: ['Babar Azam', 'Saim Ayub', 'Mohammad Haris'] },
  { id: 'QG', name: 'Quetta Gladiators', short: 'QG', color: '#6D28D9', accent: '#F59E0B', miniPurse: 2800, retainedNames: ['Saud Shakeel', 'Mohammad Amir', 'Abrar Ahmed'] },
  { id: 'HK', name: 'Hyderabad Kingsmen', short: 'HK', color: '#0F766E', accent: '#F59E0B', miniPurse: 3400, retainedNames: ['Salman Ali Agha', 'Khushdil Shah'] },
  { id: 'RWP', name: 'Rawalpindiz', short: 'RWP', color: '#E11D48', accent: '#1E293B', miniPurse: 3450, retainedNames: ['Mohammad Nawaz', 'Abbas Afridi'] }
];

const getTeamTemplates = (league) => (league === 'PSL' ? PSL_TEAMS : IPL_TEAMS);

const IPL_SETS_META = [
  { code: 'M1', name: 'Marquee Set 1' },
  { code: 'M2', name: 'Marquee Set 2' },
  { code: 'BA1', name: 'Capped Batters 1' },
  { code: 'AL1', name: 'Capped All-Rounders 1' },
  { code: 'WK1', name: 'Capped Wicketkeepers 1' },
  { code: 'FA1', name: 'Capped Fast Bowlers 1' },
  { code: 'SP1', name: 'Capped Spinners 1' },
  { code: 'UBA1', name: 'Uncapped Batters 1' },
  { code: 'UBA2', name: 'Uncapped Batters 2' },
  { code: 'UAL1', name: 'Uncapped All-Rounders 1' },
  { code: 'UAL2', name: 'Uncapped All-Rounders 2' },
  { code: 'UWK1', name: 'Uncapped Wicketkeepers 1' },
  { code: 'UFA1', name: 'Uncapped Fast Bowlers 1' },
  { code: 'UFA2', name: 'Uncapped Fast Bowlers 2' },
  { code: 'USP1', name: 'Uncapped Spinners 1' },
  { code: 'BA2', name: 'Capped Batters 2' },
  { code: 'AL2', name: 'Capped All-Rounders 2' },
  { code: 'FA2', name: 'Capped Fast Bowlers 2' },
  { code: 'SP2', name: 'Capped Spinners 2' },
  { code: 'ACC', name: 'Accelerated Round' }
];

const PSL_SETS_META = [
  { code: 'PLAT', name: 'Platinum Set' },
  { code: 'DIAM', name: 'Diamond Set' },
  { code: 'GOLD', name: 'Gold Set' },
  { code: 'SILV1', name: 'Silver Set 1' },
  { code: 'SILV2', name: 'Silver Set 2' },
  { code: 'EMER1', name: 'Emerging Set 1' },
  { code: 'EMER2', name: 'Emerging Set 2' },
  { code: 'ACC', name: 'Accelerated Round' }
];

const getSetsMeta = (league) => (league === 'PSL' ? PSL_SETS_META : IPL_SETS_META);

const ROLE_MAP = {
  BA: 'Batsman',
  BW: 'Bowler',
  AR: 'All-Rounder',
  WK: 'Wicketkeeper'
};

// ============================================================================
// 5. OFFICIAL PLAYER DATABASES (WITH EXPANDED DOMESTIC / UNCAPPED SETS)
// Format: Name|Role(BA/BW/AR/WK)|Country|BaseLakhs|SetCode|PlayedFlag(1/0)
// ============================================================================
const RAW_IPL_PLAYERS = `
Virat Kohli|BA|India|200|M1|1
Rohit Sharma|BA|India|200|M1|1
Jasprit Bumrah|BW|India|200|M1|1
Rishabh Pant|WK|India|200|M1|1
Shreyas Iyer|BA|India|200|M1|1
KL Rahul|WK|India|200|M1|1
Jos Buttler|WK|England|200|M1|1
Mitchell Starc|BW|Australia|200|M1|1
Suryakumar Yadav|BA|India|200|M1|1
Hardik Pandya|AR|India|200|M1|1
Shubman Gill|BA|India|200|M1|1
Arshdeep Singh|BW|India|200|M1|1
Pat Cummins|BW|Australia|200|M2|1
Travis Head|BA|Australia|200|M2|1
Heinrich Klaasen|WK|South Africa|200|M2|1
Sanju Samson|WK|India|200|M2|1
Yashasvi Jaiswal|BA|India|200|M2|1
Ruturaj Gaikwad|BA|India|200|M2|1
Ravindra Jadeja|AR|India|200|M2|1
Sunil Narine|AR|West Indies|200|M2|1
Andre Russell|AR|West Indies|200|M2|1
Rashid Khan|BW|Afghanistan|200|M2|1
Nicholas Pooran|WK|West Indies|200|M2|1
Axar Patel|AR|India|200|M2|1
MS Dhoni|WK|India|200|M2|1
Rinku Singh|BA|India|200|BA1|1
Tilak Varma|BA|India|200|BA1|1
Rajat Patidar|BA|India|150|BA1|1
Sai Sudharsan|BA|India|150|BA1|1
Shimron Hetmyer|BA|West Indies|150|BA1|1
Shashank Singh|BA|India|100|BA1|1
David Miller|BA|South Africa|150|BA1|1
Faf du Plessis|BA|South Africa|200|BA1|1
Devon Conway|BA|New Zealand|200|BA1|1
Jake Fraser-McGurk|BA|Australia|200|BA1|1
Aiden Markram|BA|South Africa|200|BA1|1
Harry Brook|BA|England|200|BA1|1
Devdutt Padikkal|BA|India|150|BA1|1
Rahul Tripathi|BA|India|100|BA1|1
Ajinkya Rahane|BA|India|150|BA1|1
Mayank Agarwal|BA|India|100|BA1|1
Prithvi Shaw|BA|India|75|BA1|1
David Warner|BA|Australia|200|BA1|1
Kane Williamson|BA|New Zealand|200|BA1|1
Abhishek Sharma|AR|India|200|AL1|1
Riyan Parag|AR|India|150|AL1|1
Shivam Dube|AR|India|150|AL1|1
Nitish Kumar Reddy|AR|India|150|AL1|1
Rachin Ravindra|AR|New Zealand|150|AL1|1
Liam Livingstone|AR|England|200|AL1|1
Glenn Maxwell|AR|Australia|200|AL1|1
Marcus Stoinis|AR|Australia|200|AL1|1
Mitchell Marsh|AR|Australia|200|AL1|1
Cameron Green|AR|Australia|200|AL1|1
Sam Curran|AR|England|200|AL1|1
Venkatesh Iyer|AR|India|200|AL1|1
Washington Sundar|AR|India|200|AL1|1
Krunal Pandya|AR|India|200|AL1|1
Harshal Patel|AR|India|200|AL1|1
Shardul Thakur|AR|India|200|AL1|1
Marco Jansen|AR|South Africa|150|AL1|1
Will Jacks|AR|England|200|AL1|1
Deepak Hooda|AR|India|75|AL1|1
Phil Salt|WK|England|200|WK1|1
Dhruv Jurel|WK|India|150|WK1|1
Ishan Kishan|WK|India|200|WK1|1
Jitesh Sharma|WK|India|100|WK1|1
Quinton de Kock|WK|South Africa|200|WK1|1
Rahmanullah Gurbaz|WK|Afghanistan|200|WK1|1
Jonny Bairstow|WK|England|200|WK1|1
Josh Inglis|WK|Australia|200|WK1|1
Ryan Rickelton|WK|South Africa|100|WK1|1
Tristan Stubbs|WK|South Africa|150|WK1|1
KS Bharat|WK|India|75|WK1|1
Matheesha Pathirana|BW|Sri Lanka|150|FA1|1
Josh Hazlewood|BW|Australia|200|FA1|1
Harshit Rana|BW|India|100|FA1|1
Mohammed Siraj|BW|India|200|FA1|1
Mayank Yadav|BW|India|150|FA1|1
Trent Boult|BW|New Zealand|200|FA1|1
Kagiso Rabada|BW|South Africa|200|FA1|1
Jofra Archer|BW|England|200|FA1|1
Mohammed Shami|BW|India|200|FA1|1
Bhuvneshwar Kumar|BW|India|200|FA1|1
T Natarajan|BW|India|200|FA1|1
Khaleel Ahmed|BW|India|200|FA1|1
Avesh Khan|BW|India|200|FA1|1
Prasidh Krishna|BW|India|200|FA1|1
Deepak Chahar|BW|India|200|FA1|1
Mukesh Kumar|BW|India|200|FA1|1
Akash Deep|BW|India|100|FA1|1
Anrich Nortje|BW|South Africa|200|FA1|1
Lockie Ferguson|BW|New Zealand|200|FA1|1
Mark Wood|BW|England|200|FA1|1
Varun Chakaravarthy|BW|India|200|SP1|1
Kuldeep Yadav|BW|India|200|SP1|1
Ravi Bishnoi|BW|India|150|SP1|1
Yuzvendra Chahal|BW|India|200|SP1|1
Ravichandran Ashwin|BW|India|200|SP1|1
Noor Ahmad|BW|Afghanistan|200|SP1|1
Wanindu Hasaranga|BW|Sri Lanka|200|SP1|1
Maheesh Theekshana|BW|Sri Lanka|200|SP1|1
Adam Zampa|BW|Australia|200|SP1|1
Rahul Chahar|BW|India|100|SP1|1
Mitchell Santner|AR|New Zealand|200|SP1|1
Keshav Maharaj|BW|South Africa|75|SP1|1
Mujeeb Ur Rahman|BW|Afghanistan|200|SP1|1
Nehal Wadhera|BA|India|30|UBA1|1
Angkrish Raghuvanshi|BA|India|30|UBA1|1
Sameer Rizvi|BA|India|30|UBA1|1
Abhinav Manohar|BA|India|30|UBA1|1
Naman Dhir|BA|India|30|UBA1|1
Ashutosh Sharma|BA|India|30|UBA1|1
Ayush Badoni|BA|India|30|UBA1|1
Priyansh Arya|BA|India|30|UBA1|1
Vaibhav Suryavanshi|BA|India|30|UBA1|1
Shaik Rasheed|BA|India|30|UBA1|1
Swastik Chikara|BA|India|30|UBA2|1
Andre Siddarth|BA|India|30|UBA2|0
Musheer Khan|BA|India|30|UBA2|0
Atharva Taide|BA|India|30|UBA2|1
Anmolpreet Singh|BA|India|30|UBA2|1
Shubham Dubey|BA|India|30|UBA2|1
Aniket Verma|BA|India|30|UBA2|1
Ayush Mhatre|BA|India|30|UBA2|1
Sarfaraz Khan|BA|India|50|UBA2|1
Yash Dhull|BA|India|30|UBA2|1
Ramandeep Singh|AR|India|30|UAL1|1
Abdul Samad|AR|India|30|UAL1|1
Shahrukh Khan|AR|India|30|UAL1|1
Rahul Tewatia|AR|India|30|UAL1|1
Mahipal Lomror|AR|India|50|UAL1|1
Vijay Shankar|AR|India|30|UAL1|1
Nishant Sindhu|AR|India|30|UAL1|1
Anshul Kamboj|AR|India|30|UAL1|1
Vipraj Nigam|AR|India|30|UAL2|1
Suryansh Shedge|AR|India|30|UAL2|1
Arshin Kulkarni|AR|India|30|UAL2|1
Swapnil Singh|AR|India|30|UAL2|1
Harpreet Brar|AR|India|30|UAL2|1
R Sai Kishore|AR|India|75|UAL2|1
Shahbaz Ahmed|AR|India|100|UAL2|1
Rajvardhan Hangargekar|AR|India|30|UAL2|1
Prabhsimran Singh|WK|India|30|UWK1|1
Abishek Porel|WK|India|30|UWK1|1
Robin Minz|WK|India|30|UWK1|1
Kumar Kushagra|WK|India|30|UWK1|1
Vishnu Vinod|WK|India|30|UWK1|1
Aryan Juyal|WK|India|30|UWK1|1
Luvnith Sisodia|WK|India|30|UWK1|0
Vansh Bedi|WK|India|30|UWK1|0
Urvil Patel|WK|India|30|UWK1|1
Anuj Rawat|WK|India|30|UWK1|1
Yash Dayal|BW|India|30|UFA1|1
Vaibhav Arora|BW|India|30|UFA1|1
Rasikh Salam|BW|India|30|UFA1|1
Akash Madhwal|BW|India|30|UFA1|1
Mohsin Khan|BW|India|30|UFA1|1
Yash Thakur|BW|India|30|UFA1|1
Vyshak Vijaykumar|BW|India|30|UFA1|1
Simarjeet Singh|BW|India|30|UFA1|1
Sandeep Sharma|BW|India|50|UFA2|1
Mohit Sharma|BW|India|50|UFA2|1
Tushar Deshpande|BW|India|100|UFA2|1
Mukesh Choudhary|BW|India|30|UFA2|1
Ashwani Kumar|BW|India|30|UFA2|1
Gurjapneet Singh|BW|India|30|UFA2|0
Kuldeep Sen|BW|India|75|UFA2|1
Vidwath Kaverappa|BW|India|30|UFA2|1
Suyash Sharma|BW|India|30|USP1|1
Mayank Markande|BW|India|30|USP1|1
Manav Suthar|BW|India|30|USP1|1
Digvesh Rathi|BW|India|30|USP1|1
Vignesh Puthur|BW|India|30|USP1|1
Karn Sharma|BW|India|50|USP1|1
Shreyas Gopal|BW|India|30|USP1|1
M Siddharth|BW|India|30|USP1|1
Zeeshan Ansari|BW|India|30|USP1|1
Rovman Powell|BA|West Indies|150|BA2|1
Sherfane Rutherford|BA|West Indies|150|BA2|1
Tim David|BA|Australia|200|BA2|1
Dewald Brevis|BA|South Africa|75|BA2|1
Rilee Rossouw|BA|South Africa|200|BA2|1
Finn Allen|BA|New Zealand|200|BA2|1
Glenn Phillips|BA|New Zealand|200|BA2|1
Daryl Mitchell|BA|New Zealand|200|BA2|1
Pathum Nissanka|BA|Sri Lanka|75|BA2|0
Ben Duckett|BA|England|200|BA2|0
Jacob Bethell|AR|England|125|BA2|1
Manish Pandey|BA|India|75|BA2|1
Karun Nair|BA|India|30|BA2|1
Nitish Rana|BA|India|150|BA2|1
Jason Holder|AR|West Indies|200|AL2|1
Romario Shepherd|AR|West Indies|150|AL2|1
Azmatullah Omarzai|AR|Afghanistan|150|AL2|1
Mohammad Nabi|AR|Afghanistan|150|AL2|1
Moeen Ali|AR|England|200|AL2|1
Jamie Overton|AR|England|150|AL2|1
Aaron Hardie|AR|Australia|125|AL2|1
Corbin Bosch|AR|South Africa|75|AL2|1
Kamindu Mendis|AR|Sri Lanka|75|AL2|1
Sikandar Raza|AR|Zimbabwe|125|AL2|1
Michael Bracewell|AR|New Zealand|150|AL2|1
Gerald Coetzee|BW|South Africa|125|FA2|1
Lungi Ngidi|BW|South Africa|100|FA2|1
Nandre Burger|BW|South Africa|125|FA2|1
Nathan Ellis|BW|Australia|125|FA2|1
Spencer Johnson|BW|Australia|200|FA2|1
Xavier Bartlett|BW|Australia|75|FA2|1
Reece Topley|BW|England|75|FA2|1
Gus Atkinson|BW|England|200|FA2|0
Brydon Carse|BW|England|100|FA2|1
Fazalhaq Farooqi|BW|Afghanistan|200|FA2|1
Naveen-ul-Haq|BW|Afghanistan|200|FA2|1
Mustafizur Rahman|BW|Bangladesh|200|FA2|1
Nuwan Thushara|BW|Sri Lanka|75|FA2|1
Alzarri Joseph|BW|West Indies|200|FA2|1
Matt Henry|BW|New Zealand|200|FA2|1
Ishant Sharma|BW|India|75|FA2|1
Jaydev Unadkat|BW|India|100|FA2|1
Umran Malik|BW|India|75|FA2|1
Tabraiz Shamsi|BW|South Africa|200|SP2|1
Adil Rashid|BW|England|200|SP2|1
Allah Ghazanfar|BW|Afghanistan|75|SP2|1
Akeal Hosein|BW|West Indies|150|SP2|1
Gudakesh Motie|BW|West Indies|75|SP2|0
Ish Sodhi|BW|New Zealand|75|SP2|1
Piyush Chawla|BW|India|50|SP2|1
Rishad Hossain|BW|Bangladesh|75|SP2|0
Donovan Ferreira|WK|South Africa|75|ACC|1
Shai Hope|WK|West Indies|125|ACC|1
Kusal Mendis|WK|Sri Lanka|75|ACC|0
Alex Carey|WK|Australia|100|ACC|1
Sam Billings|WK|England|150|ACC|1
Tim Seifert|WK|New Zealand|125|ACC|1
Matthew Breetzke|BA|South Africa|75|ACC|1
Kwena Maphaka|BW|South Africa|75|ACC|1
Jhye Richardson|BW|Australia|150|ACC|1
Riley Meredith|BW|Australia|150|ACC|1
Sean Abbott|AR|Australia|200|ACC|1
Kyle Mayers|AR|West Indies|150|ACC|1
Charith Asalanka|BA|Sri Lanka|75|ACC|0
Will O'Rourke|BW|New Zealand|150|ACC|0
Kyle Jamieson|BW|New Zealand|150|ACC|1
Josh Little|BW|Ireland|75|ACC|1
Blessing Muzarabani|BW|Zimbabwe|75|ACC|1
Tanush Kotian|AR|India|30|ACC|1
Shams Mulani|AR|India|30|ACC|1
Anukul Roy|AR|India|30|ACC|1
Matthew Short|AR|Australia|75|ACC|1
Cooper Connolly|AR|Australia|75|ACC|0
Rassie van der Dussen|BA|South Africa|200|ACC|1
`.trim();

const RAW_PSL_PLAYERS = `
Shaheen Shah Afridi|BW|Pakistan|100|PLAT|1
Babar Azam|BA|Pakistan|100|PLAT|1
Mohammad Rizwan|WK|Pakistan|100|PLAT|1
Shadab Khan|AR|Pakistan|100|PLAT|1
Fakhar Zaman|BA|Pakistan|100|PLAT|1
Naseem Shah|BW|Pakistan|100|PLAT|1
Haris Rauf|BW|Pakistan|100|PLAT|1
Saim Ayub|BA|Pakistan|100|PLAT|1
Iftikhar Ahmed|AR|Pakistan|80|PLAT|1
Shan Masood|BA|Pakistan|80|PLAT|1
Mohammad Amir|BW|Pakistan|100|PLAT|1
Imad Wasim|AR|Pakistan|100|PLAT|1
Saud Shakeel|BA|Pakistan|80|PLAT|1
Usama Mir|BW|Pakistan|80|PLAT|1
Hasan Ali|BW|Pakistan|80|PLAT|1
Salman Ali Agha|AR|Pakistan|80|PLAT|1
Abrar Ahmed|BW|Pakistan|80|PLAT|1
David Warner|BA|Australia|100|PLAT|1
Kane Williamson|BA|New Zealand|100|PLAT|1
Daryl Mitchell|AR|New Zealand|100|PLAT|1
Mark Chapman|BA|New Zealand|80|DIAM|1
Finn Allen|WK|New Zealand|80|DIAM|1
Jason Holder|AR|West Indies|80|DIAM|1
Alzarri Joseph|BW|West Indies|80|DIAM|1
Shai Hope|WK|West Indies|80|DIAM|1
Akeal Hosein|BW|West Indies|80|DIAM|1
Rassie van der Dussen|BA|South Africa|80|DIAM|1
Rilee Rossouw|BA|South Africa|80|DIAM|1
Corbin Bosch|AR|South Africa|70|DIAM|1
David Willey|AR|England|80|DIAM|1
Chris Jordan|BW|England|80|DIAM|1
Sam Billings|WK|England|80|DIAM|1
Tom Curran|AR|England|80|DIAM|1
Sikandar Raza|AR|Zimbabwe|80|DIAM|1
Kusal Mendis|WK|Sri Lanka|80|DIAM|1
Zaman Khan|BW|Pakistan|60|DIAM|1
Mir Hamza|BW|Pakistan|60|DIAM|1
Azam Khan|WK|Pakistan|60|DIAM|1
Mohammad Haris|WK|Pakistan|60|DIAM|1
Mohammad Wasim Jr|BW|Pakistan|60|DIAM|1
Abbas Afridi|BW|Pakistan|60|DIAM|1
Khushdil Shah|AR|Pakistan|60|DIAM|1
Mohammad Nawaz|AR|Pakistan|60|DIAM|1
Abdullah Shafique|BA|Pakistan|60|DIAM|1
Usman Khan|WK|Pakistan|60|DIAM|1
Sahibzada Farhan|BA|Pakistan|60|DIAM|1
Faheem Ashraf|AR|Pakistan|60|DIAM|1
Aamer Jamal|AR|Pakistan|60|DIAM|1
Sufiyan Muqeem|BW|Pakistan|60|DIAM|1
Jahandad Khan|AR|Pakistan|60|DIAM|1
Irfan Khan Niazi|BA|Pakistan|50|GOLD|1
Tayyab Tahir|BA|Pakistan|50|GOLD|1
Kamran Ghulam|BA|Pakistan|50|GOLD|1
Omair Bin Yousuf|BA|Pakistan|50|GOLD|1
Haseebullah Khan|WK|Pakistan|50|GOLD|1
Khawaja Nafay|BA|Pakistan|40|GOLD|1
Hassan Nawaz|BA|Pakistan|40|GOLD|1
Haider Ali|BA|Pakistan|50|GOLD|1
Asif Ali|BA|Pakistan|50|GOLD|1
Shoaib Malik|AR|Pakistan|50|GOLD|1
Sarfaraz Ahmed|WK|Pakistan|50|GOLD|1
Mohammad Hasnain|BW|Pakistan|50|GOLD|1
Shahnawaz Dahani|BW|Pakistan|50|GOLD|1
Ihsanullah|BW|Pakistan|50|GOLD|1
Akif Javed|BW|Pakistan|40|GOLD|1
Khurram Shahzad|BW|Pakistan|50|GOLD|1
Mohammad Ali|BW|Pakistan|50|GOLD|1
Faisal Akram|BW|Pakistan|40|GOLD|1
Arafat Minhas|AR|Pakistan|40|GOLD|1
Qasim Akram|AR|Pakistan|40|GOLD|1
Colin Munro|BA|New Zealand|60|GOLD|1
Tim Seifert|WK|New Zealand|60|GOLD|1
Adam Milne|BW|New Zealand|60|GOLD|1
Kyle Jamieson|BW|New Zealand|60|GOLD|1
Michael Bracewell|AR|New Zealand|60|GOLD|1
Alex Hales|BA|England|60|GOLD|1
James Vince|BA|England|60|GOLD|1
Luke Wood|BW|England|60|GOLD|1
Tom Kohler-Cadmore|WK|England|60|GOLD|1
Rishad Hossain|BW|Bangladesh|50|SILV1|1
Litton Das|WK|Bangladesh|50|SILV1|1
Nahid Rana|BW|Bangladesh|50|SILV1|1
Taskin Ahmed|BW|Bangladesh|50|SILV1|1
Kyle Mayers|AR|West Indies|50|SILV1|1
Gudakesh Motie|BW|West Indies|50|SILV1|1
Kusal Perera|WK|Sri Lanka|50|SILV1|1
Dasun Shanaka|AR|Sri Lanka|50|SILV1|1
George Linde|AR|South Africa|50|SILV1|1
Tabraiz Shamsi|BW|South Africa|50|SILV1|1
Sean Abbott|AR|Australia|50|SILV1|1
Ben Dwarshuis|BW|Australia|50|SILV1|1
Usman Tariq|BW|Pakistan|30|SILV2|1
Arshad Iqbal|BW|Pakistan|30|SILV2|1
Salman Irshad|BW|Pakistan|30|SILV2|1
Rumman Raees|BW|Pakistan|30|SILV2|1
Zahid Mahmood|BW|Pakistan|30|SILV2|1
Usman Qadir|BW|Pakistan|30|SILV2|1
Asif Afridi|BW|Pakistan|30|SILV2|1
Danish Aziz|AR|Pakistan|30|SILV2|1
Amad Butt|AR|Pakistan|30|SILV2|1
Yasir Khan|BA|Pakistan|30|SILV2|1
Ubaid Shah|BW|Pakistan|20|EMER1|1
Ali Raza|BW|Pakistan|20|EMER1|1
Saad Baig|WK|Pakistan|20|EMER1|1
Hunain Shah|BW|Pakistan|20|EMER1|1
Shahzaib Khan|BA|Pakistan|20|EMER1|1
Maaz Sadaqat|AR|Pakistan|20|EMER1|1
Mohammad Naeem|BA|Pakistan|20|EMER2|1
Mohammad Zeeshan|BW|Pakistan|20|EMER2|1
Nafay Khan|BA|Pakistan|20|EMER2|0
Azan Awais|BA|Pakistan|20|EMER2|0
Shamoon Tariq|BA|Pakistan|20|EMER2|0
Ahmed Daniyal|BW|Pakistan|20|EMER2|1
Joshua Little|BW|Ireland|30|ACC|1
Paul Stirling|BA|Ireland|30|ACC|1
Blessing Muzarabani|BW|Zimbabwe|30|ACC|1
Bas de Leede|AR|Netherlands|30|ACC|0
Brandon McMullen|AR|Scotland|25|ACC|0
Andries Gous|WK|USA|30|ACC|0
Ali Khan|BW|USA|30|ACC|1
David Wiese|AR|Namibia|40|ACC|1
Sandeep Lamichhane|BW|Nepal|30|ACC|1
`.trim();

const computeInternalAiCap = (baseLakhs, setCode, league) => {
  const multBySet =
    league === 'PSL'
      ? { PLAT: 6.4, DIAM: 5.1, GOLD: 4.4, SILV1: 3.8, SILV2: 3.5, EMER1: 3.5, EMER2: 3.3, ACC: 3.2 }
      : { M1: 9.5, M2: 8.2, BA1: 6.2, AL1: 6.5, WK1: 5.8, FA1: 6.0, SP1: 6.0, UBA1: 11.0, UBA2: 8.5, UAL1: 10.5, UAL2: 8.5, UWK1: 10.0, UFA1: 10.5, UFA2: 8.5, USP1: 9.5, BA2: 3.5, AL2: 3.5, FA2: 3.5, SP2: 3.2, ACC: 2.8 };
  return Math.round(baseLakhs * (multBySet[setCode] || 3.0));
};

const parsePlayers = (raw, league) => {
  const homeCountry = LEAGUE_RULES[league].homeCountry;
  const prefix = league.toLowerCase();
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const [name, roleCode, country, baseStr, setCode, playedStr] = line.split('|');
      const baseLakhs = Number(baseStr) || LEAGUE_RULES[league].minBaseLakhs;
      const isUncappedSet = setCode.startsWith('U') || setCode.startsWith('EMER');
      return {
        id: `${prefix}_${idx + 1}`,
        name,
        roleCode,
        role: ROLE_MAP[roleCode] || 'Batsman',
        country,
        isOverseas: country !== homeCountry,
        baseLakhs,
        setCode,
        capped: !isUncappedSet,
        playedLeague: playedStr === '1',
        _aiCap: computeInternalAiCap(baseLakhs, setCode, league)
      };
    });
};

const ALL_PLAYERS_BY_LEAGUE = {
  IPL: parsePlayers(RAW_IPL_PLAYERS, 'IPL'),
  PSL: parsePlayers(RAW_PSL_PLAYERS, 'PSL')
};

const PLAYER_MAP = {};
const PLAYER_ID_BY_LEAGUE_NAME = { IPL: {}, PSL: {} };
['IPL', 'PSL'].forEach((lg) => {
  ALL_PLAYERS_BY_LEAGUE[lg].forEach((p) => {
    PLAYER_MAP[p.id] = p;
    PLAYER_ID_BY_LEAGUE_NAME[lg][p.name] = p.id;
  });
});

// ============================================================================
// 6. BID VALIDATION & MAX SAFE BID
// ============================================================================
const computeMaxSafeBid = (team, league) => {
  if (!team) return 0;
  const rules = LEAGUE_RULES[league];
  const count = (team.rosterIds || []).length;
  if (count >= rules.maxSquad) return 0;
  const remainingMinNeeded = Math.max(0, rules.minSquad - count - 1);
  const reserve = remainingMinNeeded * rules.minBaseLakhs;
  return Math.max(0, (team.purseLakhs || 0) - reserve);
};

const validateBid = (team, player, lot, amountLakhs, league) => {
  if (!team) return { ok: false, reason: 'Select a franchise to bid.' };
  if (!player || !lot || lot.status !== 'LIVE') return { ok: false, reason: 'Bidding is not active.' };
  if (lot.highestBidderId === team.id) return { ok: false, reason: 'You already hold the highest bid.' };
  if ((lot.passedTeamIds || []).includes(team.id)) return { ok: false, reason: 'You passed on this player.' };

  const rules = LEAGUE_RULES[league];
  const roster = team.rosterIds || [];
  if (roster.length >= rules.maxSquad) return { ok: false, reason: `Squad full (${rules.maxSquad}/${rules.maxSquad}).` };

  const osCount = roster.reduce((acc, pid) => acc + (PLAYER_MAP[pid]?.isOverseas ? 1 : 0), 0);
  if (player.isOverseas && osCount >= rules.maxOverseas) {
    return { ok: false, reason: `Overseas limit reached (${rules.maxOverseas}/${rules.maxOverseas}).` };
  }

  const maxSafe = computeMaxSafeBid(team, league);
  if (amountLakhs > maxSafe) {
    return { ok: false, reason: `Exceeds max safe bid (${fmtLakhs(maxSafe, league)}).` };
  }
  if (lot.currentBid !== null && amountLakhs <= lot.currentBid) {
    return { ok: false, reason: 'Bid must exceed current bid.' };
  }
  return { ok: true, reason: '' };
};

// ============================================================================
// 7. ROOT ERROR BOUNDARY WITH STORAGE RESET
// ============================================================================
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected runtime error.' };
  }

  componentDidCatch() {
    // safely caught
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070b14] text-slate-100 flex items-center justify-center p-4 font-sans">
          <div className="max-w-md w-full bg-[#0e1525] border border-rose-500/40 rounded-2xl p-6 space-y-4 text-center shadow-2xl">
            <div className="text-rose-400 font-black text-lg">Auction Studio Recovery</div>
            <div className="text-xs text-slate-300 bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => {
                clearAppStorage();
                this.setState({ hasError: false, message: '' });
              }}
              className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm"
            >
              Reset Storage &amp; Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// 8. REUSABLE SVG TEAM CREST & COMPACT COUNTDOWN TIMER
// ============================================================================
const TeamCrest = React.memo(function TeamCrest({ team, size = 32 }) {
  if (!team) {
    return (
      <div
        style={{ width: size, height: size }}
        className="rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[10px] font-black text-slate-400 shrink-0"
      >
        —
      </div>
    );
  }
  const fontSize = team.short.length > 3 ? 22 : team.short.length === 3 ? 26 : 30;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className="shrink-0 drop-shadow-sm" aria-label={team.name}>
      <path
        d="M50 5 L90 18 V48 C90 73 72 88 50 96 C28 88 10 73 10 48 V18 Z"
        fill={team.color}
        stroke={team.accent}
        strokeWidth="6"
      />
      <path d="M50 13 L82 24 V48 C82 68 67 80 50 87 C33 80 18 68 18 48 V24 Z" fill="rgba(2,6,23,0.42)" />
      <text
        x="50"
        y="59"
        textAnchor="middle"
        fill="#FFFFFF"
        fontWeight="900"
        fontFamily="system-ui, -apple-system, sans-serif"
        fontSize={fontSize}
        letterSpacing="1"
      >
        {team.short}
      </text>
    </svg>
  );
});

const AuctionTimer = React.memo(function AuctionTimer({ deadlineMs, paused, status, totalSec, soundOn }) {
  const [remMs, setRemMs] = useState(totalSec * 1000);
  const lastSecRef = useRef(-1);

  useEffect(() => {
    if (status !== 'LIVE' || !deadlineMs) {
      setRemMs(totalSec * 1000);
      lastSecRef.current = -1;
      return undefined;
    }
    if (paused) return undefined;

    const tick = () => {
      const left = Math.max(0, deadlineMs - Date.now());
      setRemMs(left);
      const sec = Math.ceil(left / 1000);
      if (soundOn && sec > 0 && sec <= 3 && sec !== lastSecRef.current) {
        lastSecRef.current = sec;
        sfx.tick(sec <= 2);
      }
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [deadlineMs, paused, status, totalSec, soundOn]);

  const secs = Math.ceil(remMs / 1000);
  const pct = Math.max(0, Math.min(100, (remMs / Math.max(1000, totalSec * 1000)) * 100));
  const urgent = secs <= 3 && status === 'LIVE' && !paused;

  return (
    <div className="flex flex-col items-end min-w-[72px]">
      <div
        className={`text-xl sm:text-2xl font-mono font-black leading-none ${
          paused ? 'text-slate-400' : urgent ? 'text-rose-400 animate-pulse' : 'text-amber-400'
        }`}
      >
        {paused ? 'PAUSED' : `${secs}s`}
      </div>
      <div className="w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1">
        <div className={`h-full transition-all duration-100 ${urgent ? 'bg-rose-500' : 'bg-amber-400'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
});

// ============================================================================
// 9. LIVE FEED & CHAT (11PX SLIDING 3-BID CHIPS + 14PX CHAT + PERMANENT SOLD)
// ============================================================================
const LiveFeedChat = React.memo(function LiveFeedChat({
  messages,
  teamsById,
  league,
  onSendChat,
  chatFilter,
  setChatFilter,
  title = 'Live Feed & Chat'
}) {
  const [text, setText] = useState('');
  const endRef = useRef(null);

  const visibleMessages = useMemo(() => {
    const list = Array.isArray(messages) ? messages : [];
    if (chatFilter === 'CHAT') return list.filter((m) => m.type === 'chat');
    if (chatFilter === 'BIDS') return list.filter((m) => m.type === 'bid');
    return list.filter((m) => m.type !== 'unsold');
  }, [messages, chatFilter]);

  useEffect(() => {
    try {
      endRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
    } catch {
      // ignore
    }
  }, [visibleMessages.length]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    onSendChat(cleaned);
    setText('');
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0b111e] border border-slate-800 rounded-xl overflow-hidden">
      <div className="px-3 py-2 bg-[#0e1628] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="text-[11px] font-black uppercase tracking-wider text-slate-300 truncate">{title}</div>
        <div className="flex items-center gap-1 shrink-0">
          {['ALL', 'CHAT', 'BIDS'].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setChatFilter(f)}
              className={`px-2 py-0.5 rounded text-[10px] font-black transition ${
                chatFilter === f
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {f === 'ALL' ? 'All' : f === 'CHAT' ? 'Chat' : 'Bids'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2 space-y-1.5">
        {visibleMessages.length === 0 ? (
          <div className="text-center text-xs text-slate-500 py-6">No messages yet. Say hello to the room.</div>
        ) : null}

        {visibleMessages.map((m) => {
          if (m.type === 'bid') {
            const t = teamsById[m.teamId];
            return (
              <div
                key={m.id}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-900/90 border border-slate-800 text-[11px] leading-tight text-slate-300 mr-1.5"
              >
                <TeamCrest team={t} size={14} />
                <span className="font-bold text-white">{m.teamShort}</span>
                <span className="text-slate-400">bids</span>
                <span className="font-mono font-bold text-amber-300">{fmtLakhs(m.amountLakhs, league)}</span>
              </div>
            );
          }

          if (m.type === 'sold') {
            const t = teamsById[m.teamId];
            return (
              <div
                key={m.id}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs leading-snug"
              >
                <TeamCrest team={t} size={22} />
                <div className="min-w-0 flex-1">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-black text-[10px] mr-1.5">
                    SOLD
                  </span>
                  <span className="font-black text-white">{m.playerName}</span>
                  <span className="text-slate-400"> to </span>
                  <span className="font-bold text-amber-300">{m.teamName || m.teamShort}</span>
                  <span className="text-slate-400"> for </span>
                  <span className="font-mono font-black text-emerald-300">{fmtLakhs(m.priceLakhs, league)}</span>
                </div>
              </div>
            );
          }

          if (m.type === 'system') {
            return (
              <div
                key={m.id}
                className="px-2.5 py-1 rounded-md bg-sky-500/10 border border-sky-500/30 text-[11px] font-semibold text-sky-300 text-center"
              >
                {m.text}
              </div>
            );
          }

          const senderTeam = m.teamId ? teamsById[m.teamId] : null;
          return (
            <div key={m.id} className="bg-[#121c30] border border-slate-700/80 rounded-xl px-3 py-2 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[11px]">
                {senderTeam ? <TeamCrest team={senderTeam} size={16} /> : null}
                <span className="font-black text-amber-300">{m.sender}</span>
                {senderTeam ? (
                  <span className="px-1.5 rounded bg-slate-800 text-[10px] font-bold text-slate-300">{senderTeam.short}</span>
                ) : null}
              </div>
              <div className="text-[14px] leading-snug text-slate-100 break-words">{m.text}</div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSubmit} className="p-2 bg-[#0e1628] border-t border-slate-800 flex items-center gap-1.5 shrink-0">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message the auction room..."
          maxLength={220}
          className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
        />
        <button
          type="submit"
          className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shrink-0 touch-manipulation select-none"
        >
          Send
        </button>
      </form>
    </div>
  );
});

// ============================================================================
// 10. MODALS: READ-ONLY SETS & POOL, SQUADS, INVITE FRIENDS
// ============================================================================
const SetsModal = React.memo(function SetsModal({
  open,
  onClose,
  league,
  queueIds,
  currentIndex,
  soldLog,
  unsoldIds
}) {
  const [viewMode, setViewMode] = useState('SETS');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [expandedSet, setExpandedSet] = useState('');

  const setsMeta = useMemo(() => getSetsMeta(league), [league]);
  const soldSet = useMemo(() => new Set((soldLog || []).map((s) => s.playerId)), [soldLog]);
  const unsoldSet = useMemo(() => new Set(unsoldIds || []), [unsoldIds]);

  const currentSetCode = useMemo(() => {
    const curId = queueIds[currentIndex];
    return curId && PLAYER_MAP[curId] ? PLAYER_MAP[curId].setCode : '';
  }, [queueIds, currentIndex]);

  const groupedSets = useMemo(() => {
    const byCode = {};
    setsMeta.forEach((s) => {
      byCode[s.code] = { ...s, players: [], firstIdx: -1, lastIdx: -1 };
    });
    queueIds.forEach((pid, idx) => {
      const p = PLAYER_MAP[pid];
      if (!p) return;
      if (!byCode[p.setCode]) {
        byCode[p.setCode] = { code: p.setCode, name: p.setCode, players: [], firstIdx: -1, lastIdx: -1 };
      }
      if (byCode[p.setCode].firstIdx === -1) byCode[p.setCode].firstIdx = idx;
      byCode[p.setCode].lastIdx = idx;
      byCode[p.setCode].players.push(p);
    });
    return Object.values(byCode).filter((s) => s.players.length > 0);
  }, [setsMeta, queueIds]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return queueIds
      .map((pid) => PLAYER_MAP[pid])
      .filter(Boolean)
      .filter((p) => (roleFilter === 'ALL' ? true : p.roleCode === roleFilter))
      .filter((p) =>
        !q ? true : p.name.toLowerCase().includes(q) || p.country.toLowerCase().includes(q) || p.setCode.toLowerCase().includes(q)
      )
      .slice(0, 100);
  }, [queueIds, search, roleFilter]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-3">
      <div className="max-w-2xl w-full max-h-[88vh] bg-[#0e1525] border border-slate-700 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 bg-[#0b111e] border-b border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-black text-base text-white">Sets &amp; Player Pool ({queueIds.length})</h2>
            <div className="text-[11px] text-slate-400">Official sequential order · Upcoming sets are sorted alphabetically.</div>
          </div>
          <button type="button" onClick={onClose} className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-black text-slate-300">
            ✕
          </button>
        </div>

        <div className="px-4 py-2 bg-[#0b111e] border-b border-slate-800 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('SETS')}
            className={`px-3 py-1 rounded-lg text-xs font-black ${
              viewMode === 'SETS' ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700'
            }`}
          >
            By Sets
          </button>
          <button
            type="button"
            onClick={() => setViewMode('ALL')}
            className={`px-3 py-1 rounded-lg text-xs font-black ${
              viewMode === 'ALL' ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700'
            }`}
          >
            Search All Players
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {viewMode === 'SETS' ? (
            groupedSets.map((s) => {
              const isLive = s.code === currentSetCode;
              const isDone = s.lastIdx < currentIndex;
              const isOpen = expandedSet === s.code;
              const displayPlayers = isDone || isLive ? s.players : [...s.players].sort((a, b) => a.name.localeCompare(b.name));
              return (
                <div key={s.code} className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-3 py-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedSet(isOpen ? '' : s.code)}
                      className="flex items-center gap-2 text-left min-w-0 flex-1"
                    >
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-xs font-black">{s.code}</span>
                      <span className="font-bold text-sm text-white truncate">{s.name}</span>
                      <span className="text-xs text-slate-400">({s.players.length})</span>
                    </button>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                        isLive
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : isDone
                          ? 'bg-slate-800 text-slate-400'
                          : 'bg-sky-500/15 text-sky-300'
                      }`}
                    >
                      {isLive ? 'LIVE NOW' : isDone ? 'COMPLETED' : 'UPCOMING'}
                    </span>
                  </div>
                  {isOpen ? (
                    <div className="px-3 pb-2.5 pt-1 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {displayPlayers.map((p) => {
                        const statusText = soldSet.has(p.id) ? 'SOLD' : unsoldSet.has(p.id) ? 'UNSOLD' : fmtLakhs(p.baseLakhs, league);
                        return (
                          <div key={p.id} className="flex items-center justify-between text-xs bg-slate-900/70 rounded-lg px-2.5 py-1.5">
                            <div className="truncate pr-2">
                              <span className="font-semibold text-white">{p.name}</span>
                              <span className="text-slate-400 ml-1.5 text-[10px]">{p.role} · {p.country}</span>
                            </div>
                            <span className="font-mono text-[10px] text-amber-300 shrink-0">{statusText}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search player, country, or set code (e.g. UBA1)..."
                  className="flex-1 min-w-[180px] bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <div className="flex items-center gap-1">
                  {['ALL', 'BA', 'BW', 'AR', 'WK'].map((rc) => (
                    <button
                      key={rc}
                      type="button"
                      onClick={() => setRoleFilter(rc)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black ${
                        roleFilter === rc ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700'
                      }`}
                    >
                      {rc === 'ALL' ? 'All' : ROLE_MAP[rc]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {filteredPlayers.map((p) => (
                  <div key={p.id} className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs">
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-white truncate">{p.name}</div>
                      <div className="text-[10px] text-slate-400">
                        {p.role} · {p.country} · {p.setCode}
                      </div>
                    </div>
                    <div className="font-mono text-[11px] text-amber-300 shrink-0">{fmtLakhs(p.baseLakhs, league)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

const SquadsModal = React.memo(function SquadsModal({ open, onClose, teams, league, soldLog }) {
  const [selectedId, setSelectedId] = useState('');
  const rules = LEAGUE_RULES[league];

  const priceByPlayerId = useMemo(() => {
    const map = {};
    (soldLog || []).forEach((s) => {
      map[s.playerId] = s.priceLakhs;
    });
    return map;
  }, [soldLog]);

  if (!open) return null;

  const activeTeam = teams.find((t) => t.id === selectedId) || teams[0];
  const roster = (activeTeam?.rosterIds || []).map((pid) => PLAYER_MAP[pid]).filter(Boolean);
  const osCount = roster.filter((p) => p.isOverseas).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-3">
      <div className="max-w-3xl w-full max-h-[88vh] bg-[#0e1525] border border-slate-700 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        <div className="px-4 py-3 bg-[#0b111e] border-b border-slate-800 flex items-center justify-between gap-2">
          <h2 className="font-black text-base text-white">
            {league} Squads ({teams.length} Franchises)
          </h2>
          <button type="button" onClick={onClose} className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-black text-slate-300">
            ✕
          </button>
        </div>

        <div className="p-3 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto">
          {teams.map((t) => {
            const active = activeTeam && t.id === activeTeam.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedId(t.id)}
                className={`shrink-0 px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 text-xs font-black transition ${
                  active ? 'bg-amber-400/20 border-amber-400 text-white' : 'bg-slate-950 border-slate-800 text-slate-300'
                }`}
              >
                <TeamCrest team={t} size={20} />
                <span>{t.short}</span>
                <span className="text-[10px] font-mono text-amber-300">{fmtLakhs(t.purseLakhs, league)}</span>
              </button>
            );
          })}
        </div>

        {activeTeam ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-xl p-3">
              <div className="flex items-center gap-2.5">
                <TeamCrest team={activeTeam} size={40} />
                <div>
                  <div className="font-black text-sm text-white">{activeTeam.name}</div>
                  <div className="text-xs text-slate-400">
                    Manager: <span className="text-slate-200 font-semibold">{activeTeam.ownerName || (activeTeam.isAi ? 'AI Franchise' : 'Open')}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <div>
                  <div className="text-[10px] text-slate-400">Purse Left</div>
                  <div className="font-mono font-black text-amber-400">{fmtLakhs(activeTeam.purseLakhs, league)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Squad / OS</div>
                  <div className="font-black text-white">
                    {roster.length}/{rules.maxSquad} · {osCount}/{rules.maxOverseas} OS
                  </div>
                </div>
              </div>
            </div>

            {roster.length === 0 ? (
              <div className="text-center text-xs text-slate-500 py-8">No players signed yet.</div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {roster.map((p) => {
                  const boughtPrice = priceByPlayerId[p.id];
                  return (
                    <div key={p.id} className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-white truncate">{p.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {p.role} · {p.country} ({p.isOverseas ? 'Overseas' : rules.localLabel})
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-black shrink-0 ${
                          boughtPrice ? 'bg-emerald-500/15 text-emerald-300' : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {boughtPrice ? fmtLakhs(boughtPrice, league) : 'Retained'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
});

const InviteModal = React.memo(function InviteModal({
  open,
  onClose,
  roomCode,
  league,
  mode,
  customShareUrl,
  setCustomShareUrl,
  latencyMs,
  onToast
}) {
  const [fallbackCopyText, setFallbackCopyText] = useState('');

  if (!open) return null;

  const rawLoc = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '';
  const detectedValidUrl = isSandboxUrl(rawLoc) ? '' : rawLoc;
  const activeBaseUrl = (customShareUrl || '').trim() || detectedValidUrl;
  const isGeminiShareLink = /g\.co\/gemini\/share|gemini\.google\.com\/share/i.test(activeBaseUrl);

  const joinUrl = activeBaseUrl
    ? isGeminiShareLink
      ? activeBaseUrl
      : `${activeBaseUrl}${activeBaseUrl.includes('?') ? '&' : '?'}room=${encodeURIComponent(roomCode)}`
    : '';

  const copyLinkPayload = joinUrl ? (isGeminiShareLink ? `${joinUrl} (Room Code: ${roomCode})` : joinUrl) : '';
  const modeLabel = `${league} ${mode.replace(/_/g, ' ')}`;
  const igMessage = [
    `Join my ${modeLabel} Live Auction!`,
    `Room Code: ${roomCode}`,
    joinUrl ? `Link: ${joinUrl}` : '',
    `Tap the link to join Room ${roomCode}.`
  ]
    .filter(Boolean)
    .join('\n');

  const copyWithFeedback = async (val, msg) => {
    const ok = await safeCopyText(val);
    if (ok) {
      setFallbackCopyText('');
      onToast(msg);
    } else {
      setFallbackCopyText(val);
      onToast('Clipboard blocked — copy from the box below');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-[#0e1525] border border-slate-700 rounded-2xl p-5 space-y-3.5 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-black text-base text-white">Invite Friends</h2>
            <div className="text-[11px] text-slate-400">Instagram DM, WhatsApp, or Direct Link</div>
          </div>
          <button type="button" onClick={onClose} className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-black text-slate-300">
            ✕
          </button>
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-center space-y-2">
          <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Room Code</div>
          <div className="text-3xl font-mono font-black tracking-[0.2em] text-amber-400">{roomCode}</div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => copyWithFeedback(roomCode, 'Room Code Copied!')}
              className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-white"
            >
              Copy Room Code
            </button>
            <span
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black border ${
                fbEnabled ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
              }`}
            >
              {fbEnabled ? `Cloud Live${latencyMs ? ` · ${latencyMs}ms` : ''}` : 'Local Mode'}
            </span>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            {detectedValidUrl ? 'Detected Site URL' : 'Your Hosted / Share URL (Optional)'}
          </label>
          <input
            type="url"
            value={customShareUrl}
            onChange={(e) => setCustomShareUrl(e.target.value)}
            placeholder={detectedValidUrl || 'https://your-auction-site.vercel.app'}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
          />
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              if (!copyLinkPayload) {
                onToast('Paste your site URL above first');
                return;
              }
              copyWithFeedback(copyLinkPayload, 'Direct Link Copied!');
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs sm:text-sm"
          >
            Copy Direct Link
          </button>
          <button
            type="button"
            onClick={() => copyWithFeedback(igMessage, 'Instagram DM Invite Copied!')}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 text-white font-black text-xs sm:text-sm"
          >
            Copy Instagram DM Invite
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                if (typeof navigator !== 'undefined' && navigator.share) {
                  await navigator.share({ title: `${modeLabel} Live Auction`, text: igMessage, ...(joinUrl ? { url: joinUrl } : {}) });
                  return;
                }
              } catch {
                // fallback
              }
              copyWithFeedback(igMessage, 'Invite Copied!');
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs sm:text-sm"
          >
            Share via Phone
          </button>
        </div>

        {fallbackCopyText ? (
          <div className="bg-slate-950 border border-amber-400/50 rounded-lg p-2 space-y-1">
            <div className="text-[10px] font-bold text-amber-300">Tap &amp; Copy Manually:</div>
            <input
              type="text"
              readOnly
              value={fallbackCopyText}
              onFocus={(e) => e.target.select()}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] font-mono text-white"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
});

// ============================================================================
// 11. MAIN STUDIO COMPONENT
// ============================================================================
function CricketAuctionStudio() {
  const [fbUser, setFbUser] = useState(null);
  const [authReady, setAuthReady] = useState(!fbEnabled);
  const [localUid] = useState(() => `local-${Math.random().toString(36).slice(2, 9)}`);
  const [busyAction, setBusyAction] = useState('');
  const [joinError, setJoinError] = useState('');
  const [latencyMs, setLatencyMs] = useState(null);
  const [syncingBid, setSyncingBid] = useState(false);

  const [screen, setScreen] = useState('HOME');
  const [league, setLeague] = useState('IPL');
  const [mode, setMode] = useState('MEGA');
  const [displayName, setDisplayName] = useState('Franchise Director');
  const [roomCode, setRoomCode] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [deepLinkBanner, setDeepLinkBanner] = useState(false);
  const [hostUid, setHostUid] = useState('');
  const [customShareUrl, setCustomShareUrl] = useState(() => safeGetStorage('share_url', ''));

  const [settings, setSettings] = useState({
    bidTimerSec: 10,
    fillAi: true,
    randomizeWithinSets: true,
    includeUncapped: true,
    excludeNeverPlayed: false
  });

  const [teams, setTeams] = useState([]);
  const [myTeamId, setMyTeamId] = useState('');
  const [queueIds, setQueueIds] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [lot, setLot] = useState({
    lotId: '',
    lotVersion: 0,
    playerId: '',
    currentBid: null,
    highestBidderId: null,
    bidCount: 0,
    passedTeamIds: [],
    status: 'WAITING',
    deadlineMs: null
  });
  const [paused, setPaused] = useState(false);
  const [soldLog, setSoldLog] = useState([]);
  const [unsoldIds, setUnsoldIds] = useState([]);
  const [messages, setMessages] = useState([]);

  const [soundOn, setSoundOn] = useState(true);
  const [chatFilter, setChatFilter] = useState('ALL');
  const [stackedLayout, setStackedLayout] = useState(false);
  const [setsModalOpen, setSetsModalOpen] = useState(false);
  const [squadsModalOpen, setSquadsModalOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [toast, setToast] = useState('');

  const stateRef = useRef({});
  const bcRef = useRef(null);
  const transitionTimerRef = useRef(null);

  const myUid = fbUser?.uid || localUid;
  const isHost = !hostUid || hostUid === myUid;

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2200);
  }, []);

  useEffect(() => {
    safeSetStorage('share_url', customShareUrl || '');
  }, [customShareUrl]);

  // Dynamic --app-h for Instagram WebView + Web Audio unlock on first gesture
  useEffect(() => {
    const updateH = () => {
      try {
        const h = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
        document.documentElement.style.setProperty('--app-h', `${Math.round(h)}px`);
      } catch {
        // ignore
      }
    };
    const unlock = () => sfx.unlock();
    updateH();
    window.addEventListener('resize', updateH);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', updateH);
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('touchstart', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('resize', updateH);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', updateH);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
    };
  }, []);

  // Auto-fill Room Code from ?room= / #room= deep link
  useEffect(() => {
    try {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      let rawRoom = params.get('room');
      if (!rawRoom && window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        rawRoom = hashParams.get('room');
      }
      const code = normalizeRoomCode(rawRoom);
      if (code.length >= 4) {
        setJoinCodeInput(code);
        setDeepLinkBanner(true);
      }
    } catch {
      // ignore
    }
  }, []);

  // Firebase Auth initialization
  useEffect(() => {
    if (!fbEnabled || !fbAuth) {
      setAuthReady(true);
      return undefined;
    }
    let mounted = true;
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(fbAuth, __initial_auth_token);
        } else {
          await signInAnonymously(fbAuth);
        }
      } catch {
        if (mounted) setAuthReady(true);
      }
    };
    initAuth();
    const unsub = onAuthStateChanged(fbAuth, (user) => {
      if (mounted) {
        setFbUser(user || null);
        setAuthReady(true);
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const teamsById = useMemo(() => {
    const map = {};
    teams.forEach((t) => {
      map[t.id] = t;
    });
    return map;
  }, [teams]);

  const myTeam = myTeamId ? teamsById[myTeamId] || null : null;
  const currentPlayer = lot.playerId ? PLAYER_MAP[lot.playerId] || null : null;
  const leadingTeam = lot.highestBidderId ? teamsById[lot.highestBidderId] || null : null;
  const rules = LEAGUE_RULES[league];

  const nextIncLakhs = useMemo(() => {
    if (!currentPlayer || lot.currentBid === null) return 0;
    return getBidIncrementLakhs(lot.currentBid, league);
  }, [currentPlayer, lot.currentBid, league]);

  const nextBidLakhs = useMemo(() => {
    if (!currentPlayer) return 0;
    if (lot.currentBid === null) return currentPlayer.baseLakhs;
    return lot.currentBid + nextIncLakhs;
  }, [currentPlayer, lot.currentBid, nextIncLakhs]);

  const myBidCheck = useMemo(
    () => validateBid(myTeam, currentPlayer, lot, nextBidLakhs, league),
    [myTeam, currentPlayer, lot, nextBidLakhs, league]
  );

  const setProgressText = useMemo(() => {
    if (!currentPlayer) return 'Auction Complete';
    const setIds = queueIds.filter((pid) => PLAYER_MAP[pid]?.setCode === currentPlayer.setCode);
    const pos = setIds.indexOf(currentPlayer.id) + 1;
    return `Set ${currentPlayer.setCode} · Lot ${Math.max(1, pos)}/${setIds.length}`;
  }, [currentPlayer, queueIds]);

  const syncRoomPatch = useCallback(
    (patch) => {
      if (!roomCode) return;
      if (fbEnabled && fbDb && fbUser) {
        const ref = getRoomDocRef(roomCode);
        if (ref) {
          setDoc(ref, sanitizeForFirestore({ ...patch, updatedAt: Date.now() }), { merge: true }).catch(() => {});
        }
        return;
      }
      try {
        const store = JSON.parse(safeGetStorage('rooms', '{}') || '{}');
        const nextRoom = { ...(store[roomCode] || {}), ...patch, updatedAt: Date.now() };
        store[roomCode] = nextRoom;
        safeSetStorage('rooms', JSON.stringify(store));
        if (bcRef.current) bcRef.current.postMessage({ roomCode, data: nextRoom });
      } catch {
        // ignore
      }
    },
    [roomCode, fbUser]
  );

  const applyRemoteRoom = useCallback((d) => {
    if (!d) return;
    if (d.league) setLeague(d.league);
    if (d.mode) setMode(d.mode);
    if (d.hostUid) setHostUid(d.hostUid);
    if (d.settings) setSettings(d.settings);
    if (Array.isArray(d.teams)) setTeams(d.teams);
    if (Array.isArray(d.queueIds)) setQueueIds(d.queueIds);
    if (typeof d.currentIndex === 'number') setCurrentIndex(d.currentIndex);
    if (d.lot) setLot(d.lot);
    if (typeof d.paused === 'boolean') setPaused(d.paused);
    if (Array.isArray(d.soldLog)) setSoldLog(d.soldLog);
    if (Array.isArray(d.unsoldIds)) setUnsoldIds(d.unsoldIds);
    if (Array.isArray(d.chat)) setMessages(d.chat);
    if (d.screen && d.screen !== 'HOME') setScreen(d.screen);
  }, []);

  useEffect(() => {
    if (!roomCode) return undefined;

    if (fbEnabled && fbDb && fbUser) {
      const ref = getRoomDocRef(roomCode);
      if (!ref) return undefined;
      const unsub = onSnapshot(
        ref,
        (snap) => {
          if (snap.exists()) applyRemoteRoom(snap.data());
        },
        () => {}
      );
      return () => unsub();
    }

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(BC_CHANNEL_NAME);
        bcRef.current = bc;
        bc.onmessage = (ev) => {
          if (ev.data && ev.data.roomCode === roomCode && ev.data.data) {
            applyRemoteRoom(ev.data.data);
          }
        };
        return () => {
          bc.close();
          bcRef.current = null;
        };
      }
    } catch {
      // ignore
    }
    return undefined;
  }, [roomCode, fbUser, applyRemoteRoom]);

  const buildRoomSetup = useCallback((lg, md, cfg) => {
    const isMini = md === 'MINI_2027';
    const r = LEAGUE_RULES[lg];
    const templates = getTeamTemplates(lg);
    const nameToId = PLAYER_ID_BY_LEAGUE_NAME[lg] || {};
    const retainedAll = new Set();

    const initialTeams = templates.map((t) => {
      const retainedIds = isMini
        ? (t.retainedNames || []).map((nm) => nameToId[nm]).filter(Boolean)
        : [];
      retainedIds.forEach((pid) => retainedAll.add(pid));
      return {
        id: t.id,
        name: t.name,
        short: t.short,
        color: t.color,
        accent: t.accent,
        purseLakhs: isMini ? t.miniPurse : r.megaPurseLakhs,
        rosterIds: retainedIds,
        ownerUid: null,
        ownerName: null,
        isAi: cfg.fillAi
      };
    });

    const setsMeta = getSetsMeta(lg);
    const pool = ALL_PLAYERS_BY_LEAGUE[lg].filter((p) => {
      if (retainedAll.has(p.id)) return false;
      if (!cfg.includeUncapped && !p.capped) return false;
      if (cfg.excludeNeverPlayed && !p.playedLeague) return false;
      return true;
    });

    const builtQueueIds = [];
    setsMeta.forEach((s) => {
      const inSet = pool.filter((p) => p.setCode === s.code).map((p) => p.id);
      const ordered = cfg.randomizeWithinSets ? fisherYatesShuffle(inSet) : inSet;
      builtQueueIds.push(...ordered);
    });

    return { initialTeams, builtQueueIds };
  }, []);

  const handleCreateRoom = async () => {
    setJoinError('');
    setBusyAction('CREATE');
    const code = generateRoomCode();
    const { initialTeams, builtQueueIds } = buildRoomSetup(league, mode, settings);
    const welcomeMsg = {
      id: `sys-${Date.now()}`,
      type: 'system',
      text: `Room ${code} created (${league} ${mode === 'MINI_2027' ? 'Mini 2027' : 'Mega Auction'}). Pick your franchise and chat below!`,
      ts: Date.now()
    };

    const payload = sanitizeForFirestore({
      roomCode: code,
      league,
      mode,
      hostUid: myUid,
      screen: 'WAITING_ROOM',
      settings,
      teams: initialTeams,
      queueIds: builtQueueIds,
      currentIndex: 0,
      lot: {
        lotId: '',
        lotVersion: 0,
        playerId: '',
        currentBid: null,
        highestBidderId: null,
        bidCount: 0,
        passedTeamIds: [],
        status: 'WAITING',
        deadlineMs: null
      },
      paused: false,
      soldLog: [],
      unsoldIds: [],
      chat: [welcomeMsg],
      updatedAt: Date.now()
    });

    if (fbEnabled && fbDb && fbUser) {
      const t0 = Date.now();
      try {
        await setDoc(getRoomDocRef(code), payload);
        setLatencyMs(Math.max(15, Date.now() - t0));
      } catch (err) {
        setJoinError(err?.message || 'Could not create cloud room.');
        setBusyAction('');
        return;
      }
    } else {
      try {
        const store = JSON.parse(safeGetStorage('rooms', '{}') || '{}');
        store[code] = payload;
        safeSetStorage('rooms', JSON.stringify(store));
      } catch {
        // ignore
      }
    }

    setRoomCode(code);
    setHostUid(myUid);
    setTeams(initialTeams);
    setQueueIds(builtQueueIds);
    setCurrentIndex(0);
    setSoldLog([]);
    setUnsoldIds([]);
    setMessages([welcomeMsg]);
    setMyTeamId('');
    setScreen('WAITING_ROOM');
    setBusyAction('');
  };

  const handleJoinRoom = async () => {
    setJoinError('');
    const code = normalizeRoomCode(joinCodeInput);
    if (code.length < 4) {
      setJoinError('Enter a valid 6-character Room Code.');
      return;
    }
    setBusyAction('JOIN');

    if (fbEnabled && fbDb && fbUser) {
      const t0 = Date.now();
      try {
        const snap = await getDoc(getRoomDocRef(code));
        setLatencyMs(Math.max(15, Date.now() - t0));
        if (!snap.exists()) {
          setJoinError(`Room "${code}" not found.`);
          setBusyAction('');
          return;
        }
        setRoomCode(code);
        applyRemoteRoom(snap.data());
        setBusyAction('');
      } catch (err) {
        setJoinError(err?.message || 'Unable to join room.');
        setBusyAction('');
      }
      return;
    }

    try {
      const store = JSON.parse(safeGetStorage('rooms', '{}') || '{}');
      if (!store[code]) {
        setJoinError(`Room "${code}" not found in Local Mode.`);
        setBusyAction('');
        return;
      }
      setRoomCode(code);
      applyRemoteRoom(store[code]);
      setBusyAction('');
    } catch {
      setJoinError('Unable to read local room.');
      setBusyAction('');
    }
  };

  const handlePickTeam = async (teamId) => {
    const cleanName = displayName.trim() || 'Franchise Director';
    const nextTeams = teams.map((t) => {
      if (teamId && t.id === teamId) {
        return { ...t, ownerUid: myUid, ownerName: cleanName, isAi: false };
      }
      if (t.ownerUid === myUid) {
        return { ...t, ownerUid: null, ownerName: null, isAi: settings.fillAi };
      }
      return t;
    });

    setTeams(nextTeams);
    setMyTeamId(teamId);

    if (fbEnabled && fbDb && fbUser && roomCode) {
      const ref = getRoomDocRef(roomCode);
      try {
        await runTransaction(fbDb, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const d = snap.data();
          const current = Array.isArray(d.teams) ? d.teams : [];
          if (teamId) {
            const target = current.find((x) => x.id === teamId);
            if (target && target.ownerUid && target.ownerUid !== myUid) {
              throw new Error('Franchise already claimed.');
            }
          }
          const updated = current.map((t) => {
            if (teamId && t.id === teamId) return { ...t, ownerUid: myUid, ownerName: cleanName, isAi: false };
            if (t.ownerUid === myUid) return { ...t, ownerUid: null, ownerName: null, isAi: Boolean(d.settings?.fillAi) };
            return t;
          });
          tx.update(ref, sanitizeForFirestore({ teams: updated, updatedAt: Date.now() }));
        });
      } catch (err) {
        showToast(err?.message || 'Franchise already taken.');
      }
    } else {
      syncRoomPatch({ teams: nextTeams });
    }
  };

  const createLotForIndex = useCallback((idx, qIds, timerSec) => {
    const pid = qIds[idx];
    if (!pid || !PLAYER_MAP[pid]) {
      return {
        lotId: `done-${Date.now()}`,
        lotVersion: idx,
        playerId: '',
        currentBid: null,
        highestBidderId: null,
        bidCount: 0,
        passedTeamIds: [],
        status: 'COMPLETED',
        deadlineMs: null
      };
    }
    return {
      lotId: `lot-${idx}-${pid}-${Date.now()}`,
      lotVersion: idx + 1,
      playerId: pid,
      currentBid: null,
      highestBidderId: null,
      bidCount: 0,
      passedTeamIds: [],
      status: 'LIVE',
      deadlineMs: Date.now() + timerSec * 1000
    };
  }, []);

  const handleStartAuction = () => {
    if (!isHost) return;
    const { initialTeams, builtQueueIds } = buildRoomSetup(league, mode, settings);
    const mergedTeams = initialTeams.map((t) => {
      const existing = teams.find((x) => x.id === t.id);
      if (existing && existing.ownerUid) {
        return { ...t, ownerUid: existing.ownerUid, ownerName: existing.ownerName, isAi: false };
      }
      return { ...t, isAi: settings.fillAi };
    });

    const firstLot = createLotForIndex(0, builtQueueIds, settings.bidTimerSec);
    const firstPlayer = PLAYER_MAP[firstLot.playerId];
    const startMsg = {
      id: `sys-start-${Date.now()}`,
      type: 'system',
      text: `Auction Live! Opening Set ${firstPlayer?.setCode || 'M1'} — ${builtQueueIds.length} players in pool.`,
      ts: Date.now()
    };
    const nextChat = [...messages, startMsg];

    setTeams(mergedTeams);
    setQueueIds(builtQueueIds);
    setCurrentIndex(0);
    setLot(firstLot);
    setPaused(false);
    setMessages(nextChat);
    setScreen('AUCTION');
    syncRoomPatch({
      screen: 'AUCTION',
      teams: mergedTeams,
      queueIds: builtQueueIds,
      currentIndex: 0,
      lot: firstLot,
      paused: false,
      chat: nextChat
    });
  };

  const handleSendChat = useCallback(
    (text) => {
      const msg = {
        id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'chat',
        sender: displayName.trim() || 'Franchise Director',
        teamId: myTeamId || null,
        text,
        ts: Date.now()
      };
      setMessages((prev) => {
        const next = [...prev, msg].slice(-180);
        syncRoomPatch({ chat: next });
        return next;
      });
    },
    [displayName, myTeamId, syncRoomPatch]
  );

  const submitBid = useCallback(
    ({ expectedLotId, expectedLotVersion, teamId, amountLakhs, isAi = false }) => {
      if (!lot || lot.status !== 'LIVE') return false;
      if (lot.lotId !== expectedLotId || lot.lotVersion !== expectedLotVersion) return false;

      const now = Date.now();
      if (lot.deadlineMs && now > lot.deadlineMs + 600) return false;

      const team = teams.find((t) => t.id === teamId) || null;
      const check = validateBid(team, currentPlayer, lot, amountLakhs, league);
      if (!check.ok) {
        if (!isAi) showToast(check.reason);
        return false;
      }

      if (soundOn) sfx.bid();
      const nextLot = {
        ...lot,
        currentBid: amountLakhs,
        highestBidderId: teamId,
        bidCount: lot.bidCount + 1,
        deadlineMs: now + settings.bidTimerSec * 1000
      };
      const bidMsg = {
        id: `bid-${now}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'bid',
        lotId: lot.lotId,
        teamId: team.id,
        teamShort: team.short,
        amountLakhs,
        ts: now
      };

      setLot(nextLot);
      setMessages((prev) => appendBidWithWindow(prev, bidMsg));

      if (fbEnabled && fbDb && fbUser && roomCode) {
        const ref = getRoomDocRef(roomCode);
        if (ref) {
          const t0 = Date.now();
          let slowTimer = null;
          if (!isAi) slowTimer = setTimeout(() => setSyncingBid(true), 400);
          runTransaction(fbDb, async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists()) return;
            const d = snap.data();
            if (!d.lot || d.lot.lotId !== expectedLotId || d.lot.lotVersion !== expectedLotVersion || d.lot.status !== 'LIVE') {
              return;
            }
            if (d.lot.currentBid !== null && amountLakhs <= d.lot.currentBid) return;
            const updatedChat = appendBidWithWindow(d.chat || [], bidMsg);
            tx.update(ref, sanitizeForFirestore({ lot: nextLot, chat: updatedChat, updatedAt: Date.now() }));
          })
            .then(() => setLatencyMs(Math.max(15, Date.now() - t0)))
            .catch(() => {})
            .finally(() => {
              if (slowTimer) clearTimeout(slowTimer);
              if (!isAi) setSyncingBid(false);
            });
        }
      } else {
        setMessages((prev) => {
          syncRoomPatch({ lot: nextLot, chat: prev });
          return prev;
        });
      }
      return true;
    },
    [lot, teams, currentPlayer, league, soundOn, settings.bidTimerSec, fbUser, roomCode, syncRoomPatch, showToast]
  );

  // Settle Lot -> Permanent SOLD card in Feed -> Clear 11px bids -> Exact 1000ms gap
  const settleLot = useCallback(() => {
    if (!lot || lot.status !== 'LIVE' || !currentPlayer) return;
    const now = Date.now();
    let nextTeams = teams;
    let nextSoldLog = soldLog;
    let nextUnsoldIds = unsoldIds;
    let soldFeedMsg = null;

    if (lot.highestBidderId && lot.currentBid !== null) {
      if (soundOn) sfx.sold();
      const winningTeam = teams.find((t) => t.id === lot.highestBidderId);
      nextTeams = teams.map((t) =>
        t.id === lot.highestBidderId
          ? {
              ...t,
              purseLakhs: Math.max(0, t.purseLakhs - lot.currentBid),
              rosterIds: [...(t.rosterIds || []), currentPlayer.id]
            }
          : t
      );
      nextSoldLog = [
        ...soldLog,
        { playerId: currentPlayer.id, teamId: lot.highestBidderId, priceLakhs: lot.currentBid, ts: now }
      ];
      soldFeedMsg = {
        id: `sold-${now}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'sold',
        playerId: currentPlayer.id,
        playerName: currentPlayer.name,
        teamId: lot.highestBidderId,
        teamShort: winningTeam?.short || lot.highestBidderId,
        teamName: winningTeam?.name || winningTeam?.short || lot.highestBidderId,
        priceLakhs: lot.currentBid,
        ts: now
      };
    } else {
      if (soundOn) sfx.unsold();
      nextUnsoldIds = [...unsoldIds, currentPlayer.id];
    }

    const cleanedChat = messages.filter((m) => m.type !== 'bid');
    if (soldFeedMsg) cleanedChat.push(soldFeedMsg);
    const nextChat = cleanedChat.slice(-180);

    const transitionLot = {
      lotId: `gap-${now}`,
      lotVersion: lot.lotVersion + 1,
      playerId: '',
      currentBid: null,
      highestBidderId: null,
      bidCount: 0,
      passedTeamIds: [],
      status: 'TRANSITION',
      deadlineMs: null
    };

    setTeams(nextTeams);
    setSoldLog(nextSoldLog);
    setUnsoldIds(nextUnsoldIds);
    setLot(transitionLot);
    setMessages(nextChat);

    syncRoomPatch({
      teams: nextTeams,
      soldLog: nextSoldLog,
      unsoldIds: nextUnsoldIds,
      lot: transitionLot,
      chat: nextChat
    });

    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    const nextIdx = currentIndex + 1;
    transitionTimerRef.current = setTimeout(() => {
      const nextLot = createLotForIndex(nextIdx, queueIds, settings.bidTimerSec);
      setCurrentIndex(nextIdx);
      setLot(nextLot);
      syncRoomPatch({
        currentIndex: nextIdx,
        lot: nextLot
      });
    }, 1000);
  }, [
    lot,
    currentPlayer,
    teams,
    soldLog,
    unsoldIds,
    soundOn,
    currentIndex,
    queueIds,
    settings.bidTimerSec,
    messages,
    createLotForIndex,
    syncRoomPatch
  ]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    };
  }, []);

  const handlePass = useCallback(() => {
    if (!myTeamId || !lot || lot.status !== 'LIVE') return;
    if (lot.highestBidderId === myTeamId) return;
    if ((lot.passedTeamIds || []).includes(myTeamId)) return;

    const nextLot = { ...lot, passedTeamIds: [...(lot.passedTeamIds || []), myTeamId] };
    setLot(nextLot);
    syncRoomPatch({ lot: nextLot });
    showToast('Passed on this player');
  }, [myTeamId, lot, syncRoomPatch, showToast]);

  useEffect(() => {
    stateRef.current = {
      screen,
      isHost,
      paused,
      lot,
      currentPlayer,
      teams,
      league,
      settings,
      nextBidLakhs,
      submitBid,
      settleLot
    };
  }, [screen, isHost, paused, lot, currentPlayer, teams, league, settings, nextBidLakhs, submitBid, settleLot]);

  useEffect(() => {
    const cadence = settings.bidTimerSec <= 6 ? 380 : 680;
    const id = setInterval(() => {
      const s = stateRef.current;
      if (s.screen !== 'AUCTION' || !s.isHost || s.paused) return;
      if (!s.lot || s.lot.status !== 'LIVE' || !s.currentPlayer) return;

      const now = Date.now();
      if (s.lot.deadlineMs && now > s.lot.deadlineMs + 600) {
        s.settleLot();
        return;
      }

      if (!s.settings.fillAi) return;
      const aiTeams = s.teams.filter((t) => t.isAi && !t.ownerUid && t.id !== s.lot.highestBidderId);
      if (aiTeams.length === 0) return;

      const candidates = aiTeams.filter((t) => {
        const check = validateBid(t, s.currentPlayer, s.lot, s.nextBidLakhs, s.league);
        if (!check.ok) return false;
        const hash = (t.id.charCodeAt(0) + s.currentPlayer.id.charCodeAt(s.currentPlayer.id.length - 1)) % 26;
        const cap = Math.round((s.currentPlayer._aiCap || s.currentPlayer.baseLakhs) * (0.88 + hash / 100));
        return s.nextBidLakhs <= cap;
      });

      if (candidates.length > 0 && Math.random() < (s.lot.currentBid === null ? 0.78 : 0.62)) {
        const picker = candidates[Math.floor(Math.random() * candidates.length)];
        s.submitBid({
          expectedLotId: s.lot.lotId,
          expectedLotVersion: s.lot.lotVersion,
          teamId: picker.id,
          amountLakhs: s.nextBidLakhs,
          isAi: true
        });
      }
    }, cadence);
    return () => clearInterval(id);
  }, [settings.bidTimerSec]);

  // ============================================================================
  // RENDER: 1. HOME SCREEN
  // ============================================================================
  if (screen === 'HOME') {
    return (
      <div className="min-h-screen bg-[#070b14] text-slate-100 flex items-center justify-center p-4 font-sans">
        <div className="max-w-lg w-full bg-[#0e1525] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">IPL &amp; PSL Live Auction</h1>
              <p className="text-xs text-slate-400">Official Broadcast Studio · Real-Time Multiplayer</p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg border text-[10px] font-black shrink-0 ${
                !authReady
                  ? 'bg-amber-400/10 border-amber-400/40 text-amber-300'
                  : fbEnabled && fbUser
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
              }`}
            >
              {!authReady ? 'Connecting...' : fbEnabled && fbUser ? `Cloud Live${latencyMs ? ` · ${latencyMs}ms` : ''}` : 'Local Mode'}
            </span>
          </div>

          {deepLinkBanner ? (
            <div className="bg-emerald-500/10 border border-emerald-400/40 rounded-xl px-3 py-2 text-xs text-emerald-300 font-semibold">
              Room code auto-filled from invite link. Enter your name and tap Join!
            </div>
          ) : null}

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Manager Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={24}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {['IPL', 'PSL'].map((lg) => (
              <button
                key={lg}
                type="button"
                onClick={() => setLeague(lg)}
                className={`py-2.5 rounded-xl font-black text-sm border transition ${
                  league === lg
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                {lg} ({lg === 'IPL' ? '10 Teams' : '8 Teams'})
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'MEGA', label: 'Mega Auction', sub: league === 'IPL' ? '₹130 Cr · All 10 Teams' : 'PKR 50 Cr · All 8 Teams' },
              { id: 'MINI_2027', label: 'Mini 2027', sub: league === 'IPL' ? '2027 Retained Squads' : 'PSL 2027 Retentions' }
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`p-2.5 rounded-xl border text-left transition ${
                  mode === m.id ? 'bg-slate-800 border-amber-400 text-white' : 'bg-slate-950 border-slate-800 text-slate-300'
                }`}
              >
                <div className="font-black text-xs">{m.label}</div>
                <div className="text-[10px] text-slate-400">{m.sub}</div>
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!authReady || busyAction === 'CREATE'}
            onClick={handleCreateRoom}
            className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-sm"
          >
            {busyAction === 'CREATE' ? 'Creating Room...' : 'Create Room'}
          </button>

          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Or Join Room</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(normalizeRoomCode(e.target.value))}
                placeholder="6-CHAR CODE"
                maxLength={8}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm font-mono font-black tracking-widest text-white uppercase focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={!authReady || busyAction === 'JOIN'}
                onClick={handleJoinRoom}
                className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-black text-sm shrink-0"
              >
                {busyAction === 'JOIN' ? 'Joining...' : 'Join'}
              </button>
            </div>
            {joinError ? <div className="text-xs text-rose-400 font-semibold">{joinError}</div> : null}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // RENDER: 2. WAITING ROOM
  // ============================================================================
  if (screen === 'WAITING_ROOM') {
    const humanCount = teams.filter((t) => Boolean(t.ownerUid)).length;
    return (
      <div className="bg-[#070b14] text-slate-100 flex flex-col overflow-hidden font-sans" style={{ height: 'var(--app-h, 100dvh)' }}>
        <header className="px-3 sm:px-5 py-2.5 bg-[#0b111e] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="font-black text-sm sm:text-base text-white">{league} Waiting Room</span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-amber-400/40 font-mono text-xs font-black text-amber-400">
              {roomCode}
            </span>
            <span className="text-[11px] text-slate-400">
              {humanCount}/{teams.length} Human
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setInviteModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-amber-500 text-white text-xs font-black"
            >
              Invite Friends
            </button>
            {isHost ? (
              <button
                type="button"
                onClick={handleStartAuction}
                className="px-4 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-black"
              >
                Start Auction
              </button>
            ) : (
              <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300">
                Waiting for Host...
              </span>
            )}
          </div>
        </header>

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 overflow-hidden">
          <div className="lg:col-span-7 flex flex-col min-h-0 overflow-y-auto space-y-3 pr-0.5">
            <div className="bg-[#0e1525] border border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-black uppercase tracking-wider text-slate-300">
                  Select Franchise ({teams.length} Teams)
                </h2>
                <button
                  type="button"
                  onClick={() => handlePickTeam('')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black border ${
                    !myTeamId ? 'bg-sky-500/20 border-sky-400 text-sky-300' : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  Spectate
                </button>
              </div>
              <div className={`grid gap-2 ${league === 'PSL' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-5'}`}>
                {teams.map((t) => {
                  const takenByOther = t.ownerUid && t.ownerUid !== myUid;
                  const mine = t.ownerUid === myUid;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={Boolean(takenByOther)}
                      onClick={() => handlePickTeam(t.id)}
                      className={`p-2 rounded-xl border text-left transition ${
                        mine
                          ? 'bg-amber-400/15 border-amber-400'
                          : takenByOther
                          ? 'bg-slate-950/60 border-slate-800 opacity-60 cursor-not-allowed'
                          : 'bg-slate-950 border-slate-800 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <TeamCrest team={t} size={26} />
                        <div className="min-w-0">
                          <div className="font-black text-xs text-white truncate">{t.short}</div>
                          <div className="text-[10px] font-mono text-amber-300">{fmtLakhs(t.purseLakhs, league)}</div>
                        </div>
                      </div>
                      <div className="mt-1 text-[10px] truncate text-slate-400">
                        {mine ? 'You' : takenByOther ? t.ownerName : settings.fillAi ? 'AI Fill' : 'Open'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {isHost ? (
              <div className="bg-[#0e1525] border border-slate-800 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-black uppercase tracking-wider text-slate-300">Host Settings</h2>
                  <button type="button" onClick={() => setSetsModalOpen(true)} className="text-[11px] font-bold text-sky-400 hover:underline">
                    Sets &amp; Pool ({queueIds.length})
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1">Timer:</span>
                  {[5, 8, 10, 15, 20, 30].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        const next = { ...settings, bidTimerSec: sec };
                        setSettings(next);
                        syncRoomPatch({ settings: next });
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black border ${
                        settings.bidTimerSec === sec
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-slate-950 text-slate-300 border-slate-700'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                  {[
                    { key: 'fillAi', label: 'Fill Empty Teams with AI' },
                    { key: 'randomizeWithinSets', label: 'Randomize Within Sets' },
                    { key: 'includeUncapped', label: 'Include Uncapped' },
                    { key: 'excludeNeverPlayed', label: `Exclude Never Played ${league}` }
                  ].map((opt) => (
                    <label key={opt.key} className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings[opt.key])}
                        onChange={(e) => {
                          const next = { ...settings, [opt.key]: e.target.checked };
                          setSettings(next);
                          syncRoomPatch({ settings: next });
                        }}
                        className="accent-amber-400"
                      />
                      <span className="text-slate-200 font-semibold">{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          <div className="lg:col-span-5 min-h-[220px] flex flex-col">
            <LiveFeedChat
              messages={messages}
              teamsById={teamsById}
              league={league}
              onSendChat={handleSendChat}
              chatFilter={chatFilter}
              setChatFilter={setChatFilter}
              title="Waiting Room Live Chat"
            />
          </div>
        </div>

        <SetsModal
          open={setsModalOpen}
          onClose={() => setSetsModalOpen(false)}
          league={league}
          queueIds={queueIds}
          currentIndex={0}
          soldLog={soldLog}
          unsoldIds={unsoldIds}
        />
        <InviteModal
          open={inviteModalOpen}
          onClose={() => setInviteModalOpen(false)}
          roomCode={roomCode}
          league={league}
          mode={mode}
          customShareUrl={customShareUrl}
          setCustomShareUrl={setCustomShareUrl}
          latencyMs={latencyMs}
          onToast={showToast}
        />
        {toast ? (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-black text-xs shadow-xl">
            {toast}
          </div>
        ) : null}
      </div>
    );
  }

  // ============================================================================
  // RENDER: 3. LIVE AUCTION STUDIO (OFFICIAL-ONLY PROGRESSION)
  // ============================================================================
  const mySquadCount = myTeam ? (myTeam.rosterIds || []).length : 0;
  const myOsCount = myTeam ? (myTeam.rosterIds || []).reduce((acc, pid) => acc + (PLAYER_MAP[pid]?.isOverseas ? 1 : 0), 0) : 0;

  return (
    <div className="bg-[#070b14] text-slate-100 flex flex-col overflow-hidden font-sans" style={{ height: 'var(--app-h, 100dvh)' }}>
      <header className="px-2.5 sm:px-4 py-2 bg-[#0b111e] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="px-2 py-1 rounded-lg bg-amber-400 text-slate-950 font-black text-[11px] shrink-0">
            {league} {mode === 'MINI_2027' ? '2027' : 'MEGA'}
          </span>
          <span className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] font-black text-amber-300 shrink-0">
            {roomCode}
          </span>
          <span
            className={`hidden sm:inline-block px-2 py-1 rounded-lg border text-[10px] font-black shrink-0 ${
              fbEnabled && fbUser ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
            }`}
          >
            {fbEnabled && fbUser ? `Live${latencyMs ? ` · ${latencyMs}ms` : ''}` : 'Local'}
          </span>
          <span className="text-[11px] font-bold text-slate-300 truncate hidden md:inline">{setProgressText}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSetsModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-sky-300"
          >
            Sets &amp; Pool
          </button>
          <button
            type="button"
            onClick={() => setSquadsModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-white"
          >
            Squads
          </button>
          <button
            type="button"
            onClick={() => setInviteModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-amber-500 text-white text-[11px] font-black"
          >
            Invite
          </button>
          <button
            type="button"
            onClick={() => setStackedLayout((v) => !v)}
            className="hidden lg:inline-flex px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-bold text-slate-300"
          >
            {stackedLayout ? 'Side-by-Side' : 'Stacked'}
          </button>
          <button
            type="button"
            onClick={() => setSoundOn((v) => !v)}
            className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-bold text-slate-300"
          >
            {soundOn ? 'SFX On' : 'Muted'}
          </button>
          {isHost ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const next = !paused;
                  setPaused(next);
                  syncRoomPatch({ paused: next });
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-bold text-amber-300"
              >
                {paused ? 'Resume' : 'Pause'}
              </button>
              <select
                value={settings.bidTimerSec}
                onChange={(e) => {
                  const next = { ...settings, bidTimerSec: Number(e.target.value) };
                  setSettings(next);
                  syncRoomPatch({ settings: next });
                }}
                className="bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1.5 text-[11px] font-bold text-white"
              >
                {[5, 8, 10, 15, 20, 30].map((s) => (
                  <option key={s} value={s}>
                    {s}s
                  </option>
                ))}
              </select>
            </>
          ) : null}
        </div>
      </header>

      <div
        className={`flex-1 min-h-0 p-2 sm:p-3 gap-2.5 overflow-hidden ${
          stackedLayout ? 'flex flex-col' : 'flex flex-col lg:grid lg:grid-cols-12'
        }`}
      >
        <div className={`${stackedLayout ? 'shrink-0' : 'lg:col-span-7 flex flex-col'} space-y-2 shrink-0`}>
          {/* 1. COMPACT PLAYER CARD */}
          <div className="bg-[#0e1525] border border-slate-700/80 rounded-xl p-3 sm:p-3.5 flex items-center justify-between gap-3 min-h-[76px]">
            {lot.status === 'TRANSITION' ? (
              <div className="w-full flex items-center justify-center py-2">
                <span className="text-sm font-bold tracking-wide text-slate-400 animate-pulse">Next player...</span>
              </div>
            ) : (
              <>
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-2xl font-black text-white leading-tight truncate">
                    {currentPlayer ? currentPlayer.name : 'Auction Complete'}
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className="text-xs sm:text-sm font-bold text-amber-300">{currentPlayer ? currentPlayer.role : '—'}</span>
                    {currentPlayer ? (
                      <>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono font-black text-sky-300">
                          {currentPlayer.setCode}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-mono font-bold text-emerald-300">
                          Base {fmtLakhs(currentPlayer.baseLakhs, league)}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>
                {currentPlayer ? (
                  <div className="text-right shrink-0">
                    <div className="text-xs sm:text-sm font-black text-white">{currentPlayer.country}</div>
                    <span
                      className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-black ${
                        currentPlayer.isOverseas
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      }`}
                    >
                      {currentPlayer.isOverseas ? 'Overseas' : rules.localLabel}
                    </span>
                  </div>
                ) : null}
              </>
            )}
          </div>

          {/* 2. YOUR PURSE LEFT (DIRECTLY BELOW PLAYER CARD) */}
          <div className="bg-[#0b1322] border border-slate-800 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <TeamCrest team={myTeam} size={30} />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Your Purse Left</div>
                <div className="text-sm sm:text-base font-mono font-black text-amber-400">
                  {myTeam ? fmtLakhs(myTeam.purseLakhs, league) : 'Spectating'}
                </div>
              </div>
            </div>
            {myTeam ? (
              <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-300">
                <span>
                  Squad <strong className="text-white">{mySquadCount}/{rules.maxSquad}</strong>
                </span>
                <span>
                  OS <strong className="text-white">{myOsCount}/{rules.maxOverseas}</strong>
                </span>
              </div>
            ) : null}
          </div>

          {/* 3. LIVE BID & ACTION BOX (NO HAMMER NOW, NO NEXT SET) */}
          <div className="bg-[#0e1525] border border-slate-800 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <TeamCrest team={leadingTeam} size={36} />
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    {lot.currentBid !== null ? `Leading: ${leadingTeam?.name || lot.highestBidderId}` : 'Opening Bid'}
                  </div>
                  <div className="text-xl sm:text-2xl font-mono font-black text-white leading-tight">
                    {lot.currentBid !== null
                      ? fmtLakhs(lot.currentBid, league)
                      : currentPlayer
                      ? fmtLakhs(currentPlayer.baseLakhs, league)
                      : '—'}
                  </div>
                </div>
              </div>
              <AuctionTimer
                deadlineMs={lot.deadlineMs}
                paused={paused}
                status={lot.status}
                totalSec={settings.bidTimerSec}
                soundOn={soundOn}
              />
            </div>

            <div className="grid grid-cols-12 gap-2">
              <button
                type="button"
                disabled={!myBidCheck.ok}
                onClick={() =>
                  myTeamId &&
                  submitBid({
                    expectedLotId: lot.lotId,
                    expectedLotVersion: lot.lotVersion,
                    teamId: myTeamId,
                    amountLakhs: nextBidLakhs,
                    isAi: false
                  })
                }
                style={{ WebkitTapHighlightColor: 'transparent' }}
                className={`col-span-9 py-2.5 sm:py-3 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 transition touch-manipulation select-none active:scale-[0.99] ${
                  myBidCheck.ok ? 'bg-amber-400 hover:bg-amber-300 text-slate-950' : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <span className="truncate">
                  {syncingBid
                    ? 'Syncing...'
                    : lot.highestBidderId === myTeamId
                    ? 'Highest Bidder'
                    : `BID ${fmtLakhs(nextBidLakhs, league)}`}
                </span>
                {lot.currentBid !== null && myBidCheck.ok && !syncingBid ? (
                  <span className="px-1.5 py-0.5 rounded bg-slate-950/20 text-[10px] sm:text-xs font-mono shrink-0">
                    ({fmtIncLakhs(nextIncLakhs, league)})
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                onClick={handlePass}
                disabled={
                  !myTeamId ||
                  lot.status !== 'LIVE' ||
                  lot.highestBidderId === myTeamId ||
                  (lot.passedTeamIds || []).includes(myTeamId)
                }
                style={{ WebkitTapHighlightColor: 'transparent' }}
                className="col-span-3 py-2.5 sm:py-3 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 disabled:opacity-45 text-slate-200 font-black text-xs uppercase touch-manipulation select-none"
              >
                Pass
              </button>
            </div>
          </div>

          {/* 4. HORIZONTALLY SCROLLABLE ALL-TEAMS PURSE STRIP (10 IPL INCL. GT & LSG / 8 PSL) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {teams.map((t) => {
              const isLead = lot.highestBidderId === t.id;
              const isMe = t.id === myTeamId;
              return (
                <div
                  key={t.id}
                  className={`shrink-0 px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 text-[11px] ${
                    isLead
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : isMe
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                      : 'bg-[#0b111e] border-slate-800 text-slate-300'
                  }`}
                >
                  <TeamCrest team={t} size={18} />
                  <span className="font-black text-white">{t.short}</span>
                  <span className="font-mono text-[10px] text-amber-300">{fmtLakhs(t.purseLakhs, league)}</span>
                  <span className="text-[10px] text-slate-400">({(t.rosterIds || []).length})</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 5. LIVE FEED & CHAT */}
        <div className={`${stackedLayout ? 'flex-1 min-h-0' : 'flex-1 min-h-0 lg:col-span-5'}`}>
          <LiveFeedChat
            messages={messages}
            teamsById={teamsById}
            league={league}
            onSendChat={handleSendChat}
            chatFilter={chatFilter}
            setChatFilter={setChatFilter}
          />
        </div>
      </div>

      <SetsModal
        open={setsModalOpen}
        onClose={() => setSetsModalOpen(false)}
        league={league}
        queueIds={queueIds}
        currentIndex={currentIndex}
        soldLog={soldLog}
        unsoldIds={unsoldIds}
      />
      <SquadsModal
        open={squadsModalOpen}
        onClose={() => setSquadsModalOpen(false)}
        teams={teams}
        league={league}
        soldLog={soldLog}
      />
      <InviteModal
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        roomCode={roomCode}
        league={league}
        mode={mode}
        customShareUrl={customShareUrl}
        setCustomShareUrl={setCustomShareUrl}
        latencyMs={latencyMs}
        onToast={showToast}
      />
      {toast ? (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-black text-xs shadow-xl">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CricketAuctionStudio />
    </ErrorBoundary>
  );
}
```
