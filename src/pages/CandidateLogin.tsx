import React, { useState } from 'react';
import { useAuth } from '@/src/context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/lib/ui/button';
import { Input } from '@/lib/ui/input';
import { Label } from '@/lib/ui/label';
import { ArrowLeft, GraduationCap, Search } from 'lucide-react';
import { toast } from 'sonner';
import { getFriendlyErrorMessage } from '@/src/lib/api-config';

export default function CandidateLogin() {
  const { loginWithMatricNumber, loading } = useAuth();
  const navigate = useNavigate();
  const [matricNumber, setMatricNumber] = useState(localStorage.getItem('pendingMatricNumber') || '');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!matricNumber.trim()) return toast.error('Enter your matriculation number.');
    try {
      await loginWithMatricNumber(matricNumber.trim());
      localStorage.removeItem('pendingMatricNumber');
      toast.success('Welcome to your student dashboard.');
      navigate('/dashboard');
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error));
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/30 relative">
      <div className="cbt-background" />
      <nav className="relative z-10 bg-white/90 backdrop-blur border-b border-primary/10 px-5 sm:px-8 py-4 flex items-center justify-between">
        <button onClick={() => navigate('/')} className="flex items-center gap-3 text-primary"><div className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center"><GraduationCap className="w-5 h-5" /></div><span className="font-black tracking-tight text-sm sm:text-lg">Kesia College of Nursing Sciences</span></button>
        <button onClick={() => navigate('/')} className="text-[10px] font-black tracking-widest text-primary/50 flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> HOME</button>
      </nav>
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-md">
          <div className="text-center mb-6 sm:mb-8"><p className="text-[10px] font-black tracking-[0.28em] text-primary/50">STUDENT PORTAL</p><h1 className="text-2xl sm:text-3xl font-black text-slate-900 mt-2">Nursing CBT Login</h1><p className="text-[13px] sm:text-sm text-slate-500 mt-3">Log in with the matriculation number issued to you by the college.</p></div>
          <div className="bg-white rounded-3xl border border-primary/10 shadow-xl p-5 sm:p-10">
            <form onSubmit={submit} className="space-y-5 sm:space-y-6">
              <div className="space-y-2"><Label className="text-[10px] font-black tracking-widest uppercase text-primary/50">Matriculation Number</Label><Input autoFocus value={matricNumber} onChange={e => setMatricNumber(e.target.value.toUpperCase())} placeholder="e.g. KCN/2026/001" className="h-12 sm:h-14 rounded-2xl font-black tracking-widest uppercase" required /></div>
              <Button type="submit" disabled={loading} className="w-full h-12 sm:h-14 rounded-2xl bg-primary text-white font-black tracking-widest text-xs sm:text-sm">{loading ? 'VERIFYING...' : 'OPEN STUDENT DASHBOARD'}</Button>
            </form>
            <div className="mt-8 pt-6 border-t border-primary/5 space-y-3"><Button variant="outline" onClick={() => navigate('/results')} className="w-full h-12 rounded-xl font-black text-[10px] tracking-widest"><Search className="w-4 h-4 mr-2" /> CHECK RELEASED RESULT</Button><p className="text-center text-xs text-slate-500">Registration is handled by authorized Kesia College staff and administrators.</p></div>
          </div>
        </div>
      </main>
      <footer className="py-8 text-center bg-white border-t border-primary/5 text-[10px] font-black tracking-[0.2em] text-primary/30">© {new Date().getFullYear()} KESIA COLLEGE OF NURSING SCIENCES • NURSING CBT PORTAL</footer>
    </div>
  );
}
