// What each seeded event's public page shows: description, speakers and program (timeline).
// Program times are PH local "HH:MM"; `cp` links an item to the station key in seed-generate.js
// (attendance for that item is scanned there); `day` counts from 1 for multi-day events.

const spk = (id, name, role, company, topic) => ({ id: `spk-${id}`, name, role, company, topic });

export const DETAILS = {
  'evt-career-fair-2026': {
    description:
      "The university's biggest hiring day of the semester. Over 30 partner companies are recruiting interns, OJT trainees and fresh graduates across IT, engineering, business, hospitality and media. Bring several printed copies of your resume and your school ID; selected booths run on-the-spot interviews. Business casual attire recommended.",
    speakers: [
      spk(1, 'Ronaldo Magsino', 'Director', 'Career Development Center', 'Landing Your First Internship'),
      spk(2, 'Isabel Quiambao', 'Talent Acquisition Lead', 'Tala Bank', 'Salary & Offers 101'),
      spk(3, 'Marco Evangelista', 'HR Business Partner', 'Kalye Logistics', 'What Recruiters Actually Read on Your Resume'),
    ],
    program: [
      { time: '08:30', type: 'OTHER', title: 'Registration Opens', cp: 'gate', desc: 'Show your QR ticket at the main doors.' },
      { time: '09:00', type: 'OTHER', title: 'Opening Remarks', loc: 'Gym Stage', desc: 'Welcome from the Career Development Center.' },
      { time: '09:15', type: 'OTHER', title: 'Employer Booths Open', loc: 'Gym Floor', desc: 'All employer booths are open until 4:30 PM.' },
      { time: '10:00', type: 'SESSION', title: 'Talk: Landing Your First Internship', cp: 'talk1', desc: 'Where internships are posted, and how to stand out in the first 30 seconds.' },
      { time: '11:00', type: 'OTHER', title: 'Resume Clinic', cp: 'resume', desc: 'Walk-in resume reviews with CDC counselors, first come, first served.' },
      { time: '12:00', type: 'BREAK', title: 'Lunch Break', loc: 'Food Square', desc: '' },
      { time: '13:00', type: 'PANEL', title: 'Recruiter Panel: What We Look For', loc: 'Gym Stage', desc: 'Recruiters from four industries answer your questions.' },
      { time: '14:00', type: 'SESSION', title: 'Talk: Salary & Offers 101', cp: 'talk2', desc: 'Reading an offer letter, benefits, and how to negotiate as a fresh graduate.' },
      { time: '16:30', type: 'OTHER', title: 'Booths Close & Raffle Draw', loc: 'Gym Stage', desc: 'Winners must be present.' },
    ],
  },

  'evt-blood-drive-2026': {
    description:
      'Held with the regional blood center. One donation can help up to three patients. Donors must be 18–65 years old, weigh at least 50 kg, have slept at least six hours, and have eaten within the last four hours. Bring a valid ID; every donor gets a snack pack and a donor card.',
    speakers: [spk(1, 'Dr. Rowena Pascual', 'Medical Officer', 'Regional Blood Center', 'Who Can Donate, and Why It Matters')],
    program: [
      { time: '08:00', type: 'OTHER', title: 'Donor Registration Opens', cp: 'gate', desc: 'Fill out the donor questionnaire.' },
      { time: '08:30', type: 'SESSION', title: 'Pre-donation Orientation', loc: 'GMH Lobby', desc: 'What happens during screening and donation.' },
      { time: '09:00', type: 'OTHER', title: 'Medical Screening Begins', cp: 'screen', desc: 'Blood pressure, hemoglobin and weight check.' },
      { time: '09:15', type: 'OTHER', title: 'Donation Bay Opens', cp: 'donate', desc: 'Each donation takes about 10 minutes.' },
      { time: '12:00', type: 'BREAK', title: 'Staff Lunch Rotation', loc: 'GMH Lobby', desc: 'Screening continues at reduced capacity.' },
      { time: '14:30', type: 'OTHER', title: 'Last Call for Donors', cp: 'gate', desc: '' },
      { time: '15:00', type: 'OTHER', title: 'Drive Ends', loc: 'GMH Lobby', desc: 'Thank you, donors!' },
    ],
  },

  'evt-cybersec-seminar-2026': {
    description:
      'An afternoon on the attacks students actually face and how to shut them down. Learn to spot phishing emails and fake e-wallet messages, then set up passkeys and two-factor sign-in on the accounts that matter. Counts toward NSTP and CSCS seminar hours. Bring a phone to try passkeys live.',
    speakers: [
      spk(1, 'Engr. Paolo Katigbak', 'Security Engineer', 'Lakbay Cloud', 'Phishing in the Wild'),
      spk(2, 'Dr. Lianne Tolentino', 'Associate Professor', 'DLSU-D CSCS', 'Passkeys and the End of Passwords'),
      spk(3, 'Neil Bernardo', 'President', 'CSCS Cybersecurity Society', 'Open Forum Moderator'),
    ],
    program: [
      { time: '12:30', type: 'OTHER', title: 'Registration', cp: 'gate', desc: '' },
      { time: '13:00', type: 'OTHER', title: 'Opening Remarks', loc: 'JFH AVR', desc: '' },
      { time: '13:30', type: 'SESSION', title: 'Talk 1: Phishing in the Wild', cp: 'talk1', desc: 'Real phishing samples sent to DLSU-D accounts this year, and how they were caught.' },
      { time: '14:45', type: 'BREAK', title: 'Coffee Break', loc: 'JFH 2F Lobby', desc: '' },
      { time: '15:00', type: 'SESSION', title: 'Talk 2: Passkeys and the End of Passwords', cp: 'talk2', desc: 'Bring your phone; we set up a passkey together.' },
      { time: '16:15', type: 'PANEL', title: 'Open Forum', loc: 'JFH AVR', desc: 'Ask the speakers anything.' },
      { time: '16:45', type: 'OTHER', title: 'Closing & Attendance Sign-out', cp: 'exit', desc: 'Scan out to get your seminar hours.' },
    ],
  },

  'evt-cscs-tech-summit': {
    description:
      "The annual College of Science and Computer Studies summit, now over two days. Day 1 has the keynote on responsible AI and a hands-on cloud workshop; Day 2 is all capstone demos from graduating teams. Claim your welcome kit at registration and visit the team booths to vote for People's Choice.",
    speakers: [
      spk(1, 'Dr. Teresa Lacson', 'Head of AI Research', 'Mindanao Data Labs', 'Responsible AI on Campus'),
      spk(2, 'Jared Sison', 'Staff Engineer', 'Lakbay Cloud', 'Shipping Student Projects to Production'),
      spk(3, 'Danica Mercado', 'Product Manager', 'Tala Bank', 'From Capstone to Product'),
      spk(4, 'Prof. Gerald Hernandez', 'Dean', 'College of Science and Computer Studies', 'Welcome Address'),
    ],
    program: [
      { day: 1, time: '08:00', type: 'OTHER', title: 'Registration & Welcome Kits', cp: 'swag', desc: 'Claim your kit at the desk.' },
      { day: 1, time: '08:45', type: 'OTHER', title: 'Welcome Address', loc: 'Main Floor', desc: 'Prof. Gerald Hernandez, Dean of CSCS.' },
      { day: 1, time: '09:00', type: 'KEYNOTE', title: 'Responsible AI on Campus', cp: 'keynote', desc: 'Opening keynote by Dr. Teresa Lacson.' },
      { day: 1, time: '10:30', type: 'BREAK', title: 'Coffee Break', loc: 'Gym Lobby', desc: '' },
      { day: 1, time: '10:45', type: 'OTHER', title: 'Capstone Showcase Opens', cp: 'expo', desc: 'Graduating teams demo their projects all day.' },
      { day: 1, time: '12:00', type: 'BREAK', title: 'Lunch Break', loc: 'Gym Lobby', desc: '' },
      { day: 1, time: '13:00', type: 'WORKSHOP', title: 'Hands-on Cloud Workshop', cp: 'workshop', desc: 'Deploy a web app to the cloud in two hours. Bring a laptop.' },
      { day: 1, time: '15:30', type: 'OTHER', title: 'Booth Hopping', cp: 'expo', desc: '' },
      { day: 2, time: '08:30', type: 'OTHER', title: 'Doors Open', cp: 'gate', desc: '' },
      { day: 2, time: '09:00', type: 'SESSION', title: 'From Capstone to Product', loc: 'Main Floor', desc: 'Danica Mercado on turning a school project into something people pay for.' },
      { day: 2, time: '10:00', type: 'OTHER', title: 'Team Kalinga Demo', cp: 'boothA', desc: 'Disaster-alert app for barangays.' },
      { day: 2, time: '10:30', type: 'OTHER', title: 'Team Bayanihan Demo', cp: 'boothB', desc: 'Shared tricycle routing for Dasmariñas.' },
      { day: 2, time: '13:00', type: 'OTHER', title: "People's Choice Voting", cp: 'expo', desc: 'Vote for your favorite team at any booth.' },
      { day: 2, time: '15:30', type: 'OTHER', title: 'Awards & Closing', loc: 'Main Floor', desc: '' },
    ],
  },

  'evt-intramurals-2026': {
    description:
      'Seven colleges, one oval. Intramurals 2026 opens with the parade of colleges, the torch lighting and the oath of sportsmanship, followed by the first exhibition matches. Wear your college shirt, bring water, and claim a free hydration pack at the concourse. Attendance counts toward PE merit.',
    speakers: [
      spk(1, 'Dennis Uy', 'Director', 'Office of Sports Development', 'Welcome Message'),
      spk(2, 'Dr. Francisco Medina', 'Vice Chancellor for Academics', 'DLSU-D', 'Declaration of Opening'),
      spk(3, 'Kristine Laurel', 'Team Captain', 'Patriots Women’s Volleyball', 'Oath of Sportsmanship'),
    ],
    program: [
      { time: '06:30', type: 'OTHER', title: 'Gates Open', cp: 'gateN', desc: 'Enter through the North or South gate by college.' },
      { time: '07:15', type: 'SESSION', title: 'Parade Assembly', cp: 'parade', desc: 'Colleges line up by color at the oval track.' },
      { time: '07:45', type: 'OTHER', title: 'Parade of Colleges', loc: 'Oval Track', desc: '' },
      { time: '08:30', type: 'SESSION', title: 'Opening Program', cp: 'program', desc: 'Invocation, national anthem and welcome message.' },
      { time: '08:45', type: 'OTHER', title: 'Torch Lighting', loc: 'Grandstand Stage', desc: '' },
      { time: '09:15', type: 'OTHER', title: 'Oath of Sportsmanship', loc: 'Grandstand Stage', desc: 'Led by Kristine Laurel.' },
      { time: '09:45', type: 'OTHER', title: 'Cheerdance Exhibition', loc: 'Oval Field', desc: '' },
      { time: '10:30', type: 'OTHER', title: 'Exhibition Match: Faculty vs. Varsity Basketball', loc: 'Covered Court', desc: '' },
      { time: '12:00', type: 'OTHER', title: 'Program Ends', loc: 'Grandstand', desc: 'Event schedules for the week are posted at the merch booth.' },
    ],
  },

  'evt-campus-hackathon': {
    description:
      '24 hours to build something that helps the Cavite community: disaster alerts, tricycle routing, sari-sari store inventory, anything with real users. Teams of 3–5; solo registrants are matched at the opening. Meals, mentors, power and Wi-Fi are provided. Bring a laptop, charger and extension cord. The top three teams win incubation slots.',
    speakers: [
      spk(1, 'Kevin Dimaculangan', 'President', 'CSCS Student Council', 'Opening & Problem Reveal'),
      spk(2, 'Jared Sison', 'Staff Engineer', 'Lakbay Cloud', 'Mentor: Shipping in 24 Hours'),
      spk(3, 'Camille Ortiz', 'Founder', 'Habi Labs', 'Head Judge'),
      spk(4, 'Dr. Lianne Tolentino', 'Associate Professor', 'DLSU-D CSCS', 'Judge'),
    ],
    program: [
      { day: 1, time: '08:00', type: 'OTHER', title: 'Check-in', cp: 'gate', desc: 'Pick up your team badge and Wi-Fi card.' },
      { day: 1, time: '08:30', type: 'KEYNOTE', title: 'Opening & Problem Reveal', cp: 'opening', desc: 'Five community problem statements are revealed.' },
      { day: 1, time: '09:30', type: 'OTHER', title: 'Hacking Begins', loc: 'Innovation Lab', desc: '' },
      { day: 1, time: '12:00', type: 'BREAK', title: 'Lunch', cp: 'meal', desc: '' },
      { day: 1, time: '14:00', type: 'SESSION', title: 'Mentor Office Hours', cp: 'mentor', desc: 'Book a 15-minute slot at the mentor desk.' },
      { day: 1, time: '18:30', type: 'BREAK', title: 'Dinner', cp: 'meal', desc: '' },
      { day: 1, time: '21:00', type: 'OTHER', title: 'Midway Check-in', loc: 'Innovation Lab', desc: 'Each team gives a two-minute status update.' },
      { day: 2, time: '00:00', type: 'BREAK', title: 'Midnight Snack', cp: 'meal', desc: '' },
      { day: 2, time: '06:00', type: 'BREAK', title: 'Code Freeze & Breakfast', cp: 'meal', desc: 'Push your final commit before 6:00 AM.' },
      { day: 2, time: '06:30', type: 'SESSION', title: 'Final Pitching', cp: 'pitch', desc: 'Five minutes per team, three minutes Q&A.' },
      { day: 2, time: '07:45', type: 'OTHER', title: 'Awarding', loc: 'Innovation Lab', desc: '' },
    ],
  },

  '90a46d29-8999-4f77-8af9-864cb265b3f1': {
    description:
      'Close the semester under the lights. The Grandstand opens at 7 PM with a food bazaar of 20+ student stalls, a kids’ corner with bubble and candy booths, and live acoustic sets. The 15-minute pyromusical starts at 9 PM sharp. Bring a mat or blanket; personal fireworks and drones are not allowed.',
    speakers: [
      spk(1, 'Maria Del Niño', 'Pyrotechnics Director', 'Sinag Fireworks Co.', 'Pyromusical: Liwanag'),
      spk(2, 'Patriots Acoustic Collective', 'Student Band', 'Kultura Arts Collective', 'Acoustic Set'),
    ],
    program: [
      { time: '19:00', type: 'OTHER', title: 'Gates Open', cp: 'gate', desc: '' },
      { time: '19:00', type: 'OTHER', title: 'Food Bazaar Opens', cp: 'food', desc: '20+ student food stalls.' },
      { time: '19:30', type: 'OTHER', title: "Kids' Corner: Bubbles & Candy", cp: 'bubble', desc: '' },
      { time: '20:00', type: 'SESSION', title: 'Acoustic Set', loc: 'Grandstand Stage', desc: 'Patriots Acoustic Collective.' },
      { time: '21:00', type: 'KEYNOTE', title: 'Pyromusical', loc: 'Oval Field', desc: '15 minutes, set to OPM classics.' },
      { time: '21:30', type: 'OTHER', title: 'Bazaar Last Call', cp: 'food', desc: '' },
      { time: '23:00', type: 'OTHER', title: 'Gates Close', cp: 'gate', desc: '' },
    ],
  },

  'baad9950-a113-4bed-8fb4-813f729bf820': {
    description:
      'A full day of making things across ULS: live painting with a visiting artist, face painting, storytelling, board games and an open K-Pop dance corner. Get your stamp card marked at the starred booths (Painting, Face Painting, K-Pop Dance) to earn a certificate of participation.',
    speakers: [
      spk(1, 'Victor Dumalagan', 'Visual Artist', 'Kultura Arts Collective', 'Live Painting Demo'),
      spk(2, 'Ella Buenaventura', 'Author & Storyteller', 'Parola Media', 'Stories from the Cavite Coast'),
      spk(3, 'Lance Gatchalian', 'Choreographer', 'Hallyu Dance Crew', 'K-Pop Choreo Workshop'),
    ],
    program: [
      { time: '10:00', type: 'OTHER', title: 'Doors Open', cp: 'gate', desc: 'Pick up your stamp card at the door.' },
      { time: '10:30', type: 'SESSION', title: 'Live Painting Demo', cp: 'paint', desc: 'Victor Dumalagan paints a ULS mural, live.' },
      { time: '11:00', type: 'OTHER', title: 'Face Painting Opens', cp: 'face', desc: '' },
      { time: '12:00', type: 'BREAK', title: 'Lunch Break', loc: 'ULS Lobby', desc: '' },
      { time: '13:00', type: 'SESSION', title: 'Storytelling Hour', cp: 'story', desc: 'Ella Buenaventura reads Stories from the Cavite Coast.' },
      { time: '14:30', type: 'WORKSHOP', title: 'K-Pop Choreo Workshop', cp: 'dance', desc: 'Learn a full chorus in 45 minutes. All levels.' },
      { time: '15:30', type: 'OTHER', title: 'Board Game Tournament', cp: 'puzzle', desc: '' },
      { time: '17:30', type: 'OTHER', title: 'Closing Showcase', loc: 'ULS Hall A', desc: 'The finished mural is unveiled.' },
    ],
  },

  'evt-cscs-week-2026': {
    description:
      'CSCS Week ends with its biggest day: 40+ capstone teams, startups and partner companies showing what they built this year. Catch the opening keynote on AI in the real world, an industry panel on landing your first tech job, a hands-on LLM workshop (limited seats, first come, first served) and the startup pitch battle. Attend the keynote and visit Capstone Row A to qualify for your certificate.',
    speakers: [
      spk(1, 'Dr. Teresa Lacson', 'Head of AI Research', 'Mindanao Data Labs', 'AI on the Ground'),
      spk(2, 'Jared Sison', 'Staff Engineer', 'Lakbay Cloud', 'Building with LLM APIs'),
      spk(3, 'Danica Mercado', 'Product Manager', 'Tala Bank', 'Panel: Your First Tech Job'),
      spk(4, 'Engr. Paolo Katigbak', 'Security Engineer', 'Lakbay Cloud', 'Panel: Your First Tech Job'),
      spk(5, 'Camille Ortiz', 'Founder', 'Habi Labs', 'Pitch Battle Head Judge'),
      spk(6, 'Prof. Gerald Hernandez', 'Dean', 'College of Science and Computer Studies', 'Welcome Address'),
    ],
    program: [
      { time: '08:00', type: 'OTHER', title: 'Registration & Welcome Kits', cp: 'kit', desc: 'Scan in at either entrance, then claim your kit.' },
      { time: '08:45', type: 'OTHER', title: 'Welcome Address', loc: 'Main Floor Stage', desc: 'Prof. Gerald Hernandez, Dean of CSCS.' },
      { time: '09:00', type: 'KEYNOTE', title: 'Opening Keynote: AI on the Ground', cp: 'keynote', desc: 'Dr. Teresa Lacson on AI projects that survived contact with real users.' },
      { time: '10:30', type: 'OTHER', title: 'Expo Floor Opens', cp: 'rowA', loc: 'Gym Floor', desc: 'Capstone rows, robotics arena and partner booths open until 4:30 PM.' },
      { time: '10:45', type: 'PANEL', title: 'Industry Panel: Your First Tech Job', cp: 'panel', desc: 'Hiring managers on internships, portfolios and first-year salaries.' },
      { time: '12:00', type: 'BREAK', title: 'Lunch Break', loc: 'Gym Lobby', desc: '' },
      { time: '13:00', type: 'WORKSHOP', title: 'Hands-on: Building with LLM APIs', cp: 'workshop', desc: 'Build a small chatbot with Jared Sison. Bring a laptop; 60 seats.' },
      { time: '13:00', type: 'OTHER', title: 'Robotics Arena Matches', cp: 'robot', desc: 'Line-follower and sumo bot rounds every 30 minutes.' },
      { time: '15:15', type: 'SESSION', title: 'Startup Pitch Battle', cp: 'pitch', desc: 'Eight student startups, five minutes each.' },
      { time: '16:45', type: 'OTHER', title: 'Awards & Closing', loc: 'Main Floor Stage', desc: "Best Capstone, People's Choice and Pitch Battle winners." },
    ],
  },

  'evt-research-colloquium': {
    description:
      'Graduating students present their thesis work to faculty panels. Panel A covers computing (AI, systems and HCI); Panel B covers the natural sciences. Open to all students; attending at least one panel counts toward research seminar hours. Please keep phones silent during presentations.',
    speakers: [
      spk(1, 'Dr. Lianne Tolentino', 'Panel A Chair', 'DLSU-D CSCS', 'Computing Research Panel'),
      spk(2, 'Dr. Benedict Saldana', 'Panel B Chair', 'Department of Biological Sciences', 'Natural Sciences Panel'),
      spk(3, 'Prof. Aira Natividad', 'Research Coordinator', 'University Research Council', 'Opening Remarks'),
    ],
    program: [
      { time: '12:30', type: 'OTHER', title: 'Registration', cp: 'gate', desc: '' },
      { time: '13:00', type: 'OTHER', title: 'Opening Remarks', loc: 'Function Hall', desc: 'Prof. Aira Natividad.' },
      { time: '13:30', type: 'SESSION', title: 'Panel A — Computing', cp: 'a', desc: 'Six theses: crop-disease detection, campus mesh networks, accessible e-learning and more.' },
      { time: '15:00', type: 'SESSION', title: 'Panel B — Sciences', cp: 'b', desc: 'Five theses on mangrove recovery, microplastics in Imus River and local herbal extracts.' },
      { time: '16:30', type: 'OTHER', title: 'Best Paper Awarding', loc: 'Function Hall', desc: '' },
      { time: '17:00', type: 'OTHER', title: 'Closing', loc: 'Function Hall', desc: '' },
    ],
  },

  'e87e45c2-3b6f-4bd4-907f-6978fd2ee7db': {
    description:
      'Orientation for incoming varsity student-athletes and their team managers. Covers the athletic scholarship program, academic standing rules for athletes, training schedules and team assignments. Collect your attendance stamp at Table #1 before leaving; it is required for your varsity clearance.',
    speakers: [
      spk(1, 'Dennis Uy', 'Director', 'Office of Sports Development', 'Program Overview'),
      spk(2, 'Atty. Pauline Mercado', 'Scholarship Coordinator', 'Office of Student Affairs', 'Scholarship & Academic Standing'),
      spk(3, 'Coach Adrian Valdez', 'Head Coach', 'Patriots Men’s Basketball', 'Training & Team Assignments'),
    ],
    program: [
      { time: '12:00', type: 'SESSION', title: 'Opening & Program Overview', cp: 'gate', desc: 'Dennis Uy, Office of Sports Development.' },
      { time: '13:00', type: 'SESSION', title: 'Scholarship & Academic Standing', loc: 'PBH 208', desc: 'GPA requirements, load limits and excused absences for games.' },
      { time: '14:00', type: 'BREAK', title: 'Break', loc: 'PBH 2F Hallway', desc: '' },
      { time: '14:15', type: 'SESSION', title: 'Training Calendar', loc: 'PBH 208', desc: 'Season schedule and weight-room hours.' },
      { time: '15:30', type: 'OTHER', title: 'Team Assignments', loc: 'PBH 208', desc: '' },
      { time: '16:00', type: 'OTHER', title: 'Attendance Stamping', cp: 'stamp', desc: 'Required for varsity clearance.' },
    ],
  },

  'evt-officers-workshop': {
    description:
      "Invite-only workshop for incoming presidents and treasurers of accredited student organizations. Covers budgeting and liquidation, activity permits and venue booking, and running fair org elections, with a hands-on budget clinic in the afternoon. Bring your org's draft budget for next semester.",
    speakers: [
      spk(1, 'Ma. Cristina Robles', 'Director', 'Office of Student Affairs', 'Activity Permits Without the Pain'),
      spk(2, 'Tristan Del Rosario', 'Treasurer', 'University Student Council', 'Budgeting & Liquidation'),
      spk(3, 'Vanessa Ocampo', 'COMELEC Chair', 'University Student Council', 'Running Fair Elections'),
    ],
    program: [
      { time: '08:30', type: 'OTHER', title: 'Registration', cp: 'gate', desc: '' },
      { time: '09:00', type: 'OTHER', title: 'Opening', loc: 'AEA Seminar Room', desc: '' },
      { time: '09:15', type: 'SESSION', title: 'Activity Permits Without the Pain', loc: 'AEA Seminar Room', desc: 'Forms, lead times and venue booking.' },
      { time: '10:30', type: 'SESSION', title: 'Budgeting & Liquidation', loc: 'AEA Seminar Room', desc: 'How to submit receipts so your org gets reimbursed.' },
      { time: '12:00', type: 'BREAK', title: 'Lunch', loc: 'AEA Lobby', desc: '' },
      { time: '13:00', type: 'WORKSHOP', title: 'Budget Clinic', loc: 'AEA Seminar Room', desc: 'Work through your draft budget with OSA staff.' },
      { time: '14:30', type: 'SESSION', title: 'Running Fair Elections', loc: 'AEA Seminar Room', desc: '' },
      { time: '15:30', type: 'OTHER', title: 'Q&A and Closing', loc: 'AEA Seminar Room', desc: '' },
    ],
  },

  'evt-christmas-bazaar-2026': {
    description:
      'Two days of student-run food stalls, handmade gifts and live acoustic sets under the Food Square lights. Entry is free; registering enters you in the nightly raffle (₱5,000 in vouchers each night). Bring eco bags: the bazaar is plastic-free.',
    speakers: [
      spk(1, 'Joanna Sarmiento', 'Singer-Songwriter', 'Independent', 'Acoustic Christmas Set'),
      spk(2, 'Kultura Chorale', 'University Choir', 'Kultura Arts Collective', 'Christmas Carols'),
    ],
    program: [
      { day: 1, time: '10:00', type: 'OTHER', title: 'Bazaar Opens', cp: 'gate', desc: '' },
      { day: 1, time: '12:00', type: 'OTHER', title: 'Lunch Rush Specials', loc: 'Food Square', desc: '' },
      { day: 1, time: '17:00', type: 'SESSION', title: 'Acoustic Christmas Set', cp: 'stage', desc: 'Joanna Sarmiento.' },
      { day: 1, time: '19:00', type: 'OTHER', title: 'Night 1 Raffle Draw', cp: 'raffle', desc: 'Winners must be present.' },
      { day: 1, time: '20:00', type: 'OTHER', title: 'Bazaar Closes', loc: 'Food Square', desc: '' },
      { day: 2, time: '10:00', type: 'OTHER', title: 'Bazaar Opens', cp: 'gate', desc: '' },
      { day: 2, time: '15:00', type: 'OTHER', title: 'Free Gift Wrapping', loc: 'Food Square Stage', desc: '' },
      { day: 2, time: '17:00', type: 'SESSION', title: 'Kultura Chorale Carols', cp: 'stage', desc: '' },
      { day: 2, time: '19:00', type: 'OTHER', title: 'Grand Raffle Draw', cp: 'raffle', desc: '' },
      { day: 2, time: '20:00', type: 'OTHER', title: 'Bazaar Closes', loc: 'Food Square', desc: '' },
    ],
  },

  'evt-rejected-bootcamp': {
    description:
      'Learn how to turn ₱500 into ₱50,000 in one week with our proven trading signals. Limited slots! Exclusive VIP membership available to attendees only.',
    speakers: [spk(1, 'Rich Mendoza', 'Wealth Coach', 'WealthMax Academy', 'Turn ₱500 into ₱50,000')],
    program: [
      { time: '18:00', type: 'SESSION', title: 'Introduction to Passive Income', desc: '' },
      { time: '18:30', type: 'SESSION', title: 'Live Trading Signals', desc: '' },
      { time: '19:30', type: 'OTHER', title: 'Exclusive VIP Membership Offer', desc: '' },
    ],
  },

  '93661a44-de90-4416-9f5d-7cf8fe35fbf2': {
    description:
      "CLAC's open-air music and arts night returns to the Grandstand: six student bands, two dance crews and a closing set from alumni band Tala & The Tides. Grab your wristband at the Bracelet Booth, then collect stamps at the Bracelet, Merch and Anek2x booths for a certificate of participation. No outside alcohol; bring a light jacket.",
    speakers: [
      spk(1, 'Tala & The Tides', 'Headliner', 'Alumni Band', 'Closing Set'),
      spk(2, 'Nadine Galang', 'Host', 'Radio Patriots', 'Emcee'),
      spk(3, 'Hallyu Dance Crew', 'Dance Crew', 'CLAC', 'K-Pop Medley'),
    ],
    program: [
      { time: '17:00', type: 'OTHER', title: 'Gates Open', cp: 'gate', desc: '' },
      { time: '17:00', type: 'OTHER', title: 'Wristband Claiming', cp: 'bracelet', desc: 'Show your ticket QR to get your wristband.' },
      { time: '17:30', type: 'OTHER', title: 'Inflatables & Games', cp: 'infl', desc: '' },
      { time: '18:00', type: 'SESSION', title: 'Student Band Showdown, Round 1', loc: 'Grandstand Stage', desc: '' },
      { time: '19:30', type: 'SESSION', title: 'Dance Crew Showcase', loc: 'Grandstand Stage', desc: 'Hallyu Dance Crew and CLAC Street.' },
      { time: '20:30', type: 'OTHER', title: 'Merch Drop', cp: 'merch', desc: 'Limited CLAChella 2026 shirts.' },
      { time: '21:00', type: 'SESSION', title: 'Student Band Showdown, Round 2', loc: 'Grandstand Stage', desc: '' },
      { time: '22:15', type: 'KEYNOTE', title: 'Headliner: Tala & The Tides', loc: 'Grandstand Stage', desc: '' },
      { time: '23:10', type: 'OTHER', title: 'Gates Close', cp: 'gate', desc: '' },
    ],
  },

  'f2231584-68d2-49ab-bf90-8d2b9a6dc9b5': {
    description:
      'A half-day capture-the-flag and secure-coding sprint for CSCS students. Teams of three solve web, crypto and forensics challenges, then patch a deliberately vulnerable app for bonus points. Laptops required (Kali or any Linux VM recommended). The top three teams advance to the regional CTF.',
    speakers: [
      spk(1, 'Neil Bernardo', 'President', 'CSCS Cybersecurity Society', 'Challenge Briefing'),
      spk(2, 'Engr. Paolo Katigbak', 'Security Engineer', 'Lakbay Cloud', 'Head Judge'),
      spk(3, 'Shaira Zamora', 'Penetration Tester', 'Bantay Health', 'Mentor'),
    ],
    program: [
      { time: '12:00', type: 'OTHER', title: 'Check-in', cp: 'gate', desc: '' },
      { time: '12:30', type: 'OTHER', title: 'Challenge Briefing', cp: 't1', desc: 'Rules, scoring and the flag format.' },
      { time: '13:00', type: 'OTHER', title: 'CTF Begins', loc: 'JFH AVR', desc: '' },
      { time: '13:00', type: 'OTHER', title: 'Mentor Table Opens', cp: 't2', desc: 'One hint per team per hour.' },
      { time: '15:00', type: 'BREAK', title: 'Snack Break', loc: 'JFH 2F Lobby', desc: '' },
      { time: '16:00', type: 'OTHER', title: 'Code Freeze', loc: 'JFH AVR', desc: '' },
      { time: '16:15', type: 'SESSION', title: 'Patch Demos & Judging', cp: 't4', desc: '' },
      { time: '17:15', type: 'OTHER', title: 'Awarding', loc: 'JFH AVR', desc: '' },
    ],
  },

  'evt-esports-cup': {
    description:
      'Seven colleges, one bracket. A five-a-side MOBA double-elimination tournament with live casters and a stream. Team rosters (five players plus one substitute) are due Dec 20 at the Office of Sports Development. Spectators welcome; register to reserve a seat in Hall B.',
    speakers: [
      spk(1, 'Lorenzo Hilario', 'Shoutcaster', 'Patriots Esports', 'Main Caster'),
      spk(2, 'Jasmine Cabrera', 'Tournament Director', 'Office of Sports Development', 'Rules Briefing'),
    ],
    program: [
      { time: '09:30', type: 'OTHER', title: 'Doors Open', cp: 'gate', desc: '' },
      { time: '10:00', type: 'OTHER', title: 'Rules Briefing', loc: 'ULS Hall B', desc: '' },
      { time: '10:30', type: 'SESSION', title: 'Group Stage', loc: 'ULS Hall B', desc: '' },
      { time: '12:30', type: 'BREAK', title: 'Lunch', loc: 'ULS Lobby', desc: '' },
      { time: '13:30', type: 'SESSION', title: 'Semifinals', loc: 'ULS Hall B', desc: '' },
      { time: '16:30', type: 'KEYNOTE', title: 'Grand Final', loc: 'ULS Hall B', desc: 'Best of five.' },
      { time: '18:30', type: 'OTHER', title: 'Awarding', loc: 'ULS Hall B', desc: '' },
    ],
  },

  'evt-freshmen-orientation': {
    description:
      'Your first day as a Patriot. Meet your college deans, learn how enrollment, the student portal and the library work, tour the campus with your college group, and sign up for orgs at the activity fair. Wear your school ID lanyard; parents are welcome at the morning program.',
    speakers: [
      spk(1, 'Dr. Francisco Medina', 'Vice Chancellor for Academics', 'DLSU-D', 'Welcome to DLSU-D'),
      spk(2, 'Ma. Cristina Robles', 'Director', 'Office of Student Affairs', 'Student Life & Services'),
      spk(3, 'Kevin Dimaculangan', 'President', 'CSCS Student Council', 'Get Involved'),
    ],
    program: [
      { time: '07:30', type: 'OTHER', title: 'Registration', cp: 'gate', desc: '' },
      { time: '08:00', type: 'KEYNOTE', title: 'Welcome to DLSU-D', loc: 'ULS Gymnasium', desc: '' },
      { time: '08:45', type: 'SESSION', title: 'Student Life & Services', loc: 'ULS Gymnasium', desc: 'Portal, library, clinic, counseling and scholarships.' },
      { time: '09:45', type: 'OTHER', title: 'Campus Tour by College', loc: 'Campus', desc: '' },
      { time: '11:30', type: 'BREAK', title: 'Lunch', loc: 'Food Square', desc: '' },
      { time: '12:30', type: 'OTHER', title: 'Org Activity Fair', loc: 'ULS Lobby', desc: '' },
      { time: '14:00', type: 'SESSION', title: 'Get Involved', loc: 'ULS Gymnasium', desc: '' },
      { time: '14:45', type: 'OTHER', title: 'Closing', loc: 'ULS Gymnasium', desc: '' },
    ],
  },
};
