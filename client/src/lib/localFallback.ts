// On-device localStorage fallback for standalone mobile/offline use when the backend server is unreachable.
// When the backend server IS reachable (web or USB adb reverse), apiFetch always uses the real SQLite backend.

const STORE_KEY = 'learn_imbe_offline_store_v1';

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  const now = new Date().toISOString();
  const initial = {
    users: [
      {
        id: 'user-maya-demo',
        name: 'Maya Lin',
        email: 'maya@learnimbe.edu',
        password: 'LearnImbe2026!',
        major: 'B.S. Biochemistry',
        avatarUrl: '/images/avatar-maya.png'
      }
    ],
    tasks: [
      { id: 't-1', user_id: 'user-maya-demo', title: 'Finish Ch. 4 chirality worksheet', subject: 'Organic Chemistry', due_label: 'Due 4:30 PM', priority: 'high', completed: 0, created_at: now },
      { id: 't-2', user_id: 'user-maya-demo', title: 'Review eigenvalues lecture notes', subject: 'Linear Algebra', due_label: 'Due 7:00 PM', priority: 'medium', completed: 0, created_at: now },
      { id: 't-3', user_id: 'user-maya-demo', title: 'Submit lab safety reflection', subject: 'Lab Seminar', due_label: 'Completed', priority: 'low', completed: 1, created_at: now }
    ],
    courses: [
      {
        id: 'course-linear-algebra-ii', slug: 'linear-algebra-ii', title: 'Linear Algebra II', provider: 'MIT OpenCourseWare',
        source_type: 'external', external_url: 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/',
        category: 'Mathematics', level: 'Intermediate', duration_label: '14h 30m', access_label: 'Free · Open access',
        thumbnail_key: 'course_linear.png', progress_pct: 68, is_saved: 1,
        overview: 'Eigenvalues, eigenvectors, diagonalization, singular value decomposition, and positive definite matrices for STEM.',
        outcomes_json: JSON.stringify(['Compute eigenvalues and diagonalize symmetric matrices', 'Apply SVD to least squares']),
        modules_json: JSON.stringify([
          { id: 'la-1', title: 'Determinants & Cofactors', duration: '28m' },
          { id: 'la-2', title: 'Eigenvalues & Eigenvectors', duration: '34m' },
          { id: 'la-3', title: 'Diagonalization & Powers of A', duration: '31m' },
          { id: 'la-4', title: 'Singular Value Decomposition', duration: '42m' }
        ]),
        completed_modules_json: JSON.stringify(['la-1', 'la-2'])
      },
      {
        id: 'course-organic-chem-i', slug: 'organic-chemistry-i', title: 'Organic Chemistry I', provider: 'Learn Imbe',
        source_type: 'hosted', external_url: '', category: 'Chemistry', level: 'Introductory',
        duration_label: '8h 15m', access_label: 'Free · Interactive labs', thumbnail_key: 'course_chem.png',
        progress_pct: 42, is_saved: 1,
        overview: 'Structure, bonding, stereochemistry, Cahn-Ingold-Prelog R/S assignment, and substitution/elimination mechanisms.',
        outcomes_json: JSON.stringify(['Assign R/S and E/Z stereochemical descriptors', 'Predict SN1/SN2/E1/E2 pathways']),
        modules_json: JSON.stringify([
          { id: 'oc-1', title: 'Hybridization & Molecular Orbitals', duration: '20m' },
          { id: 'oc-2', title: 'Alkanes & Newman Projections', duration: '24m' },
          { id: 'oc-3', title: 'Chiral Centers & R/S Rules', duration: '18m' },
          { id: 'oc-4', title: 'Nucleophilic Substitution (SN1/SN2)', duration: '26m' }
        ]),
        completed_modules_json: JSON.stringify(['oc-1'])
      },
      {
        id: 'course-algorithms-graphs', slug: 'algorithms-graph-theory', title: 'Algorithms & Graph Theory', provider: 'Learn Imbe',
        source_type: 'hosted', external_url: '', category: 'Computer Science', level: 'Intermediate',
        duration_label: '10h 00m', access_label: 'Plus · Practice sets', thumbnail_key: 'course_algo.png',
        progress_pct: 0, is_saved: 0,
        overview: 'BFS, DFS, shortest paths, minimum spanning trees, topological sort, and dynamic programming on DAGs.',
        outcomes_json: JSON.stringify(['Implement Dijkstra, Bellman-Ford, and Kruskal algorithms']),
        modules_json: JSON.stringify([
          { id: 'ag-1', title: 'Graph Representations & BFS/DFS', duration: '25m' },
          { id: 'ag-2', title: 'Shortest Paths: Dijkstra & Bellman-Ford', duration: '35m' }
        ]),
        completed_modules_json: JSON.stringify([])
      },
      {
        id: 'course-comp-neuroscience', slug: 'computational-neuroscience', title: 'Computational Neuroscience', provider: 'Stanford Online',
        source_type: 'external', external_url: 'https://online.stanford.edu/', category: 'Neuroscience', level: 'Advanced',
        duration_label: '5h 20m', access_label: 'Free audit · External link', thumbnail_key: 'course_neuro.png',
        progress_pct: 0, is_saved: 0,
        overview: 'Biophysical neuron models, spike-train decoding, and recurrent networks.',
        outcomes_json: JSON.stringify(['Simulate integrate-and-fire neurons']),
        modules_json: JSON.stringify([{ id: 'cn-1', title: 'Neural Encoding & Receptive Fields', duration: '30m' }]),
        completed_modules_json: JSON.stringify([])
      }
    ],
    focusSessions: [
      { id: 'fs-1', task_title: 'Organic Chemistry Ch. 4', mode: 'focus', duration_minutes: 42, completed: 1, ended_at: now }
    ],
    rooms: [
      { id: 'room-quiet-stem', code: 'STEM01', name: 'Quiet STEM Pomodoro', subject: 'STEM', visibility: 'public', invite_token: 'stem01', owner_id: 'user-maya-demo', max_participants: 12, shared_notes: '25/5 Pomodoro blocks.', participants: [], messages: [] },
      { id: 'room-org-chem', code: 'CHEM04', name: 'Organic Chem Problem Set', subject: 'Chemistry', visibility: 'friends', invite_token: 'chem04', owner_id: 'user-maya-demo', max_participants: 12, shared_notes: 'Ch. 4 Stereochemistry.', participants: [], messages: [] }
    ],
    resources: [
      { id: 'res-mit-ocw', title: 'MIT OpenCourseWare — Complete STEM Archive', category: 'resource', provider: 'MIT', description: 'Free lecture notes, exams, and videos.', external_url: 'https://ocw.mit.edu/', deadline_label: 'Always open', verified_note: 'Official university open-access portal (external link).', is_saved: 0 },
      { id: 'res-cs50', title: 'Harvard CS50x OpenCourseWare', category: 'coding', provider: 'Harvard University', description: 'Foundational computer science, C, Python, SQL, and web engineering.', external_url: 'https://cs50.harvard.edu/x/', deadline_label: 'Self-paced', verified_note: 'Official Harvard CS50 open courseware (external link).', is_saved: 0 },
      { id: 'res-gsoc', title: 'Google Summer of Code (GSoC) Guide', category: 'internship', provider: 'Google Open Source', description: 'Annual global open-source software development program.', external_url: 'https://summerofcode.withgoogle.com/', deadline_label: 'Annual Spring Cycle', verified_note: 'Verify current-year eligibility & dates on official GSoC site.', is_saved: 0 }
    ],
    posts: [
      { id: 'post-1', user_id: 'user-maya-demo', author_name: 'Maya Lin', author_major: 'B.S. Biochemistry', title: 'How I remember Cahn–Ingold–Prelog R/S priority fast', body: 'Compare atomic numbers atom-by-atom outward from the chiral center, and put group #4 in back before tracing 1 -> 2 -> 3.', category: 'Study Tips', comment_count: 0, reaction_count: 1, user_reacted: 0, is_saved: 0, comments: [] }
    ],
    profile: { university: 'State STEM University', graduation_year: '2027', bio: 'Biochemistry & computational modeling student.', skills_json: '["Organic Chemistry","Linear Algebra","Python"]', career_goals: 'Computational Drug Discovery', is_public: 1 },
    projects: [],
    roadmaps: [],
    notifications: [
      { id: 'n-1', title: 'Offline Mode Active', body: 'Connected to on-device storage. Connect USB or set a remote server URL in Profile to sync.', is_read: 0 }
    ]
  };
  saveStore(initial);
  return initial;
}

