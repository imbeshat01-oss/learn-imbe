import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { hashPassword } from './middleware/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbPath = path.resolve(__dirname, '../../data/learn_imbe.db');

let dbInstance = null;

export function getDb(customPath = process.env.DB_PATH || defaultDbPath) {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(path.dirname(customPath), { recursive: true });
  const db = new DatabaseSync(customPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA temp_store = MEMORY;');
  db.exec('PRAGMA cache_size = -16000;');
  runMigrations(db);
  seedCatalogIfEmpty(db);
  dbInstance = db;
  return db;
}

export function resetDbForTests(testPath) {
  if (dbInstance) {
    try { dbInstance.close(); } catch {}
    dbInstance = null;
  }
  return getDb(testPath);
}

function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      major TEXT NOT NULL DEFAULT 'Undergraduate Student',
      avatar_url TEXT NOT NULL DEFAULT '/images/avatar-default.png',
      role TEXT NOT NULL DEFAULT 'student',
      email_verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      university TEXT NOT NULL DEFAULT '',
      graduation_year TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      skills_json TEXT NOT NULL DEFAULT '[]',
      career_goals TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      tech_stack TEXT NOT NULL DEFAULT '',
      repo_url TEXT NOT NULL DEFAULT '',
      live_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS learning_roadmaps (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Core',
      status TEXT NOT NULL DEFAULT 'in_progress',
      target_date TEXT NOT NULL DEFAULT '',
      progress_pct INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      provider TEXT NOT NULL,
      source_type TEXT NOT NULL CHECK (source_type IN ('hosted', 'external')),
      external_url TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      level TEXT NOT NULL,
      duration_label TEXT NOT NULL,
      access_label TEXT NOT NULL,
      thumbnail_key TEXT NOT NULL,
      overview TEXT NOT NULL,
      outcomes_json TEXT NOT NULL DEFAULT '[]',
      modules_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      progress_pct INTEGER NOT NULL DEFAULT 0,
      completed_modules_json TEXT NOT NULL DEFAULT '[]',
      is_saved INTEGER NOT NULL DEFAULT 0,
      last_viewed_at TEXT NOT NULL,
      UNIQUE(user_id, course_id)
    );

    CREATE TABLE IF NOT EXISTS study_tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT 'General',
      due_label TEXT NOT NULL DEFAULT 'Today',
      due_at TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
      completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS focus_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      task_id TEXT REFERENCES study_tasks(id) ON DELETE SET NULL,
      task_title TEXT NOT NULL DEFAULT 'General Study',
      mode TEXT NOT NULL CHECK (mode IN ('focus', 'short', 'long')),
      duration_minutes INTEGER NOT NULL,
      completed INTEGER NOT NULL DEFAULT 1,
      started_at TEXT NOT NULL,
      ended_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS study_rooms (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      subject TEXT NOT NULL,
      visibility TEXT NOT NULL CHECK (visibility IN ('public', 'friends', 'invite')),
      invite_token TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      max_participants INTEGER NOT NULL DEFAULT 12,
      timer_state_json TEXT NOT NULL DEFAULT '{"remainingSec":1500,"running":false,"mode":"focus"}',
      shared_notes TEXT NOT NULL DEFAULT '',
      is_closed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_participants (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES study_rooms(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
      mic_on INTEGER NOT NULL DEFAULT 0,
      cam_on INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL,
      UNIQUE(room_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS room_messages (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES study_rooms(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      thread_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      course_context TEXT NOT NULL DEFAULT '',
      is_saved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS resources (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('resource', 'scholarship', 'internship', 'competition', 'coding')),
      provider TEXT NOT NULL,
      description TEXT NOT NULL,
      external_url TEXT NOT NULL,
      deadline_label TEXT NOT NULL DEFAULT 'Rolling / Open',
      verified_note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_resources (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY(user_id, resource_id)
    );

    CREATE TABLE IF NOT EXISTS community_posts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      author_major TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Discussion',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS post_comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS post_reactions (
      post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'helpful',
      PRIMARY KEY(post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS saved_posts (
      post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY(post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS moderation_reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_flashcards (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_context TEXT NOT NULL DEFAULT '',
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      hint TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_quizzes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_context TEXT NOT NULL DEFAULT '',
      difficulty TEXT NOT NULL DEFAULT 'intermediate',
      questions_json TEXT NOT NULL,
      score INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_notes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_context TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kb_documents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      course_context TEXT NOT NULL DEFAULT '',
      raw_text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kb_chunks (
      id TEXT PRIMARY KEY,
      doc_id TEXT NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      embedding_json TEXT NOT NULL,
      embedding_mode TEXT NOT NULL DEFAULT 'neural',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_user ON study_tasks(user_id, completed);
    CREATE INDEX IF NOT EXISTS idx_focus_user ON focus_sessions(user_id, ended_at);
    CREATE INDEX IF NOT EXISTS idx_rooms_vis ON study_rooms(visibility, is_closed);
    CREATE INDEX IF NOT EXISTS idx_ai_user_thread ON ai_messages(user_id, thread_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_posts_created ON community_posts(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_course_progress_user ON course_progress(user_id, last_viewed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_saved_resources_user ON saved_resources(user_id);
    CREATE INDEX IF NOT EXISTS idx_ai_flashcards_user ON ai_flashcards(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_notes_user ON ai_notes(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_kb_chunks_user ON kb_chunks(user_id);
  `);
}

function seedCatalogIfEmpty(db) {
  const now = new Date().toISOString();
  const courseCount = db.prepare('SELECT COUNT(*) as c FROM courses').get().c;
  if (courseCount === 0) {
    const courses = [
      {
        id: 'course-linear-algebra-ii',
        slug: 'linear-algebra-ii',
        title: 'Linear Algebra II',
        provider: 'MIT OpenCourseWare',
        source_type: 'external',
        external_url: 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/',
        category: 'Mathematics',
        level: 'Intermediate',
        duration_label: '14h 30m',
        access_label: 'Free · Open access',
        thumbnail_key: 'course_linear.png',
        overview: 'Eigenvalues, eigenvectors, diagonalization, singular value decomposition, and positive definite matrices for STEM.',
        outcomes_json: JSON.stringify([
          'Compute eigenvalues and diagonalize symmetric matrices',
          'Apply SVD to dimensionality reduction and least squares',
          'Analyze linear transformations across vector spaces'
        ]),
        modules_json: JSON.stringify([
          { id: 'la-1', title: 'Determinants & Cofactors', duration: '28m' },
          { id: 'la-2', title: 'Eigenvalues & Eigenvectors', duration: '34m' },
          { id: 'la-3', title: 'Diagonalization & Powers of A', duration: '31m' },
          { id: 'la-4', title: 'Singular Value Decomposition', duration: '42m' }
        ])
      },
      {
        id: 'course-organic-chem-i',
        slug: 'organic-chemistry-i',
        title: 'Organic Chemistry I',
        provider: 'Learn Imbe',
        source_type: 'hosted',
        external_url: '',
        category: 'Chemistry',
        level: 'Introductory',
        duration_label: '8h 15m',
        access_label: 'Free · Interactive labs',
        thumbnail_key: 'course_chem.png',
        overview: 'Structure, bonding, stereochemistry, Cahn-Ingold-Prelog R/S assignment, and substitution/elimination mechanisms.',
        outcomes_json: JSON.stringify([
          'Assign R/S and E/Z stereochemical descriptors accurately',
          'Predict SN1, SN2, E1, and E2 reaction pathways',
          'Analyze chair conformations and ring strain'
        ]),
        modules_json: JSON.stringify([
          { id: 'oc-1', title: 'Hybridization & Molecular Orbitals', duration: '20m' },
          { id: 'oc-2', title: 'Alkanes & Newman Projections', duration: '24m' },
          { id: 'oc-3', title: 'Chiral Centers & R/S Rules', duration: '18m' },
          { id: 'oc-4', title: 'Nucleophilic Substitution (SN1/SN2)', duration: '26m' }
        ])
      },
      {
        id: 'course-algorithms-graphs',
        slug: 'algorithms-graph-theory',
        title: 'Algorithms & Graph Theory',
        provider: 'Learn Imbe',
        source_type: 'hosted',
        external_url: '',
        category: 'Computer Science',
        level: 'Intermediate',
        duration_label: '10h 00m',
        access_label: 'Plus · Practice sets',
        thumbnail_key: 'course_algo.png',
        overview: 'BFS, DFS, shortest paths, minimum spanning trees, topological sort, and dynamic programming on DAGs.',
        outcomes_json: JSON.stringify([
          'Implement Dijkstra, Bellman-Ford, and Kruskal algorithms',
          'Model real-world dependencies as directed acyclic graphs',
          'Analyze time and space complexity rigorously'
        ]),
        modules_json: JSON.stringify([
          { id: 'ag-1', title: 'Graph Representations & BFS/DFS', duration: '25m' },
          { id: 'ag-2', title: 'Shortest Paths: Dijkstra & Bellman-Ford', duration: '35m' },
          { id: 'ag-3', title: 'Minimum Spanning Trees', duration: '29m' }
        ])
      },
      {
        id: 'course-comp-neuroscience',
        slug: 'computational-neuroscience',
        title: 'Computational Neuroscience',
        provider: 'Stanford Online',
        source_type: 'external',
        external_url: 'https://online.stanford.edu/',
        category: 'Neuroscience',
        level: 'Advanced',
        duration_label: '5h 20m',
        access_label: 'Free audit · External link',
        thumbnail_key: 'course_neuro.png',
        overview: 'Biophysical neuron models, spike-train decoding, information theory in sensory systems, and recurrent networks.',
        outcomes_json: JSON.stringify([
          'Simulate integrate-and-fire and Hodgkin-Huxley neurons',
          'Evaluate neural coding with mutual information metrics'
        ]),
        modules_json: JSON.stringify([
          { id: 'cn-1', title: 'Neural Encoding & Receptive Fields', duration: '30m' },
          { id: 'cn-2', title: 'Spiking Neuron Models', duration: '40m' }
        ])
      }
    ];

    const insertCourse = db.prepare(`
      INSERT INTO courses (id, slug, title, provider, source_type, external_url, category, level, duration_label, access_label, thumbnail_key, overview, outcomes_json, modules_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of courses) {
      insertCourse.run(
        c.id, c.slug, c.title, c.provider, c.source_type, c.external_url,
        c.category, c.level, c.duration_label, c.access_label, c.thumbnail_key,
        c.overview, c.outcomes_json, c.modules_json, now
      );
    }
  }

  const resCount = db.prepare('SELECT COUNT(*) as c FROM resources').get().c;
  if (resCount === 0) {
    const resources = [
      {
        id: 'res-mit-ocw',
        title: 'MIT OpenCourseWare — Complete STEM Archive',
        category: 'resource',
        provider: 'Massachusetts Institute of Technology',
        description: 'Free lecture notes, exams, and video lectures across Mathematics, CS, Chemistry, and Physics.',
        external_url: 'https://ocw.mit.edu/',
        deadline_label: 'Always open',
        verified_note: 'Official university open-access portal (external link).'
      },
      {
        id: 'res-cs50',
        title: 'Harvard CS50x OpenCourseWare',
        category: 'coding',
        provider: 'Harvard University',
        description: 'Foundational computer science, C, Python, SQL, and web engineering problem sets.',
        external_url: 'https://cs50.harvard.edu/x/',
        deadline_label: 'Self-paced',
        verified_note: 'Official Harvard CS50 open courseware (external link).'
      },
      {
        id: 'res-gsoc',
        title: 'Google Summer of Code (GSoC) Guide',
        category: 'internship',
        provider: 'Google Open Source',
        description: 'Annual global program introducing university students to open-source software development.',
        external_url: 'https://summerofcode.withgoogle.com/',
        deadline_label: 'Annual Spring Cycle',
        verified_note: 'Verify current-year eligibility & dates on official GSoC site.'
      },
      {
        id: 'res-icpc',
        title: 'ICPC International Collegiate Programming Contest',
        category: 'competition',
        provider: 'ICPC Foundation',
        description: 'Premier algorithmic programming competition for university teams worldwide.',
        external_url: 'https://icpc.global/',
        deadline_label: 'Regional Qualifiers',
        verified_note: 'Check regional university registration dates on icpc.global.'
      },
      {
        id: 'res-nsp-scholarship',
        title: 'National Scholarship & STEM Grant Directory',
        category: 'scholarship',
        provider: 'External Scholarship Portals',
        description: 'Reference directory to check merit-based and need-based university STEM scholarships.',
        external_url: 'https://scholarships.gov.in/',
        deadline_label: 'Varies by scheme',
        verified_note: 'Unverified aggregator summary — always verify deadlines on the official portal.'
      }
    ];
    const insertRes = db.prepare(`
      INSERT INTO resources (id, title, category, provider, description, external_url, deadline_label, verified_note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of resources) {
      insertRes.run(r.id, r.title, r.category, r.provider, r.description, r.external_url, r.deadline_label, r.verified_note, now);
    }
  }

  // Ensure a demo student account exists for quick evaluation & public room ownership
  const demoEmail = 'maya@learnimbe.edu';
  let demoUser = db.prepare('SELECT * FROM users WHERE email = ?').get(demoEmail);
  if (!demoUser) {
    const demoId = 'user-maya-demo';
    const hash = hashPassword('LearnImbe2026!');
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, major, avatar_url, role, email_verified, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'student', 1, ?, ?)
    `).run(demoId, 'Maya Lin', demoEmail, hash, 'B.S. Biochemistry', '/images/avatar-maya.png', now, now);

    db.prepare(`
      INSERT INTO user_profiles (user_id, university, graduation_year, bio, skills_json, career_goals, is_public, updated_at)
      VALUES (?, 'State STEM University', '2027', 'Biochemistry & computational modeling student.', ?, 'Computational Drug Discovery Internships', 1, ?)
    `).run(demoId, JSON.stringify(['Organic Chemistry', 'Linear Algebra', 'Python', 'Data Analysis']), now);

    seedStarterUserWorkspace(db, demoId);
  }

  const roomCount = db.prepare('SELECT COUNT(*) as c FROM study_rooms').get().c;
  if (roomCount === 0) {
    const rooms = [
      { id: 'room-quiet-stem', code: 'STEM01', name: 'Quiet STEM Pomodoro', subject: 'STEM', visibility: 'public', notes: '25/5 Pomodoro blocks. Keep mics muted during focus!' },
      { id: 'room-org-chem', code: 'CHEM04', name: 'Organic Chem Problem Set', subject: 'Chemistry', visibility: 'friends', notes: 'Ch. 4 Stereochemistry & CIP priority rules practice.' },
      { id: 'room-cs-algo', code: 'ALGO09', name: 'Algorithms & Graphs Prep', subject: 'Computer Science', visibility: 'invite', notes: 'Dijkstra & DAG shortest paths walkthrough.' }
    ];
    const insRoom = db.prepare(`
      INSERT INTO study_rooms (id, code, name, subject, visibility, invite_token, owner_id, max_participants, timer_state_json, shared_notes, is_closed, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'user-maya-demo', 12, ?, ?, 0, ?)
    `);
    for (const r of rooms) {
      const token = crypto.randomBytes(6).toString('hex');
      insRoom.run(r.id, r.code, r.name, r.subject, r.visibility, token, JSON.stringify({ remainingSec: 1500, running: false, mode: 'focus' }), r.notes, now);
    }
  }

  const postCount = db.prepare('SELECT COUNT(*) as c FROM community_posts').get().c;
  if (postCount === 0) {
    db.prepare(`
      INSERT INTO community_posts (id, user_id, author_name, author_major, title, body, category, created_at)
      VALUES (?, 'user-maya-demo', 'Maya Lin', 'B.S. Biochemistry', ?, ?, 'Study Tips', ?)
    `).run(
      'post-welcome-1',
      'How I remember Cahn–Ingold–Prelog R/S priority fast',
      'Always compare atomic numbers atom-by-atom outward from the chiral center, and put group #4 in the back before tracing 1 -> 2 -> 3. Saves so much time on timed quizzes!',
      now
    );
  }
}

export function seedStarterUserWorkspace(db, userId) {
  const now = new Date().toISOString();
  const tasks = [
    { id: crypto.randomUUID(), title: 'Finish Ch. 4 chirality worksheet', subject: 'Organic Chemistry', due_label: 'Due 4:30 PM', priority: 'high', completed: 0 },
    { id: crypto.randomUUID(), title: 'Review eigenvalues lecture notes', subject: 'Linear Algebra', due_label: 'Due 7:00 PM', priority: 'medium', completed: 0 },
    { id: crypto.randomUUID(), title: 'Submit lab safety reflection', subject: 'Lab Seminar', due_label: 'Completed', priority: 'low', completed: 1 }
  ];
  const insTask = db.prepare(`
    INSERT INTO study_tasks (id, user_id, title, subject, due_label, due_at, priority, completed, completed_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const t of tasks) {
    insTask.run(t.id, userId, t.title, t.subject, t.due_label, '', t.priority, t.completed, t.completed ? now : '', now);
  }

  const insProg = db.prepare(`
    INSERT OR IGNORE INTO course_progress (id, user_id, course_id, progress_pct, completed_modules_json, is_saved, last_viewed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insProg.run(crypto.randomUUID(), userId, 'course-linear-algebra-ii', 68, JSON.stringify(['la-1', 'la-2']), 1, now);
  insProg.run(crypto.randomUUID(), userId, 'course-organic-chem-i', 42, JSON.stringify(['oc-1']), 1, now);

  db.prepare(`
    INSERT INTO focus_sessions (id, user_id, task_title, mode, duration_minutes, completed, started_at, ended_at)
    VALUES (?, ?, 'Organic Chemistry Ch. 4', 'focus', 42, 1, ?, ?)
  `).run(crypto.randomUUID(), userId, now, now);

  db.prepare(`
    INSERT INTO notifications (id, user_id, title, body, type, is_read, created_at)
    VALUES (?, ?, 'Welcome to Learn Imbe', 'Your study workspace, Pomodoro timer, and course catalog are ready.', 'info', 0, ?)
  `).run(crypto.randomUUID(), userId, now);
}
