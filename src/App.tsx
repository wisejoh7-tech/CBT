import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { SocketProvider } from '@/src/context/SocketContext';
import { Toaster } from '@/lib/ui/sonner';
import { toast } from 'sonner';
import { WifiOff, Wifi } from 'lucide-react';

// Pages
import Home from '@/src/pages/Home';
import CandidateLogin from '@/src/pages/CandidateLogin';
import CandidateRegister from '@/src/pages/CandidateRegister';
import ExamDashboard from '@/src/pages/ExamDashboard';
import CandidateDashboard from '@/src/pages/CandidateDashboard';
import ExamPlayer from '@/src/pages/ExamPlayer';
import Admin from '@/src/pages/Admin';
import AdminAuth from '@/src/pages/AdminAuth';
import StaffLogin from '@/src/pages/StaffLogin';
import ResultSlip from '@/src/pages/ResultSlip';
import ResultChecker from '@/src/pages/ResultChecker';
import ExamSlip from '@/src/pages/ExamSlip';
import ExamInstructions from '@/src/pages/ExamInstructions';
import ForgotPassword from '@/src/pages/ForgotPassword';
import ResetPassword from '@/src/pages/ResetPassword';
import About from '@/src/pages/About';
import Contact from '@/src/pages/Contact';
import Terms from '@/src/pages/Terms';
import Privacy from '@/src/pages/Privacy';

const ProtectedRoute = ({ children, adminOnly = false }: { children: React.ReactNode, adminOnly?: boolean }) => {
  const { user, profile, loading } = useAuth();

  if (loading) return <div className="flex items-center justify-center h-screen bg-slate-50 font-sans text-muted-foreground animate-pulse">Loading Kesia Portal...</div>;
  if (!user) {
    if (adminOnly) return <Navigate to="/staff" />;
    return <Navigate to="/candidate-login" />;
  }

  const isAnyAdmin = profile?.role === 'admin' || profile?.role === 'super_admin' || profile?.role === 'reg_admin';

  // Strict Separation: Redirect based on role
  if (adminOnly && !isAnyAdmin) return <Navigate to="/dashboard" />;
  if (!adminOnly && isAnyAdmin) return <Navigate to="/admin" />;

  return <>{children}</>;
};

const PublicRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, profile, loading } = useAuth();

  if (loading) return <div className="flex items-center justify-center h-screen bg-slate-50 font-sans text-muted-foreground animate-pulse">Loading Kesia Portal...</div>;

  if (user && profile) {
    const isAnyAdmin = profile.role === 'admin' || profile.role === 'super_admin' || profile.role === 'reg_admin';
    if (isAnyAdmin) return <Navigate to="/admin" />;

    if (profile.loginMethod === 'matricNumber') {
      return <Navigate to="/instructions/unified" />;
    }
    return <Navigate to="/dashboard" />;
  }

  return <>{children}</>;
};

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("Uncaught error in component tree:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center font-sans">
          <div className="max-w-md w-full bg-white p-8 rounded-2xl border border-slate-200 shadow-xl space-y-4">
            <h2 className="text-xl font-black text-slate-900 tracking-tight">Something went wrong</h2>
            <p className="text-xs text-slate-500 leading-relaxed font-medium">
              An unexpected error occurred while loading this page. Please try reloading or return to the main portal.
            </p>
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => window.location.reload()}
                className="flex-1 h-10 bg-primary text-white text-xs font-black rounded-xl tracking-wider hover:opacity-90 transition-opacity"
              >
                Reload Page
              </button>
              <button
                onClick={() => window.location.href = '/'}
                className="flex-1 h-10 bg-slate-100 text-slate-700 text-xs font-black rounded-xl tracking-wider hover:bg-slate-200 transition-colors"
              >
                Go Home
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  useEffect(() => {
    const handleOnline = () => {
      toast.success("Connection Restored", {
        id: 'network-status',
        icon: <Wifi className="w-4 h-4 text-emerald-500" />,
        description: "Your link to the central server is active."
      });
    };

    const handleOffline = () => {
      toast.error("Network Interrupted", {
        id: 'network-status',
        duration: Infinity,
        icon: <WifiOff className="w-4 h-4" />,
        description: "Connection lost. Please remain in your terminal. Progress is locally cached."
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return (
    <ErrorBoundary>
      <AuthProvider>
        <SocketProvider>
        <BrowserRouter>
          <div className="min-h-screen relative">
            <div className="cbt-background" />
            <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/candidate-login" element={<PublicRoute><CandidateLogin /></PublicRoute>} />
            <Route path="/candidate-register" element={<PublicRoute><CandidateRegister /></PublicRoute>} />
            <Route
              path="/dashboard" 
              element={
                <ProtectedRoute>
                  <CandidateDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/exam-terminal"
              element={
                <ProtectedRoute>
                  <ExamDashboard />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/exam/:examId" 
              element={
                <ProtectedRoute>
                  <ExamPlayer />
                </ProtectedRoute>
              }
            />
            <Route
              path="/instructions/:examId"
              element={
                <ProtectedRoute>
                  <ExamInstructions />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/admin" 
              element={
                <ProtectedRoute adminOnly>
                  <Admin />
                </ProtectedRoute>
              } 
            />
            <Route path="/admin/auth" element={<PublicRoute><AdminAuth /></PublicRoute>} />
            <Route path="/staff" element={<PublicRoute><StaffLogin /></PublicRoute>} />
            <Route path="/forgot-password" element={<PublicRoute><ForgotPassword /></PublicRoute>} />
            <Route path="/reset-password" element={<PublicRoute><ResetPassword /></PublicRoute>} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/exam-slip/:matricNumber" element={<ProtectedRoute><ExamSlip /></ProtectedRoute>} />
            <Route path="/results" element={<ResultChecker />} />
            <Route path="/result-slip/:matricNumber" element={<ResultSlip />} />
            <Route path="/verify/:matricNumber" element={<ResultSlip isVerification />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toaster position="top-center" />
        </div>
      </BrowserRouter>
      </SocketProvider>
    </AuthProvider>
    </ErrorBoundary>
  );
}