function saveStore(s: any) {
  localStorage.setItem(STORE_KEY, JSON.stringify(s));
}

export function handleLocalFallback(path: string, options: RequestInit = {}, token: string | null): any {
  const store = loadStore();
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(String(options.body)) : {};
  const [pathname, queryStr] = path.split('?');
  const query = new URLSearchParams(queryStr || '');
  const currentUser = store.users.find((u: any) => token === `local-${u.id}`) || store.users[0];

  if (pathname === '/auth/login' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const u = store.users.find((x: any) => x.email === email && x.password === body.password);
    if (!u) throw new Error('Invalid email or password.');
    return { token: `local-${u.id}`, user: { id: u.id, name: u.name, email: u.email, major: u.major, avatarUrl: u.avatarUrl } };
  }
  if (pathname === '/auth/signup' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    if (store.users.some((x: any) => x.email === email)) throw new Error('An account with this email already exists.');
    const u = { id: `u-${Date.now()}`, name: body.name, email, password: body.password, major: body.major || 'Student', avatarUrl: '/images/avatar-maya.png' };
    store.users.push(u);
    saveStore(store);
    return { token: `local-${u.id}`, user: { id: u.id, name: u.name, email: u.email, major: u.major, avatarUrl: u.avatarUrl } };
  }
  if (pathname === '/auth/me') {
    if (!token) throw new Error('Authentication required');
    return { user: { id: currentUser.id, name: currentUser.name, email: currentUser.email, major: currentUser.major, avatarUrl: currentUser.avatarUrl } };
  }
  if (pathname === '/auth/logout') return { ok: true };

  if (pathname === '/dashboard') {
    const todayMins = store.focusSessions.reduce((a: number, b: any) => a + (b.duration_minutes || 0), 0);
    const tasksDone = store.tasks.filter((t: any) => t.completed).length;
    return {
      user: currentUser,
      stats: { todayFocusMinutes: todayMins, weeklyFocusMinutes: todayMins, tasksDone, studyRhythmDays: 1, unreadNotifications: store.notifications.filter((n: any) => !n.is_read).length },
      tasks: store.tasks,
      recentCourses: store.courses,
      activeRooms: store.rooms.map((r: any) => ({ ...r, participant_count: r.participants?.length || 0 }))
    };
  }

  if (pathname === '/tasks' && method === 'GET') return { tasks: store.tasks };
  if (pathname === '/tasks' && method === 'POST') {
    const t = { id: `t-${Date.now()}`, user_id: currentUser.id, title: body.title, subject: body.subject || 'General', due_label: body.due_label || 'Today', priority: body.priority || 'medium', completed: 0, created_at: new Date().toISOString() };
    store.tasks.unshift(t);
    saveStore(store);
    return { task: t };
  }
  if (pathname.startsWith('/tasks/') && method === 'PATCH') {
    const id = pathname.split('/')[2];
    const t = store.tasks.find((x: any) => x.id === id);
    if (!t) throw new Error('Task not found');
    if (body.completed !== undefined) t.completed = body.completed ? 1 : 0;
    if (body.title !== undefined) t.title = body.title;
    saveStore(store);
    return { task: t };
  }
  if (pathname.startsWith('/tasks/') && method === 'DELETE') {
    const id = pathname.split('/')[2];
    store.tasks = store.tasks.filter((x: any) => x.id !== id);
    saveStore(store);
    return { ok: true };
  }

  if (pathname === '/focus/stats') {
    const mins = store.focusSessions.reduce((a: number, b: any) => a + (b.duration_minutes || 0), 0);
    return { todayMinutes: mins, weeklyMinutes: mins, recentSessions: store.focusSessions };
  }
  if (pathname === '/focus/sessions' && method === 'POST') {
    const s = { id: `fs-${Date.now()}`, task_title: body.task_title || 'General Study', mode: body.mode || 'focus', duration_minutes: body.duration_minutes || 25, completed: 1, ended_at: new Date().toISOString() };
    store.focusSessions.unshift(s);
    saveStore(store);
    return { session: s };
  }

  if (pathname === '/courses') {
    let list = [...store.courses];
    const q = (query.get('q') || '').toLowerCase();
    const filter = query.get('filter') || 'all';
    const cat = query.get('category') || 'all';
    if (q) list = list.filter((c) => c.title.toLowerCase().includes(q) || c.provider.toLowerCase().includes(q));
    if (cat !== 'all') list = list.filter((c) => c.category.toLowerCase() === cat.toLowerCase());
    if (filter === 'hosted') list = list.filter((c) => c.source_type === 'hosted');
    if (filter === 'external') list = list.filter((c) => c.source_type === 'external');
    if (filter === 'free') list = list.filter((c) => c.access_label.toLowerCase().includes('free'));
    if (filter === 'saved') list = list.filter((c) => Boolean(c.is_saved));
    return { courses: list };
  }
  if (pathname.endsWith('/bookmark') && pathname.startsWith('/courses/')) {
    const id = pathname.split('/')[2];
    const c = store.courses.find((x: any) => x.id === id);
    if (c) { c.is_saved = c.is_saved ? 0 : 1; saveStore(store); return { is_saved: Boolean(c.is_saved) }; }
  }
  if (pathname.endsWith('/progress') && pathname.startsWith('/courses/')) {
    const id = pathname.split('/')[2];
    const c = store.courses.find((x: any) => x.id === id);
    if (c) {
      const mods = JSON.parse(c.modules_json || '[]');
      const done = body.completed_modules || [];
      c.completed_modules_json = JSON.stringify(done);
      c.progress_pct = mods.length ? Math.round((done.length / mods.length) * 100) : 0;
      saveStore(store);
      return { progress_pct: c.progress_pct, completed_modules: done };
    }
  }

  if (pathname === '/resources') {
    let list = [...store.resources];
    const cat = query.get('category') || 'all';
    const q = (query.get('q') || '').toLowerCase();
    if (cat !== 'all') list = list.filter((r) => r.category === cat);
    if (q) list = list.filter((r) => r.title.toLowerCase().includes(q));
    if (query.get('savedOnly') === 'true') list = list.filter((r) => Boolean(r.is_saved));
    return { resources: list };
  }
  if (pathname.endsWith('/bookmark') && pathname.startsWith('/resources/')) {
    const id = pathname.split('/')[2];
    const r = store.resources.find((x: any) => x.id === id);
    if (r) { r.is_saved = r.is_saved ? 0 : 1; saveStore(store); return { is_saved: Boolean(r.is_saved) }; }
  }

  if (pathname === '/rooms' && method === 'GET') {
    return { rooms: store.rooms.map((r: any) => ({ ...r, participant_count: r.participants?.length || 0 })) };
  }
  if (pathname === '/rooms' && method === 'POST') {
    const r = { id: `room-${Date.now()}`, code: Math.random().toString(36).slice(2, 8).toUpperCase(), name: body.name, subject: body.subject || 'STEM', visibility: body.visibility || 'public', invite_token: Math.random().toString(36).slice(2, 10), owner_id: currentUser.id, max_participants: 12, shared_notes: '', participants: [{ user_id: currentUser.id, name: currentUser.name, role: 'owner' }], messages: [] };
    store.rooms.unshift(r);
    saveStore(store);
    return { room: r };
  }
  if (pathname.endsWith('/join') && pathname.startsWith('/rooms/')) {
    const id = pathname.split('/')[2];
    const r = store.rooms.find((x: any) => x.id === id);
    if (!r) throw new Error('Room not found');
    if (!r.participants.some((p: any) => p.user_id === currentUser.id)) {
      r.participants.push({ user_id: currentUser.id, name: currentUser.name, role: 'member' });
      saveStore(store);
    }
    return { room: r };
  }
  if (pathname.endsWith('/leave')) return { ok: true };

  if (pathname === '/ai/status') {
    return {
      configured: false,
      operational: false,
      state: 'backend_unavailable',
      offline: true,
      reason: 'Cannot reach Learn Imbe backend server.',
      provider: 'offline',
      model: ''
    };
  }
  if (pathname === '/ai/messages') return { messages: [] };
  if (pathname === '/ai/flashcards') return { flashcards: [] };
  if (pathname === '/ai/quizzes') return { quizzes: [] };
  if (pathname === '/ai/notes') return { notes: [] };
  if (pathname === '/ai/kb/documents') return { documents: [] };
  if (pathname.startsWith('/ai/')) {
    throw new Error('AI Assistant is offline. Connect to the Learn Imbe backend server to use the configured LLM provider.');
  }

  if (pathname === '/community/posts' && method === 'GET') return { posts: store.posts };
  if (pathname === '/community/posts' && method === 'POST') {
    const p = { id: `p-${Date.now()}`, user_id: currentUser.id, author_name: currentUser.name, author_major: currentUser.major, title: body.title, body: body.body, category: body.category || 'Study Tips', comment_count: 0, reaction_count: 0, user_reacted: 0, is_saved: 0, comments: [] };
    store.posts.unshift(p);
    saveStore(store);
    return { post: p };
  }

  if (pathname === '/profile' && method === 'GET') {
    return { user: currentUser, profile: store.profile, projects: store.projects, roadmaps: store.roadmaps };
  }
  if (pathname === '/profile' && method === 'PATCH') {
    if (body.name) currentUser.name = body.name;
    if (body.major) currentUser.major = body.major;
    store.profile = { ...store.profile, ...body, skills_json: JSON.stringify(body.skills || []) };
    saveStore(store);
    return { user: currentUser, profile: store.profile };
  }
  if (pathname === '/profile/projects' && method === 'POST') {
    const p = { id: `proj-${Date.now()}`, ...body };
    store.projects.unshift(p);
    saveStore(store);
    return { project: p };
  }
  if (pathname === '/profile/roadmaps' && method === 'POST') {
    const r = { id: `road-${Date.now()}`, ...body };
    store.roadmaps.unshift(r);
    saveStore(store);
    return { roadmap: r };
  }

  if (pathname === '/notifications') return { notifications: store.notifications };
  if (pathname === '/notifications/read-all') {
    store.notifications.forEach((n: any) => { n.is_read = 1; });
    saveStore(store);
    return { ok: true };
  }

  return { ok: true };
}
