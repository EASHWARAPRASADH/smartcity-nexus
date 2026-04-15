import React, { useState, useEffect, useRef, useCallback } from 'react';
import { CitySimulation, EventType } from './lib/simulation';
import { CityCanvas } from './components/CityCanvas';
import { Dashboard } from './components/Dashboard';
import { EventsPanel } from './components/EventsPanel';
import { generateDailyReport, predictTraffic, askCityPlanner } from './lib/ai';
import { 
  Car, 
  Activity, 
  Wind, 
  AlertTriangle, 
  ShieldAlert, 
  Play, 
  Pause, 
  FastForward, 
  RotateCcw,
  FileText,
  BrainCircuit,
  Lock,
  User,
  Shield,
  Search,
  MapPin,
  Send,
  LogOut,
  LogIn
} from 'lucide-react';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './components/ui/card';
import { Slider } from './components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs';
import { Badge } from './components/ui/badge';
import { ScrollArea } from './components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './components/ui/select';
import Markdown from 'react-markdown';
import { auth, db, googleProvider, signInWithPopup, signOut, collection, doc, setDoc, getDoc, addDoc, onSnapshot, query, orderBy, limit, OperationType, handleFirestoreError } from './firebase';

type Role = 'guest' | 'operator' | 'admin';

export default function App() {
  const [sim] = useState(() => new CitySimulation(8, 6));
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [stats, setStats] = useState({ cars: 0, congestion: 0, pollution: 0 });
  const [history, setHistory] = useState<{ time: string; congestion: number; pollution: number; cars: number }[]>([]);
  const [events, setEvents] = useState(sim.events);
  
  const [aiPrediction, setAiPrediction] = useState<string>("Analyzing current traffic patterns...");
  const [lastAiAction, setLastAiAction] = useState<string>("none");
  const [dailyReport, setDailyReport] = useState<string>("");
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  
  const [plannerQuery, setPlannerQuery] = useState("");
  const [plannerResponse, setPlannerResponse] = useState("");
  const [isAskingPlanner, setIsAskingPlanner] = useState(false);
  const [useMaps, setUseMaps] = useState(false);

  const [user, setUser] = useState<any>(null);
  const [role, setRole] = useState<Role>('guest');
  const [isAuthReady, setIsAuthReady] = useState(false);

  // Check if running in local development mode
  const isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

  // Auth Listener
  useEffect(() => {
    // Skip Firebase auth for local development - use mock user
    if (isLocalDev) {
      setUser({ uid: 'local-dev-user', email: 'dev@localhost.com' });
      setRole('admin'); // Full access in local dev
      setIsAuthReady(true);
      return () => {};
    }
    
    const unsubscribe = auth.onAuthStateChanged(async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const userDocRef = doc(db, 'users', currentUser.uid);
          let docExists = false;
          try {
            const userDoc = await getDoc(userDocRef);
            if (userDoc.exists()) {
              docExists = true;
              setRole(userDoc.data().role as Role);
            }
          } catch (error) {
            handleFirestoreError(error, OperationType.GET, 'users');
          }
          
          if (!docExists) {
            try {
              // Create default guest profile
              await setDoc(userDocRef, {
                role: 'guest',
                email: currentUser.email
              });
              setRole('guest');
            } catch (error) {
              handleFirestoreError(error, OperationType.CREATE, 'users');
            }
          }
        } catch (error) {
          console.error("Auth state change error:", error);
        }
      } else {
        setRole('guest');
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout failed", error);
    }
  };

  const handleRoleChange = async (newRole: Role) => {
    if (!user) return;
    
    // Skip Firestore in local dev mode
    if (isLocalDev) {
      setRole(newRole);
      return;
    }
    
    try {
      await setDoc(doc(db, 'users', user.uid), {
        role: newRole,
        email: user.email
      }, { merge: true });
      setRole(newRole);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'users');
    }
  };

  const logAudit = async (action: string, resource: string) => {
    if (!user) return;
    
    // Skip Firestore in local dev mode
    if (isLocalDev) {
      console.log(`[Local Dev] Audit: ${action} on ${resource}`);
      return;
    }
    
    try {
      await addDoc(collection(db, 'audit_logs'), {
        timestamp: new Date().toISOString(),
        userId: user.uid,
        action,
        resource
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'audit_logs');
    }
  };

  // Fetch historical telemetry from Firestore on load
  useEffect(() => {
    // Skip Firestore in local dev mode
    if (isLocalDev) {
      setHistory([]);
      return;
    }
    
    if (!isAuthReady || role === 'guest') return;
    
    const q = query(collection(db, 'telemetry'), orderBy('timestamp', 'desc'), limit(30));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => {
        const d = doc.data();
        const date = new Date(d.timestamp);
        return {
          time: `${date.getHours()}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`,
          congestion: Math.round(d.congestion * 100),
          pollution: Math.round(d.pollution * 100),
          cars: d.cars
        };
      }).reverse(); // Reverse to get chronological order
      
      setHistory(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'telemetry');
    });
    
    return () => unsubscribe();
  }, [isAuthReady, role]);

  // Simulation Loop for React state updates & Firestore streaming
  useEffect(() => {
    let interval: number;
    if (isPlaying && isAuthReady) {
      interval = window.setInterval(async () => {
        const currentStats = {
          cars: sim.totalCars,
          congestion: sim.averageCongestion,
          pollution: sim.averagePollution,
        };
        setStats(currentStats);
        
        // Add to local history (works in both local dev and production)
        const now = new Date();
        const timeStr = `${now.getHours()}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
        
        setHistory(prev => {
          const newPoint = {
            time: timeStr,
            congestion: Math.round(currentStats.congestion * 100),
            pollution: Math.round(currentStats.pollution * 100),
            cars: currentStats.cars
          };
          // Keep last 30 points
          const newHistory = [...prev, newPoint];
          if (newHistory.length > 30) return newHistory.slice(-30);
          return newHistory;
        });
        
        // Stream to Firestore if operator or admin (skip in local dev)
        if ((role === 'operator' || role === 'admin') && !isLocalDev) {
          try {
            await addDoc(collection(db, 'telemetry'), {
              timestamp: new Date().toISOString(),
              cars: currentStats.cars,
              congestion: currentStats.congestion,
              pollution: currentStats.pollution
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, 'telemetry');
          }
        }
      }, 2000); // Every 2 seconds
    }
    return () => clearInterval(interval);
  }, [sim, isPlaying, isAuthReady, role]);

  // AI Prediction Loop (Adaptive Control)
  useEffect(() => {
    let interval: number;
    if (isPlaying && role !== 'guest') {
      interval = window.setInterval(async () => {
        const predictionData = await predictTraffic(sim);
        if (predictionData) {
          setAiPrediction(predictionData.message);
          setLastAiAction(predictionData.action);
          // Apply adaptive control strategies
          if (predictionData.action === 'adjust_lights') {
            sim.intersections.forEach(i => i.interval = predictionData.newInterval || 5000);
          } else if (predictionData.action === 'reduce_spawn') {
            sim.spawnRate = Math.max(0.001, sim.spawnRate * 0.5);
          } else if (predictionData.action === 'increase_spawn') {
            sim.spawnRate = Math.min(0.05, sim.spawnRate * 1.5);
          }
        }
        // Sync events from simulation
        setEvents([...sim.events]);
      }, 15000); // Every 15 seconds
    }
    return () => clearInterval(interval);
  }, [sim, isPlaying, role]);

  const handleAddCar = () => {
    for(let i=0; i<5; i++) sim.spawnCar();
  };

  const handleReset = () => {
    sim.cars = [];
    sim.roads.forEach(r => { r.congestion = 0; r.pollution = 0; });
    sim.events = [];
    setEvents([]);
    setHistory([]);
  };

  const handleTriggerEvent = (type: EventType) => {
    sim.triggerEvent(type);
    setEvents([...sim.events]);
    logAudit('trigger_event', type);
  };

  const handleGenerateReport = async () => {
    setIsGeneratingReport(true);
    await logAudit('generate_report', 'daily_analytics');
    const report = await generateDailyReport(sim);
    setDailyReport(report);
    setIsGeneratingReport(false);
  };

  const handleAskPlanner = async () => {
    if (!plannerQuery.trim()) return;
    setIsAskingPlanner(true);
    await logAudit('query_planner', 'planner_assistant');
    const response = await askCityPlanner(plannerQuery, useMaps);
    setPlannerResponse(response);
    setIsAskingPlanner(false);
  };

  useEffect(() => {
    sim.timeMultiplier = isPlaying ? speed : 0;
  }, [isPlaying, speed, sim]);

  if (!isAuthReady) {
    return <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans">
      {/* Header */}
      <header className="border-b border-border bg-card/50 p-4 flex items-center justify-between sticky top-0 z-10 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="bg-blue-600 p-2 rounded-lg">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Smart City Nexus</h1>
            <p className="text-xs text-muted-foreground font-mono">Traffic & Identity System v2.4</p>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          {user ? (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 bg-secondary px-3 py-1.5 rounded-md border border-border">
                {role === 'admin' ? <Shield className="w-4 h-4 text-destructive" /> : 
                 role === 'operator' ? <ShieldAlert className="w-4 h-4 text-chart-4" /> : 
                 <User className="w-4 h-4 text-muted-foreground" />}
                <Select value={role} onValueChange={(v) => handleRoleChange(v as Role)}>
                  <SelectTrigger className="w-[130px] h-7 border-0 bg-transparent focus:ring-0 text-xs font-medium">
                    <SelectValue placeholder="Select Role" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="guest">Guest View</SelectItem>
                    <SelectItem value="operator">City Operator</SelectItem>
                    <SelectItem value="admin">Administrator</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button variant="outline" size="sm" onClick={handleLogout} className="text-xs">
                <LogOut className="w-4 h-4 mr-2" /> Sign Out
              </Button>
            </div>
          ) : (
            <Button onClick={handleLogin} size="sm" className="bg-blue-600 hover:bg-blue-700">
              <LogIn className="w-4 h-4 mr-2" /> Sign In
            </Button>
          )}
        </div>
      </header>

      <main className="flex-1 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 max-w-[1600px] mx-auto w-full">
        
        {/* Left Column: Controls & AI */}
        <div className="lg:col-span-3 flex flex-col gap-4">
          <Card className="bg-card border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Lock className="w-4 h-4 text-muted-foreground" />
                Simulation Controls
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Button 
                  variant={isPlaying ? "destructive" : "default"} 
                  size="sm" 
                  className="flex-1"
                  onClick={() => setIsPlaying(!isPlaying)}
                  disabled={role === 'guest'}
                >
                  {isPlaying ? <Pause className="w-4 h-4 mr-2" /> : <Play className="w-4 h-4 mr-2" />}
                  {isPlaying ? 'Pause' : 'Start'}
                </Button>
                <Button variant="outline" size="sm" onClick={handleReset} disabled={role === 'guest'}>
                  <RotateCcw className="w-4 h-4" />
                </Button>
              </div>
              
              <div className="space-y-2">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Simulation Speed</span>
                  <span>{speed}x</span>
                </div>
                <Slider 
                  value={[speed]} 
                  min={0.5} 
                  max={5} 
                  step={0.5} 
                  onValueChange={(v) => setSpeed(v[0])}
                  disabled={role === 'guest'}
                />
              </div>

              <Button 
                className="w-full bg-blue-600 hover:bg-blue-700 text-white" 
                onClick={handleAddCar}
                disabled={role === 'guest'}
              >
                <Car className="w-4 h-4 mr-2" />
                Inject Traffic (+5 Cars)
              </Button>

              <div className="pt-4 border-t border-border">
                <p className="text-xs text-muted-foreground mb-2 font-medium uppercase tracking-wider">Simulate Events</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => handleTriggerEvent('emergency')}
                    disabled={role === 'guest'}
                    className="text-xs border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
                  >
                    <span className="mr-1">🚑</span> Ambulance
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => handleTriggerEvent('accident')}
                    disabled={role === 'guest'}
                    className="text-xs border-chart-4/30 hover:bg-chart-4/10 hover:text-chart-4"
                  >
                    <span className="mr-1">⚠️</span> Accident
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => handleTriggerEvent('construction')}
                    disabled={role === 'guest'}
                    className="text-xs border-chart-4/30 hover:bg-chart-4/10 hover:text-chart-4"
                  >
                    <span className="mr-1">🚧</span> Construction
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => handleTriggerEvent('parade')}
                    disabled={role === 'guest'}
                    className="text-xs border-chart-2/30 hover:bg-chart-2/10 hover:text-chart-2"
                  >
                    <span className="mr-1">🎉</span> Parade
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card border-border flex-1 flex flex-col">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-chart-3">
                <BrainCircuit className="w-4 h-4" />
                AI Adaptive Control
              </CardTitle>
              <CardDescription className="text-xs">Powered by Gemini 3.1</CardDescription>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col gap-4">
              <div className="bg-muted p-3 rounded-md border border-border text-sm">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 text-chart-4 font-medium text-xs uppercase tracking-wider">
                    <AlertTriangle className="w-3 h-3" />
                    Live Action
                  </div>
                  {role !== 'guest' && lastAiAction !== 'none' && (
                    <Badge variant="outline" className="text-[10px] bg-muted border-chart-4/30 text-chart-4 uppercase">
                      {lastAiAction.replace('_', ' ')}
                    </Badge>
                  )}
                </div>
                <p className="text-foreground/80 leading-relaxed">
                  {role === 'guest' ? "Access denied. Operator clearance required for live predictions." : aiPrediction}
                </p>
              </div>

              <div className="mt-auto pt-4 border-t border-border">
                <Button 
                  variant="outline" 
                  className="w-full border-chart-3/30 text-chart-3 hover:bg-chart-3/10 hover:text-chart-3"
                  onClick={handleGenerateReport}
                  disabled={isGeneratingReport || role !== 'admin'}
                >
                  <FileText className="w-4 h-4 mr-2" />
                  {isGeneratingReport ? "Analyzing..." : "Generate Daily Report"}
                </Button>
                {role !== 'admin' && <p className="text-[10px] text-muted-foreground text-center mt-2">Admin clearance required for reports.</p>}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Center Column: The Mini World */}
        <div className="lg:col-span-6 flex flex-col gap-4">
          <Card className="bg-card border-border flex-1 overflow-hidden flex flex-col">
            <CardHeader className="p-3 border-b border-border bg-muted/50">
              <div className="flex justify-between items-center">
                <CardTitle className="text-sm font-semibold">Live City Sandbox</CardTitle>
                <div className="flex gap-2">
                  <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/30">
                    <Car className="w-3 h-3 mr-1" /> {stats.cars}
                  </Badge>
                  <Badge variant="outline" className="bg-chart-4/10 text-chart-4 border-chart-4/30">
                    <Activity className="w-3 h-3 mr-1" /> {(stats.congestion * 100).toFixed(0)}%
                  </Badge>
                  <Badge variant="outline" className="bg-chart-1/10 text-chart-1 border-chart-1/30">
                    <Wind className="w-3 h-3 mr-1" /> {(stats.pollution * 100).toFixed(0)}%
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0 flex-1 relative min-h-[400px]">
              <CityCanvas simulation={sim} />
              
              {/* Overlay Legend */}
              <div className="absolute bottom-4 left-4 bg-card/90 backdrop-blur-sm p-2 rounded-md border border-border text-[10px] space-y-1">
                <div className="flex items-center gap-2"><div className="w-3 h-3 bg-[#334155] rounded-sm"></div> Residential</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 bg-[#1e40af] rounded-sm"></div> Commercial</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 bg-[#78350f] rounded-sm"></div> Industrial</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 bg-[#166534] rounded-sm"></div> Park</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 bg-[#991b1b] rounded-sm"></div> Hospital</div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 bg-[#4c1d95] rounded-sm"></div> Downtown</div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Dashboard & Reports */}
        <div className="lg:col-span-3 flex flex-col gap-4">
          <Card className="bg-card border-border h-[420px]">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Real-Time Telemetry</CardTitle>
            </CardHeader>
            <CardContent className="h-[360px] p-2">
              {role === 'guest' ? (
                <div className="h-full flex items-center justify-center text-sm text-muted-foreground flex-col gap-2">
                  <Lock className="w-8 h-8 opacity-20" />
                  Telemetry locked for guests.
                </div>
              ) : (
                <Dashboard data={history} />
              )}
            </CardContent>
          </Card>

          <EventsPanel events={events} isGuest={role === 'guest'} />

          <Card className="bg-card border-border flex-1 flex flex-col">
            <Tabs defaultValue="reports" className="flex-1 flex flex-col">
              <CardHeader className="pb-2 pt-3 px-4 border-b border-border">
                <TabsList className="grid w-full grid-cols-2 bg-muted">
                  <TabsTrigger value="reports" className="text-xs">Reports</TabsTrigger>
                  <TabsTrigger value="planner" className="text-xs">City Planner</TabsTrigger>
                </TabsList>
              </CardHeader>
              <CardContent className="flex-1 p-0 overflow-hidden">
                <TabsContent value="reports" className="h-full m-0">
                  <ScrollArea className="h-full px-4 py-4">
                    {dailyReport ? (
                      <div className="prose prose-invert prose-sm max-w-none">
                        <div className="markdown-body text-slate-300">
                          <Markdown>{dailyReport}</Markdown>
                        </div>
                      </div>
                    ) : (
                      <div className="h-full flex items-center justify-center text-sm text-slate-500 italic text-center p-4">
                        No reports generated today. Click "Generate Daily Report" to run AI analysis.
                      </div>
                    )}
                  </ScrollArea>
                </TabsContent>
                
                <TabsContent value="planner" className="h-full m-0 flex flex-col">
                  <div className="p-3 border-b border-border bg-muted/50 flex gap-2">
                    <Button 
                      variant={useMaps ? "outline" : "default"} 
                      size="sm" 
                      className={`flex-1 text-xs ${!useMaps ? 'bg-blue-600 hover:bg-blue-700' : ''}`}
                      onClick={() => setUseMaps(false)}
                    >
                      <Search className="w-3 h-3 mr-1" /> Web Search
                    </Button>
                    <Button 
                      variant={useMaps ? "default" : "outline"} 
                      size="sm" 
                      className={`flex-1 text-xs ${useMaps ? 'bg-emerald-600 hover:bg-emerald-700' : ''}`}
                      onClick={() => setUseMaps(true)}
                    >
                      <MapPin className="w-3 h-3 mr-1" /> Maps Data
                    </Button>
                  </div>
                  
                  <ScrollArea className="flex-1 px-4 py-4">
                    {plannerResponse ? (
                      <div className="prose prose-invert prose-sm max-w-none">
                        <div className="markdown-body text-slate-300">
                          <Markdown>{plannerResponse}</Markdown>
                        </div>
                      </div>
                    ) : (
                      <div className="h-full flex items-center justify-center text-sm text-slate-500 italic text-center p-4">
                        Ask the AI City Planner about real-world traffic solutions, urban planning, or nearby locations.
                      </div>
                    )}
                  </ScrollArea>
                  
                  <div className="p-3 border-t border-border bg-muted/50">
                    <div className="flex gap-2">
                      <input 
                        type="text" 
                        value={plannerQuery}
                        onChange={(e) => setPlannerQuery(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAskPlanner()}
                        placeholder="Ask about city planning..." 
                        className="flex-1 bg-muted border border-border rounded-md px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                      />
                      <Button size="sm" onClick={handleAskPlanner} disabled={isAskingPlanner || !plannerQuery.trim()}>
                        {isAskingPlanner ? <Activity className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                </TabsContent>
              </CardContent>
            </Tabs>
          </Card>
        </div>

      </main>
    </div>
  );
}
