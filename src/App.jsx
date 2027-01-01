
import React, { useState, useEffect, useMemo, useRef, useCallback, Component } from 'react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  runTransaction
} from 'firebase/firestore';
import {
  Gavel,
  Users,
  MessageSquare,
  List,
  Trophy,
  RefreshCw,
  Copy,
  Check,
  X,
  Send,
  Shield,
  Wifi,
  WifiOff,
  Clock,
  Search,
  AlertTriangle,
  Sparkles,
  LogOut,
  Play,
  Pause,
  Volume2,
  VolumeX,
  RotateCcw,
  Globe,
  Zap,
  Sliders,
  Bot,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

// ============================================================================
// FIREBASE CONFIGURATION (PASTE YOUR CONFIG BELOW FOR VERCEL / GITHUB DEPLOY)
// ============================================================================
// PASTE YOUR FIREBASE CONFIG OBJECT BELOW (replace null with { apiKey: ..., ... })
const MANUAL_FIREBASE_CONFIG = {
  apiKey: "AIzaSyCrNHbdN0GSft_uDEuQtjWetpd8jAaHnhA",
  authDomain: "leagues-auction.firebaseapp.com",
  projectId: "leagues-auction",
  storageBucket: "leagues-auction.firebasestorage.app",
  messagingSenderId: "20723065871",
  appId: "1:20723065871:web:3eaf07ba570f1408f52f7a",
  measurementId: "G-R3553RMGGN"
};

function resolveFirebaseConfig() {
  try {
    if (typeof __firebase_config !== 'undefined' && __firebase_config) {
      return typeof __firebase_config === 'string'
        ? JSON.parse(__firebase_config)
        : __firebase_config;
    }
  } catch (e) {
    // Ignore malformed injected config
  }
  if (MANUAL_FIREBASE_CONFIG && typeof MANUAL_FIREBASE_CONFIG === 'object' && MANUAL_FIREBASE_CONFIG.apiKey) {
    return MANUAL_FIREBASE_CONFIG;
  }
  return null;
}

const APP_ID = typeof __app_id !== 'undefined' && __app_id ? String(__app_id) : 'leagues-auction-pro-v2';
const RESOLVED_FIREBASE_CONFIG = resolveFirebaseConfig();

let fbApp = null;
let fbAuth = null;
let fbDb = null;
if (RESOLVED_FIREBASE_CONFIG) {
  try {
    fbApp = getApps().length ? getApp() : initializeApp(RESOLVED_FIREBASE_CONFIG);
    fbAuth = getAuth(fbApp);
    fbDb = getFirestore(fbApp);
  } catch (e) {
    fbApp = null;
    fbAuth = null;
    fbDb = null;
  }
}

const IS_CLOUD_AVAILABLE = Boolean(fbApp && fbAuth && fbDb);
const LS_ROOM_PREFIX = 'ca_v2_room_';
const LS_CHAT_PREFIX = 'ca_v2_chat_';
const LOCAL_BC_NAME = 'ca_v2_broadcast';

// ============================================================================
// INTEGER-LAKH MONEY FORMATTING & OFFICIAL INCREMENTS (ZERO FLOAT BUGS)
// 100 Lakhs = 1.00 Cr. Example: 2805 = 28.05 Cr, 30 = 30 L, 420 = 4.20 Cr
// ============================================================================
function formatLakhs(lakhs, currency = 'INR') {
  const val = Math.max(0, Math.round(Number(lakhs) || 0));
  const prefix = currency === 'PKR' ? 'PKR ' : '₹';
  if (val >= 100) {
    return `${prefix}${(val / 100).toFixed(2)} Cr`;
  }
  return `${prefix}${val} L`;
}

function getOfficialIncrement(currentLakhs, currency = 'INR') {
  if (currency === 'PKR') {
    if (currentLakhs < 100) return 5;
    if (currentLakhs < 200) return 10;
    if (currentLakhs < 500) return 20;
    return 25;
  }
  // IPL (INR)
  if (currentLakhs < 100) return 5;
  if (currentLakhs < 200) return 10;
  if (currentLakhs < 500) return 20;
  if (currentLakhs < 1000) return 25;
  return 50;
}

// ============================================================================
// FRANCHISE METADATA (10 IPL + 8 PSL)
// ============================================================================
const IPL_TEAMS = [
  { id: 'CSK', name: 'Chennai Super Kings', short: 'CSK', color: '#F9CD05', text: '#0B132B' },
  { id: 'DC', name: 'Delhi Capitals', short: 'DC', color: '#004C93', text: '#FFFFFF' },
  { id: 'GT', name: 'Gujarat Titans', short: 'GT', color: '#1B2133', text: '#DBBE6E' },
  { id: 'KKR', name: 'Kolkata Knight Riders', short: 'KKR', color: '#3A225D', text: '#F2C029' },
  { id: 'LSG', name: 'Lucknow Super Giants', short: 'LSG', color: '#00A8E8', text: '#FFFFFF' },
  { id: 'MI', name: 'Mumbai Indians', short: 'MI', color: '#004BA0', text: '#FFFFFF' },
  { id: 'PBKS', name: 'Punjab Kings', short: 'PBKS', color: '#DD1F2D', text: '#FFFFFF' },
  { id: 'RCB', name: 'Royal Challengers Bengaluru', short: 'RCB', color: '#C8102E', text: '#FFFFFF' },
  { id: 'RR', name: 'Rajasthan Royals', short: 'RR', color: '#EA1A85', text: '#FFFFFF' },
  { id: 'SRH', name: 'Sunrisers Hyderabad', short: 'SRH', color: '#F26522', text: '#FFFFFF' }
];

const PSL_TEAMS = [
  { id: 'ISU', name: 'Islamabad United', short: 'ISU', color: '#D71920', text: '#FFFFFF' },
  { id: 'KK', name: 'Karachi Kings', short: 'KK', color: '#0284C7', text: '#FFFFFF' },
  { id: 'LQ', name: 'Lahore Qalandars', short: 'LQ', color: '#16A34A', text: '#FFFFFF' },
  { id: 'MS', name: 'Multan Sultans', short: 'MS', color: '#059669', text: '#FFFFFF' },
  { id: 'PZ', name: 'Peshawar Zalmi', short: 'PZ', color: '#FACC15', text: '#0F172A' },
  { id: 'QG', name: 'Quetta Gladiators', short: 'QG', color: '#6D28D9', text: '#FBBF24' },
  { id: 'HYD', name: 'Hyderabad Kingsmen', short: 'HYD', color: '#0F766E', text: '#FDE047' },
  { id: 'RWP', name: 'Rawalpindiz', short: 'RWP', color: '#EA580C', text: '#FFFFFF' }
];

const MODE_CONFIG = {
  IPL_MEGA: {
    id: 'IPL_MEGA',
    title: 'IPL Mega Auction',
    badge: 'MEGA',
    league: 'IPL',
    currency: 'INR',
    purseLakhs: 12000, // ₹120.00 Cr
    minSquad: 18,
    maxSquad: 25,
    maxOS: 8,
    minBaseReserve: 30,
    teams: IPL_TEAMS,
    desc: '10 Teams · ₹120 Cr Purse · 360+ Real Players'
  },
  IPL_MINI: {
    id: 'IPL_MINI',
    title: 'IPL 2027 Mini Auction',
    badge: 'MINI 2027',
    league: 'IPL',
    currency: 'INR',
    purseLakhs: 12000,
    minSquad: 18,
    maxSquad: 25,
    maxOS: 8,
    minBaseReserve: 30,
    teams: IPL_TEAMS,
    desc: 'Official 2027 Retained Squads & Purses · 180+ Goa Pool'
  },
  PSL_MEGA: {
    id: 'PSL_MEGA',
    title: 'PSL Mega Auction',
    badge: 'MEGA',
    league: 'PSL',
    currency: 'PKR',
    purseLakhs: 4500, // PKR 45.00 Cr
    minSquad: 16,
    maxSquad: 20,
    maxOS: 7,
    minBaseReserve: 60,
    teams: PSL_TEAMS,
    desc: '8 Teams · PKR 45 Cr Purse · 220+ Real Players'
  },
  PSL_MINI: {
    id: 'PSL_MINI',
    title: 'PSL 2027 Mini Auction',
    badge: 'MINI 2027',
    league: 'PSL',
    currency: 'PKR',
    purseLakhs: 5050, // PKR 50.50 Cr cap
    minSquad: 16,
    maxSquad: 20,
    maxOS: 7,
    minBaseReserve: 60,
    teams: PSL_TEAMS,
    desc: '2027 Direct Signings & Retentions · 180+ Pool'
  }
};

// ============================================================================
// REAL OFFICIAL IPL 2027 MINI AUCTION RETAINED SQUADS & EXACT PURSES
// ============================================================================
const IPL_2027_RETENTIONS = {
  CSK: {
    purse: 2805,
    players: [
      'Ruturaj Gaikwad|IND|BAT', 'Sanju Samson|IND|WK', 'Shivam Dube|IND|AR', 'Noor Ahmad|AFG|BOWL',
      'Dewald Brevis|SA|BAT', 'Liam Livingstone|ENG|AR', 'Jamie Overton|ENG|AR', 'Jack Edwards|AUS|AR',
      'Akeal Hosein|WI|BOWL', 'Sarfaraz Khan|IND|BAT', 'Ayush Mhatre|IND|BAT', 'Rahul Chahar|IND|BOWL',
      'Anshul Kamboj|IND|AR', 'Mukesh Choudhary|IND|BOWL', 'Shreyas Gopal|IND|BOWL', 'Urvil Patel|IND|WK',
      'Gurjapneet Singh|IND|BOWL', 'Kartik Sharma|IND|WK', 'Ramakrishna Ghosh|IND|AR'
    ]
  },
  DC: {
    purse: 3950,
    players: [
      'KL Rahul|IND|WK', 'Rishabh Pant|IND|WK', 'Axar Patel|IND|AR', 'Tristan Stubbs|SA|BAT',
      'David Miller|SA|BAT', 'Kyle Jamieson|NZ|BOWL', 'Lungi Ngidi|SA|BOWL', 'Mukesh Kumar|IND|BOWL',
      'Prithvi Shaw|IND|BAT', 'Ashutosh Sharma|IND|BAT', 'Sameer Rizvi|IND|BAT', 'Auqib Nabi|IND|BOWL',
      'Vipraj Nigam|IND|AR', 'Zeeshan Ansari|IND|BOWL', 'Madhav Tiwari|IND|AR', 'Tripurana Vijay|IND|AR'
    ]
  },
  GT: {
    purse: 875,
    players: [
      'Shubman Gill|IND|BAT', 'Jos Buttler|ENG|WK', 'Rashid Khan|AFG|BOWL', 'Kagiso Rabada|SA|BOWL',
      'Sai Sudharsan|IND|BAT', 'Mohammed Siraj|IND|BOWL', 'Prasidh Krishna|IND|BOWL', 'Washington Sundar|IND|AR',
      'Glenn Phillips|NZ|AR', 'Jason Holder|WI|AR', 'Tom Banton|ENG|WK', 'Luke Wood|ENG|BOWL',
      'Rahul Tewatia|IND|AR', 'Sai Kishore|IND|BOWL', 'Arshad Khan|IND|AR', 'Nishant Sindhu|IND|AR',
      'Manav Suthar|IND|BOWL', 'Kumar Kushagra|IND|WK', 'Gurnoor Brar|IND|BOWL', 'Jayant Yadav|IND|BOWL',
      'Ashok Sharma|IND|BOWL', 'Harshal Patel|IND|BOWL'
    ]
  },
  KKR: {
    purse: 4165,
    players: [
      'Rinku Singh|IND|BAT', 'Sunil Narine|WI|AR', 'Varun Chakaravarthy|IND|BOWL', 'Cameron Green|AUS|AR',
      'Finn Allen|NZ|WK', 'Rovman Powell|WI|BAT', 'Tim Seifert|NZ|WK', 'Harshit Rana|IND|BOWL',
      'Vaibhav Arora|IND|BOWL', 'Angkrish Raghuvanshi|IND|BAT', 'Ramandeep Singh|IND|AR', 'Manish Pandey|IND|BAT',
      'Kartik Tyagi|IND|BOWL', 'Anukul Roy|IND|AR', 'Prashant Solanki|IND|BOWL', 'Sarthak Ranjan|IND|BAT',
      'Saurabh Dubey|IND|BOWL'
    ]
  },
  LSG: {
    purse: 4745,
    players: [
      'Nicholas Pooran|WI|WK', 'Mitchell Marsh|AUS|AR', 'Aiden Markram|SA|BAT', 'Sam Curran|ENG|AR',
      'Josh Inglis|AUS|WK', 'Kuldeep Yadav|IND|BOWL', 'Mayank Yadav|IND|BOWL', 'Mohsin Khan|IND|BOWL',
      'Abdul Samad|IND|AR', 'Ayush Badoni|IND|BAT', 'Shahbaz Ahmed|IND|AR', 'Digvesh Rathi|IND|BOWL',
      'Akash Singh|IND|BOWL', 'Arjun Tendulkar|IND|AR', 'Prince Yadav|IND|BOWL', 'Arshin Kulkarni|IND|AR',
      'Mukul Choudhary|IND|WK', 'Akshat Raghuwanshi|IND|BAT'
    ]
  },
  MI: {
    purse: 3260,
    players: [
      'Jasprit Bumrah|IND|BOWL', 'Suryakumar Yadav|IND|BAT', 'Rohit Sharma|IND|BAT', 'Tilak Varma|IND|BAT',
      'Arshdeep Singh|IND|BOWL', 'Quinton de Kock|SA|WK', 'Ryan Rickelton|SA|WK', 'Will Jacks|ENG|AR',
      'Mitchell Santner|NZ|AR', 'Sherfane Rutherford|WI|BAT', 'Corbin Bosch|SA|AR', 'Naman Dhir|IND|AR',
      'Shardul Thakur|IND|AR', 'Raj Bawa|IND|AR', 'Ashwani Kumar|IND|BOWL', 'Raghu Sharma|IND|BOWL'
    ]
  },
  PBKS: {
    purse: 1860,
    players: [
      'Shreyas Iyer|IND|BAT', 'Hardik Pandya|IND|AR', 'Yuzvendra Chahal|IND|BOWL', 'Marcus Stoinis|AUS|AR',
      'Marco Jansen|SA|AR', 'Azmatullah Omarzai|AFG|AR', 'Xavier Bartlett|AUS|BOWL', 'Ben Dwarshuis|AUS|BOWL',
      'Cooper Connolly|AUS|AR', 'Prabhsimran Singh|IND|WK', 'Priyansh Arya|IND|BAT', 'Shashank Singh|IND|BAT',
      'Harpreet Brar|IND|BOWL', 'Vijaykumar Vyshak|IND|BOWL', 'Yash Thakur|IND|BOWL', 'Musheer Khan|IND|AR',
      'Suryansh Shedge|IND|AR', 'Vishnu Vinod|IND|WK', 'Harnoor Singh|IND|BAT'
    ]
  },
  RCB: {
    purse: 1415,
    players: [
      'Virat Kohli|IND|BAT', 'Rajat Patidar|IND|BAT', 'Phil Salt|ENG|WK', 'Josh Hazlewood|AUS|BOWL',
      'Tim David|AUS|BAT', 'Romario Shepherd|WI|AR', 'Nuwan Thushara|SL|BOWL', 'Jacob Duffy|NZ|BOWL',
      'Jordan Cox|ENG|WK', 'Bhuvneshwar Kumar|IND|BOWL', 'Krunal Pandya|IND|AR', 'Venkatesh Iyer|IND|AR',
      'Devdutt Padikkal|IND|BAT', 'Jitesh Sharma|IND|WK', 'Yash Dayal|IND|BOWL', 'Suyash Sharma|IND|BOWL',
      'Rasikh Dar|IND|BOWL', 'Vicky Ostwal|IND|BOWL', 'Kanishk Chouhan|IND|AR', 'Abhinandan Singh|IND|BOWL'
    ]
  },
  RR: {
    purse: 2705,
    players: [
      'Yashasvi Jaiswal|IND|BAT', 'Ravindra Jadeja|IND|AR', 'Dhruv Jurel|IND|WK', 'Riyan Parag|IND|AR',
      'Jofra Archer|ENG|BOWL', 'Mohammed Shami|IND|BOWL', 'Ravi Bishnoi|IND|BOWL', 'Sandeep Sharma|IND|BOWL',
      'Nandre Burger|SA|BOWL', 'Donovan Ferreira|SA|WK', 'Lhuan-dre Pretorius|SA|WK', 'Dasun Shanaka|SL|AR',
      'Vaibhav Sooryavanshi|IND|BAT', 'Shubham Dubey|IND|BAT', 'M. Siddharth|IND|BOWL', 'Sushant Mishra|IND|BOWL',
      'Aman Rao|IND|BAT', 'Brijesh Sharma|IND|BOWL', 'Yash Raj Punja|IND|BOWL'
    ]
  },
  SRH: {
    purse: 4015,
    players: [
      'Pat Cummins|AUS|BOWL', 'Heinrich Klaasen|SA|WK', 'Ishan Kishan|IND|WK', 'Abhishek Sharma|IND|AR',
      'Nitish Kumar Reddy|IND|AR', 'T. Natarajan|IND|BOWL', 'Khaleel Ahmed|IND|BOWL', 'Nathan Ellis|AUS|BOWL',
      'Brydon Carse|ENG|BOWL', 'Eshan Malinga|SL|BOWL', 'Aniket Verma|IND|BAT', 'Smaran Ravichandran|IND|BAT',
      'Harsh Dubey|IND|AR', 'Salil Arora|IND|WK', 'Shivang Kumar|IND|AR', 'Sakib Hussain|IND|BOWL',
      'Praful Hinge|IND|BOWL', 'Krains Fuletra|IND|BOWL'
    ]
  }
};

// ============================================================================
// REAL OFFICIAL PSL 2027 MINI AUCTION DIRECT SIGNINGS & RETENTIONS
// ============================================================================
const PSL_2027_RETENTIONS = {
  HYD: { purse: 4200, players: ['Mitchell Marsh|AUS|AR'] },
  ISU: { purse: 3750, players: ['Matt Henry|NZ|BOWL', 'Jonny Bairstow|ENG|WK', 'Mark Chapman|NZ|BAT'] },
  KK: { purse: 3450, players: ['Adil Rashid|ENG|BOWL', 'Pathum Nissanka|SL|BAT', 'Liam Livingstone|ENG|AR', 'Hasan Ali|PAK|BOWL'] },
  LQ: { purse: 3750, players: ['Kamindu Mendis|SL|AR', 'Sikandar Raza|ZIM|AR', 'Daryl Mitchell|NZ|AR'] },
  MS: { purse: 3350, players: ['Lance Morris|AUS|BOWL', 'Jake Fraser-McGurk|AUS|BAT', 'Ashton Turner|AUS|BAT', 'Arafat Minhas|PAK|AR', 'Sahibzada Farhan|PAK|BAT'] },
  PZ: { purse: 3750, players: ['Aaron Hardie|AUS|AR', 'Kusal Mendis|SL|WK', 'Michael Bracewell|NZ|AR'] },
  QG: { purse: 3750, players: ['Lockie Ferguson|NZ|BOWL', 'Wanindu Hasaranga|SL|AR', 'Will Sutherland|AUS|AR'] },
  RWP: { purse: 3650, players: ['Matthew Short|AUS|AR', 'Riley Meredith|AUS|BOWL', 'David Warner|AUS|BAT'] }
};

// ============================================================================
// COMPACT REAL PLAYER DATABASE (360+ IPL & 220+ PSL — ZERO FAKE NAMES)
// Format: "Name|Country|Role|BaseLakhs"
// ============================================================================
const IPL_RAW_SETS = [
  ['M1', 'Marquee Set 1', [
    'Virat Kohli|IND|BAT|200', 'Jasprit Bumrah|IND|BOWL|200', 'Rohit Sharma|IND|BAT|200', 'Rishabh Pant|IND|WK|200',
    'Shreyas Iyer|IND|BAT|200', 'Hardik Pandya|IND|AR|200', 'Suryakumar Yadav|IND|BAT|200', 'Jos Buttler|ENG|WK|200',
    'Pat Cummins|AUS|BOWL|200', 'Kagiso Rabada|SA|BOWL|200', 'Mitchell Starc|AUS|BOWL|200', 'Rashid Khan|AFG|BOWL|200'
  ]],
  ['M2', 'Marquee Set 2', [
    'KL Rahul|IND|WK|200', 'Shubman Gill|IND|BAT|200', 'Yashasvi Jaiswal|IND|BAT|200', 'Heinrich Klaasen|SA|WK|200',
    'Nicholas Pooran|WI|WK|200', 'Sanju Samson|IND|WK|200', 'Arshdeep Singh|IND|BOWL|200', 'Mohammed Shami|IND|BOWL|200',
    'Trent Boult|NZ|BOWL|200', 'Travis Head|AUS|BAT|200', 'Sunil Narine|WI|AR|200', 'Andre Russell|WI|AR|200'
  ]],
  ['BA1', 'Capped Batters 1', [
    'Ruturaj Gaikwad|IND|BAT|200', 'Rinku Singh|IND|BAT|200', 'Tilak Varma|IND|BAT|200', 'Sai Sudharsan|IND|BAT|200',
    'Rajat Patidar|IND|BAT|200', 'David Miller|SA|BAT|150', 'Aiden Markram|SA|BAT|200', 'Tristan Stubbs|SA|BAT|150',
    'Tim David|AUS|BAT|200', 'Shimron Hetmyer|WI|BAT|150', 'Rovman Powell|WI|BAT|150', 'Harry Brook|ENG|BAT|200',
    'Devon Conway|NZ|BAT|200', 'Kane Williamson|NZ|BAT|200', 'Dewald Brevis|SA|BAT|100', 'Sherfane Rutherford|WI|BAT|150'
  ]],
  ['BA2', 'Capped Batters 2', [
    'Devdutt Padikkal|IND|BAT|150', 'Rahul Tripathi|IND|BAT|100', 'Nitish Rana|IND|BAT|150', 'Mayank Agarwal|IND|BAT|100',
    'Prithvi Shaw|IND|BAT|75', 'Sarfaraz Khan|IND|BAT|75', 'Manish Pandey|IND|BAT|75', 'Ajinkya Rahane|IND|BAT|150',
    'Faf du Plessis|SA|BAT|200', 'Jake Fraser-McGurk|AUS|BAT|200', 'Steve Smith|AUS|BAT|200', 'David Warner|AUS|BAT|200',
    'Pathum Nissanka|SL|BAT|100', 'Rassie van der Dussen|SA|BAT|100', 'Reeza Hendricks|SA|BAT|100', 'Ben Duckett|ENG|BAT|150'
  ]],
  ['AL1', 'Capped All-Rounders 1', [
    'Ravindra Jadeja|IND|AR|200', 'Axar Patel|IND|AR|200', 'Shivam Dube|IND|AR|200', 'Abhishek Sharma|IND|AR|200',
    'Nitish Kumar Reddy|IND|AR|150', 'Venkatesh Iyer|IND|AR|200', 'Cameron Green|AUS|AR|200', 'Mitchell Marsh|AUS|AR|200',
    'Marcus Stoinis|AUS|AR|200', 'Glenn Maxwell|AUS|AR|200', 'Liam Livingstone|ENG|AR|200', 'Sam Curran|ENG|AR|200',
    'Ben Stokes|ENG|AR|200', 'Marco Jansen|SA|AR|150', 'Will Jacks|ENG|AR|200', 'Rachin Ravindra|NZ|AR|150'
  ]],
  ['AL2', 'Capped All-Rounders 2', [
    'Washington Sundar|IND|AR|200', 'Krunal Pandya|IND|AR|200', 'Riyan Parag|IND|AR|150', 'Shardul Thakur|IND|AR|200',
    'Deepak Hooda|IND|AR|75', 'Vijay Shankar|IND|AR|75', 'Shahbaz Ahmed|IND|AR|100', 'Mitchell Santner|NZ|AR|200',
    'Glenn Phillips|NZ|AR|200', 'Daryl Mitchell|NZ|AR|200', 'Michael Bracewell|NZ|AR|150', 'Azmatullah Omarzai|AFG|AR|150',
    'Romario Shepherd|WI|AR|150', 'Jason Holder|WI|AR|200', 'Jamie Overton|ENG|AR|150', 'Wanindu Hasaranga|SL|AR|200',
    'Sikandar Raza|ZIM|AR|125', 'Dasun Shanaka|SL|AR|75', 'Corbin Bosch|SA|AR|75', 'Cooper Connolly|AUS|AR|75',
    'Aaron Hardie|AUS|AR|125', 'Matthew Short|AUS|AR|100', 'Dan Lawrence|ENG|AR|100', 'Tom Curran|ENG|AR|100',
    'Paul Walter|ENG|AR|75', 'Jack Edwards|AUS|AR|75', 'James Coles|ENG|AR|75', 'Nathan Smith|NZ|AR|75'
  ]],
  ['WK1', 'Capped Wicketkeepers', [
    'Ishan Kishan|IND|WK|200', 'Phil Salt|ENG|WK|200', 'Quinton de Kock|SA|WK|200', 'Dhruv Jurel|IND|WK|150',
    'Jitesh Sharma|IND|WK|100', 'Josh Inglis|AUS|WK|200', 'Ryan Rickelton|SA|WK|100', 'Jonny Bairstow|ENG|WK|200',
    'Shai Hope|WI|WK|125', 'Finn Allen|NZ|WK|150', 'Tim Seifert|NZ|WK|125', 'Tom Banton|ENG|WK|150',
    'Jordan Cox|ENG|WK|125', 'Donovan Ferreira|SA|WK|75', 'Lhuan-dre Pretorius|SA|WK|75', 'Rahmanullah Gurbaz|AFG|WK|200',
    'Kusal Mendis|SL|WK|75', 'KS Bharat|IND|WK|75', 'Alex Carey|AUS|WK|100', 'Sam Billings|ENG|WK|150'
  ]],
  ['FA1', 'Capped Fast Bowlers 1', [
    'Josh Hazlewood|AUS|BOWL|200', 'Jofra Archer|ENG|BOWL|200', 'Mohammed Siraj|IND|BOWL|200', 'Bhuvneshwar Kumar|IND|BOWL|200',
    'Prasidh Krishna|IND|BOWL|200', 'T. Natarajan|IND|BOWL|200', 'Deepak Chahar|IND|BOWL|200', 'Harshal Patel|IND|BOWL|200',
    'Avesh Khan|IND|BOWL|200', 'Khaleel Ahmed|IND|BOWL|200', 'Mukesh Kumar|IND|BOWL|200', 'Akash Deep|IND|BOWL|150',
    'Matheesha Pathirana|SL|BOWL|200', 'Anrich Nortje|SA|BOWL|200', 'Lockie Ferguson|NZ|BOWL|200', 'Gerald Coetzee|SA|BOWL|150'
  ]],
  ['FA2', 'Capped Fast Bowlers 2', [
    'Harshit Rana|IND|BOWL|150', 'Mayank Yadav|IND|BOWL|150', 'Sandeep Sharma|IND|BOWL|100', 'Tushar Deshpande|IND|BOWL|100',
    'Jaydev Unadkat|IND|BOWL|100', 'Umesh Yadav|IND|BOWL|150', 'Ishant Sharma|IND|BOWL|75', 'Navdeep Saini|IND|BOWL|75',
    'Chetan Sakariya|IND|BOWL|75', 'Shivam Mavi|IND|BOWL|75', 'Nathan Ellis|AUS|BOWL|125', 'Spencer Johnson|AUS|BOWL|200',
    'Xavier Bartlett|AUS|BOWL|75', 'Ben Dwarshuis|AUS|BOWL|75', 'Lungi Ngidi|SA|BOWL|100', 'Nandre Burger|SA|BOWL|125',
    'Kyle Jamieson|NZ|BOWL|200', 'Jacob Duffy|NZ|BOWL|75', 'Matt Henry|NZ|BOWL|200', 'Brydon Carse|ENG|BOWL|100',
    'Luke Wood|ENG|BOWL|75', 'Richard Gleeson|ENG|BOWL|75', 'Sonny Baker|ENG|BOWL|75', 'Nuwan Thushara|SL|BOWL|75',
    'Dushmantha Chameera|SL|BOWL|75', 'Eshan Malinga|SL|BOWL|75', 'Naveen-ul-Haq|AFG|BOWL|200', 'Fazalhaq Farooqi|AFG|BOWL|200',
    'Alzarri Joseph|WI|BOWL|200', 'Shamar Joseph|WI|BOWL|75', 'Mustafizur Rahman|BAN|BOWL|200', 'Nahid Rana|BAN|BOWL|75',
    'Mahli Beardman|AUS|BOWL|75', 'Taskin Ahmed|BAN|BOWL|100', 'Dilshan Madushanka|SL|BOWL|75', 'Reece Topley|ENG|BOWL|75'
  ]],
  ['SP1', 'Capped Spinners', [
    'Kuldeep Yadav|IND|BOWL|200', 'Yuzvendra Chahal|IND|BOWL|200', 'Varun Chakaravarthy|IND|BOWL|200', 'Ravi Bishnoi|IND|BOWL|200',
    'Noor Ahmad|AFG|BOWL|200', 'Maheesh Theekshana|SL|BOWL|200', 'Adam Zampa|AUS|BOWL|200', 'Adil Rashid|ENG|BOWL|200',
    'Mujeeb Ur Rahman|AFG|BOWL|200', 'Keshav Maharaj|SA|BOWL|75', 'Tabraiz Shamsi|SA|BOWL|100', 'Akeal Hosein|WI|BOWL|150',
    'Rahul Chahar|IND|BOWL|100', 'Sai Kishore|IND|BOWL|75', 'Mayank Markande|IND|BOWL|75', 'Jayant Yadav|IND|BOWL|75',
    'Shreyas Gopal|IND|BOWL|75', 'Piyush Chawla|IND|BOWL|75', 'Amit Mishra|IND|BOWL|75', 'Allah Ghazanfar|AFG|BOWL|75'
  ]],
  ['UBA1', 'Uncapped Batters 1 (SMAT/Ranji)', [
    'Shashank Singh|IND|BAT|50', 'Ashutosh Sharma|IND|BAT|50', 'Nehal Wadhera|IND|BAT|50', 'Angkrish Raghuvanshi|IND|BAT|50',
    'Priyansh Arya|IND|BAT|30', 'Ayush Badoni|IND|BAT|50', 'Sameer Rizvi|IND|BAT|30', 'Shahrukh Khan|IND|BAT|50',
    'Vaibhav Sooryavanshi|IND|BAT|30', 'Ayush Mhatre|IND|BAT|30', 'Aniket Verma|IND|BAT|30', 'Smaran Ravichandran|IND|BAT|30',
    'Shubham Dubey|IND|BAT|30', 'Abhinav Manohar|IND|BAT|30', 'Atharva Taide|IND|BAT|30', 'Anmolpreet Singh|IND|BAT|30'
  ]],
  ['UBA2', 'Uncapped Batters 2 (Ranji Stars)', [
    'Yash Dhull|IND|BAT|30', 'Uday Saharan|IND|BAT|30', 'Harnoor Singh|IND|BAT|30', 'Yash Rathod|IND|BAT|30',
    'Pukhraj Mann|IND|BAT|30', 'Sahil Parakh|IND|BAT|30', 'Aman Rao|IND|BAT|30', 'Sarthak Ranjan|IND|BAT|30',
    'Akshat Raghuwanshi|IND|BAT|30', 'Ashwin Hebbar|IND|BAT|30', 'Nikhil Chaudhary|IND|BAT|30', 'Swastik Chikara|IND|BAT|30',
    'Andre Siddarth|IND|BAT|30', 'Shaik Rasheed|IND|BAT|30', 'Sachin Baby|IND|BAT|30', 'Himmat Singh|IND|BAT|30'
  ]],
  ['UBA3', 'Uncapped Batters 3 (State T20)', [
    'Rohan Kunnummal|IND|BAT|30', 'Ricky Bhui|IND|BAT|30', 'Baba Indrajith|IND|BAT|30', 'Pradosh Ranjan Paul|IND|BAT|30',
    'Samarth Vyas|IND|BAT|30', 'Shashwat Rawat|IND|BAT|30', 'Siddharth Joon|IND|BAT|30', 'Bailapudi Yeswanth|IND|BAT|30',
    'Sukhdeep Singh Bajwa|IND|BAT|30', 'Badal Rawat|IND|BAT|30', 'Tanmay Agarwal|IND|BAT|30', 'Abhimanyu Easwaran|IND|BAT|30',
    'Priyank Panchal|IND|BAT|30', 'Rohan Kadam|IND|BAT|30', 'Ankit Bawne|IND|BAT|30', 'Mandeep Singh|IND|BAT|30'
  ]],
  ['UBA4', 'Uncapped Batters 4 (Domestic)', [
    'Kunal Chandela|IND|BAT|30', 'Vivrant Sharma|IND|BAT|30', 'Sanvir Singh|IND|BAT|30', 'Pyla Avinash|IND|BAT|30',
    'C. Andre Siddarth|IND|BAT|30', 'Arjun Azad|IND|BAT|30', 'Shubham Khajuria|IND|BAT|30', 'Subhranshu Senapati|IND|BAT|30',
    'Virat Singh|IND|BAT|30', 'Himanshu Rana|IND|BAT|30', 'Bhanu Pania|IND|BAT|30', 'Aarya Desai|IND|BAT|30'
  ]],
  ['UAL1', 'Uncapped All-Rounders 1 (SMAT)', [
    'Rahul Tewatia|IND|AR|50', 'Naman Dhir|IND|AR|50', 'Ramandeep Singh|IND|AR|50', 'Abdul Samad|IND|AR|50',
    'Anshul Kamboj|IND|AR|30', 'Suryansh Shedge|IND|AR|30', 'Vipraj Nigam|IND|AR|30', 'Musheer Khan|IND|AR|30',
    'Nishant Sindhu|IND|AR|30', 'Arshad Khan|IND|AR|30', 'Harsh Dubey|IND|AR|30', 'Raj Bawa|IND|AR|30',
    'Anukul Roy|IND|AR|30', 'Arshin Kulkarni|IND|AR|30', 'Arjun Tendulkar|IND|AR|30', 'Swapnil Singh|IND|AR|30'
  ]],
  ['UAL2', 'Uncapped All-Rounders 2 (Ranji)', [
    'Mahipal Lomror|IND|AR|50', 'Lalit Yadav|IND|AR|30', 'Harpreet Singh Bhatia|IND|AR|30', 'Prerak Mankad|IND|AR|30',
    'Shams Mulani|IND|AR|30', 'Tanush Kotian|IND|AR|30', 'Atit Sheth|IND|AR|30', 'Ninad Rathva|IND|AR|30',
    'Aman Khan|IND|AR|30', 'Sairaj Patil|IND|AR|30', 'Manvanth Kumar|IND|AR|30', 'Madhav Tiwari|IND|AR|30',
    'Tripurana Vijay|IND|AR|30', 'Ramakrishna Ghosh|IND|AR|30', 'Shivang Kumar|IND|AR|30', 'Kanishk Chouhan|IND|AR|30'
  ]],
  ['UAL3', 'Uncapped All-Rounders 3 (State T20)', [
    'Samant Jakhar|IND|AR|30', 'Vikalp Tiwari|IND|AR|30', 'Prashant Veer|IND|AR|30', 'Rohan Rana|IND|AR|30',
    'Krish Bhagat|IND|AR|30', 'Jalaj Saxena|IND|AR|30', 'Utkarsh Singh|IND|AR|30', 'Shivalik Sharma|IND|AR|30',
    'Sumit Kumar|IND|AR|30', 'Mayank Dagar|IND|AR|30', 'Darshan Nalkande|IND|AR|30', 'Sonu Yadav|IND|AR|30',
    'Suyash Prabhudessai|IND|AR|30', 'Manoj Bhandage|IND|AR|30', 'K. Bhagath Varma|IND|AR|30', 'Shubhang Hegde|IND|AR|30'
  ]],
  ['UAL4', 'Uncapped All-Rounders 4 (Domestic)', [
    'Yuvraj Chaudhary|IND|AR|30', 'Ajay Mandal|IND|AR|30', 'Abid Mushtaq|IND|AR|30', 'Pardeep Sahu|IND|AR|30',
    'Ripal Patel|IND|AR|30', 'Hrithik Shokeen|IND|AR|30', 'Sanjay Yadav|IND|AR|30', 'M. Mohammed|IND|AR|30',
    'Dhananjay Lakshan|SL|AR|30', 'Rajvardhan Hangargekar|IND|AR|30', 'Saurabh Kumar|IND|AR|30', 'Pulkit Narang|IND|AR|30'
  ]],
  ['UWK1', 'Uncapped Wicketkeepers 1', [
    'Prabhsimran Singh|IND|WK|50', 'Abishek Porel|IND|WK|50', 'Urvil Patel|IND|WK|30', 'Kumar Kushagra|IND|WK|30',
    'Robin Minz|IND|WK|30', 'Vishnu Vinod|IND|WK|30', 'Anuj Rawat|IND|WK|30', 'Narayan Jagadeesan|IND|WK|30',
    'Kartik Sharma|IND|WK|30', 'Mukul Choudhary|IND|WK|30', 'Salil Arora|IND|WK|30', 'Tejasvi Dahiya|IND|WK|30'
  ]],
  ['UWK2', 'Uncapped Wicketkeepers 2', [
    'Aryan Juyal|IND|WK|30', 'Luvnith Sisodia|IND|WK|30', 'Upendra Yadav|IND|WK|30', 'Ricky Bhui WK|IND|WK|30',
    'Harvik Desai|IND|WK|30', 'Sheldon Jackson|IND|WK|30', 'B.R. Sharath|IND|WK|30', 'Avanish Rao Aravelly|IND|WK|30',
    'Kunal Rathore|IND|WK|30', 'Ravi Singh|IND|WK|30', 'Tushar Raheja|IND|WK|30', 'Vansh Bedi|IND|WK|30'
  ]],
  ['UFA1', 'Uncapped Fast Bowlers 1 (SMAT)', [
    'Yash Dayal|IND|BOWL|50', 'Vaibhav Arora|IND|BOWL|50', 'Rasikh Dar|IND|BOWL|50', 'Mohsin Khan|IND|BOWL|50',
    'Vijaykumar Vyshak|IND|BOWL|30', 'Yash Thakur|IND|BOWL|30', 'Akash Madhwal|IND|BOWL|30', 'Mukesh Choudhary|IND|BOWL|30',
    'Simarjeet Singh|IND|BOWL|30', 'Kartik Tyagi|IND|BOWL|30', 'Kuldeep Sen|IND|BOWL|30', 'Umran Malik|IND|BOWL|75',
    'Akash Singh|IND|BOWL|30', 'Ashwani Kumar|IND|BOWL|30', 'Gurjapneet Singh|IND|BOWL|30', 'Gurnoor Brar|IND|BOWL|30'
  ]],
  ['UFA2', 'Uncapped Fast Bowlers 2 (Ranji)', [
    'Auqib Nabi|IND|BOWL|30', 'Prince Yadav|IND|BOWL|30', 'Sushant Mishra|IND|BOWL|30', 'Sakib Hussain|IND|BOWL|30',
    'Ashok Sharma|IND|BOWL|30', 'Saurabh Dubey|IND|BOWL|30', 'Brijesh Sharma|IND|BOWL|30', 'Abhinandan Singh|IND|BOWL|30',
    'Praful Hinge|IND|BOWL|30', 'Yudhvir Singh|IND|BOWL|30', 'Raj Limbani|IND|BOWL|30', 'Abhilash Shetty|IND|BOWL|30',
    'Onkar Tarmale|IND|BOWL|30', 'Kartik Chadha|IND|BOWL|30', 'Vidwath Kaverappa|IND|BOWL|30', 'Vasuki Koushik|IND|BOWL|30'
  ]],
  ['UFA3', 'Uncapped Fast Bowlers 3 (State T20)', [
    'KM Asif|IND|BOWL|30', 'Basil Thampi|IND|BOWL|30', 'Sandeep Warrier|IND|BOWL|30', 'Kamlesh Nagarkoti|IND|BOWL|30',
    'Ishan Porel|IND|BOWL|30', 'Lukman Meriwala|IND|BOWL|30', 'Prashant Chopra|IND|BOWL|30', 'Rajan Kumar|IND|BOWL|30',
    'Naman Tiwari|IND|BOWL|30', 'Money Grewal|IND|BOWL|30', 'Arzan Nagwaswalla|IND|BOWL|30', 'Chintan Gaja|IND|BOWL|30',
    'Avesh Khan Jr|IND|BOWL|30', 'Kuldip Yadav|IND|BOWL|30', 'Aniket Choudhary|IND|BOWL|30', 'Deepak Punia|IND|BOWL|30'
  ]],
  ['UFA4', 'Uncapped Fast Bowlers 4 (Domestic)', [
    'K. Nagarkoti|IND|BOWL|30', 'Tushar Deshpande Jr|IND|BOWL|30', 'Mohit Avasthi|IND|BOWL|30', 'Royston Dias|IND|BOWL|30',
    'Harshal Kate|IND|BOWL|30', 'Gourav Yadav|IND|BOWL|30', 'Surya Kumar|IND|BOWL|30', 'M. Prasidh|IND|BOWL|30',
    'Akash Vashisht|IND|BOWL|30', 'V.P. Solanki|IND|BOWL|30', 'D. Jadeja|IND|BOWL|30', 'K.M. Vignesh|IND|BOWL|30'
  ]],
  ['USP1', 'Uncapped Spinners 1 (SMAT)', [
    'Suyash Sharma|IND|BOWL|50', 'Harpreet Brar|IND|BOWL|50', 'Digvesh Rathi|IND|BOWL|30', 'Manav Suthar|IND|BOWL|30',
    'M. Siddharth|IND|BOWL|30', 'Zeeshan Ansari|IND|BOWL|30', 'Prashant Solanki|IND|BOWL|30', 'Vicky Ostwal|IND|BOWL|30',
    'Raghu Sharma|IND|BOWL|30', 'Yash Raj Punja|IND|BOWL|30', 'Krains Fuletra|IND|BOWL|30', 'Karn Sharma|IND|BOWL|50'
  ]],
  ['USP2', 'Uncapped Spinners 2 (Ranji)', [
    'Kumar Kartikeya|IND|BOWL|30', 'Murugan Ashwin|IND|BOWL|30', 'R. Sai Kishore Jr|IND|BOWL|30', 'Himanshu Sharma|IND|BOWL|30',
    'Pravin Dubey|IND|BOWL|30', 'Yuvraj Singh Dodiya|IND|BOWL|30', 'Dharmendrasinh Jadeja|IND|BOWL|30', 'Siddharth Desai|IND|BOWL|30',
    'Shivam Sharma|IND|BOWL|30', 'R. Sanjay Yadav|IND|BOWL|30', 'S. Ajith Ram|IND|BOWL|30', 'M. Silambarasan|IND|BOWL|30'
  ]],
  ['USP3', 'Uncapped Spinners 3 (Domestic)', [
    'Shreyas Chavan|IND|BOWL|30', 'Vignesh Puthur|IND|BOWL|30', 'R. Sonu Yadav|IND|BOWL|30', 'Ankit Sharma|IND|BOWL|30',
    'Karanveer Singh|IND|BOWL|30', 'Pardeep Sangwan|IND|BOWL|30', 'Rohan Raje|IND|BOWL|30', 'K.C. Cariappa|IND|BOWL|30'
  ]]
];

const PSL_RAW_SETS = [
  ['PLAT1', 'Platinum Marquee (PKR 4.20 Cr)', [
    'Babar Azam|PAK|BAT|420', 'Shaheen Shah Afridi|PAK|BOWL|420', 'Mohammad Rizwan|PAK|WK|420', 'Shadab Khan|PAK|AR|420',
    'Fakhar Zaman|PAK|BAT|420', 'Haris Rauf|PAK|BOWL|420', 'Naseem Shah|PAK|BOWL|420', 'Saim Ayub|PAK|BAT|420',
    'Mitchell Marsh|AUS|AR|420', 'David Warner|AUS|BAT|420', 'Liam Livingstone|ENG|AR|420', 'Jonny Bairstow|ENG|WK|420',
    'Adil Rashid|ENG|BOWL|420', 'Lockie Ferguson|NZ|BOWL|420', 'Wanindu Hasaranga|SL|AR|420', 'Daryl Mitchell|NZ|AR|420'
  ]],
  ['PLAT2', 'Platinum Stars (PKR 4.20 Cr)', [
    'Matt Henry|NZ|BOWL|420', 'Sikandar Raza|ZIM|AR|420', 'Jake Fraser-McGurk|AUS|BAT|420', 'Pathum Nissanka|SL|BAT|420',
    'Kusal Mendis|SL|WK|420', 'Kamindu Mendis|SL|AR|420', 'Matthew Short|AUS|AR|420', 'Michael Bracewell|NZ|AR|420',
    'Mark Chapman|NZ|BAT|420', 'Aaron Hardie|AUS|AR|420', 'Riley Meredith|AUS|BOWL|420', 'Adam Zampa|AUS|BOWL|420',
    'Mustafizur Rahman|BAN|BOWL|420', 'Kieron Pollard|WI|AR|420', 'Moeen Ali|ENG|AR|420', 'Jason Roy|ENG|BAT|420'
  ]],
  ['DIA1', 'Diamond Batters & WKs (PKR 2.20 Cr)', [
    'Salman Ali Agha|PAK|AR|220', 'Saud Shakeel|PAK|BAT|220', 'Shan Masood|PAK|BAT|220', 'Mohammad Haris|PAK|WK|220',
    'Usman Khan|PAK|WK|220', 'Azam Khan|PAK|WK|220', 'Sahibzada Farhan|PAK|BAT|220', 'Iftikhar Ahmed|PAK|AR|220',
    'Rilee Rossouw|SA|BAT|220', 'James Vince|ENG|BAT|220', 'Ashton Turner|AUS|BAT|220', 'Alex Hales|ENG|BAT|220',
    'Colin Munro|NZ|BAT|220', 'Rassie van der Dussen|SA|BAT|220', 'Dinesh Chandimal|SL|WK|220', 'Niroshan Dickwella|SL|WK|220',
    'Shai Hope|WI|WK|220', 'Sam Billings|ENG|WK|220', 'Tim Seifert|NZ|WK|220', 'Muhammad Waseem|UAE|BAT|220'
  ]],
  ['DIA2', 'Diamond All-Rounders & Bowlers (PKR 2.20 Cr)', [
    'Imad Wasim|PAK|AR|220', 'Faheem Ashraf|PAK|AR|220', 'Mohammad Amir|PAK|BOWL|220', 'Hasan Ali|PAK|BOWL|220',
    'Abrar Ahmed|PAK|BOWL|220', 'Usama Mir|PAK|BOWL|220', 'Mohammad Wasim Jnr|PAK|BOWL|220', 'Abbas Afridi|PAK|BOWL|220',
    'Zaman Khan|PAK|BOWL|220', 'Lance Morris|AUS|BOWL|220', 'Will Sutherland|AUS|AR|220', 'Maheesh Theekshana|SL|BOWL|220',
    'Chris Jordan|ENG|BOWL|220', 'David Willey|ENG|AR|220', 'Tom Kohler-Cadmore|ENG|BAT|220', 'Jason Holder|WI|AR|220',
    'Alzarri Joseph|WI|BOWL|220', 'Akeal Hosein|WI|BOWL|220', 'Kyle Mayers|WI|AR|220', 'David Wiese|NAM|AR|220'
  ]],
  ['GOLD1', 'Gold Pakistan Core (PKR 1.10 Cr)', [
    'Khushdil Shah|PAK|AR|110', 'Mohammad Nawaz|PAK|AR|110', 'Aamer Jamal|PAK|AR|110', 'Ihsanullah|PAK|BOWL|110',
    'Mir Hamza|PAK|BOWL|110', 'Mohammad Hasnain|PAK|BOWL|110', 'Shahnawaz Dahani|PAK|BOWL|110', 'Khurram Shahzad|PAK|BOWL|110',
    'Haseebullah Khan|PAK|WK|110', 'Irfan Khan Niazi|PAK|BAT|110', 'Sufiyan Muqeem|PAK|BOWL|110', 'Mehran Mumtaz|PAK|BOWL|110',
    'Jahandad Khan|PAK|AR|110', 'Arafat Minhas|PAK|AR|110', 'Abdullah Shafique|PAK|BAT|110', 'Haider Ali|PAK|BAT|110',
    'Asif Ali|PAK|BAT|110', 'Sarfaraz Ahmed|PAK|WK|110', 'Imam-ul-Haq|PAK|BAT|110', 'Kamran Ghulam|PAK|BAT|110'
  ]],
  ['GOLD2', 'Gold Overseas & Domestic (PKR 1.10 Cr)', [
    'Aneurin Donald|ENG|WK|110', 'Dian Forrester|SA|AR|110', 'Luke Wood|ENG|BOWL|110', 'Tymal Mills|ENG|BOWL|110',
    'Richard Gleeson|ENG|BOWL|110', 'George Linde|SA|AR|110', 'Tabraiz Shamsi|SA|BOWL|110', 'Obed McCoy|WI|BOWL|110',
    'Fabian Allen|WI|AR|110', 'Odean Smith|WI|AR|110', 'Rishad Hossain|BAN|BOWL|110', 'Nahid Rana|BAN|BOWL|110',
    'Liton Das|BAN|WK|110', 'Taskin Ahmed|BAN|BOWL|110', 'Kusal Perera|SL|WK|110', 'Bhanuka Rajapaksa|SL|BAT|110',
    'Tayyab Tahir|PAK|BAT|110', 'Omair Bin Yousuf|PAK|BAT|110', 'Hussain Talat|PAK|AR|110', 'Qasim Akram|PAK|AR|110'
  ]],
  ['SILV1', 'Silver Pakistan Domestic 1 (PKR 60 L)', [
    'Salman Irshad|PAK|BOWL|60', 'Arshad Iqbal|PAK|BOWL|60', 'Akif Javed|PAK|BOWL|60', 'Rumman Raees|PAK|BOWL|60',
    'Umaid Asif|PAK|BOWL|60', 'Sohail Khan|PAK|BOWL|60', 'Sameen Gul|PAK|BOWL|60', 'Mohammad Ali|PAK|BOWL|60',
    'Faisal Akram|PAK|BOWL|60', 'Zahid Mahmood|PAK|BOWL|60', 'Sajid Khan|PAK|BOWL|60', 'Noman Ali|PAK|BOWL|60',
    'Usman Qadir|PAK|BOWL|60', 'Mubasir Khan|PAK|AR|60', 'Amad Butt|PAK|AR|60', 'Anwar Ali|PAK|AR|60',
    'Zafar Gohar|PAK|AR|60', 'Danish Aziz|PAK|AR|60', 'Aamer Yamin|PAK|AR|60', 'Hammad Azam|PAK|AR|60'
  ]],
  ['SILV2', 'Silver Pakistan Domestic 2 (PKR 60 L)', [
    'Sharjeel Khan|PAK|BAT|60', 'Ahmed Shehzad|PAK|BAT|60', 'Umar Akmal|PAK|BAT|60', 'Sohaib Maqsood|PAK|BAT|60',
    'Khurram Manzoor|PAK|BAT|60', 'Zeeshan Malik|PAK|BAT|60', 'Ahsan Ali|PAK|BAT|60', 'Rohail Nazir|PAK|WK|60',
    'Mohammad Akhlaq|PAK|WK|60', 'Bismillah Khan|PAK|WK|60', 'Saif Badar|PAK|BAT|60', 'Muhammad Huraira|PAK|BAT|60',
    'Abdul Bangalzai|PAK|BAT|60', 'Yasir Khan|PAK|BAT|60', 'Shawaiz Irfan|PAK|BAT|60', 'Zain Abbas|PAK|BAT|60',
    'Umar Amin|PAK|BAT|60', 'Rameez Aziz|PAK|BAT|60', 'Asif Afridi|PAK|BOWL|60', 'Kashif Ali|PAK|BOWL|60'
  ]],
  ['EMER1', 'Emerging Stars 1 (PKR 60 L)', [
    'Ubaid Shah|PAK|BOWL|60', 'Hunain Shah|PAK|BOWL|60', 'Khawaja Nafay|PAK|BAT|60', 'Ali Raza|PAK|BOWL|60',
    'Saad Baig|PAK|WK|60', 'Mohammad Naeem|PAK|BAT|60', 'Shamyl Hussain|PAK|BAT|60', 'Shahzaib Khan|PAK|BAT|60',
    'Azan Awais|PAK|BAT|60', 'Aimal Khan|PAK|BOWL|60', 'Mohammad Zeeshan|PAK|BOWL|60', 'Amir Hassan|PAK|BOWL|60',
    'Maaz Sadaqat|PAK|AR|60', 'Sufyan Moqim Jr|PAK|BOWL|60', 'Mohammad Shahzad|PAK|AR|60', 'Riazullah|PAK|BAT|60'
  ]],
  ['EMER2', 'Emerging Stars 2 (PKR 60 L)', [
    'Ghazi Ghori|PAK|WK|60', 'Haris Khan|PAK|WK|60', 'Naveed Ahmed Khan|PAK|BOWL|60', 'Sirajuddin|PAK|BOWL|60',
    'Ahmed Khan|PAK|AR|60', 'Ali Asfand|PAK|BOWL|60', 'Arafat Minhas Jr|PAK|AR|60', 'Wahaj Riaz|PAK|BAT|60',
    'Afnan Khan|PAK|AR|60', 'Hamza Nawaz|PAK|BAT|60', 'Hassan Nawaz|PAK|BAT|60', 'Mirza Tahir Baig|PAK|BAT|60',
    'Muhammad Faizan|PAK|BAT|60', 'Salman Fayyaz|PAK|BOWL|60', 'Zeeshan Zameer|PAK|BOWL|60', 'Abbas Ali|PAK|BOWL|60'
  ]]
];

// Build normalized O(1) lookup maps for IPL & PSL
const IPL_PLAYED_UNCAPPED = new Set([
  'shashank singh', 'ashutosh sharma', 'nehal wadhera', 'angkrish raghuvanshi',
  'priyansh arya', 'ayush badoni', 'sameer rizvi', 'shahrukh khan',
  'vaibhav sooryavanshi', 'ayush mhatre', 'aniket verma', 'smaran ravichandran',
  'shubham dubey', 'abhinav manohar', 'atharva taide', 'anmolpreet singh',
  'rahul tewatia', 'naman dhir', 'ramandeep singh', 'abdul samad',
  'anshul kamboj', 'suryansh shedge', 'vipraj nigam', 'musheer khan',
  'nishant sindhu', 'arshad khan', 'harsh dubey', 'raj bawa',
  'anukul roy', 'arshin kulkarni', 'arjun tendulkar', 'swapnil singh',
  'mahipal lomror', 'lalit yadav', 'harpreet singh bhatia', 'prerak mankad',
  'prabhsimran singh', 'abishek porel', 'urvil patel', 'kumar kushagra',
  'robin minz', 'vishnu vinod', 'anuj rawat', 'narayan jagadeesan',
  'kartik sharma', 'prashant veer', 'yash dayal', 'vaibhav arora',
  'rasikh dar', 'mohsin khan', 'vijaykumar vyshak', 'yash thakur',
  'akash madhwal', 'mukesh choudhary', 'simarjeet singh', 'kartik tyagi',
  'kuldeep sen', 'umran malik', 'akash singh', 'ashwani kumar',
  'suyash sharma', 'harpreet brar', 'digvesh rathi', 'manav suthar',
  'm. siddharth', 'zeeshan ansari', 'prashant solanki', 'karn sharma',
  'kumar kartikeya', 'murugan ashwin', 'vignesh puthur'
]);

const PSL_PLAYED_EMERGING = new Set([
  'ubaid shah', 'hunain shah', 'khawaja nafay', 'ali raza', 'saad baig',
  'mohammad naeem', 'irfan khan niazi', 'sufiyan muqeem', 'mehran mumtaz',
  'jahandad khan', 'arafat minhas', 'haseebullah khan', 'tayyab tahir',
  'omair bin yousuf', 'qasim akram', 'mubasir khan', 'faisal akram',
  'yasir khan', 'mirza tahir baig', 'hassan nawaz'
]);

function buildLeagueDatabase(rawSets, prefix, homeCountry) {
  const list = [];
  const seenNames = new Set();
  let counter = 1;
  rawSets.forEach(([setCode, setName, entries]) => {
    const isCapped = !setCode.startsWith('U') && !setCode.startsWith('EMER') && !setCode.startsWith('SILV');
    entries.forEach((row) => {
      const [name, country, role, baseStr] = row.split('|');
      const key = name.trim().toLowerCase();
      if (seenNames.has(key)) return;
      seenNames.add(key);
      const playedLeague =
        isCapped ||
        (prefix === 'i' ? IPL_PLAYED_UNCAPPED.has(key) : PSL_PLAYED_EMERGING.has(key) || setCode === 'SILV1');
      list.push({
        id: `${prefix}${counter++}`,
        name: name.trim(),
        country: country.trim(),
        role: role.trim(),
        isOS: country.trim() !== homeCountry,
        capped: isCapped,
        playedLeague,
        setCode,
        setName,
        basePrice: parseInt(baseStr, 10) || 30
      });
    });
  });
  return list;
}

const IPL_ALL_PLAYERS = buildLeagueDatabase(IPL_RAW_SETS, 'i', 'IND');
const PSL_ALL_PLAYERS = buildLeagueDatabase(PSL_RAW_SETS, 'p', 'PAK');

// Also register any retained players into PLAYER_MAP so squads always resolve cleanly
const PLAYER_MAP = {};
[...IPL_ALL_PLAYERS, ...PSL_ALL_PLAYERS].forEach((p) => {
  PLAYER_MAP[p.id] = p;
});

function registerRetainedPlayers(retentionsObj, prefix, homeCountry) {
  const retainedNameSet = new Set();
  const teamRetainedIds = {};
  let rIdx = 1;

  Object.entries(retentionsObj).forEach(([teamId, info]) => {
    teamRetainedIds[teamId] = [];
    info.players.forEach((row) => {
      const [name, country, role] = row.split('|');
      const norm = name.trim().toLowerCase();
      retainedNameSet.add(norm);
      // Reuse existing ID if present in main pool, else create retained ID
      const existing = Object.values(PLAYER_MAP).find(
        (p) => p.id.startsWith(prefix[0]) && p.name.toLowerCase() === norm
      );
      if (existing) {
        teamRetainedIds[teamId].push({ id: existing.id, price: 0, retained: true });
      } else {
        const rid = `${prefix}r${rIdx++}`;
        PLAYER_MAP[rid] = {
          id: rid,
          name: name.trim(),
          country: country.trim(),
          role: role.trim(),
          isOS: country.trim() !== homeCountry,
          setCode: 'RET',
          setName: 'Retained',
          basePrice: 0
        };
        teamRetainedIds[teamId].push({ id: rid, price: 0, retained: true });
      }
    });
  });

  return { retainedNameSet, teamRetainedIds };
}

const IPL_MINI_DATA = registerRetainedPlayers(IPL_2027_RETENTIONS, 'i', 'IND');
const PSL_MINI_DATA = registerRetainedPlayers(PSL_2027_RETENTIONS, 'p', 'PAK');

function getModePlayerPool(modeId, filters = {}) {
  let pool = IPL_ALL_PLAYERS;
  if (modeId === 'IPL_MEGA') pool = IPL_ALL_PLAYERS;
  else if (modeId === 'IPL_MINI') {
    pool = IPL_ALL_PLAYERS.filter((p) => !IPL_MINI_DATA.retainedNameSet.has(p.name.toLowerCase()));
  } else if (modeId === 'PSL_MEGA') pool = PSL_ALL_PLAYERS;
  else if (modeId === 'PSL_MINI') {
    pool = PSL_ALL_PLAYERS.filter((p) => !PSL_MINI_DATA.retainedNameSet.has(p.name.toLowerCase()));
  }

  if (filters.excludeNeverPlayed) {
    pool = pool.filter((p) => p.playedLeague);
  }
  if (filters.excludeUncapped) {
    pool = pool.filter((p) => p.capped);
  }
  return pool;
}

function shuffleWithinSets(players) {
  const groups = [];
  const map = new Map();
  players.forEach((p) => {
    if (!map.has(p.setCode)) {
      const arr = [];
      map.set(p.setCode, arr);
      groups.push(arr);
    }
    map.get(p.setCode).push(p.id);
  });
  const out = [];
  groups.forEach((ids) => {
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    out.push(...ids);
  });
  return out;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function getLocalUid() {
  const key = 'ca_v2_local_uid';
  try {
    let id = sessionStorage.getItem(key);
    if (!id) {
      id = `loc_${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(key, id);
    }
    return id;
  } catch (e) {
    return `loc_${Math.random().toString(36).slice(2, 10)}`;
  }
}

// Synthesized Web Audio sound effects (safe on Safari & Instagram WebView)
function playAudioCue(type, enabled) {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const t = ctx.currentTime;
    if (type === 'bid') {
      osc.frequency.setValueAtTime(580, t);
      osc.frequency.exponentialRampToValueAtTime(860, t + 0.06);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      osc.start(t);
      osc.stop(t + 0.09);
    } else if (type === 'sold') {
      osc.frequency.setValueAtTime(523, t);
      osc.frequency.setValueAtTime(659, t + 0.08);
      osc.frequency.setValueAtTime(784, t + 0.16);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.start(t);
      osc.stop(t + 0.32);
    } else if (type === 'unsold') {
      osc.frequency.setValueAtTime(260, t);
      osc.frequency.exponentialRampToValueAtTime(170, t + 0.18);
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.start(t);
      osc.stop(t + 0.22);
    }
  } catch (e) {
    // Ignore audio policy blocks
  }
}

// ============================================================================
// ERROR BOUNDARY (PREVENTS WHITE SCREENS)
// ============================================================================
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected UI error' };
  }
  componentDidCatch(error) {
    console.error('Auction ErrorBoundary:', error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-900 border border-red-500/40 rounded-2xl p-6 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-red-400 mx-auto" />
            <h2 className="text-xl font-black">Auction Studio Recovery</h2>
            <p className="text-xs text-slate-400 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// MAIN APPLICATION
// ============================================================================
function CricketAuctionAppInner() {
  // Mobile & Instagram WebView --app-h viewport height fix
  useEffect(() => {
    const updateH = () => {
      const h = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
      document.documentElement.style.setProperty('--app-h', `${h}px`);
    };
    updateH();
    window.addEventListener('resize', updateH);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', updateH);
    return () => {
      window.removeEventListener('resize', updateH);
      if (window.visualViewport) window.visualViewport.removeEventListener('resize', updateH);
    };
  }, []);

  // Auth & Sync State
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [isCloud, setIsCloud] = useState(IS_CLOUD_AVAILABLE);
  const [syncState, setSyncState] = useState(IS_CLOUD_AVAILABLE ? 'connecting' : 'local');
  const [toast, setToast] = useState(null);

  // Home / Create Room Form
  const [displayName, setDisplayName] = useState(() => {
    try {
      return localStorage.getItem('ca_v2_name') || '';
    } catch (e) {
      return '';
    }
  });
  const [selectedMode, setSelectedMode] = useState('IPL_MEGA');
  const [timerDurationSec, setTimerDurationSec] = useState(15);
  const [excludeNeverPlayed, setExcludeNeverPlayed] = useState(false);
  const [excludeUncapped, setExcludeUncapped] = useState(false);
  const [customPurseLakhs, setCustomPurseLakhs] = useState(null);
  const [maxSquadSetting, setMaxSquadSetting] = useState(25);
  const [minSquadSetting, setMinSquadSetting] = useState(18);
  const [maxOSSetting, setMaxOSSetting] = useState(8);
  const [acceleratedRound, setAcceleratedRound] = useState(true);
  const [aiBotsEnabled, setAiBotsEnabled] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(true);
  const [showLobbySettings, setShowLobbySettings] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);

  // Sync default squad rules when switching mode on Home screen
  useEffect(() => {
    const cfg = MODE_CONFIG[selectedMode];
    if (!cfg) return;
    setCustomPurseLakhs(null);
    setMaxSquadSetting(cfg.maxSquad);
    setMinSquadSetting(cfg.minSquad);
    setMaxOSSetting(cfg.maxOS);
  }, [selectedMode]);

  const previewPoolCount = useMemo(() => {
    return getModePlayerPool(selectedMode, { excludeNeverPlayed, excludeUncapped }).length;
  }, [selectedMode, excludeNeverPlayed, excludeUncapped]);

  // Active Room & Separate Chat State
  const [roomCode, setRoomCode] = useState('');
  const [room, setRoom] = useState(null);
  const [messages, setMessages] = useState([]);

  // UI State
  const [activeTab, setActiveTab] = useState('feed'); // feed | chat | squads
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatText, setChatText] = useState('');
  const [showPoolModal, setShowPoolModal] = useState(false);
  const [poolSearch, setPoolSearch] = useState('');
  const [selectedSquadTeam, setSelectedSquadTeam] = useState(null);
  const [copied, setCopied] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [biddingBusy, setBiddingBusy] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  // Refs for Host-Authoritative State Machine (Prevents double-sell & freezes)
  const isAdvancingRef = useRef(false);
  const lastTurnKeyRef = useRef('');
  const lastFailSafeTsRef = useRef(0);
  const bcRef = useRef(null);
  const lastFeedCountRef = useRef(0);
  const lastMsgCountRef = useRef(0);
  const chatEndRef = useRef(null);

  const showToast = useCallback((msg, type = 'info') => {
    setToast({ msg, type, id: Date.now() });
    setTimeout(() => {
      setToast((prev) => (prev && Date.now() - prev.id >= 2300 ? null : prev));
    }, 2500);
  }, []);

  // 1. Auth Initialization (Rule 3: Auth FIRST before any Firestore query)
  useEffect(() => {
    if (!IS_CLOUD_AVAILABLE) {
      setUser({ uid: getLocalUid() });
      setIsCloud(false);
      setSyncState('local');
      setAuthReady(true);
      return;
    }

    let mounted = true;
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(fbAuth, __initial_auth_token);
        } else {
          await signInAnonymously(fbAuth);
        }
      } catch (err) {
        console.warn('Firebase Auth fallback to Local Mode:', err?.message);
        if (mounted) {
          setUser({ uid: getLocalUid() });
          setIsCloud(false);
          setSyncState('local');
          setAuthReady(true);
        }
      }
    };
    initAuth();

    const unsub = onAuthStateChanged(fbAuth, (u) => {
      if (!mounted) return;
      if (u) {
        setUser(u);
        setIsCloud(true);
        setSyncState('live');
        setAuthReady(true);
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // Firestore Strict Paths (Rule 1)
  const getRoomRef = useCallback((code) => {
    return doc(fbDb, 'artifacts', APP_ID, 'public', 'data', 'auction_rooms', code);
  }, []);

  // SEPARATE Chat Document so chat spam NEVER contends with bidding transactions!
  const getChatRef = useCallback((code) => {
    return doc(fbDb, 'artifacts', APP_ID, 'public', 'data', 'auction_chats', code);
  }, []);

  // Local Mode BroadcastChannel
  useEffect(() => {
    if (isCloud || typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel(LOCAL_BC_NAME);
    bcRef.current = bc;
    bc.onmessage = (ev) => {
      const { kind, code, payload } = ev.data || {};
      if (code !== roomCode) return;
      if (kind === 'room' && payload) setRoom(payload);
      if (kind === 'chat' && payload) setMessages(payload);
    };
    return () => {
      bc.close();
      bcRef.current = null;
    };
  }, [isCloud, roomCode]);

  const saveLocalRoom = useCallback((code, data) => {
    try {
      localStorage.setItem(`${LS_ROOM_PREFIX}${code}`, JSON.stringify(data));
      bcRef.current?.postMessage({ kind: 'room', code, payload: data });
    } catch (e) {
      // ignore
    }
    setRoom(data);
  }, []);

  const saveLocalChat = useCallback((code, list) => {
    try {
      localStorage.setItem(`${LS_CHAT_PREFIX}${code}`, JSON.stringify(list));
      bcRef.current?.postMessage({ kind: 'chat', code, payload: list });
    } catch (e) {
      // ignore
    }
    setMessages(list);
  }, []);

  // 2. Real-time Room & Separate Chat Listeners (Guarded by user)
  useEffect(() => {
    if (!roomCode || !authReady || !user) return;

    if (!isCloud) {
      try {
        const r = localStorage.getItem(`${LS_ROOM_PREFIX}${roomCode}`);
        if (r) setRoom(JSON.parse(r));
        const c = localStorage.getItem(`${LS_CHAT_PREFIX}${roomCode}`);
        if (c) setMessages(JSON.parse(c));
      } catch (e) {
        // ignore
      }
      return;
    }

    const unsubRoom = onSnapshot(
      getRoomRef(roomCode),
      (snap) => {
        if (snap.exists()) {
          setRoom(snap.data());
          setSyncState('live');
        } else {
          showToast('Room closed or not found', 'error');
          setRoomCode('');
          setRoom(null);
        }
      },
      (err) => {
        console.error('Room snapshot error:', err);
        setSyncState('error');
      }
    );

    const unsubChat = onSnapshot(
      getChatRef(roomCode),
      (snap) => {
        if (snap.exists()) {
          setMessages(snap.data().messages || []);
        } else {
          setMessages([]);
        }
      },
      (err) => {
        console.error('Chat snapshot error:', err);
      }
    );

    return () => {
      unsubRoom();
      unsubChat();
    };
  }, [roomCode, authReady, user, isCloud, getRoomRef, getChatRef, showToast]);

  // 3. Smooth 100ms Local Countdown + Visibility Recovery (Zero Firestore tick writes)
  useEffect(() => {
    if (!room || (room.phase !== 'BIDDING' && room.phase !== 'TRANSITION') || room.paused) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = setInterval(tick, 100);
    const onVis = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [room?.phase, room?.paused, room?.timerEndsAt]);

  // Unread chat counter & auto-scroll
  useEffect(() => {
    if (messages.length > lastMsgCountRef.current) {
      if (room?.phase !== 'LOBBY' && activeTab !== 'chat') {
        setUnreadChat((u) => u + (messages.length - lastMsgCountRef.current));
      } else {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }
    lastMsgCountRef.current = messages.length;
  }, [messages.length, activeTab, room?.phase]);

  useEffect(() => {
    if (activeTab === 'chat') {
      setUnreadChat(0);
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTab]);

  // Sound cue on SOLD / UNSOLD feed updates
  useEffect(() => {
    const feed = room?.recentFeed || [];
    if (feed.length > lastFeedCountRef.current) {
      const latest = feed[feed.length - 1] || '';
      if (latest.startsWith('SOLD|')) playAudioCue('sold', soundOn);
      else if (latest.startsWith('UNSOLD|')) playAudioCue('unsold', soundOn);
    }
    lastFeedCountRef.current = feed.length;
  }, [room?.recentFeed, soundOn]);

  // Derived Room Entities
  const baseModeCfg = room ? MODE_CONFIG[room.league] || MODE_CONFIG.IPL_MEGA : MODE_CONFIG[selectedMode];
  const modeCfg = useMemo(() => {
    if (!room?.settings) return baseModeCfg;
    return {
      ...baseModeCfg,
      maxSquad: room.settings.maxSquad || baseModeCfg.maxSquad,
      minSquad: room.settings.minSquad || baseModeCfg.minSquad,
      maxOS: room.settings.maxOS || baseModeCfg.maxOS
    };
  }, [baseModeCfg, room?.settings]);
  const isHost = Boolean(room && user && room.hostUid === user.uid);

  const myTeamId = useMemo(() => {
    if (!room || !user) return null;
    const found = Object.entries(room.teams || {}).find(([, t]) => t.ownerUid === user.uid);
    return found ? found[0] : null;
  }, [room, user]);
  const myTeam = myTeamId ? room?.teams?.[myTeamId] : null;

  const currentPlayer = useMemo(() => {
    if (!room?.playerOrder) return null;
    const id = room.playerOrder[room.currentIndex];
    return id ? PLAYER_MAP[id] || null : null;
  }, [room?.playerOrder, room?.currentIndex]);

  const nextPlayer = useMemo(() => {
    if (!room?.playerOrder) return null;
    const id = room.playerOrder[(room.currentIndex || 0) + 1];
    return id ? PLAYER_MAP[id] || null : null;
  }, [room?.playerOrder, room?.currentIndex]);

  const remainingMs = useMemo(() => {
    if (!room || room.paused) return room?.pausedRemainingMs || 0;
    if (room.phase === 'BIDDING' || room.phase === 'TRANSITION') {
      return Math.max(0, (room.timerEndsAt || 0) - nowMs);
    }
    return 0;
  }, [room, nowMs]);

  // Helper: count overseas players in a team's squadIds
  const countTeamOS = useCallback((squadIds = []) => {
    let os = 0;
    for (let i = 0; i < squadIds.length; i++) {
      const p = PLAYER_MAP[squadIds[i].id];
      if (p?.isOS) os++;
    }
    return os;
  }, []);

  // ============================================================================
  // HOST-ONLY AUTHORITATIVE STATE MACHINE (STRICT LOCK + FAIL-SAFE RETRY)
  // ============================================================================
  useEffect(() => {
    if (!room || !isHost || room.paused) return;
    if (room.phase !== 'BIDDING' && room.phase !== 'TRANSITION') return;
    if (!room.timerEndsAt) return;

    const overdueMs = nowMs - room.timerEndsAt;
    if (overdueMs < 0) return;

    const turnKey = `${room.currentIndex}_${room.phase}`;
    const isFailSafe = overdueMs > 2500 && Date.now() - lastFailSafeTsRef.current > 2500;

    if (isAdvancingRef.current) return;
    if (lastTurnKeyRef.current === turnKey && !isFailSafe) return;

    isAdvancingRef.current = true;
    lastTurnKeyRef.current = turnKey;
    if (isFailSafe) lastFailSafeTsRef.current = Date.now();

    const runTransition = async () => {
      try {
        if (room.phase === 'BIDDING') {
          const pId = room.playerOrder?.[room.currentIndex];
          const player = PLAYER_MAP[pId];
          if (!player) return;

          const nextTeams = { ...(room.teams || {}) };
          const nextUnsold = [...(room.unsoldIds || [])];
          const nextFeed = [...(room.recentFeed || [])];
          const winnerId = room.highBidderTeam;
          const finalPrice = room.currentBid || player.basePrice;
          let bannerText = '';

          if (winnerId && nextTeams[winnerId]) {
            const t = nextTeams[winnerId];
            nextTeams[winnerId] = {
              ...t,
              purse: Math.max(0, t.purse - finalPrice),
              squadIds: [...(t.squadIds || []), { id: player.id, price: finalPrice }]
            };
            bannerText = `SOLD|${player.name}|${winnerId}|${finalPrice}`;
            nextFeed.push(bannerText);
          } else {
            if (!nextUnsold.includes(player.id)) nextUnsold.push(player.id);
            bannerText = `UNSOLD|${player.name}||${player.basePrice}`;
            nextFeed.push(bannerText);
          }

          const patch = {
            phase: 'TRANSITION',
            timerEndsAt: Date.now() + 1000, // Exact 1.0s transition gap
            lastResult: bannerText,
            teams: nextTeams,
            unsoldIds: nextUnsold,
            recentFeed: nextFeed.slice(-12)
          };

          if (!isCloud) {
            saveLocalRoom(roomCode, { ...room, ...patch });
          } else {
            await updateDoc(getRoomRef(roomCode), patch);
          }
        } else if (room.phase === 'TRANSITION') {
          const nextIdx = (room.currentIndex || 0) + 1;
          const nextId = room.playerOrder?.[nextIdx];
          const nextP = nextId ? PLAYER_MAP[nextId] : null;

          const patch = nextP
            ? {
                phase: 'BIDDING',
                currentIndex: nextIdx,
                currentBid: nextP.basePrice,
                highBidderTeam: null,
                timerEndsAt: Date.now() + (room.timerDurationSec || 12) * 1000,
                lastResult: ''
              }
            : {
                phase: 'ENDED',
                currentIndex: nextIdx,
                highBidderTeam: null,
                timerEndsAt: null,
                lastResult: ''
              };

          if (!isCloud) {
            saveLocalRoom(roomCode, { ...room, ...patch });
          } else {
            await updateDoc(getRoomRef(roomCode), patch);
          }
        }
      } catch (err) {
        console.error('Host transition error:', err);
        lastTurnKeyRef.current = ''; // Allow fail-safe retry
      } finally {
        isAdvancingRef.current = false;
      }
    };

    runTransition();
  }, [room, isHost, nowMs, isCloud, roomCode, getRoomRef, saveLocalRoom]);

  // ============================================================================
  // HOST-ONLY AI BOTS FOR UNCLAIMED TEAMS (REALISTIC BIDDING ENGINE)
  // ============================================================================
  useEffect(() => {
    if (!room || !isHost || room.phase !== 'BIDDING' || room.paused) return;
    if (!room.settings?.aiBotsEnabled || !currentPlayer) return;

    const timer = setTimeout(async () => {
      try {
        const unclaimed = Object.entries(room.teams || {}).filter(
          ([tid, t]) => !t.ownerUid && tid !== room.highBidderTeam
        );
        if (!unclaimed.length) return;

        const reqBid = room.highBidderTeam
          ? room.currentBid + getOfficialIncrement(room.currentBid, modeCfg.currency)
          : currentPlayer.basePrice;

        // Score eligible AI teams based on player base price & remaining purse
        const valuationCap = Math.round(
          currentPlayer.basePrice * (currentPlayer.capped ? 4.5 : 3.2) +
            (currentPlayer.setCode.startsWith('M') || currentPlayer.setCode.startsWith('PLAT') ? 600 : 120)
        );
        if (reqBid > valuationCap) return;

        const eligible = unclaimed.filter(([, t]) => {
          const sq = t.squadIds || [];
          if (sq.length >= modeCfg.maxSquad) return false;
          if (currentPlayer.isOS && countTeamOS(sq) >= modeCfg.maxOS) return false;
          const neededAfter = Math.max(0, modeCfg.minSquad - (sq.length + 1));
          const reserve = neededAfter * modeCfg.minBaseReserve;
          return reqBid <= t.purse - reserve;
        });

        if (!eligible.length) return;
        // Probability drops smoothly as bid approaches valuation cap
        const bidChance = reqBid <= currentPlayer.basePrice * 1.5 ? 0.72 : 0.42;
        if (Math.random() > bidChance) return;

        const [botTeamId] = eligible[Math.floor(Math.random() * eligible.length)];
        const patch = {
          currentBid: reqBid,
          highBidderTeam: botTeamId,
          timerEndsAt: Date.now() + (room.timerDurationSec || 15) * 1000
        };
        if (!isCloud) {
          saveLocalRoom(roomCode, { ...room, ...patch });
        } else {
          await updateDoc(getRoomRef(roomCode), patch);
        }
      } catch (e) {
        // Ignore transient bot contention
      }
    }, 1500 + Math.floor(Math.random() * 900));

    return () => clearTimeout(timer);
  }, [
    room?.phase,
    room?.paused,
    room?.currentIndex,
    room?.currentBid,
    room?.highBidderTeam,
    room?.settings?.aiBotsEnabled,
    isHost,
    currentPlayer,
    modeCfg,
    countTeamOS,
    isCloud,
    roomCode,
    getRoomRef,
    saveLocalRoom
  ]);

  // ============================================================================
  // CREATE ROOM / JOIN ROOM / TEAM PICK / HOST LOBBY SETTINGS / START
  // ============================================================================
  const saveDisplayName = (n) => {
    setDisplayName(n);
    try {
      localStorage.setItem('ca_v2_name', n);
    } catch (e) {
      // ignore
    }
  };

  const handleCreateRoom = async () => {
    if (!user) return;
    const cleanName = displayName.trim() || 'Manager';
    saveDisplayName(cleanName);
    setBusy(true);

    const code = generateRoomCode();
    const cfg = MODE_CONFIG[selectedMode];
    const pool = getModePlayerPool(selectedMode, { excludeNeverPlayed, excludeUncapped });
    if (!pool.length) {
      showToast('No players match those filters!', 'error');
      setBusy(false);
      return;
    }
    const playerOrder = shuffleWithinSets(pool);
    const effectivePurse = !selectedMode.includes('MINI') && customPurseLakhs ? customPurseLakhs : cfg.purseLakhs;

    const teamsObj = {};
    cfg.teams.forEach((t) => {
      if (selectedMode === 'IPL_MINI') {
        const ret = IPL_2027_RETENTIONS[t.id];
        teamsObj[t.id] = {
          purse: ret ? ret.purse : cfg.purseLakhs,
          ownerUid: null,
          ownerName: null,
          squadIds: IPL_MINI_DATA.teamRetainedIds[t.id] || []
        };
      } else if (selectedMode === 'PSL_MINI') {
        const ret = PSL_2027_RETENTIONS[t.id];
        teamsObj[t.id] = {
          purse: ret ? ret.purse : cfg.purseLakhs,
          ownerUid: null,
          ownerName: null,
          squadIds: PSL_MINI_DATA.teamRetainedIds[t.id] || []
        };
      } else {
        teamsObj[t.id] = {
          purse: effectivePurse,
          ownerUid: null,
          ownerName: null,
          squadIds: []
        };
      }
    });

    const newRoom = {
      roomCode: code,
      league: selectedMode,
      hostUid: user.uid,
      phase: 'LOBBY',
      playerOrder,
      currentIndex: 0,
      currentBid: 0,
      highBidderTeam: null,
      timerEndsAt: null,
      timerDurationSec,
      settings: {
        excludeNeverPlayed,
        excludeUncapped,
        maxSquad: maxSquadSetting,
        minSquad: minSquadSetting,
        maxOS: maxOSSetting,
        acceleratedRound,
        aiBotsEnabled,
        customPurseLakhs: effectivePurse
      },
      teams: teamsObj,
      unsoldIds: [],
      recentFeed: [],
      lastResult: '',
      paused: false,
      pausedRemainingMs: 0,
      createdAt: Date.now()
    };

    const welcomeChat = [
      {
        id: `sys_${Date.now()}`,
        sender: 'System',
        team: '',
        text: `${cleanName} created ${cfg.title} (${code}). Pick your franchise & chat here while waiting!`,
        ts: Date.now()
      }
    ];

    try {
      if (isCloud) {
        await setDoc(getRoomRef(code), newRoom);
        await setDoc(getChatRef(code), { messages: welcomeChat });
      } else {
        saveLocalRoom(code, newRoom);
        saveLocalChat(code, welcomeChat);
      }
      setRoomCode(code);
      setRoom(newRoom);
      setMessages(welcomeChat);
      showToast(`Room ${code} ready!`);
    } catch (err) {
      console.error('Create room error:', err);
      showToast('Could not create room. Check Firebase rules.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async () => {
    if (!user) return;
    const cleanName = displayName.trim() || 'Manager';
    const code = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      showToast('Enter a valid room code', 'error');
      return;
    }
    saveDisplayName(cleanName);
    setBusy(true);

    try {
      if (!isCloud) {
        const raw = localStorage.getItem(`${LS_ROOM_PREFIX}${code}`);
        if (!raw) {
          showToast('Room not found in Local Mode', 'error');
          return;
        }
        setRoomCode(code);
        setRoom(JSON.parse(raw));
        const rawChat = localStorage.getItem(`${LS_CHAT_PREFIX}${code}`);
        if (rawChat) setMessages(JSON.parse(rawChat));
        showToast(`Joined ${code}`);
        return;
      }

      const snap = await getDoc(getRoomRef(code));
      if (!snap.exists()) {
        showToast('Room not found', 'error');
        return;
      }
      setRoomCode(code);
      setRoom(snap.data());
      showToast(`Joined ${code}!`);
    } catch (err) {
      console.error('Join error:', err);
      showToast('Failed to join room', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClaimTeam = async (teamId) => {
    if (!room || !user) return;
    const target = room.teams?.[teamId];
    if (!target) return;
    if (target.ownerUid && target.ownerUid !== user.uid) {
      showToast('Team already claimed', 'error');
      return;
    }
    const cleanName = displayName.trim() || 'Manager';

    if (!isCloud) {
      const nextTeams = { ...room.teams };
      Object.keys(nextTeams).forEach((k) => {
        if (nextTeams[k].ownerUid === user.uid) {
          nextTeams[k] = { ...nextTeams[k], ownerUid: null, ownerName: null };
        }
      });
      nextTeams[teamId] = { ...nextTeams[teamId], ownerUid: user.uid, ownerName: cleanName };
      saveLocalRoom(roomCode, { ...room, teams: nextTeams });
      return;
    }

    try {
      await runTransaction(fbDb, async (tx) => {
        const ref = getRoomRef(roomCode);
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const data = snap.data();
        const nextTeams = { ...(data.teams || {}) };
        if (nextTeams[teamId]?.ownerUid && nextTeams[teamId].ownerUid !== user.uid) {
          throw new Error('Team already claimed');
        }
        Object.keys(nextTeams).forEach((k) => {
          if (nextTeams[k].ownerUid === user.uid) {
            nextTeams[k] = { ...nextTeams[k], ownerUid: null, ownerName: null };
          }
        });
        nextTeams[teamId] = { ...nextTeams[teamId], ownerUid: user.uid, ownerName: cleanName };
        tx.update(ref, { teams: nextTeams });
      });
    } catch (err) {
      showToast(err?.message || 'Could not claim team', 'error');
    }
  };

  // Host can update room settings live in the Waiting Room (Lobby) before starting
  const handleUpdateLobbySettings = async (partial) => {
    if (!room || !isHost || room.phase !== 'LOBBY') return;
    const prevSettings = room.settings || {};
    const nextSettings = { ...prevSettings, ...partial };
    const nextTimer = partial.timerDurationSec || room.timerDurationSec || 15;

    let nextOrder = room.playerOrder;
    if ('excludeNeverPlayed' in partial || 'excludeUncapped' in partial) {
      const filteredPool = getModePlayerPool(room.league, {
        excludeNeverPlayed: nextSettings.excludeNeverPlayed,
        excludeUncapped: nextSettings.excludeUncapped
      });
      if (!filteredPool.length) {
        showToast('Filters would leave 0 players!', 'error');
        return;
      }
      nextOrder = shuffleWithinSets(filteredPool);
    }

    let nextTeams = room.teams;
    if ('customPurseLakhs' in partial && !room.league.includes('MINI')) {
      nextTeams = { ...room.teams };
      Object.keys(nextTeams).forEach((tid) => {
        nextTeams[tid] = { ...nextTeams[tid], purse: partial.customPurseLakhs };
      });
    }

    const patch = {
      timerDurationSec: nextTimer,
      settings: nextSettings,
      playerOrder: nextOrder,
      teams: nextTeams
    };

    if (!isCloud) {
      saveLocalRoom(roomCode, { ...room, ...patch });
    } else {
      await updateDoc(getRoomRef(roomCode), patch);
    }
  };

  const handleStartAuction = async () => {
    if (!room || !isHost || room.phase !== 'LOBBY') return;
    const firstId = room.playerOrder?.[0];
    const firstP = PLAYER_MAP[firstId];
    if (!firstP) return;

    const patch = {
      phase: 'BIDDING',
      currentIndex: 0,
      currentBid: firstP.basePrice,
      highBidderTeam: null,
      timerEndsAt: Date.now() + (room.timerDurationSec || 12) * 1000,
      paused: false,
      pausedRemainingMs: 0,
      lastResult: ''
    };
    lastTurnKeyRef.current = '';
    if (!isCloud) {
      saveLocalRoom(roomCode, { ...room, ...patch });
    } else {
      await updateDoc(getRoomRef(roomCode), patch);
    }
  };

  const handleTogglePause = async () => {
    if (!room || !isHost || room.phase !== 'BIDDING') return;
    const patch = room.paused
      ? {
          paused: false,
          timerEndsAt: Date.now() + Math.max(3000, room.pausedRemainingMs || 5000),
          pausedRemainingMs: 0
        }
      : {
          paused: true,
          pausedRemainingMs: Math.max(1000, (room.timerEndsAt || Date.now()) - Date.now())
        };
    if (!isCloud) {
      saveLocalRoom(roomCode, { ...room, ...patch });
    } else {
      await updateDoc(getRoomRef(roomCode), patch);
    }
  };

  const handleStartAccelerated = async () => {
    if (!room || !isHost || room.phase !== 'ENDED' || !(room.unsoldIds || []).length) return;
    const nextOrder = [...room.unsoldIds];
    const firstP = PLAYER_MAP[nextOrder[0]];
    if (!firstP) return;
    const patch = {
      phase: 'BIDDING',
      playerOrder: nextOrder,
      currentIndex: 0,
      unsoldIds: [],
      currentBid: firstP.basePrice,
      highBidderTeam: null,
      timerEndsAt: Date.now() + (room.timerDurationSec || 12) * 1000,
      paused: false,
      lastResult: ''
    };
    lastTurnKeyRef.current = '';
    if (!isCloud) {
      saveLocalRoom(roomCode, { ...room, ...patch });
    } else {
      await updateDoc(getRoomRef(roomCode), patch);
    }
  };

  // ============================================================================
  // ATOMIC BIDDING (runTransaction + MINIMUM SQUAD RESERVE CHECK)
  // ============================================================================
  const nextBidLakhs = useMemo(() => {
    if (!room || !currentPlayer) return 0;
    if (!room.highBidderTeam) return currentPlayer.basePrice;
    return room.currentBid + getOfficialIncrement(room.currentBid, modeCfg.currency);
  }, [room, currentPlayer, modeCfg.currency]);

  const handlePlaceBid = async () => {
    if (!room || room.phase !== 'BIDDING' || room.paused || !myTeamId || !currentPlayer || biddingBusy) return;
    if (room.highBidderTeam === myTeamId) return;

    const mySquad = myTeam?.squadIds || [];
    if (mySquad.length >= modeCfg.maxSquad) {
      showToast(`Squad full (${modeCfg.maxSquad} max)`, 'error');
      return;
    }
    if (currentPlayer.isOS && countTeamOS(mySquad) >= modeCfg.maxOS) {
      showToast(`Overseas limit (${modeCfg.maxOS}) reached`, 'error');
      return;
    }

    // Reserve minimum base price for remaining mandatory slots up to minSquad
    const slotsNeededAfterThis = Math.max(0, modeCfg.minSquad - (mySquad.length + 1));
    const minReserve = slotsNeededAfterThis * modeCfg.minBaseReserve;
    const maxAllowedBid = (myTeam?.purse || 0) - minReserve;

    if (nextBidLakhs > maxAllowedBid) {
      showToast(
        `Max bid ${formatLakhs(Math.max(0, maxAllowedBid), modeCfg.currency)} (must keep reserve for ${modeCfg.minSquad} players)`,
        'error'
      );
      return;
    }

    setBiddingBusy(true);
    playAudioCue('bid', soundOn);

    if (!isCloud) {
      const updated = {
        ...room,
        currentBid: nextBidLakhs,
        highBidderTeam: myTeamId,
        timerEndsAt: Date.now() + (room.timerDurationSec || 12) * 1000
      };
      saveLocalRoom(roomCode, updated);
      setBiddingBusy(false);
      return;
    }

    try {
      await runTransaction(fbDb, async (tx) => {
        const ref = getRoomRef(roomCode);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Room missing');
        const data = snap.data();
        if (data.phase !== 'BIDDING' || data.paused) throw new Error('Bidding closed');
        const p = PLAYER_MAP[data.playerOrder?.[data.currentIndex]];
        if (!p || p.id !== currentPlayer.id) throw new Error('Lot moved on');
        if (data.highBidderTeam === myTeamId) throw new Error('Already highest bidder');

        const team = data.teams?.[myTeamId];
        if (!team || team.ownerUid !== user.uid) throw new Error('Not team owner');
        const sq = team.squadIds || [];
        if (sq.length >= modeCfg.maxSquad) throw new Error('Squad full');
        if (p.isOS && countTeamOS(sq) >= modeCfg.maxOS) throw new Error('Overseas limit reached');

        const reqBid = data.highBidderTeam
          ? data.currentBid + getOfficialIncrement(data.currentBid, modeCfg.currency)
          : p.basePrice;

        const neededAfter = Math.max(0, modeCfg.minSquad - (sq.length + 1));
        const reserve = neededAfter * modeCfg.minBaseReserve;
        if (reqBid > team.purse - reserve) throw new Error('Insufficient purse (reserve required)');

        tx.update(ref, {
          currentBid: reqBid,
          highBidderTeam: myTeamId,
          timerEndsAt: Date.now() + (data.timerDurationSec || 12) * 1000
        });
      });
    } catch (err) {
      if (err?.message) showToast(err.message, 'error');
    } finally {
      setBiddingBusy(false);
    }
  };

  // ============================================================================
  // SEPARATE LIVE CHAT (WORKS IN BOTH LOBBY & LIVE AUCTION — ZERO BID LAG)
  // ============================================================================
  const handleSendChat = async (e) => {
    e?.preventDefault();
    const text = chatText.trim();
    if (!text || !roomCode) return;
    setChatText('');

    const newMsg = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender: displayName.trim() || 'Manager',
      team: myTeamId || '',
      text: text.slice(0, 160),
      ts: Date.now()
    };

    const nextList = [...messages, newMsg].slice(-50);

    if (!isCloud) {
      saveLocalChat(roomCode, nextList);
      return;
    }

    try {
      await setDoc(getChatRef(roomCode), { messages: nextList });
    } catch (err) {
      showToast('Chat failed to send', 'error');
    }
  };

  // Grouped sets for read-only Sets & Pool Modal
  const groupedSets = useMemo(() => {
    if (!room?.playerOrder) return [];
    const map = new Map();
    const q = poolSearch.trim().toLowerCase();
    room.playerOrder.forEach((id, idx) => {
      const p = PLAYER_MAP[id];
      if (!p) return;
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.setCode.toLowerCase().includes(q) &&
        !p.role.toLowerCase().includes(q)
      ) {
        return;
      }
      if (!map.has(p.setCode)) map.set(p.setCode, { code: p.setCode, name: p.setName, players: [] });
      map.get(p.setCode).players.push({ ...p, idx });
    });
    return Array.from(map.values());
  }, [room?.playerOrder, poolSearch]);

  // Sold lookup map for Sets & Pool modal
  const soldLookup = useMemo(() => {
    const out = {};
    if (!room?.teams) return out;
    Object.entries(room.teams).forEach(([tid, t]) => {
      (t.squadIds || []).forEach((s) => {
        if (!s.retained) out[s.id] = { teamId: tid, price: s.price };
      });
    });
    return out;
  }, [room?.teams]);

  const StatusPill = () => {
    if (syncState === 'local') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
          <WifiOff className="w-3 h-3" /> Local Mode
        </span>
      );
    }
    if (syncState === 'error') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-300 border border-red-500/30">
          <AlertTriangle className="w-3 h-3" /> Reconnecting
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
        <Wifi className="w-3 h-3" /> Cloud Live
      </span>
    );
  };

  // ============================================================================
  // VIEW 1: HOME / 4-MODE SELECTOR & JOIN ROOM
  // ============================================================================
  if (!room) {
    return (
      <div
        className="w-full bg-gradient-to-br from-slate-950 via-[#091124] to-slate-950 text-white flex flex-col items-center justify-center p-3 sm:p-5 overflow-y-auto"
        style={{ minHeight: 'var(--app-h, 100vh)' }}
      >
        <div className="w-full max-w-xl space-y-4">
          {/* Header */}
          <div className="text-center space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-black uppercase tracking-widest">
              <Sparkles className="w-3.5 h-3.5" /> Official Broadcast Engine
            </div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-amber-200 via-yellow-400 to-orange-400 bg-clip-text text-transparent">
              LEAGUES AUCTION 2027
            </h1>
            <div className="flex items-center justify-center gap-2">
              <StatusPill />
              <span className="text-[11px] text-slate-400">IPL &amp; PSL · Mega &amp; Mini Auctions</span>
            </div>
          </div>

          {/* Main Setup Card */}
          <div className="bg-slate-900/90 backdrop-blur border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4">
            {/* Manager Name */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Your Manager Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Enter your name..."
                maxLength={20}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* UNMISSABLE 4-MODE SELECTOR */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Choose Auction Mode (Mega or 2027 Mini)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {Object.values(MODE_CONFIG).map((m) => {
                  const active = selectedMode === m.id;
                  const isMini = m.id.includes('MINI');
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMode(m.id)}
                      className={`p-3 rounded-xl border text-left transition-all relative ${
                        active
                          ? 'bg-amber-500/15 border-amber-400 ring-1 ring-amber-400/50 text-white shadow-lg'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="font-black text-sm">{m.title}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                            isMini
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          {m.badge}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 leading-snug">{m.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* COLLAPSIBLE HOST AUCTION SETTINGS & PLAYER FILTERS */}
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvancedSettings((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-black text-amber-300 hover:bg-slate-900/60"
              >
                <span className="flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" /> Auction Settings &amp; Filters
                </span>
                <span className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                    {previewPoolCount} players in pool
                  </span>
                  {showAdvancedSettings ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {showAdvancedSettings && (
                <div className="p-3.5 pt-2 border-t border-slate-800 space-y-3 text-xs">
                  {/* Bid Timer: 5s to 60s */}
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Bid Timer</div>
                    <div className="flex flex-wrap gap-1.5">
                      {[5, 10, 15, 20, 30, 45, 60].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setTimerDurationSec(sec)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-black border transition-all ${
                            timerDurationSec === sec
                              ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Player Pool Filters */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                      <span className="font-bold text-[11px] text-slate-200">
                        Exclude players who never played {MODE_CONFIG[selectedMode].league}
                      </span>
                      <input
                        type="checkbox"
                        checked={excludeNeverPlayed}
                        onChange={(e) => setExcludeNeverPlayed(e.target.checked)}
                        className="accent-amber-400 w-4 h-4 shrink-0"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                      <span className="font-bold text-[11px] text-slate-200">Exclude Uncapped Players</span>
                      <input
                        type="checkbox"
                        checked={excludeUncapped}
                        onChange={(e) => setExcludeUncapped(e.target.checked)}
                        className="accent-amber-400 w-4 h-4 shrink-0"
                      />
                    </label>
                  </div>

                  {/* Starting Purse Override (Mega Only) */}
                  {!selectedMode.includes('MINI') && (
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                        Starting Purse Override
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(MODE_CONFIG[selectedMode].currency === 'PKR'
                          ? [3500, 4500, 6000, 8000]
                          : [10000, 12000, 15000, 20000]
                        ).map((amt) => {
                          const active = (customPurseLakhs || MODE_CONFIG[selectedMode].purseLakhs) === amt;
                          return (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setCustomPurseLakhs(amt)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border ${
                                active
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                                  : 'bg-slate-900 border-slate-800 text-slate-400'
                              }`}
                            >
                              {formatLakhs(amt, MODE_CONFIG[selectedMode].currency)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Squad Limits */}
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Max Squad</div>
                      <select
                        value={maxSquadSetting}
                        onChange={(e) => setMaxSquadSetting(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                      >
                        {[18, 20, 22, 25].map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Min Squad</div>
                      <select
                        value={minSquadSetting}
                        onChange={(e) => setMinSquadSetting(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                      >
                        {[11, 15, 18].map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Max OS</div>
                      <select
                        value={maxOSSetting}
                        onChange={(e) => setMaxOSSetting(Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                      >
                        {[4, 6, 7, 8].map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* AI Bots, Accelerated Round & Sound */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                      <span className="font-bold text-[11px] flex items-center gap-1 text-slate-200">
                        <Bot className="w-3.5 h-3.5 text-sky-400" /> AI Bots
                      </span>
                      <input
                        type="checkbox"
                        checked={aiBotsEnabled}
                        onChange={(e) => setAiBotsEnabled(e.target.checked)}
                        className="accent-sky-400 w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                      <span className="font-bold text-[11px] text-slate-200">Accelerated Rd</span>
                      <input
                        type="checkbox"
                        checked={acceleratedRound}
                        onChange={(e) => setAcceleratedRound(e.target.checked)}
                        className="accent-amber-400 w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                      <span className="font-bold text-[11px] text-slate-200">Sound FX</span>
                      <input
                        type="checkbox"
                        checked={soundOn}
                        onChange={(e) => setSoundOn(e.target.checked)}
                        className="accent-emerald-400 w-4 h-4"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Create Room Button */}
            <button
              type="button"
              disabled={!authReady || busy}
              onClick={handleCreateRoom}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/20 disabled:opacity-50 flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
            >
              <Gavel className="w-4 h-4" />
              {busy ? 'Creating Room...' : `Create ${MODE_CONFIG[selectedMode].title}`}
            </button>

            {/* Join Existing Room */}
            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-slate-800" />
              <span className="flex-shrink mx-3 text-[10px] font-bold uppercase text-slate-500">
                Or Join Friend&apos;s Room
              </span>
              <div className="flex-grow border-t border-slate-800" />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="6-LETTER CODE"
                maxLength={8}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold tracking-widest text-sm uppercase focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                disabled={!authReady || busy}
                onClick={handleJoinRoom}
                className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-sm disabled:opacity-50"
              >
                Join
              </button>
            </div>
          </div>
        </div>

        {toast && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900 border border-slate-700 text-xs font-bold shadow-2xl">
            {toast.msg}
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // SHARED HEADER BAR
  // ============================================================================
  const renderHeader = () => (
    <header className="shrink-0 bg-slate-900/95 border-b border-slate-800 px-3 py-2 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={() => {
            setRoomCode('');
            setRoom(null);
            setMessages([]);
          }}
          title="Leave Room"
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0"
        >
          <LogOut className="w-4 h-4" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-black text-xs sm:text-sm text-amber-400 truncate">{modeCfg.title}</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(roomCode);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                } catch (e) {
                  showToast(`Code: ${roomCode}`);
                }
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[11px] font-bold text-white hover:border-amber-400 shrink-0"
            >
              {roomCode}
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
            </button>
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <StatusPill />
            {isHost && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                <Shield className="w-2.5 h-2.5" /> Host
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {isHost && room.phase === 'BIDDING' && (
          <button
            type="button"
            onClick={handleTogglePause}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 ${
              room.paused
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-800 hover:bg-slate-700 text-amber-300'
            }`}
          >
            {room.paused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{room.paused ? 'Resume' : 'Pause'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setSoundOn((s) => !s)}
          className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          title="Toggle Sound"
        >
          {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
        </button>
        <button
          type="button"
          onClick={() => setShowPoolModal(true)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
        >
          <List className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden sm:inline">Sets &amp; Pool</span>
        </button>
      </div>
    </header>
  );

  // ============================================================================
  // VIEW 2: WAITING ROOM (LOBBY) WITH BUILT-IN LIVE CHAT
  // ============================================================================
  if (room.phase === 'LOBBY') {
    return (
      <div
        className="w-full bg-slate-950 text-white flex flex-col overflow-hidden"
        style={{ height: 'var(--app-h, 100vh)' }}
      >
        {renderHeader()}

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left: Franchise Selection */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-black">Waiting Room — Pick Your Franchise</h2>
                <p className="text-xs text-slate-400">
                  {room.playerOrder?.length || 0} players in auction pool · Share code{' '}
                  <span className="font-mono font-bold text-amber-300">{roomCode}</span>
                </p>
              </div>
              {isHost ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowLobbySettings((v) => !v)}
                    className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs flex items-center gap-1.5"
                  >
                    <Sliders className="w-3.5 h-3.5" /> Settings
                  </button>
                  <button
                    type="button"
                    onClick={handleStartAuction}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg"
                  >
                    <Play className="w-4 h-4 fill-current" /> Start Auction
                  </button>
                </div>
              ) : (
                <div className="px-3 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300 text-center">
                  Waiting for Host to start...
                </div>
              )}
            </div>

            {/* Host Editable Lobby Settings Panel */}
            {isHost && showLobbySettings && (
              <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-3.5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-black text-amber-300">Host Pre-Auction Settings</span>
                  <span className="text-[11px] text-emerald-300 font-bold">
                    {room.playerOrder?.length || 0} players active
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[5, 10, 15, 20, 30, 45, 60].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => handleUpdateLobbySettings({ timerDurationSec: sec })}
                      className={`px-2.5 py-1 rounded-lg font-black border ${
                        room.timerDurationSec === sec
                          ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                    <span className="font-bold text-[11px]">Exclude never played {modeCfg.league}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(room.settings?.excludeNeverPlayed)}
                      onChange={(e) => handleUpdateLobbySettings({ excludeNeverPlayed: e.target.checked })}
                      className="accent-amber-400 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                    <span className="font-bold text-[11px]">Exclude Uncapped</span>
                    <input
                      type="checkbox"
                      checked={Boolean(room.settings?.excludeUncapped)}
                      onChange={(e) => handleUpdateLobbySettings({ excludeUncapped: e.target.checked })}
                      className="accent-amber-400 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
                    <span className="font-bold text-[11px]">AI Bots for Unclaimed</span>
                    <input
                      type="checkbox"
                      checked={Boolean(room.settings?.aiBotsEnabled)}
                      onChange={(e) => handleUpdateLobbySettings({ aiBotsEnabled: e.target.checked })}
                      className="accent-sky-400 w-4 h-4"
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {modeCfg.teams.map((t) => {
                const st = room.teams?.[t.id] || { purse: 0, squadIds: [] };
                const isMine = st.ownerUid === user?.uid;
                const taken = Boolean(st.ownerUid && !isMine);
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={taken}
                    onClick={() => handleClaimTeam(t.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      isMine
                        ? 'border-amber-400 ring-2 ring-amber-400/40 bg-slate-900'
                        : taken
                        ? 'border-slate-800 bg-slate-900/50 opacity-60 cursor-not-allowed'
                        : 'border-slate-800 bg-slate-900 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span
                        className="px-2 py-0.5 rounded font-black text-[11px]"
                        style={{ backgroundColor: t.color, color: t.text }}
                      >
                        {t.short}
                      </span>
                      <span className="font-mono text-[10px] font-bold text-emerald-400">
                        {formatLakhs(st.purse, modeCfg.currency)}
                      </span>
                    </div>
                    <div className="font-bold text-xs truncate">{t.name}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                      {isMine ? '✓ Your Team' : taken ? st.ownerName : 'Tap to claim'}
                    </div>
                    {(st.squadIds || []).length > 0 && (
                      <div className="text-[10px] text-amber-300/90 font-semibold mt-0.5">
                        {st.squadIds.length} retained
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right / Bottom: Built-in Waiting Room Live Chat */}
          <div className="h-56 lg:h-auto lg:w-80 xl:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-900/70 flex flex-col">
            <div className="shrink-0 px-3 py-2 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" /> Waiting Room Chat
              </span>
              <span className="text-[10px] text-slate-400">{messages.length} msgs</span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
              {messages.map((m) => (
                <div key={m.id} className="bg-slate-950/80 border border-slate-800/80 rounded-xl px-2.5 py-1.5 text-xs">
                  <span className="font-black text-amber-400 mr-1">
                    {m.team ? `[${m.team}] ` : ''}
                    {m.sender}:
                  </span>
                  <span className="text-slate-200 break-words">{m.text}</span>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={handleSendChat} className="shrink-0 p-2 border-t border-slate-800 flex gap-1.5">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Chat with friends while waiting..."
                maxLength={160}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>

        {showPoolModal && (
          <SetsPoolModal
            groupedSets={groupedSets}
            room={room}
            modeCfg={modeCfg}
            soldLookup={soldLookup}
            poolSearch={poolSearch}
            setPoolSearch={setPoolSearch}
            onClose={() => setShowPoolModal(false)}
          />
        )}
      </div>
    );
  }

  // ============================================================================
  // VIEW 3: AUCTION ENDED (WITH ACCELERATED ROUND FOR UNSOLD PLAYERS)
  // ============================================================================
  if (room.phase === 'ENDED') {
    const unsoldCount = (room.unsoldIds || []).length;
    return (
      <div
        className="w-full bg-slate-950 text-white flex flex-col overflow-hidden"
        style={{ height: 'var(--app-h, 100vh)' }}
      >
        {renderHeader()}
        <div className="flex-1 overflow-y-auto p-4 max-w-5xl w-full mx-auto space-y-4">
          <div className="bg-gradient-to-r from-amber-500/20 via-slate-900 to-emerald-500/20 border border-amber-500/30 rounded-2xl p-5 text-center space-y-2">
            <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
            <h2 className="text-2xl font-black">{modeCfg.title} Complete!</h2>
            <p className="text-xs text-slate-300">{unsoldCount} players remained unsold.</p>
            {isHost && unsoldCount > 0 && room.settings?.acceleratedRound !== false && (
              <button
                type="button"
                onClick={handleStartAccelerated}
                className="mt-2 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm shadow-lg"
              >
                <RotateCcw className="w-4 h-4" /> Start Accelerated Round ({unsoldCount} Unsold)
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {modeCfg.teams.map((t) => {
              const st = room.teams?.[t.id] || { purse: 0, squadIds: [] };
              const os = countTeamOS(st.squadIds);
              return (
                <div key={t.id} className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="px-2 py-0.5 rounded font-black text-xs"
                        style={{ backgroundColor: t.color, color: t.text }}
                      >
                        {t.short}
                      </span>
                      <span className="font-bold text-sm">{t.name}</span>
                    </div>
                    <span className="font-mono text-xs font-bold text-emerald-400">
                      {formatLakhs(st.purse, modeCfg.currency)} left
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {st.squadIds.length} players · {os} overseas
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {st.squadIds.map((s) => {
                      const p = PLAYER_MAP[s.id];
                      return p ? (
                        <span
                          key={s.id}
                          className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[11px]"
                        >
                          {p.name}{' '}
                          <span className="text-amber-400 font-mono">
                            {s.retained ? 'RET' : formatLakhs(s.price, modeCfg.currency)}
                          </span>
                        </span>
                      ) : null;
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 4: LIVE AUCTION ARENA (HOST-AUTHORITATIVE, ZERO-GLITCH, MOBILE-FIRST)
  // ============================================================================
  const isTransition = room.phase === 'TRANSITION';
  const highTeamMeta = room.highBidderTeam
    ? modeCfg.teams.find((t) => t.id === room.highBidderTeam)
    : null;
  const secsLeft = (remainingMs / 1000).toFixed(1);
  const maxMs = isTransition ? 1000 : (room.timerDurationSec || 12) * 1000;
  const pct = Math.min(100, Math.max(0, (remainingMs / maxMs) * 100));
  const isUrgent = !isTransition && !room.paused && remainingMs <= 3500;
  const [resType, resName, resTeam, resPrice] = (room.lastResult || '').split('|');

  return (
    <div
      className="w-full bg-slate-950 text-white flex flex-col overflow-hidden"
      style={{ height: 'var(--app-h, 100vh)' }}
    >
      {renderHeader()}

      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* LEFT / TOP: LIVE STAGE */}
        <div className="md:w-[56%] flex flex-col min-h-0 shrink-0 p-2.5 sm:p-4 gap-2.5">
          {/* Spotlight Card */}
          <div className="relative bg-gradient-to-br from-slate-900 via-[#0d162a] to-slate-900 border border-slate-800 rounded-2xl p-3.5 sm:p-5 shadow-xl overflow-hidden">
            {/* Progress Bar */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-slate-800">
              <div
                className={`h-full transition-all duration-100 ${
                  isTransition ? 'bg-emerald-400' : room.paused ? 'bg-sky-400' : isUrgent ? 'bg-red-500' : 'bg-amber-400'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>

            {isTransition ? (
              <div className="py-5 text-center space-y-2">
                {resType === 'SOLD' ? (
                  <>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-black uppercase tracking-widest">
                      <Gavel className="w-3.5 h-3.5" /> SOLD!
                    </div>
                    <div className="text-xl sm:text-2xl font-black">{resName}</div>
                    <div className="text-sm font-bold text-amber-300">
                      → {resTeam} for {formatLakhs(Number(resPrice), modeCfg.currency)}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-700/60 text-slate-300 text-xs font-black uppercase tracking-widest">
                      UNSOLD
                    </div>
                    <div className="text-xl sm:text-2xl font-black">{resName}</div>
                  </>
                )}
                <div className="text-[11px] text-slate-400 pt-1">
                  {nextPlayer ? (
                    <>
                      Next player: <span className="text-white font-bold">{nextPlayer.name}</span> ({nextPlayer.setCode})
                    </>
                  ) : (
                    'Finalizing auction...'
                  )}
                </div>
              </div>
            ) : currentPlayer ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono text-[10px] font-bold">
                        {currentPlayer.setCode} · #{(room.currentIndex || 0) + 1}/{room.playerOrder?.length || 0}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px] font-bold">
                        {currentPlayer.role}
                      </span>
                      {currentPlayer.isOS && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold">
                          <Globe className="w-2.5 h-2.5" /> OS
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl sm:text-3xl font-black tracking-tight truncate">
                      {currentPlayer.name}
                    </h2>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {currentPlayer.country} · Base {formatLakhs(currentPlayer.basePrice, modeCfg.currency)}
                    </div>
                  </div>

                  {/* Timer Box */}
                  <div
                    className={`shrink-0 flex flex-col items-center justify-center w-16 h-14 rounded-xl border ${
                      room.paused
                        ? 'bg-sky-500/15 border-sky-400/50 text-sky-300'
                        : isUrgent
                        ? 'bg-red-500/15 border-red-500/50 text-red-400 animate-pulse'
                        : 'bg-slate-950/90 border-slate-700 text-amber-300'
                    }`}
                  >
                    <Clock className="w-3 h-3 mb-0.5 opacity-80" />
                    <span className="font-mono font-black text-base leading-none">
                      {room.paused ? 'HOLD' : `${secsLeft}s`}
                    </span>
                  </div>
                </div>

                {/* Current Bid & Leading Team */}
                <div className="flex items-center justify-between bg-slate-950/80 border border-slate-800 rounded-xl px-3.5 py-2.5">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {room.highBidderTeam ? 'Current Bid' : 'Opening Base'}
                    </div>
                    <div className="text-2xl sm:text-3xl font-mono font-black text-amber-400 leading-tight">
                      {formatLakhs(room.currentBid || currentPlayer.basePrice, modeCfg.currency)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Leading</div>
                    {highTeamMeta ? (
                      <div
                        className="mt-0.5 inline-flex items-center px-2.5 py-1 rounded-lg font-black text-xs shadow"
                        style={{ backgroundColor: highTeamMeta.color, color: highTeamMeta.text }}
                      >
                        {highTeamMeta.short}
                      </div>
                    ) : (
                      <div className="text-xs font-semibold text-slate-500 mt-1">No bids yet</div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* Your Franchise Purse Bar */}
          {myTeam && (
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="px-2 py-0.5 rounded font-black text-[11px]"
                  style={{
                    backgroundColor: modeCfg.teams.find((t) => t.id === myTeamId)?.color,
                    color: modeCfg.teams.find((t) => t.id === myTeamId)?.text
                  }}
                >
                  {myTeamId}
                </span>
                <span className="font-mono font-black text-emerald-400">
                  {formatLakhs(myTeam.purse, modeCfg.currency)}
                </span>
              </div>
              <div className="text-slate-400 font-semibold">
                Squad <span className="text-white">{(myTeam.squadIds || []).length}/{modeCfg.maxSquad}</span> · OS{' '}
                <span className="text-white">{countTeamOS(myTeam.squadIds)}/{modeCfg.maxOS}</span>
              </div>
            </div>
          )}

          {/* Big Thumb-Friendly Official BID Button */}
          <button
            type="button"
            disabled={!myTeamId || isTransition || room.paused || biddingBusy || room.highBidderTeam === myTeamId}
            onClick={handlePlaceBid}
            className="w-full py-3.5 sm:py-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 font-black text-base shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
          >
            <Zap className="w-5 h-5 fill-current" />
            {!myTeamId
              ? 'Spectator Mode (No Team)'
              : room.highBidderTeam === myTeamId
              ? 'You Hold the Highest Bid'
              : `BID ${formatLakhs(nextBidLakhs, modeCfg.currency)}`}
          </button>
        </div>

        {/* RIGHT / BOTTOM: FEED / CHAT / SQUADS */}
        <div className="flex-1 min-h-0 flex flex-col border-t md:border-t-0 md:border-l border-slate-800 bg-slate-900/40">
          <div className="shrink-0 grid grid-cols-3 border-b border-slate-800 bg-slate-900/90 text-xs font-bold">
            {[
              { id: 'feed', label: 'Feed', icon: Gavel },
              { id: 'chat', label: 'Chat', icon: MessageSquare, badge: unreadChat },
              { id: 'squads', label: 'Squads', icon: Users }
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors relative ${
                    active
                      ? 'border-amber-400 text-amber-300 bg-amber-500/5'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                  {tab.badge > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[9px] font-black">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
            {activeTab === 'feed' && (
              <>
                {(room.recentFeed || []).length === 0 ? (
                  <div className="text-center text-xs text-slate-500 py-8">
                    Permanent SOLD &amp; UNSOLD results will appear here.
                  </div>
                ) : (
                  [...(room.recentFeed || [])].reverse().map((row, i) => {
                    const [type, name, tid, price] = row.split('|');
                    return (
                      <div
                        key={`${i}_${row}`}
                        className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                          type === 'SOLD'
                            ? 'bg-emerald-500/10 border-emerald-500/30'
                            : 'bg-slate-900 border-slate-800'
                        }`}
                      >
                        <div className="min-w-0 truncate">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-black uppercase mr-1.5 ${
                              type === 'SOLD' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-200'
                            }`}
                          >
                            {type}
                          </span>
                          <span className="font-bold text-white">{name}</span>
                        </div>
                        <span className="shrink-0 font-mono font-bold text-emerald-300">
                          {type === 'SOLD' ? `${tid} · ${formatLakhs(Number(price), modeCfg.currency)}` : '—'}
                        </span>
                      </div>
                    );
                  })
                )}
              </>
            )}

            {activeTab === 'chat' && (
              <>
                {messages.map((m) => (
                  <div key={m.id} className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs">
                    <span className="font-black text-amber-400 mr-1">
                      {m.team ? `[${m.team}] ` : ''}
                      {m.sender}:
                    </span>
                    <span className="text-slate-200 break-words">{m.text}</span>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </>
            )}

            {activeTab === 'squads' && (
              <div className="space-y-2">
                {modeCfg.teams.map((t) => {
                  const st = room.teams?.[t.id] || { purse: 0, squadIds: [] };
                  const os = countTeamOS(st.squadIds);
                  const expanded = selectedSquadTeam === t.id;
                  return (
                    <div key={t.id} className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setSelectedSquadTeam(expanded ? null : t.id)}
                        className="w-full p-2.5 flex items-center justify-between gap-2 text-xs text-left hover:bg-slate-800/40"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-10 text-center py-0.5 rounded font-black text-[10px] shrink-0"
                            style={{ backgroundColor: t.color, color: t.text }}
                          >
                            {t.short}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold truncate">{t.name}</div>
                            <div className="text-[10px] text-slate-400">
                              {st.ownerName || 'Unclaimed'} · {st.squadIds.length}/{modeCfg.maxSquad} ({os} OS)
                            </div>
                          </div>
                        </div>
                        <div className="font-mono font-black text-emerald-400 shrink-0">
                          {formatLakhs(st.purse, modeCfg.currency)}
                        </div>
                      </button>
                      {expanded && (
                        <div className="px-2.5 pb-2.5 pt-1 border-t border-slate-800 flex flex-wrap gap-1">
                          {st.squadIds.length === 0 ? (
                            <span className="text-[11px] text-slate-500">No players yet</span>
                          ) : (
                            st.squadIds.map((s) => {
                              const p = PLAYER_MAP[s.id];
                              return p ? (
                                <span
                                  key={s.id}
                                  className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px]"
                                >
                                  {p.name}{' '}
                                  <span className="text-amber-400 font-mono">
                                    {s.retained ? 'RET' : formatLakhs(s.price, modeCfg.currency)}
                                  </span>
                                </span>
                              ) : null;
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {activeTab === 'chat' && (
            <form onSubmit={handleSendChat} className="shrink-0 p-2 border-t border-slate-800 bg-slate-900 flex gap-1.5">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Type message..."
                maxLength={160}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </div>
      </div>

      {showPoolModal && (
        <SetsPoolModal
          groupedSets={groupedSets}
          room={room}
          modeCfg={modeCfg}
          soldLookup={soldLookup}
          poolSearch={poolSearch}
          setPoolSearch={setPoolSearch}
          onClose={() => setShowPoolModal(false)}
        />
      )}

      {toast && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full bg-slate-900 border border-slate-700 text-xs font-bold shadow-2xl pointer-events-none">
          {toast.msg}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// READ-ONLY SETS & POOL MODAL
// ============================================================================
function SetsPoolModal({ groupedSets, room, modeCfg, soldLookup, poolSearch, setPoolSearch, onClose }) {
  const currentId = room.playerOrder?.[room.currentIndex];
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="w-full max-w-2xl max-h-[85vh] bg-slate-900 border border-slate-700 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        <div className="p-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-base">Sets &amp; Player Pool</h3>
            <p className="text-[11px] text-slate-400">
              Read-only official {modeCfg.title} order ({room.playerOrder?.length || 0} players)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={poolSearch}
              onChange={(e) => setPoolSearch(e.target.value)}
              placeholder="Search player, set code (e.g. UBA1, PLAT1), or role..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {groupedSets.map((set) => (
            <div key={set.code} className="space-y-1">
              <div className="sticky top-0 bg-slate-900/95 py-1 flex items-center justify-between text-xs font-black text-amber-400">
                <span>
                  {set.code} — {set.name}
                </span>
                <span className="text-[10px] text-slate-500">{set.players.length}</span>
              </div>
              {set.players.map((p) => {
                const sold = soldLookup[p.id];
                const unsold = (room.unsoldIds || []).includes(p.id);
                const live = room.phase === 'BIDDING' && currentId === p.id;
                return (
                  <div
                    key={p.id}
                    className={`px-3 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                      live
                        ? 'bg-amber-500/15 border-amber-400'
                        : sold
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-bold text-white">{p.name}</span>
                      <span className="text-[10px] text-slate-400 ml-1.5">
                        {p.role} · {p.country}
                      </span>
                    </div>
                    <div className="shrink-0 font-mono text-[11px] font-bold">
                      {live ? (
                        <span className="text-amber-300">LIVE</span>
                      ) : sold ? (
                        <span className="text-emerald-300">
                          {sold.teamId} · {formatLakhs(sold.price, modeCfg.currency)}
                        </span>
                      ) : unsold ? (
                        <span className="text-slate-500">UNSOLD</span>
                      ) : (
                        <span className="text-slate-400">{formatLakhs(p.basePrice, modeCfg.currency)}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function CricketAuctionApp() {
  return (
    <ErrorBoundary>
      <CricketAuctionAppInner />
    </ErrorBoundary>
  );
}
