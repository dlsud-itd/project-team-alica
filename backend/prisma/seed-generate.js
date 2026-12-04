// Realistic demo data: ~1,500 synthetic users, ~18 events, tickets and scan logs.
// Deterministic (fixed RNG seed), so reruns produce the same rows; only the live
// event's scans depend on the clock (nothing is logged after "now").
// Synthetic people all use @example.com, which never delivers mail.

import { DETAILS } from './seed-event-details.js';

const MIN = 60_000;
const NOW = new Date();
const ph = (s) => new Date(`${s.replace(' ', 'T')}:00+08:00`); // Philippine local time

// ---------- deterministic randomness ----------
let seed = 20261205;
const R = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(R() * a.length)];
const chance = (p) => R() < p;
const int = (a, b) => a + Math.floor(R() * (b - a + 1));
const gauss = (m, sd) => m + sd * Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
const poisson = (l) => { let k = 0, p = Math.exp(-l), s = p, u = R(); while (u > s) { k++; p *= l / k; s += p; } return k; };
const weighted = (items, w) => { let r = R() * items.reduce((s, x) => s + w(x), 0); for (const x of items) if ((r -= w(x)) <= 0) return x; return items[items.length - 1]; };
const addMin = (d, m) => new Date(d.getTime() + m * MIN);
const pad = (n, w) => String(n).padStart(w, '0');

