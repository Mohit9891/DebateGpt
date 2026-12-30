import { Routes, Route } from 'react-router-dom';
import AppShell from './layouts/AppShell';
import Home from './pages/Home';
import Analytics from './pages/Analytics';
import Dashboard from './pages/Dashboard';
import DebateSetup from './pages/DebateSetup';
import DebateChat from './pages/DebateChat';
import Personas from './pages/Personas';
import Research from './pages/Research';
import Library from './pages/Library';
import Pricing from './pages/Pricing';
import Settings from './pages/Settings';
import History from './pages/History';
import Login from './pages/Login';
import ArgumentSummary from './pages/ArgumentSummary';
import Feedback from './pages/Feedback';
import NotFound from './pages/NotFound';
import ProtectedRoute from './components/ProtectedRoute';
import { WorkspaceProvider } from './context/WorkspaceContext';
export default function App() {
  return <WorkspaceProvider><Routes><Route path="/" element={<Home/>}/><Route element={<AppShell/>}><Route path="/dashboard" element={<Dashboard/>}/><Route path="/setup" element={<DebateSetup/>}/><Route path="/chat" element={<DebateChat/>}/><Route path="/chat/:id" element={<DebateChat/>}/><Route path="/personas" element={<Personas/>}/><Route path="/research" element={<ProtectedRoute><Research/></ProtectedRoute>}/><Route path="/library" element={<ProtectedRoute><Library/></ProtectedRoute>}/><Route path="/pricing" element={<Pricing/>}/><Route path="/settings" element={<Settings/>}/><Route path="/history" element={<ProtectedRoute><History/></ProtectedRoute>}/><Route path="/login" element={<Login/>}/><Route path="/analytics" element={<ProtectedRoute><Analytics/></ProtectedRoute>}/><Route path="/summary" element={<ProtectedRoute><ArgumentSummary/></ProtectedRoute>}/><Route path="/summary/:id" element={<ProtectedRoute><ArgumentSummary/></ProtectedRoute>}/><Route path="/feedback" element={<Feedback/>}/><Route path="*" element={<NotFound/>}/></Route></Routes></WorkspaceProvider>;
}
