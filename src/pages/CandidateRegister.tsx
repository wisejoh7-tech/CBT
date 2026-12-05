import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, BookOpen, CheckCircle2, GraduationCap, Phone, UserRound } from 'lucide-react';
import { Button } from '@/lib/ui/button';
import { Input } from '@/lib/ui/input';
import { Label } from '@/lib/ui/label';
import { Card, CardContent } from '@/lib/ui/card';
import { toast } from 'sonner';
import { apiFetch, getApiUrl, getFriendlyErrorMessage, safeJsonResponse } from '@/src/lib/api-config';
import { cn } from '@/src/lib/utils/utils';

export default function CandidateRegister() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [courses, setCourses] = useState<any[]>([]);
  const [formData, setFormData] = useState({
    matricNumber: '',
    fullName: '',
    phoneNumber: '',
    dateOfBirth: '',
    stateOfOrigin: '',
    lga: '',
    address: '',
    schoolAttended: 'Kesia College of Nursing Sciences',
    faceUrl: '',
    subjectCombination: [] as string[],
    examComponents: [] as ('OBJ' | 'OSCE')[],
  });

  useEffect(() => {
    apiFetch(getApiUrl('/subjects'))
      .then(res => safeJsonResponse(res))
      .then(data => setCourses(Array.isArray(data) ? data.filter(c => c.isActive !== false) : []))
      .catch(() => setCourses([]));
  }, []);

  const update = (key: string, value: string) => setFormData(prev => ({ ...prev, [key]: value }));
  const toggleCourse = (name: string) => setFormData(prev => ({
    ...prev,
    subjectCombination: prev.subjectCombination.includes(name)
      ? prev.subjectCombination.filter(course => course !== name)
      : [...prev.subjectCombination, name],
  }));
  const toggleExamComponent = (component: 'OBJ' | 'OSCE') => setFormData(prev => ({
    ...prev,
    examComponents: prev.examComponents.includes(component)
      ? prev.examComponents.filter(item => item !== component)
      : [...prev.examComponents, component],
  }));
  const selectAllCourses = () => setFormData(prev => ({
    ...prev,
    subjectCombination: courses.map(course => course.name),
  }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!formData.matricNumber.trim() || !formData.phoneNumber.trim()) {
      toast.error('Matriculation number and phone number are required.');
      return;
    }
    if (!formData.subjectCombination.length) {
      toast.error('Select at least one nursing course.');
      return;
    }
    if (!formData.examComponents.length) {
      toast.error('Select OBJ, OSCE, or both assessment components.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch(getApiUrl('/auth/candidate/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await safeJsonResponse(res);
      localStorage.setItem('pendingMatricNumber', data?.candidate?.matricNumber || formData.matricNumber.trim());
      toast.success('Registration completed. You can now log in with your matriculation number.');
      navigate('/candidate-login');
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/30 flex flex-col relative">
      <div className="cbt-background" />
      <nav className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-primary/10 px-5 sm:px-8 py-4 flex items-center justify-between">
        <button onClick={() => navigate('/')} className="flex items-center gap-3 text-primary">
          <div className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center"><GraduationCap className="w-5 h-5" /></div>
          <span className="font-black tracking-tight text-sm sm:text-lg">Kesia College of Nursing Sciences</span>
        </button>
        <button onClick={() => navigate('/candidate-login')} className="text-[10px] font-black tracking-widest text-primary/50 flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> LOGIN</button>
      </nav>
      <main className="relative z-10 flex-1 w-full max-w-3xl mx-auto px-4 py-8 sm:py-12">
        <div className="text-center mb-8">
          <p className="text-[10px] font-black tracking-[0.28em] text-primary/50 uppercase">Student enrolment</p>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900 mt-2">Register for Nursing CBT</h1>
          <p className="text-sm text-slate-500 mt-3">Use the matriculation number already issued by Kesia College of Nursing Sciences.</p>
        </div>
        <Card className="rounded-3xl border-primary/10 shadow-xl bg-white">
          <CardContent className="p-5 sm:p-10">
            <form onSubmit={submit} className="space-y-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <Label className="text-[10px] font-black tracking-widest uppercase text-primary/50">Matriculation Number *</Label>
                  <Input value={formData.matricNumber} onChange={e => update('matricNumber', e.target.value.toUpperCase())} placeholder="e.g. KCN/2026/001" required className="h-12 rounded-xl font-bold uppercase" />
                </div>
                <div className="space-y-2">
                  <Label className="text-[10px] font-black tracking-widest uppercase text-primary/50">Phone Number *</Label>
                  <div className="relative"><Phone className="absolute left-3 top-3.5 w-4 h-4 text-primary/30" /><Input value={formData.phoneNumber} onChange={e => update('phoneNumber', e.target.value)} placeholder="080..." required className="h-12 pl-10 rounded-xl font-bold" /></div>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label className="text-[10px] font-black tracking-widest uppercase text-primary/50">Full Name *</Label>
                  <div className="relative"><UserRound className="absolute left-3 top-3.5 w-4 h-4 text-primary/30" /><Input value={formData.fullName} onChange={e => update('fullName', e.target.value)} placeholder="Enter your full name" required className="h-12 pl-10 rounded-xl font-bold" /></div>
                </div>
              </div>

              <div className="rounded-2xl bg-primary/5 border border-primary/10 p-5">
                <div className="flex items-start justify-between gap-3 mb-4"><div className="flex items-center gap-3"><BookOpen className="w-5 h-5 text-primary" /><div><h2 className="font-black text-sm text-slate-900">NMCN nursing courses</h2><p className="text-xs text-slate-500">Select every course you are enrolling for. The administrator publishes the approved Kesia/NMCN course catalog.</p></div></div>{courses.length > 0 && <button type="button" onClick={selectAllCourses} className="shrink-0 text-[9px] font-black tracking-widest uppercase text-primary hover:underline">Select all</button>}</div>
                {courses.length ? <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{courses.map(course => <button type="button" key={course.id} onClick={() => toggleCourse(course.name)} className={cn('p-3 rounded-xl border text-left text-xs font-bold transition-all', formData.subjectCombination.includes(course.name) ? 'bg-primary text-white border-primary shadow-md' : 'bg-white border-primary/10 text-slate-600 hover:border-primary/40')}><span className="flex items-center gap-2">{formData.subjectCombination.includes(course.name) && <CheckCircle2 className="w-4 h-4" />}{course.name}</span></button>)}</div> : <p className="text-xs text-slate-500">No courses have been published yet. Please contact the administrator.</p>}
              </div>

              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5">
                <div className="flex items-center gap-3 mb-4"><CheckCircle2 className="w-5 h-5 text-emerald-600" /><div><h2 className="font-black text-sm text-slate-900">Assessment components</h2><p className="text-xs text-slate-600">Enroll for the computer-based OBJ examination, the practical OSCE examination, or both.</p></div></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{(['OBJ', 'OSCE'] as const).map(component => <button type="button" key={component} onClick={() => toggleExamComponent(component)} className={cn('p-4 rounded-xl border-2 text-left transition-all', formData.examComponents.includes(component) ? 'bg-emerald-600 text-white border-emerald-600 shadow-md' : 'bg-white border-emerald-200 text-slate-700 hover:border-emerald-400')}><span className="font-black text-sm">{component}</span><span className="block text-[10px] mt-1 opacity-75">{component === 'OBJ' ? 'Objective examination' : 'Objective Structured Clinical Examination'}</span></button>)}</div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-2"><Label className="text-[10px] font-black tracking-widest uppercase text-primary/50">Date of Birth</Label><Input type="date" value={formData.dateOfBirth} onChange={e => update('dateOfBirth', e.target.value)} className="h-12 rounded-xl font-bold" /></div>
                <div className="space-y-2"><Label className="text-[10px] font-black tracking-widest uppercase text-primary/50">State of Origin</Label><Input value={formData.stateOfOrigin} onChange={e => update('stateOfOrigin', e.target.value)} placeholder="State" className="h-12 rounded-xl font-bold" /></div>
                <div className="space-y-2 sm:col-span-2"><Label className="text-[10px] font-black tracking-widest uppercase text-primary/50">Address</Label><Input value={formData.address} onChange={e => update('address', e.target.value)} placeholder="Residential address" className="h-12 rounded-xl font-bold" /></div>
              </div>

              <Button type="submit" disabled={loading || !courses.length} className="w-full h-14 rounded-2xl bg-primary text-white font-black tracking-widest">{loading ? 'REGISTERING...' : 'COMPLETE STUDENT REGISTRATION'}</Button>
            </form>
          </CardContent>
        </Card>
      </main>
      <footer className="py-8 text-center bg-white border-t border-primary/5 text-[10px] font-black tracking-[0.2em] text-primary/30">© {new Date().getFullYear()} KESIA COLLEGE OF NURSING SCIENCES • NURSING CBT PORTAL</footer>
    </div>
  );
}