function luhn(digits) {
  let sum = 0;
  for (let i = digits.length - 1, dbl = true; i >= 0; i--, dbl = !dbl) {
    let d = Number(digits[i]);
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return String((10 - (sum % 10)) % 10);
}
const usedCodes = new Set();
function ticketCode() {
  for (;;) {
    let d = '';
    for (let i = 0; i < 10; i++) d += int(0, 9);
    const code = `CHK-${d}${luhn(d)}`;
    if (!usedCodes.has(code)) { usedCodes.add(code); return code; }
  }
}

// ---------- reference data ----------
const FIRST_F = ['Andrea','Bea','Kaye','Trisha','Nicole','Janelle','Patricia','Sofia','Grace','Hannah','Camille','Danica','Erika','Francine','Gianna','Isabel','Jasmine','Katrina','Lianne','Mikaela','Nadine','Pauline','Rhea','Samantha','Tricia','Vanessa','Ysabel','Aira','Clarisse','Denise','Ella','Frances','Geraldine','Hazel','Ivy','Joanna','Kristine','Louise','Maxine','Nina','Angelica','Bianca','Cheska','Dianne','Jillian','Krizza','Marielle','Princess','Shaira','Zia'];
const FIRST_M = ['Joshua','Carlo','Rafael','Gabriel','Luis','Marco','Miguel','Paolo','Enzo','Jared','Kevin','Adrian','Benedict','Christian','Daniel','Emmanuel','Francis','Gerald','Ivan','John Paul','Kenneth','Lorenzo','Mark','Nathaniel','Oliver','Patrick','Ramon','Sean','Tristan','Vince','Aldrin','Bryan','Cedric','Dominic','Elijah','Jerome','Justin','Kyle','Lance','Matthew','Neil','Renz','Russel','Timothy','Xavier','Angelo','Bernard','Clyde','Dexter','Jericho'];
const LAST = ['Santos','Reyes','Cruz','Bautista','Ocampo','Garcia','Mendoza','Torres','Tomas','Andrada','Castillo','Flores','Villanueva','Ramos','Navarro','Aquino','Domingo','Fernandez','Salazar','Dela Cruz','Gonzales','Lopez','Rivera','Manalo','Pascual','Soriano','Mercado','Valdez','Gutierrez','Robles','Aguilar','Del Rosario','Ilagan','Perez','Dimaculangan','Magsino','Peralta','Panganiban','Lacson','Sison','Tan','Uy','Lim','Go','Chua','Javier','Cabrera','De Guzman','Morales','Saldana','Bernardo','Evangelista','Galang','Hernandez','Ignacio','Jimenez','Katigbak','Legaspi','Malabanan','Nepomuceno','Ortiz','Quiambao','Roxas','Sarmiento','Tolentino','Umali','Vergara','Zamora','Alvarez','Buenaventura','Carpio','Dizon','Espiritu','Francisco','Gatchalian','Hilario','Laurel','Medina','Natividad','Padilla'];
const COLLEGES = {
  CSCS: 'College of Science and Computer Studies',
  CEAT: 'College of Engineering, Architecture and Technology',
  CBAA: 'College of Business Administration and Accountancy',
  CLAC: 'College of Liberal Arts and Communication',
  COED: 'College of Education',
  CCJE: 'College of Criminal Justice Education',
  CTHM: 'College of Tourism and Hospitality Management',
};
const COLLEGE_WEIGHT = { CSCS: 22, CEAT: 18, CBAA: 20, CLAC: 12, COED: 9, CCJE: 9, CTHM: 10 };
const GUEST_AFFILIATIONS = ['Guest / Imported Attendee', 'Alumni', 'Parent / Guardian', 'Cavite State University', 'Lyceum of the Philippines University – Cavite', 'Emilio Aguinaldo College', 'Lakbay Cloud', 'Mindanao Data Labs'];
const USER_AGENTS = [
  'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 13; Redmi Note 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Linux; Android 14; Pixel 7a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
].map((s) => s.slice(0, 120));

const ADMIN = 'usr-admin-system';
const CAMPUS_ORG = 'usr-organizer-campus';
const DEMO_STAFF = 'usr-staff-station';

// Events made in the UI that we keep (their certificate templates stay) and junk test events we drop.
const KEPT = {
  CSCS: 'evt-cscs-tech-summit',
  COLLOQUIUM: 'evt-research-colloquium',
  FIREWORKS: '90a46d29-8999-4f77-8af9-864cb265b3f1',
  ARTS: 'baad9950-a113-4bed-8fb4-813f729bf820',
  VICTORY: 'e87e45c2-3b6f-4bd4-907f-6978fd2ee7db',
  CLACHELLA: '93661a44-de90-4416-9f5d-7cf8fe35fbf2',
  WRECK: 'f2231584-68d2-49ab-bf90-8d2b9a6dc9b5',
};
const JUNK = [
  'ef5803d3-f0d0-4bb9-9fde-c01029cf1609', // Test
  '44a485da-8f42-4a50-ac55-bfa9977abf07', // Certification Test
  'bf14a308-439f-47d0-9306-9d523be85f16', // Certification Test
  '3941a9e0-2151-4853-b595-22194c51ceae', // Lenard Birthday!
  '5c29d08e-956b-4f92-804d-8e699b51aa5f', // Vasing Chictory 2026
];

// ---------- event specs ----------
// days: PH local [start, end]. Checkpoint keys: slot [HH:MM, HH:MM] (+ day) for sessions,
// after {key, delay:[min,max], p} for flows, at [HH:MM...] for timed booths (meals), w = booth popularity.
const EVENTS = [
  {
    id: 'evt-career-fair-2026', title: 'DLSU-D Career & Internship Fair 2026', slug: 'career-internship-fair-2026',
    venueName: 'Ugnayang La Salle Gymnasium', category: 'Club / Org Fair', tags: ['Careers', 'Internship', 'Networking'],
    days: [['2026-10-21 09:00', '2026-10-21 17:00']], capacity: 1200, fill: 0.82, show: 0.8, walkIns: true,
    arr: [100, 110], stay: [150, 60], boothVisits: 4, coOrg: 'usr-gen-org-cdc',
    cps: [
      { key: 'gate', name: 'ULS Main Doors', location: 'Gym East Entrance', type: 'MAIN_ENTRY' },
      { key: 'resume', name: 'Resume Clinic', location: 'Gym Lobby', after: { key: 'gate', delay: [5, 60], p: 0.35 } },
      { key: 'talk1', name: 'Talk: Landing Your First Internship', location: 'AVR 1', type: 'SESSION', reqMain: true, slot: ['10:00', '11:00'], p: 0.45 },
      { key: 'talk2', name: 'Talk: Salary & Offers 101', location: 'AVR 1', type: 'SESSION', reqMain: true, slot: ['14:00', '15:00'], p: 0.35 },
      ...['Lakbay Cloud', 'Mindanao Data Labs', 'Sinag Energy', 'Bantay Health', 'Kalye Logistics', 'Tala Bank', 'Habi Retail Group', 'Parola Media']
        .map((n, i) => ({ key: `emp${i}`, name: `${n} Booth`, location: `Gym Floor ${String.fromCharCode(65 + (i >> 2))}${(i % 4) + 1}`, multi: true, w: 1 + ((i * 7) % 5) / 2 })),
      { key: 'exit', name: 'Exit — West Doors', location: 'Gym West Entrance', type: 'EXIT', p: 0.5 },
    ],
  },
  {
    id: 'evt-blood-drive-2026', title: 'Red Cross Youth Blood Donation Drive', slug: 'red-cross-youth-blood-drive-2026',
    venueName: 'Gregoria Montoya Hall, Lobby', category: 'Meetup', tags: ['Community', 'Health', 'Volunteer'],
    days: [['2026-10-08 08:00', '2026-10-08 15:00']], capacity: 300, fill: 0.7, show: 0.78, walkIns: true,
    arr: [180, 110], stay: [90, 20], boothVisits: 0, coOrg: 'usr-gen-org-redcross',
    cps: [
      { key: 'gate', name: 'Donor Registration', location: 'GMH Lobby', type: 'MAIN_ENTRY' },
      { key: 'screen', name: 'Medical Screening', location: 'GMH Room 101', reqMain: true, after: { key: 'gate', delay: [5, 25], p: 0.97 } },
      { key: 'donate', name: 'Donation Bay', location: 'GMH Room 102', reqMain: true, after: { key: 'screen', delay: [10, 35], p: 0.72 } },
      { key: 'snack', name: 'Recovery & Snacks', location: 'GMH Lobby', after: { key: 'donate', delay: [12, 20], p: 0.95 } },
    ],
  },
  {
    id: 'evt-cybersec-seminar-2026', title: 'Cybersecurity Awareness Seminar: Phishing to Passkeys', slug: 'cybersecurity-awareness-seminar-2026',
    venueName: 'Julian Felipe Hall, AVR', category: 'Seminar / Lecture', tags: ['Security', 'Tech', 'Students'], college: 'CSCS',
    days: [['2026-11-06 13:00', '2026-11-06 17:00']], capacity: 250, fill: 0.9, show: 0.78, arr: [12, 18], boothVisits: 0,
    cps: [
      { key: 'gate', name: 'JFH AVR Entrance', location: 'JFH 2F', type: 'MAIN_ENTRY' },
      { key: 'talk1', name: 'Talk 1: Phishing in the Wild', location: 'JFH AVR', type: 'SESSION', reqMain: true, slot: ['13:30', '14:45'], p: 0.92 },
      { key: 'talk2', name: 'Talk 2: Passkeys and the End of Passwords', location: 'JFH AVR', type: 'SESSION', reqMain: true, slot: ['15:00', '16:15'], p: 0.82 },
      { key: 'exit', name: 'AVR Exit', location: 'JFH 2F', type: 'EXIT', p: 0.6 },
    ],
  },
  {
    id: KEPT.CSCS, keep: true, college: 'CSCS',
    days: [['2026-11-14 08:00', '2026-11-14 17:00'], ['2026-11-15 08:00', '2026-11-15 17:00']],
    capacity: 400, fill: 0.92, show: 0.85, arr: [25, 35], boothVisits: 2.5, secondDay: 0.65,
    cps: [
      { id: 'chk-cscs-tech-summit-2026-gate', key: 'gate' },
      { id: 'chk-cscs-tech-summit-2026-swag', key: 'swag', after: { key: 'gate', delay: [2, 15], p: 0.92 } },
      { id: 'chk-cscs-tech-summit-2026-keynote', key: 'keynote', slot: ['09:00', '10:30'], p: 0.85 },
      { id: 'chk-cscs-tech-summit-2026-workshop', key: 'workshop', slot: ['13:00', '15:00'], p: 0.45 },
      { id: 'chk-cscs-tech-summit-2026-expo', key: 'expo', w: 2 },
      // Sub-booths are flattened into ordinary booths.
      { id: 'chk-cscs-tech-summit-2026-booth-a', key: 'boothA', name: 'Team Kalinga Booth', location: 'Gym Lobby A1' },
      { id: 'chk-cscs-tech-summit-2026-booth-b', key: 'boothB', name: 'Team Bayanihan Booth', location: 'Gym Lobby A2' },
    ],
  },
  {
    id: 'evt-intramurals-2026', title: 'Intramurals 2026 Opening Ceremony', slug: 'intramurals-2026-opening',
    venueName: 'DLSU-D Grandstand', category: 'Tournament', tags: ['Sports', 'Intramurals', 'Campus'],
    days: [['2026-11-23 07:00', '2026-11-23 12:00']], capacity: 1500, fill: 0.78, show: 0.88, arr: [-5, 18], boothVisits: 1.4,
    organizer: 'usr-gen-org-sports',
    cps: [
      { key: 'gateN', name: 'Grandstand North Gate', location: 'Grandstand North', type: 'MAIN_ENTRY', w: 3 },
      { key: 'gateS', name: 'Grandstand South Gate', location: 'Grandstand South', type: 'MAIN_ENTRY', w: 2 },
      { key: 'parade', name: 'Parade Assembly', location: 'Oval Track', type: 'SESSION', reqMain: true, slot: ['07:15', '08:00'], p: 0.6 },
      { key: 'program', name: 'Opening Program & Oath of Sportsmanship', location: 'Grandstand Stage', type: 'SESSION', reqMain: true, slot: ['08:30', '10:30'], p: 0.85 },
      { key: 'water', name: 'Hydration Station', location: 'Grandstand Concourse', multi: true, w: 3 },
      { key: 'merch', name: 'College Merch Booth', location: 'Grandstand Concourse', multi: true, w: 2 },
      { key: 'aid', name: 'First Aid Tent', location: 'Oval Track Side', multi: true, w: 0.3 },
    ],
  },
  {
    id: 'evt-campus-hackathon', title: 'Campus Hackathon: Build for Good', slug: 'campus-hackathon-build-for-good',
    venueName: 'Paulo Borgia Hall, Innovation Lab', category: 'Hackathon', tags: ['Coding', '24-Hour', 'Social Impact'], college: 'CSCS',
    days: [['2026-11-28 08:00', '2026-11-29 08:00']], capacity: 120, fill: 0.95, show: 0.93, arr: [8, 15], boothVisits: 2,
    coOrg: 'usr-gen-org-cscs',
    cps: [
      { key: 'gate', name: 'PBH Lobby Check-in', location: 'PBH Ground Floor', type: 'MAIN_ENTRY' },
      { key: 'opening', name: 'Opening & Problem Reveal', location: 'Innovation Lab', type: 'SESSION', reqMain: true, slot: ['08:30', '09:30'], p: 0.95 },
      { key: 'mentor', name: 'Mentor Desk', location: 'Innovation Lab Corner', multi: true, w: 1 },
      { key: 'meal', name: 'Meal Station', location: 'PBH Pantry', multi: true, at: ['12:00', '18:30', '00:00', '06:00'], p: 0.85 },
      { key: 'pitch', name: 'Final Pitching', location: 'Innovation Lab', type: 'SESSION', reqMain: true, slot: ['06:30', '08:00'], p: 0.92 },
    ],
  },
  {
    id: KEPT.FIREWORKS, keep: true,
    patch: { venueName: 'DLSU-D Grandstand' },
    capacity: 500,
    days: [['2026-11-30 19:00', '2026-11-30 23:00']], fill: 0.86, show: 0.84, arr: [55, 40], boothVisits: 2,
    cps: [
      { id: 'de36b933-cd51-454d-b656-1f1bd9d4c1c5', key: 'gate', name: 'Grandstand Gate 3', location: 'Grandstand North' },
      { id: 'bf59da6a-040f-406f-a238-11e0314915db', key: 'food', name: 'Food Bazaar', location: 'Grandstand Concourse', w: 3 },
      { id: '0e0e057f-c477-4b54-ad3a-f17c71274b5b', key: 'bubble', name: 'Bubble Booth', location: "Kids' Corner" },
      { id: '0bd4b440-22c7-47e1-b1bd-2673fdd1d73f', key: 'candy', name: 'Candy Booth', location: "Kids' Corner" },
    ],
  },
  {
    id: KEPT.ARTS, keep: true,
    patch: {
      venueName: 'Ugnayang La Salle', category: 'Cultural Showcase', tags: ['Arts', 'Music', 'Socials'],
    },
    days: [['2026-12-02 10:00', '2026-12-02 18:00']], capacity: 800, fill: 0.72, show: 0.8, arr: [120, 100], stay: [140, 50], boothVisits: 3.2,
    cps: [
      { id: '8c7ab37d-ad4a-47b8-b3f6-a2f0afa71eca', key: 'gate', name: 'ULS Main Doors', location: 'ULS Lobby' },
      { id: '2675781b-b876-4212-bbeb-59ff640b4c9d', key: 'paint', name: 'Painting Booth', location: 'ULS Hall A', w: 2 },
      { id: 'c132b366-fe29-4c9e-8b94-6830197b02df', key: 'face', name: 'Face Painting Booth', location: 'ULS Hall D', w: 2 },
      { id: '2c17cba5-d2a4-4685-b287-fad6b26f204b', key: 'puzzle', name: 'Puzzle & Board Games', location: 'ULS Hall C' },
      { id: 'ee70ad78-ff01-47ea-86b6-2e3d921841a2', key: 'story', name: 'Storytelling Corner', location: 'ULS Hall B' },
      { id: '2d4e6dda-6731-4612-afd1-46504164076d', key: 'dance', name: 'K-Pop Dance Corner', location: 'ULS Hall E', w: 2 },
    ],
  },
  {
    // The demo event: live on Dec 5. Scans are only generated up to the moment the seed runs.
    id: 'evt-cscs-week-2026', title: 'CSCS Week 2026: Innovation Expo', slug: 'cscs-week-2026-innovation-expo',
    venueName: 'Ugnayang La Salle Gymnasium', category: 'Expo / Showcase', tags: ['Expo', 'Capstone', 'AI', 'Startups'], college: 'CSCS',
    days: [['2026-12-05 08:00', '2026-12-05 17:00']], capacity: 800, fill: 0.92, show: 0.86, walkIns: true,
    arr: [35, 45], stay: [300, 110], boothVisits: 3.5, coOrg: 'usr-gen-org-cscs', realUsers: true,
    cps: [
      { key: 'gate1', name: 'Main Entrance — East Doors', location: 'Gym East Entrance', type: 'MAIN_ENTRY', w: 3, demoStaff: true },
      { key: 'gate2', name: 'Side Entrance — Parking Lot', location: 'Gym South Entrance', type: 'MAIN_ENTRY', w: 1.4 },
      { key: 'kit', name: 'Welcome Kit Desk', location: 'Gym Lobby', reqMain: true, after: { key: 'gate', delay: [1, 12], p: 0.9 } },
      { key: 'keynote', name: 'Opening Keynote: AI on the Ground', location: 'Main Floor Stage', type: 'SESSION', reqMain: true, slot: ['09:00', '10:30'], p: 0.8, cert: true, demoStaff: true },
      { key: 'panel', name: 'Industry Panel: Your First Tech Job', location: 'Main Floor Stage', type: 'SESSION', reqMain: true, slot: ['10:45', '12:00'], p: 0.5 },
      { key: 'workshop', name: 'Hands-on: Building with LLM APIs', location: 'AVR 1', type: 'SESSION', reqMain: true, slot: ['13:00', '15:00'], p: 0.35 },
      { key: 'pitch', name: 'Startup Pitch Battle', location: 'Main Floor Stage', type: 'SESSION', reqMain: true, slot: ['15:15', '16:45'], p: 0.5 },
      { key: 'rowA', name: 'Capstone Row A — Health Tech', location: 'Gym Floor A', multi: true, w: 2, cert: true },
      { key: 'rowB', name: 'Capstone Row B — Smart Campus', location: 'Gym Floor B', multi: true, w: 2 },
      { key: 'rowC', name: 'Capstone Row C — FinTech & Commerce', location: 'Gym Floor C', multi: true, w: 1.6 },
      { key: 'robot', name: 'Robotics Arena', location: 'Gym Floor D', multi: true, w: 2.4 },
      { key: 'lakbay', name: 'Partner Booth — Lakbay Cloud', location: 'Gym Lobby P1', multi: true, w: 1.2 },
      { key: 'mdl', name: 'Partner Booth — Mindanao Data Labs', location: 'Gym Lobby P2', multi: true, w: 1 },
      { key: 'photo', name: 'Photo Wall', location: 'Gym Lobby', multi: true, w: 1.5 },
      { key: 'exit', name: 'Exit — East Doors', location: 'Gym East Entrance', type: 'EXIT', p: 0.55 },
    ],
  },
  {
    id: KEPT.COLLOQUIUM, keep: true,
    days: [['2026-12-05 13:00', '2026-12-05 17:00']], capacity: 150, fill: 0.88, show: 0.85, arr: [10, 15],
    cps: [
      { id: 'chk-undergraduate-research-colloquium-gate', key: 'gate' },
      { id: 'chk-undergraduate-research-colloquium-panel-a', key: 'a', slot: ['13:30', '15:30'], p: 0.65 },
      { id: 'chk-undergraduate-research-colloquium-panel-b', key: 'b', slot: ['15:00', '17:00'], p: 0.55 },
    ],
  },
  {
    id: KEPT.VICTORY, keep: true,
    patch: {
      tags: ['Orientation', 'Athletics', 'Students'],
    },
    days: [['2026-12-05 12:00', '2026-12-05 17:00']], capacity: 125, fill: 0.84, show: 0.88, arr: [5, 15], boothVisits: 0,
    cps: [
      { id: '0bf21764-afea-4673-b6d3-935e357bdf33', key: 'gate', name: 'PBH 208 Entrance', location: 'PBH 2F Hallway' },
      { id: '63910b9b-9925-4aa3-9dca-f829766852a9', key: 'stamp', name: 'Stamps', location: 'Table #1 · PBH 207', at: ['16:00'], p: 0.9 },
    ],
  },
  {
    id: 'evt-officers-workshop', title: 'Student Officers Leadership Workshop', slug: 'student-officers-leadership-workshop',
    venueName: 'Aklatang Emilio Aguinaldo, Seminar Room', category: 'Workshop', tags: ['Leadership', 'Student Org'],
    days: [['2026-12-08 09:00', '2026-12-08 16:00']], capacity: 40, fill: 0.9, isPrivate: true, coOrg: 'usr-gen-org-osa',
    cps: [{ key: 'gate', name: 'Seminar Room Door', location: 'AEA 3F', type: 'MAIN_ENTRY' }],
  },
  {
    id: 'evt-christmas-bazaar-2026', title: 'Paskong Patriots Christmas Bazaar', slug: 'paskong-patriots-christmas-bazaar',
    venueName: 'DLSU-D Food Square', category: 'Mixer / Social', tags: ['Christmas', 'Food', 'Music'], walkIns: true,
    days: [['2026-12-10 10:00', '2026-12-10 20:00'], ['2026-12-11 10:00', '2026-12-11 20:00']], capacity: 2000, fill: 0.34,
    cps: [
      { key: 'gate', name: 'Food Square Arch', location: 'Food Square Entrance', type: 'MAIN_ENTRY' },
      { key: 'raffle', name: 'Raffle Desk', location: 'Food Square Stage', multi: true },
      { key: 'stage', name: 'Acoustic Stage', location: 'Food Square Stage', multi: true },
    ],
  },
  {
    id: 'evt-rejected-bootcamp', title: 'Get Rich Quick Bootcamp', slug: 'get-rich-quick-bootcamp',
    venueName: 'Online', category: 'Seminar / Lecture', tags: ['Finance'], approvalStatus: 'REJECTED',
    days: [['2026-12-12 18:00', '2026-12-12 20:00']], capacity: null, fill: 0, createdAt: '2026-11-20 10:00',
  },
  {
    id: KEPT.CLACHELLA, keep: true,
    patch: {
      venueName: 'DLSU-D Grandstand',
    },
    days: [['2026-12-15 17:00', '2026-12-15 23:10']], capacity: 1000, fill: 0.55,
    cps: [
      { id: 'c87654ea-565f-4704-8ea2-b194dda013e5', key: 'gate', name: 'Grandstand Main Gate', location: 'Grandstand North' },
      { id: '3506f8de-1935-4ac0-9f92-6dfcf691c758', key: 'bracelet', name: 'Bracelet Booth', location: 'Grandstand Concourse A' },
      { id: '989116d3-57a3-48e6-abee-127cdbfdf3a9', key: 'infl', name: 'Inflatables', location: 'Oval Field' },
      { id: '1fb19aac-f666-4593-81be-524461c37482', key: 'merch', name: 'Merch Booth', location: 'Grandstand Concourse B' },
      { id: '5b23816a-2793-4b2d-b87a-e295266ebb6d', key: 'anek', name: 'Anek2x Booth', location: 'Grandstand Concourse C' },
    ],
  },
  {
    id: KEPT.WRECK, keep: true,
    patch: {
      venueName: 'Julian Felipe Hall, AVR', category: 'Hackathon', tags: ['Tech', 'Security', 'CTF'],
    },
    days: [['2026-12-17 12:00', '2026-12-17 17:30']], capacity: 55, fill: 0.9, college: 'CSCS',
    cps: [
      { id: '959d4d6b-fa63-4125-89e0-62d435d809f2', key: 'gate', name: 'JFH AVR Entrance', location: 'JFH 2F' },
      { id: 'ac0615c2-c6eb-4aca-bded-da29048af083', key: 't1', name: 'Challenge Brief Desk', location: 'AVR Front' },
      { id: 'ec631504-6006-4c80-90df-1698039de130', key: 't2', name: 'Mentor Table', location: 'AVR Left Wing' },
      { id: '77e79f0a-6fab-40d8-b492-ab4829a4a4ca', key: 't3', name: 'Hardware Lending', location: 'AVR Back' },
      { id: 'de061ae2-bc66-468a-808c-828239559d4b', key: 't4', name: 'Demo Stage', location: 'AVR Stage' },
      { id: '2b32c093-476f-489a-ae48-301e9043d51f', key: 't5', name: 'Judging Table A', location: 'AVR Right Wing' },
      { id: '0a4508b8-7209-40f7-8b30-b684009d9928', key: 't6', name: 'Judging Table B', location: 'AVR Right Wing' },
    ],
  },
  {
    id: 'evt-esports-cup', title: 'Inter-College Esports Cup', slug: 'inter-college-esports-cup',
    venueName: 'Ugnayang La Salle, Hall B', category: 'Esports', tags: ['Esports', 'Tournament', 'Gaming'], approvalStatus: 'PENDING',
    days: [['2026-12-28 10:00', '2026-12-28 19:00']], capacity: 200, fill: 0, organizer: 'usr-gen-org-sports', createdAt: '2026-12-02 15:20',
    cps: [{ key: 'gate', name: 'Hall B Entrance', location: 'ULS Hall B', type: 'MAIN_ENTRY' }],
  },
  {
    id: 'evt-freshmen-orientation', title: 'Freshmen Orientation 2027', slug: 'freshmen-orientation-2027',
    venueName: 'Ugnayang La Salle Gymnasium', category: 'Orientation', tags: ['Freshmen', 'Orientation', 'Campus'], approvalStatus: 'PENDING',
    days: [['2027-01-12 08:00', '2027-01-12 15:00']], capacity: 1500, fill: 0, coOrg: 'usr-gen-org-osa', createdAt: '2026-12-03 09:40',
    cps: [{ key: 'gate', name: 'ULS Main Doors', location: 'Gym East Entrance', type: 'MAIN_ENTRY' }],
  },
];

// ---------- helpers ----------
const lit = (v) =>
  v === null || v === undefined ? 'NULL'
  : v instanceof Date ? `'${v.toISOString().slice(0, 23).replace('T', ' ')}'`
  : typeof v === 'number' || typeof v === 'boolean' ? String(v)
  : Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v.length ? `ARRAY[${v.map(lit).join(',')}]` : `'{}'`)
  : typeof v === 'object' ? `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`
  : `'${String(v).replace(/'/g, "''")}'`;

