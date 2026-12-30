import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, getApiBase, setApiBaseOverride } from '../lib/api';

export function CareerAndProfilePage({ defaultTab = 'career' }: { defaultTab?: 'career' | 'profile' }) {
  const { user, logout, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'career' | 'profile'>(defaultTab);
  const [projects, setProjects] = useState<any[]>([]);
  const [roadmaps, setRoadmaps] = useState<any[]>([]);

  const [name, setName] = useState(user?.name || '');
  const [major, setMajor] = useState(user?.major || '');
  const [university, setUniversity] = useState('');
  const [gradYear, setGradYear] = useState('');
  const [bio, setBio] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [careerGoals, setCareerGoals] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [apiUrl, setApiUrl] = useState(getApiBase());

  const [projTitle, setProjTitle] = useState('');
  const [projStack, setProjStack] = useState('');
  const [projRepo, setProjRepo] = useState('');

  const [mileTitle, setMileTitle] = useState('');
  const [mileTarget, setMileTarget] = useState('');

  const loadProfile = async () => {
    try {
      const data = await apiFetch<any>('/profile');
      setName(data.user?.name || '');
      setMajor(data.user?.major || '');
      setUniversity(data.profile?.university || '');
      setGradYear(data.profile?.graduation_year || '');
      setBio(data.profile?.bio || '');
      const skills: string[] = JSON.parse(data.profile?.skills_json || '[]');
      setSkillsText(skills.join(', '));
      setCareerGoals(data.profile?.career_goals || '');
      setIsPublic(Boolean(data.profile?.is_public));
      setProjects(data.projects || []);
      setRoadmaps(data.roadmaps || []);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const skills = skillsText.split(',').map((s) => s.trim()).filter(Boolean);
      await apiFetch('/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          major,
          university,
          graduation_year: gradYear,
          bio,
          skills,
          career_goals: careerGoals,
          is_public: isPublic
        })
      });
      await refreshUser();
      showToast('Profile & career details saved', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const addProject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ project: any }>('/profile/projects', {
        method: 'POST',
        body: JSON.stringify({ title: projTitle, tech_stack: projStack, repo_url: projRepo })
      });
      setProjects((p) => [res.project, ...p]);
      setProjTitle('');
      setProjStack('');
      setProjRepo('');
      showToast('Project added to portfolio', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const addMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ roadmap: any }>('/profile/roadmaps', {
        method: 'POST',
        body: JSON.stringify({ title: mileTitle, target_date: mileTarget, progress_pct: 25 })
      });
      setRoadmaps((r) => [res.roadmap, ...r]);
      setMileTitle('');
      setMileTarget('');
      showToast('Roadmap milestone added', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const bumpRoadmap = async (item: any) => {
    const next = item.progress_pct >= 100 ? 0 : Math.min(100, item.progress_pct + 25);
    const res = await apiFetch<{ roadmap: any }>(`/profile/roadmaps/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ progress_pct: next })
    });
    setRoadmaps((prev) => prev.map((r) => (r.id === item.id ? res.roadmap : r)));
  };

  return (
    <AppShell title={tab === 'career' ? 'Career & portfolio' : 'Profile & settings'} subtitle={`${user?.name} · ${user?.major}`}>
      <div className="flex gap-sm">
        <button
          type="button"
          onClick={() => setTab('career')}
          className={`min-h-[38px] px-lg rounded-pill font-label text-label-md ${
            tab === 'career' ? 'glass-active text-primary-text' : 'glass-quiet text-secondary-text'
          }`}
        >
          Career &amp; Roadmap
        </button>
        <button
          type="button"
          onClick={() => setTab('profile')}
          className={`min-h-[38px] px-lg rounded-pill font-label text-label-md ${
            tab === 'profile' ? 'glass-active text-primary-text' : 'glass-quiet text-secondary-text'
          }`}
        >
          Profile &amp; Account
        </button>
      </div>

      {tab === 'career' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-xl">
          {/* Learning Roadmap */}
          <section className="rounded-hero glass-primary p-lg flex flex-col gap-md">
            <h2 className="font-headline text-title-md text-primary-text">Learning roadmap</h2>
            <form onSubmit={addMilestone} className="flex gap-sm flex-wrap">
              <input
                type="text"
                required
                value={mileTitle}
                onChange={(e) => setMileTitle(e.target.value)}
                placeholder="Milestone (e.g. Complete Graph Theory)"
                className="flex-1 min-w-[180px] min-h-[40px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text"
              />
              <input
                type="text"
                value={mileTarget}
                onChange={(e) => setMileTarget(e.target.value)}
                placeholder="Target (May)"
                className="w-[125px] min-h-[40px] rounded-control bg-white/[0.06] border border-white/[0.14] px-sm text-primary-text"
              />
              <button type="submit" className="min-h-[40px] px-md rounded-control bg-electric-blue text-white font-label text-label-md">
                Add
              </button>
            </form>
            <div className="flex flex-col gap-sm">
              {roadmaps.length === 0 ? (
                <p className="text-body-md text-secondary-text">No roadmap milestones yet.</p>
              ) : (
                roadmaps.map((r) => (
                  <div key={r.id} className="rounded-card glass-quiet p-md flex flex-col gap-xs">
                    <div className="flex items-center justify-between gap-sm">
                      <span className="font-title text-label-lg text-primary-text">{r.title}</span>
                      <button type="button" onClick={() => bumpRoadmap(r)} className="font-label text-label-sm text-cyan tabular-nums">
                        {r.progress_pct}% (+25%)
                      </button>
                    </div>
                    <div className="h-1.5 rounded-pill bg-white/[0.08] overflow-hidden">
                      <div className="h-full rounded-pill bg-gradient-to-r from-electric-blue to-cyan" style={{ width: `${r.progress_pct}%` }} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Projects Portfolio */}
          <section className="rounded-hero glass-primary p-lg flex flex-col gap-md">
            <h2 className="font-headline text-title-md text-primary-text">Projects &amp; portfolio</h2>
            <form onSubmit={addProject} className="flex flex-col gap-sm">
              <input
                type="text"
                required
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                placeholder="Project title"
                className="min-h-[40px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text"
              />
              <div className="flex gap-sm">
                <input
                  type="text"
                  value={projStack}
                  onChange={(e) => setProjStack(e.target.value)}
                  placeholder="Tech stack (React, Python)"
                  className="flex-1 min-h-[40px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text"
                />
                <input
                  type="url"
                  value={projRepo}
                  onChange={(e) => setProjRepo(e.target.value)}
                  placeholder="GitHub / URL"
                  className="flex-1 min-h-[40px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text"
                />
              </div>
              <button type="submit" className="min-h-[40px] rounded-control bg-electric-blue text-white font-label text-label-md">
                Add project
              </button>
            </form>
            <div className="flex flex-col gap-sm">
              {projects.length === 0 ? (
                <p className="text-body-md text-secondary-text">No portfolio projects added yet.</p>
              ) : (
                projects.map((p) => (
                  <div key={p.id} className="rounded-card glass-quiet p-md flex items-center justify-between gap-sm">
                    <div className="min-w-0">
                      <div className="font-title text-label-lg text-primary-text truncate">{p.title}</div>
                      <div className="font-label text-label-sm text-secondary-text truncate">{p.tech_stack}</div>
                    </div>
                    {p.repo_url && (
                      <a href={p.repo_url} target="_blank" rel="noopener noreferrer" className="text-cyan font-label text-label-sm">
                        Link
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-xl">
          <form onSubmit={saveProfile} className="rounded-hero glass-elevated p-xl flex flex-col gap-md">
            <h2 className="font-headline text-title-md text-primary-text">Student profile &amp; privacy</h2>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
            <input type="text" value={major} onChange={(e) => setMajor(e.target.value)} placeholder="Major / Degree" className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
            <div className="grid grid-cols-2 gap-sm">
              <input type="text" value={university} onChange={(e) => setUniversity(e.target.value)} placeholder="University" className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
              <input type="text" value={gradYear} onChange={(e) => setGradYear(e.target.value)} placeholder="Grad year" className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
            </div>
            <input type="text" value={skillsText} onChange={(e) => setSkillsText(e.target.value)} placeholder="Skills (comma-separated)" className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
            <input type="text" value={careerGoals} onChange={(e) => setCareerGoals(e.target.value)} placeholder="Career goal" className="min-h-[42px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
            <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Short bio" className="rounded-control bg-white/[0.06] border border-white/[0.14] p-md text-primary-text" />
            <label className="flex items-center gap-sm text-body-md text-secondary-text">
              <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="accent-electric-blue" />
              <span>Allow study peers to view my public profile</span>
            </label>
            <button type="submit" className="min-h-[44px] rounded-control bg-electric-blue text-white font-label text-label-lg">
              Save profile
            </button>
          </form>

          <div className="rounded-hero glass-primary p-xl flex flex-col gap-md h-fit">
            <h2 className="font-headline text-title-md text-primary-text">Account &amp; server connection</h2>
            <p className="font-body text-body-md text-secondary-text">Signed in as {user?.email}</p>
            <div className="flex flex-col gap-xs">
              <label className="font-label text-label-md text-secondary-text">API Base URL (mobile / remote override)</label>
              <div className="flex gap-sm">
                <input type="url" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} className="flex-1 min-h-[40px] rounded-control bg-white/[0.06] border border-white/[0.14] px-md text-primary-text" />
                <button
                  type="button"
                  onClick={() => {
                    setApiBaseOverride(apiUrl);
                    showToast('API endpoint updated', 'success');
                  }}
                  className="px-md rounded-control glass-active text-primary-text font-label text-label-md"
                >
                  Apply
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="min-h-[44px] mt-md rounded-control bg-error/15 border border-error/45 text-error font-label text-label-lg"
            >
              Sign out
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