async function insert(tx, table, rows, suffix = '') {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    await tx.$executeRawUnsafe(
      `insert into "public"."${table}" (${cols.map((c) => `"${c}"`).join(',')}) values ` +
        chunk.map((r) => `(${cols.map((c) => lit(r[c])).join(',')})`).join(',') + ` ${suffix}`,
    );
  }
}

const atTime = (dayStart, hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  const local = new Date(dayStart.getTime() + 8 * 60 * MIN); // shift to PH wall clock
  local.setUTCHours(h, m, 0, 0);
  let t = new Date(local.getTime() - 8 * 60 * MIN);
  if (t < dayStart) t = addMin(t, 24 * 60); // e.g. 00:00 during an overnight hackathon
  return t;
};
const fmtTime = (d) => new Date(d.getTime() + 8 * 60 * MIN).toISOString().slice(11, 16);
const to12h = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return `${((h + 11) % 12) + 1}:${pad(m, 2)} ${h < 12 ? 'AM' : 'PM'}`; };

// ---------- main ----------
export async function generate(client, { dry = false } = {}) {
  const stats = {};
  await client.$transaction(async (tx) => {
    // 1. Clear previous synthetic data. Real users, their saved profiles and the kept events stay.
    const keptIds = Object.values(KEPT);
    await tx.$executeRawUnsafe(`delete from issued_certificates`);
    await tx.$executeRawUnsafe(`delete from attendance_logs where "checkpointId" in (select id from checkpoints where "eventId" = any($1))`, keptIds);
    await tx.$executeRawUnsafe(`delete from tickets where "eventId" = any($1) and email like '%@example.com'`, keptIds);
    await tx.$executeRawUnsafe(`update tickets set status = case when status = 'CANCELLED' then status else 'REGISTERED' end, "firstScannedAt" = null, "lastScannedAt" = null where "eventId" = any($1)`, keptIds);
    await tx.$executeRawUnsafe(`delete from checkpoint_staff where "checkpointId" in (select id from checkpoints where "eventId" = any($1))`, keptIds);
    await tx.$executeRawUnsafe(`delete from event_staff where "eventId" = any($1)`, keptIds);
    await tx.$executeRawUnsafe(`delete from events where (id like 'evt-%' and id <> all($1)) or id = any($2)`, keptIds, JUNK);
    await tx.$executeRawUnsafe(`delete from users where email like '%@example.com'`);

    const keptCps = await tx.$queryRawUnsafe(`select * from checkpoints where "eventId" = any($1)`, keptIds);
    const keptTickets = await tx.$queryRawUnsafe(`select id, "eventId", "userId", "firstName", "lastName", email, "ticketCode", status, "createdAt" from tickets where "eventId" = any($1)`, keptIds);
    const keptEvents = await tx.$queryRawUnsafe(`select id, title, "createdAt" from events where id = any($1)`, keptIds);
    const realUsers = await tx.$queryRawUnsafe(`select id, email, "fullName", "studentId", affiliation, "contactNumber", "createdAt" from users where role <> 'ADMIN' and id not in ($1, $2)`, CAMPUS_ORG, DEMO_STAFF);
    for (const t of keptTickets) usedCodes.add(t.ticketCode);

    // 2. Users
    const users = [];
    const mkUser = (id, first, last, extra) => {
      const created = extra.createdAt ?? new Date(ph('2026-07-25 08:00').getTime() + Math.pow(R(), 1.6) * (ph('2026-12-03 20:00') - ph('2026-07-25 08:00')));
      const u = {
        id, email: extra.email, passwordHash: '$2b$10$xhBiOs1.J/.L/pnJEax7h.KhthJkxv4MeEkt8Du4Au7gGPGG55.xy',
        fullName: `${first} ${last}`, role: 'USER', studentId: extra.studentId ?? null,
        contactNumber: `+63 9${int(15, 99)} ${pad(int(0, 999), 3)} ${pad(int(0, 9999), 4)}`,
        affiliation: extra.affiliation, isActive: true, mustChangePassword: false, createdAt: created, updatedAt: created,
      };
      users.push(u);
      return Object.assign(u, { _first: first, _last: last, _college: extra.college });
    };
    const emails = new Set();
    const emailFor = (first, last) => {
      const base = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '');
      let e = `${base}@example.com`, n = 1;
      while (emails.has(e)) e = `${base}${++n}@example.com`;
      emails.add(e);
      return e;
    };
    const ORGS = [
      ['usr-gen-org-sports', 'Dennis', 'Uy', 'Office of Sports Development'],
      ['usr-gen-org-osa', 'Ma. Cristina', 'Robles', 'Office of Student Affairs'],
      ['usr-gen-org-cscs', 'Kevin', 'Dimaculangan', 'CSCS Student Council'],
      ['usr-gen-org-redcross', 'Hannah', 'Peralta', 'Red Cross Youth DLSU-D'],
      ['usr-gen-org-cdc', 'Ronaldo', 'Magsino', 'Career Development Center'],
    ];
    for (const [id, f, l, aff] of ORGS) mkUser(id, f, l, { email: emailFor(f, l), affiliation: aff, createdAt: ph('2026-07-20 09:00') });
    const staff = [];
    for (let i = 1; i <= 30; i++) {
      const first = pick(chance(0.5) ? FIRST_F : FIRST_M), last = pick(LAST);
      staff.push(mkUser(`usr-gen-staff-${pad(i, 2)}`, first, last, {
        email: emailFor(first, last), affiliation: i <= 12 ? 'Event Operations Team' : 'Student Marshals Corps',
        studentId: i > 12 ? `${int(2022, 2025)}-${pad(int(10000, 39999), 5)}-MN-0` : null, createdAt: ph('2026-08-01 09:00'),
      }));
    }
    const students = [];
    const collegeKeys = Object.keys(COLLEGES);
    for (let i = 1; i <= 1460; i++) {
      const first = pick(chance(0.52) ? FIRST_F : FIRST_M), last = pick(LAST);
      const college = weighted(collegeKeys, (k) => COLLEGE_WEIGHT[k]);
      students.push(mkUser(`usr-gen-${pad(i, 4)}`, first, last, {
        email: emailFor(first, last), college, affiliation: COLLEGES[college],
        studentId: `${weighted([2022, 2023, 2024, 2025, 2026], (y) => (y === 2026 ? 1.6 : 1))}-${pad(int(10000, 39999), 5)}-MN-0`,
      }));
    }
    const savedProfiles = students.filter(() => chance(0.25)).map((u, i) => ({
      id: `prf-gen-${pad(i + 1, 4)}`, userId: u.id, profileName: 'Student Profile', fullName: u.fullName, studentId: u.studentId,
      contactNumber: u.contactNumber, affiliation: u.affiliation, isDefault: true, createdAt: addMin(u.createdAt, int(5, 600)), updatedAt: addMin(u.createdAt, int(5, 600)),
    }));
    await insert(tx, 'users', users.map(({ _first, _last, _college, ...u }) => u));
    await insert(tx, 'saved_profiles', savedProfiles);

    // 3. Events, checkpoints, staff, tickets, logs
    const allEvents = [], allCps = [], eventStaff = [], cpStaff = [], eventOrgs = [], tickets = [], logs = [];
    const ticketsByEvent = new Map();
    let tCount = 0, lCount = 0, gCount = 0;
    const deviceOf = new Map();
    const device = (uid) => { if (!deviceOf.has(uid)) deviceOf.set(uid, pick(USER_AGENTS)); return deviceOf.get(uid); };

    for (const base of EVENTS) {
      const spec = { ...base, ...DETAILS[base.id] }; // description, speakers, program
      const days = spec.days.map(([a, b]) => [ph(a), ph(b)]);
      const start = days[0][0], end = days[days.length - 1][1];
      const status = spec.approvalStatus ?? 'APPROVED';
      const kept = spec.keep ? keptEvents.find((e) => e.id === spec.id) : null;
      if (spec.keep && !kept) throw new Error(`Kept event ${spec.id} is missing`);
      const createdAt = kept ? kept.createdAt : spec.createdAt ? ph(spec.createdAt) : addMin(start, -int(28, 45) * 24 * 60);
      const title = kept ? kept.title : spec.title;

      // checkpoints: kept ones merge DB values with overrides; new ones come from the spec
      const cps = (spec.cps ?? []).map((c) => {
        const db = c.id ? keptCps.find((k) => k.id === c.id) : null;
        if (c.id && !db) throw new Error(`Kept checkpoint ${c.id} is missing`);
        const row = {
          id: c.id ?? `chk-${spec.slug}-${c.key}`.slice(0, 80), eventId: spec.id, parentId: null,
          name: c.name ?? db.name, location: c.location ?? db.location, type: c.type ?? db?.type ?? 'BOOTH',
          allowMultipleScans: c.multi ?? db?.allowMultipleScans ?? false, requireMainEntry: c.reqMain ?? db?.requireMainEntry ?? false,
          requiredForCertification: c.cert ?? db?.requiredForCertification ?? false, isActive: true, deletedAt: null,
          createdAt: db?.createdAt ?? addMin(createdAt, int(30, 3000)), updatedAt: NOW,
        };
        return { row, spec: c };
      });
      allCps.push(...cps.map((c) => c.row));
      const cpByKey = Object.fromEntries(cps.map((c) => [c.spec.key, c]));

      const schedule = spec.program?.map((p, i) => {
        const c = p.cp && cpByKey[p.cp];
        if (p.cp && !c) throw new Error(`${spec.id}: program item "${p.title}" points at unknown station "${p.cp}"`);
        return {
          id: `sch-${i + 1}`, day: p.day ?? 1, time: to12h(p.time), type: p.type, title: p.title,
          location: p.loc ?? c?.row.location ?? spec.venueName ?? '', description: p.desc ?? '',
          ...(c ? { checkpointId: c.row.id } : {}),
        };
      }) ?? null;
      const eventRow = {
        id: spec.id, title, slug: spec.slug, description: spec.description, venueName: spec.venueName, category: spec.category,
        tags: spec.tags, schedule, speakers: spec.speakers ?? null, startDate: start, endDate: end,
        capacity: spec.capacity, allowWalkIns: spec.walkIns ?? false, requireStudentId: false, isPrivate: spec.isPrivate ?? false,
        isActive: true, archivedAt: null, deletedAt: null, approvalStatus: status,
        reviewedAt: status === 'PENDING' ? null : addMin(createdAt, int(18, 60) * 60), reviewedById: status === 'PENDING' ? null : ADMIN,
        organizerId: spec.organizer ?? CAMPUS_ORG, createdAt, updatedAt: NOW,
      };
      if (kept) {
        // Only touch what the spec sets; keep the organizer's banner, template, organizer, etc.
        const patch = { ...spec.patch, description: spec.description, speakers: spec.speakers ?? null, schedule, startDate: start, endDate: end, deletedAt: null, archivedAt: null, isActive: true, updatedAt: NOW };
        if (spec.capacity !== undefined) patch.capacity = spec.capacity;
        await tx.$executeRawUnsafe(`update events set ${Object.entries(patch).map(([k, v]) => `"${k}" = ${lit(v)}`).join(', ')} where id = ${lit(spec.id)}`);
      } else {
        allEvents.push(eventRow);
      }
      if (spec.coOrg) eventOrgs.push({ id: `eo-gen-${spec.id}`.slice(0, 80), eventId: spec.id, userId: spec.coOrg, assignedAt: addMin(createdAt, 120) });

      // staff
      const staffIds = [];
      if (cps.length && status === 'APPROVED') {
        const team = [...staff].sort(() => R() - 0.5).slice(0, Math.min(14, Math.max(3, Math.round(cps.length * 1.3))));
        staffIds.push(DEMO_STAFF, ...team.map((s) => s.id));
        for (const uid of staffIds) eventStaff.push({ id: `es-gen-${spec.id}-${uid}`.slice(0, 90), eventId: spec.id, userId: uid, assignedAt: addMin(createdAt, int(1, 5) * 24 * 60), isActive: true });
        for (const c of cps) {
          const n = c.row.type === 'MAIN_ENTRY' ? 3 : int(1, 2);
          const who = new Set(c.spec.demoStaff ? [DEMO_STAFF] : []);
          while (who.size < n) who.add(pick(team).id);
          c.staff = [...who];
          for (const uid of who) cpStaff.push({ id: `cs-gen-${c.row.id}-${uid}`.slice(0, 120), checkpointId: c.row.id, userId: uid, assignedAt: addMin(createdAt, int(2, 6) * 24 * 60), isActive: true });
        }
      }

      // tickets
      const evTickets = keptTickets.filter((t) => t.eventId === spec.id).map((t) => ({ ...t, _real: true }));
      const target = Math.round((spec.capacity ?? 0) * spec.fill) - evTickets.length;
      const regLo = addMin(createdAt, 60), regHi = addMin(start, -30);
      const regTime = (after) => {
        const lo = Math.max(regLo, after ? addMin(after, 60) : regLo);
        const f = chance(0.2) ? R() ** 2 : Math.sqrt(R());
        return new Date(lo + f * (regHi - lo));
      };
      const pool = students.filter((u) => u.createdAt < addMin(start, -120));
      const chosen = new Set();
      const mkTicket = (u, extra = {}) => {
        const created = extra.createdAt ?? regTime(u?.createdAt);
        const t = {
          id: `tkt-gen-${pad(++tCount, 5)}`, eventId: spec.id, userId: u?.id ?? null,
          firstName: extra.first ?? u._first, lastName: extra.last ?? u._last, email: extra.email ?? u.email,
          studentId: u?.studentId ?? null, contactNumber: u?.contactNumber ?? `+63 9${int(15, 99)} ${pad(int(0, 999), 3)} ${pad(int(0, 9999), 4)}`,
          affiliation: extra.affiliation ?? u.affiliation, ticketType: extra.type ?? (u?.studentId ? 'STUDENT' : 'REGULAR'),
          ticketCode: ticketCode(), status: chance(0.045) ? 'CANCELLED' : 'REGISTERED',
          firstScannedAt: null, lastScannedAt: null, createdAt: created, updatedAt: created, _walkIn: extra.walkIn ?? false,
        };
        t.qrPayload = t.ticketCode;
        if (t._walkIn) t.status = 'REGISTERED';
        if (t.status === 'CANCELLED') t.updatedAt = new Date(created.getTime() + R() * (start - created));
        evTickets.push(t);
        tickets.push(t);
        return t;
      };
      const guest = (extra = {}) => {
        const first = pick(chance(0.5) ? FIRST_F : FIRST_M), last = pick(LAST);
        return mkTicket(null, { first, last, email: `${first}.${last}.g${++gCount}`.toLowerCase().replace(/[^a-z0-9.]/g, '') + '@example.com', affiliation: pick(GUEST_AFFILIATIONS), type: 'REGULAR', ...extra });
      };
      for (const s of status === 'APPROVED' ? spec.speakers ?? [] : []) {
        const [first, ...rest] = s.name.replace(/^(Dr|Engr|Atty|Prof|Coach)\.? /, '').split(' ');
        mkTicket(null, { first, last: rest.join(' '), email: `${first}.${rest.join('')}.speaker`.toLowerCase().replace(/[^a-z.]/g, '') + '@example.com', affiliation: s.company ?? 'Guest Speaker', type: 'SPEAKER', createdAt: addMin(createdAt, int(60, 2000)) }).status = 'REGISTERED';
      }
      if (spec.realUsers) for (const u of realUsers) {
        const [first, ...rest] = u.fullName.split(' ');
        const t = mkTicket({ ...u, _first: first, _last: rest.join(' ') || '-', createdAt: new Date(Math.max(ph('2026-11-20 08:00'), u.createdAt)) });
        t.status = 'REGISTERED'; t._real = true;
      }
      for (let i = 0; i < target; i++) {
        if (chance(0.1)) { guest(); continue; }
        let u;
        for (let tries = 0; tries < 20 && (!u || chosen.has(u.id)); tries++) {
          u = spec.college && chance(0.6) ? pick(pool.filter((p) => p._college === spec.college)) : pick(pool);
        }
        if (!u || chosen.has(u.id)) { guest(); continue; }
        chosen.add(u.id);
        const t = mkTicket(u);
        if (chance(0.01)) t.ticketType = 'VIP';
      }
      ticketsByEvent.set(spec.id, evTickets);

      // scans (past and live events only)
      if (status !== 'APPROVED' || start > NOW || !cps.length) { stats[title] = { tickets: evTickets.length }; continue; }
      const gates = cps.filter((c) => c.row.type === 'MAIN_ENTRY');
      const sessions = cps.filter((c) => c.spec.slot);
      const flows = cps.filter((c) => c.spec.after);
      const timed = cps.filter((c) => c.spec.at);
      const booths = cps.filter((c) => c.row.type === 'BOOTH' && !c.spec.after && !c.spec.at);
      const exits = cps.filter((c) => c.row.type === 'EXIT');
      const scanner = (c) => pick(c.staff);
      const log = (t, c, at, result, note) => {
        if (at > NOW) return;
        const by = scanner(c);
        logs.push({
          id: `log-gen-${pad(++lCount, 6)}`, ticketId: t?.id ?? null, ticketCode: t?.ticketCode ?? note.code, checkpointId: c.row.id,
          scannedByUserId: by, scannedAt: at, scanDate: at, scanResult: result, deviceInfo: device(by), notes: note.text ?? note, createdAt: at,
        });
      };
      const successNote = (c) => (c.row.type === 'BOOTH' ? 'Booth scan' : c.row.type === 'EXIT' ? 'Exit scan' : 'Check-in successful');

      const walkIns = spec.walkIns ? Math.round(evTickets.length * 0.05) : 0;
      for (let i = 0; i < walkIns; i++) guest({ walkIn: true });

      for (const t of evTickets) {
        if (t.status === 'CANCELLED') {
          if (chance(0.12)) log(t, pick(gates), addMin(days[0][0], Math.max(-40, gauss(spec.arr?.[0] ?? 20, 30))), 'INVALID_TICKET', 'This registration was cancelled');
          continue;
        }
        if ((t._real && t.createdAt > start) || !(t._walkIn || chance(t._real ? 0.92 : spec.show))) continue;
        const attendDays = days.length === 1 ? [0] : [0, 1].filter((d) => (d === 0 ? chance(0.85) : chance(spec.secondDay ?? 0.6)));
        if (!attendDays.length) attendDays.push(0);
        let gateOk = false, cursor = 0;
        const lastSuccess = new Map();
        const scan = (c, at, dupAfter) => {
          at = new Date(Math.max(at, cursor + 20_000));
          if (at > NOW || at > addMin(end, 30)) return null;
          cursor = at.getTime();
          if (c.row.requireMainEntry && !gateOk) {
            // Came in a side door: staff warn and send them to the gate, then they rescan.
            log(t, c, at, 'WARNING_NO_MAIN_ENTRY', 'Attendee has not passed the main entrance');
            const g = weighted(gates, (x) => x.spec.w ?? 1);
            if (!scan(g, addMin(at, int(3, 8)))) return null;
            return scan(c, addMin(new Date(cursor), int(2, 6)), dupAfter);
          }
          const prev = lastSuccess.get(c.row.id);
          if (prev && !c.row.allowMultipleScans) { log(t, c, at, 'DUPLICATE', 'Attendee has already checked in at this checkpoint'); return at; }
          if (prev && at - prev < 30_000) { log(t, c, at, 'DUPLICATE', `Cooldown active (${Math.ceil((30_000 - (at - prev)) / 1000)}s remaining)`); return at; }
          log(t, c, at, 'SUCCESS', successNote(c));
          lastSuccess.set(c.row.id, at.getTime());
          if (c.row.type === 'MAIN_ENTRY') gateOk = true;
          t.firstScannedAt ??= at; t.lastScannedAt = at; t.status = 'CHECKED_IN'; t.updatedAt = at;
          if (dupAfter) { const d = new Date(at.getTime() + int(3, 12) * 1000); if (d <= NOW) { cursor = d.getTime(); log(t, c, d, 'DUPLICATE', c.row.allowMultipleScans ? `Cooldown active (${30 - Math.round((d - at) / 1000)}s remaining)` : 'Attendee has already checked in at this checkpoint'); } }
          return at;
        };

        for (const d of attendDays) {
          const [ds, de] = days[d];
          let arrive = addMin(ds, Math.max(-40, Math.min(gauss(...(spec.arr ?? [20, 25])), (de - ds) / MIN - 45)));
          if (t._walkIn) { t.createdAt = addMin(arrive, -int(2, 6)); t.updatedAt = t.createdAt; }
          else if (arrive < addMin(t.createdAt, 5)) arrive = addMin(t.createdAt, int(5, 20));
          let leave = spec.stay ? addMin(arrive, Math.max(40, gauss(...spec.stay))) : addMin(de, -Math.abs(gauss(0, 35)));
          if (leave > addMin(de, 10)) leave = addMin(de, -int(0, 10));
          if (leave < addMin(arrive, 30)) leave = addMin(arrive, 30);
          const plan = [];
          const at = new Map();
          if (!gateOk) {
            if (chance(0.988)) { const g = weighted(gates, (x) => x.spec.w ?? 1); plan.push([arrive, g, chance(0.025)]); at.set('gate', arrive); at.set(g.spec.key, arrive); }
          } else at.set('gate', arrive);
          for (const c of sessions.filter((s) => (s.spec.day ?? 0) === d)) {
            const s0 = atTime(ds, c.spec.slot[0]);
            let s1 = atTime(ds, c.spec.slot[1]);
            if (s1 <= s0) s1 = addMin(s1, 24 * 60);
            if (arrive < addMin(s1, -15) && leave > addMin(s0, 15) && chance(c.spec.p ?? 0.7)) {
              let tt = addMin(s0, gauss(-5, 6));
              if (tt < arrive) tt = addMin(arrive, int(1, 4));
              if (tt > addMin(s1, -5)) tt = addMin(s1, -int(5, 15));
              plan.push([tt, c, chance(0.01)]);
            }
          }
          for (const c of flows) {
            const base = at.get(c.spec.after.key) ?? (c.spec.after.key === 'gate' && d === attendDays[0] ? arrive : null);
            if (base && d === attendDays[0] && chance(c.spec.after.p)) {
              const tt = addMin(base, int(...c.spec.after.delay));
              if (tt < addMin(de, 15)) { plan.push([tt, c, chance(0.015)]); at.set(c.spec.key, tt); }
            }
          }
          for (const c of timed) for (const hhmm of c.spec.at) {
            const tt = atTime(ds, hhmm);
            if (tt > arrive && tt < leave && chance(c.spec.p ?? 0.8)) plan.push([addMin(tt, Math.max(-10, gauss(12, 12))), c, false]);
          }
          if (booths.length) {
            const k = poisson(spec.boothVisits ?? 2);
            for (let i = 0; i < k; i++) {
              const c = weighted(booths, (x) => x.spec.w ?? 1);
              const tt = new Date(arrive.getTime() + 5 * MIN + R() * Math.max(0, leave - arrive - 10 * MIN));
              if (plan.some((p) => p[1] === c && (!c.row.allowMultipleScans || Math.abs(p[0] - tt) < 20 * MIN))) continue;
              plan.push([tt, c, c.row.allowMultipleScans && chance(0.03)]);
            }
          }
          for (const c of exits) if (chance(c.spec.p ?? 0.6)) plan.push([leave, c, false]);
          plan.sort((a, b) => a[0] - b[0]);
          for (const [tt, c, dup] of plan) scan(c, tt, dup);
        }
      }

      // a few codes that don't belong to this event
      const shown = evTickets.filter((t) => t.status === 'CHECKED_IN').length;
      const others = tickets.filter((t) => t.eventId !== spec.id && t.createdAt < start);
      for (let i = 0; i < Math.max(1, Math.round(shown * 0.004)); i++) {
        const when = addMin(days[0][0], Math.max(-40, gauss(spec.arr?.[0] ?? 20, 30)));
        if (when > NOW) continue;
        const other = others.length && chance(0.5) ? pick(others) : null;
        if (other) {
          const ev = allEvents.find((e) => e.id === other.eventId) ?? keptEvents.find((e) => e.id === other.eventId);
          log(null, pick(gates), when, 'INVALID_TICKET', { code: other.ticketCode, text: `Ticket is registered for '${ev.title}', not this event.` });
        } else {
          let dgt = ''; for (let j = 0; j < 10; j++) dgt += int(0, 9);
          log(null, pick(gates), when, 'INVALID_TICKET', { code: `CHK-${dgt}${(Number(luhn(dgt)) + 1) % 10}`, text: 'Ticket code does not exist or is not valid for this event.' });
        }
      }
      stats[title] = { tickets: evTickets.length, checkedIn: shown };
    }

    // Walk-ins and live-event cutoffs: no ticket may exist before it was created or after "now".
    const live = tickets.filter((t) => t.createdAt <= NOW);
    const future = new Set(tickets.filter((t) => t.createdAt > NOW).map((t) => t.id));
    const liveLogs = logs.filter((l) => !future.has(l.ticketId));

    await insert(tx, 'events', allEvents);
    await insert(tx, 'checkpoints', allCps, `on conflict (id) do update set name = excluded.name, location = excluded.location, type = excluded.type,
      "allowMultipleScans" = excluded."allowMultipleScans", "requireMainEntry" = excluded."requireMainEntry",
      "requiredForCertification" = excluded."requiredForCertification", "parentId" = null, "isActive" = true, "deletedAt" = null, "updatedAt" = excluded."updatedAt"`);
    await insert(tx, 'event_organizers', eventOrgs, 'on conflict ("eventId", "userId") do nothing');
    await insert(tx, 'event_staff', eventStaff);
    await insert(tx, 'checkpoint_staff', cpStaff);
    // Kept (real) tickets already exist: only update their scan state.
    for (const evts of ticketsByEvent.values()) for (const t of evts) if (t._real && !t.id.startsWith('tkt-gen-') && t.status === 'CHECKED_IN') {
      await tx.$executeRawUnsafe(`update tickets set status = 'CHECKED_IN', "firstScannedAt" = ${lit(t.firstScannedAt)}, "lastScannedAt" = ${lit(t.lastScannedAt)} where id = ${lit(t.id)}`);
    }
    await insert(tx, 'tickets', live.filter((t) => t.id.startsWith('tkt-gen-')).map(({ _walkIn, _real, ...t }) => t));
    await insert(tx, 'attendance_logs', liveLogs);

    const byResult = {};
    for (const l of liveLogs) byResult[l.scanResult] = (byResult[l.scanResult] ?? 0) + 1;
    console.table(stats);
    console.log({ users: users.length, savedProfiles: savedProfiles.length, events: allEvents.length, checkpoints: allCps.length,
      eventStaff: eventStaff.length, checkpointStaff: cpStaff.length, tickets: live.filter((t) => t.id.startsWith('tkt-gen-')).length, logs: liveLogs.length, byResult });
    if (dry) throw new Error('DRY_RUN');
  }, { timeout: 600_000, maxWait: 20_000 }).catch((e) => {
    if (e.message !== 'DRY_RUN') throw e;
    console.log('Dry run: everything rolled back.');
  });
}
