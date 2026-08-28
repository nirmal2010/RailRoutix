import React, { useState, useEffect, useRef, useMemo } from 'react';

interface Segment {
  class: string;
  coach: string;
  from: string;
  to: string;
  vacancy: number;
}

interface Connection {
  train_number: string;
  departure_time?: string;
  segment_1: Segment;
  segment_2: Segment | null;
  gap_station_from: string;
  gap_station_to: string;
  intermediate_station_count: number;
  gap_duration_minutes: number;
  classification: string;
  score: number;
  confidence: string;
}

interface ExcludedTrain {
  train_number: string;
  train_name: string;
  reason: string;
}

interface TrainRouteStation {
  station_code: string;
  station_name: string;
  arrivalTime: string;
  departureTime: string;
}

interface TrainStore {
  train_number: string;
  train_name: string;
  departure_time?: string;
  route: TrainRouteStation[];
  status: string;
}

interface PlanResult {
  boarding: string;
  destination: string;
  date: string;
  trains: Record<string, TrainStore>;
  recommendations: Connection[];
  exclusions: ExcludedTrain[];
}

const AGENT_STEPS = [
  "🚀 [Input Validation Agent] Validating search codes & date...",
  "🛤️ [Train Route Agent] Fetching route coordinates and station lists...",
  "🌐 [IRCTC Chart Agent] Activating browser session & WAF cookies...",
  "📊 [Extraction Agent] Downloading vacancy reports from composition tables...",
  "🧩 [Combination Agent] Matching forward-moving seat combinations...",
  "🏆 [Scoring Agent] Calculating transition scores & intermediate stop gaps...",
  "💡 [Booking Strategy Agent] Checking rule criteria & layout practicality...",
  "🛡️ [Verification Agent] Double-checking directionality and vacancy counts...",
  "🥇 [Ranking Agent] Generating optimal global sorting list...",
  "📄 [Report Agent] Formatting plan report..."
];

const getLocalDateStr = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export default function App() {
  const [mainTab, setMainTab] = useState<'optimizer' | 'quotaFinder'>('optimizer');

  // Same-Train Optimizer state
  const [boarding, setBoarding] = useState('CBE');
  const [destination, setDestination] = useState('MAS');
  const [date, setDate] = useState(() => getLocalDateStr(0));
  const [preferredClass, setPreferredClass] = useState('');

  const [loading, setLoading] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [results, setResults] = useState<PlanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'recommendations' | 'exclusions'>('recommendations');
  const [selectedConnection, setSelectedConnection] = useState<Connection | null>(null);
  const [departureSort, setDepartureSort] = useState<'default' | 'dep_asc' | 'dep_desc'>('default');
  const [expandedTrainNo, setExpandedTrainNo] = useState<string | null>(null);
  
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  // Alternative Quota Finder state
  const [quotaBoarding, setQuotaBoarding] = useState('CBE');
  const [quotaDestination, setQuotaDestination] = useState('MAS');
  const [quotaDate, setQuotaDate] = useState(() => getLocalDateStr(0));
  const [quotaClass, setQuotaClass] = useState('');
  const [quotaSchedule, setQuotaSchedule] = useState('');
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [quotaResults, setQuotaResults] = useState<any | null>(null);
  const [quotaSort, setQuotaSort] = useState<'default' | 'dep_asc' | 'dep_desc'>('default');
  const [copied, setCopied] = useState(false);

  const logContainerRef = useRef<HTMLDivElement>(null);

  const handleQuotaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuotaLoading(true);
    setQuotaResults(null);
    setQuotaError(null);
    setCopied(false);

    try {
      let parsedSchedule: any = null;
      if (quotaSchedule.trim()) {
        try {
          parsedSchedule = JSON.parse(quotaSchedule);
        } catch (err) {
          parsedSchedule = quotaSchedule;
        }
      }

      const apiBaseUrl = import.meta.env.VITE_API_URL || '';
      const response = await fetch(`${apiBaseUrl}/api/alternative-stations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_boarding: quotaBoarding,
          destination: quotaDestination,
          train_schedule: parsedSchedule || null,
          date: quotaDate,
          preferred_class: quotaClass || null
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Failed to retrieve alternative stations.');
      }

      setQuotaResults(data);
    } catch (err: any) {
      setQuotaError(err.message || 'An unexpected error occurred.');
    } finally {
      setQuotaLoading(false);
    }
  };

  useEffect(() => {
    if (theme === 'light') {
      document.body.classList.add('light-theme');
    } else {
      document.body.classList.remove('light-theme');
    }
  }, [theme]);

  // Auto-scroll logs to bottom
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  // Handle ESC key to close connection sidebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedConnection(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setResults(null);
    setError(null);
    setLogs([]);
    setCurrentPage(1);
    setSelectedConnection(null);
    setExpandedTrainNo(null);

    // Simulate agent pipeline logs step-by-step
    let currentStep = 0;
    const logInterval = setInterval(() => {
      if (currentStep < AGENT_STEPS.length) {
        setLogs(prev => [...prev, AGENT_STEPS[currentStep]]);
        currentStep++;
      } else {
        clearInterval(logInterval);
      }
    }, 1200);

    try {
      const apiBaseUrl = import.meta.env.VITE_API_URL || '';
      const response = await fetch(`${apiBaseUrl}/api/plan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          boarding,
          destination,
          date,
          preferred_class: preferredClass || null
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || 'Failed to retrieve connection plan.');
      }

      // Stop the log loop and load results
      clearInterval(logInterval);
      setLogs(prev => [...prev, "✅ [Report Agent] Done! Loading connections to dashboard..."]);
      setTimeout(() => {
        setResults(data);
        setSelectedConnection(null);
        setExpandedTrainNo(null);
        setLoading(false);
      }, 800);

    } catch (err: any) {
      clearInterval(logInterval);
      setError(err.message || 'An unexpected error occurred.');
      setLoading(false);
    }
  };

  const getBadgeClass = (classification: string) => {
    switch (classification.toUpperCase()) {
      case 'DIRECT':
      case 'EXCELLENT': return 'badge excellent';
      case 'GOOD': return 'badge good';
      case 'ACCEPTABLE': return 'badge acceptable';
      default: return 'badge excluded';
    }
  };

  const formatReason = (reason: string) => {
    const maps: Record<string, string> = {
      "ROUTE_VERIFICATION_FAILED": "Train route verification failed. Station sequence is not available or stations do not match.",
      "VACANCY_DATA_UNAVAILABLE": "Vacancy data unavailable. Charts not prepared yet or no empty seats found.",
      "IRCTC_SOURCE_UNAVAILABLE": "IRCTC charts portal unavailable or rate-limited.",
      "NO_PRACTICAL_COMBINATIONS_FOUND": "No seat combination found within the <= 90 minutes connection threshold."
    };
    return maps[reason] || reason;
  };

  const getClassRank = (cls: string) => {
    const ranks: Record<string, number> = { "DIRECT": 4, "EXCELLENT": 3, "GOOD": 2, "ACCEPTABLE": 1 };
    return ranks[cls.toUpperCase()] || 0;
  };

  const parseTimeToMinutes = (timeStr: string) => {
    if (!timeStr || timeStr === '--') return 9999;
    const parts = timeStr.split(':');
    if (parts.length < 2) return 9999;
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    return isNaN(h) || isNaN(m) ? 9999 : h * 60 + m;
  };

  const groupedTrains = useMemo(() => {
    if (!results || !results.recommendations) return [];

    const groups: Record<string, {
      train_number: string;
      train_name: string;
      departure_time: string;
      best_classification: string;
      best_score: number;
      options: Connection[];
    }> = {};

    results.recommendations.forEach(rec => {
      const trainNo = rec.train_number;
      const trainInfo = results.trains[trainNo];
      const trainName = trainInfo?.train_name || 'SF EXP';
      const departureTime = rec.departure_time || trainInfo?.departure_time || '--';

      if (!groups[trainNo]) {
        groups[trainNo] = {
          train_number: trainNo,
          train_name: trainName,
          departure_time: departureTime,
          best_classification: rec.classification,
          best_score: rec.score,
          options: []
        };
      }

      groups[trainNo].options.push(rec);

      const currentRank = getClassRank(rec.classification);
      const bestRank = getClassRank(groups[trainNo].best_classification);
      if (currentRank > bestRank) {
        groups[trainNo].best_classification = rec.classification;
        groups[trainNo].best_score = rec.score;
      }
    });

    Object.values(groups).forEach(g => {
      g.options.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.gap_duration_minutes - b.gap_duration_minutes;
      });
    });

    const groupsArray = Object.values(groups);
    if (departureSort === 'dep_asc') {
      groupsArray.sort((a, b) => parseTimeToMinutes(a.departure_time) - parseTimeToMinutes(b.departure_time));
    } else if (departureSort === 'dep_desc') {
      groupsArray.sort((a, b) => parseTimeToMinutes(b.departure_time) - parseTimeToMinutes(a.departure_time));
    } else {
      groupsArray.sort((a, b) => b.best_score - a.best_score);
    }

    return groupsArray;
  }, [results, departureSort]);

  return (
    <div className="container">
      <header className="header" style={{ position: 'relative' }}>
        <button 
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          style={{ 
            position: 'absolute', 
            right: 0, 
            top: 0, 
            padding: '0.5rem 1rem', 
            borderRadius: '8px', 
            cursor: 'pointer', 
            background: 'var(--primary)', 
            border: 'none', 
            color: '#fff',
            fontWeight: 600,
            fontSize: '0.85rem'
          }}
        >
          {theme === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode'}
        </button>
        <h1>RailRoutix Routing Suite</h1>
        <p>Intelligent Indian Railways Multi-Segment Seat Optimization & Transit Suite</p>
      </header>
      {/* Main Feature Tabs */}
      <div className="tabs-header" style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'center' }}>
        <button
          className={`tab-btn ${mainTab === 'optimizer' ? 'active' : ''}`}
          onClick={() => setMainTab('optimizer')}
        >
          🚄 Same-Train Optimizer
        </button>
        <button
          className={`tab-btn ${mainTab === 'quotaFinder' ? 'active' : ''}`}
          onClick={() => setMainTab('quotaFinder')}
        >
          🔍 Alternative Quota Finder
        </button>
      </div>

      {mainTab === 'optimizer' && (
        <div className="dashboard-grid">
        {/* Left Control Panel */}
        <div className="card">
          <h2 style={{ marginBottom: '1.25rem', fontSize: '1.25rem' }}>Parameter Configuration</h2>
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>Boarding Station (Origin)</label>
              <input
                type="text"
                className="form-input"
                value={boarding}
                onChange={(e) => setBoarding(e.target.value.toUpperCase())}
                placeholder="e.g. CBE"
                required
              />
            </div>
            <div className="form-group">
              <label>Destination Station (Terminal)</label>
              <input
                type="text"
                className="form-input"
                value={destination}
                onChange={(e) => setDestination(e.target.value.toUpperCase())}
                placeholder="e.g. MAS"
                required
              />
            </div>
            <div className="form-group">
              <label>Operational Date</label>
              <input
                type="date"
                className="form-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                min={getLocalDateStr(-1)}
                max={getLocalDateStr(1)}
                required
              />
            </div>
            <div className="form-group">
              <label>Class Tier Preference (Optional)</label>
              <select
                className="form-input"
                value={preferredClass}
                onChange={(e) => setPreferredClass(e.target.value)}
              >
                <option value="">All Classes</option>
                <option value="1A">First AC (1A)</option>
                <option value="2A">Second AC (2A)</option>
                <option value="3A">Third AC (3A)</option>
                <option value="SL">Sleeper Class (SL)</option>
                <option value="CC">AC Chair Car (CC)</option>
                <option value="2S">Second Seating (2S)</option>
              </select>
            </div>

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Searching Seat Availability...' : 'Find Seats & Connections'}
            </button>
          </form>

          {/* Real-time Agent Log Console */}
          {loading && (
            <div style={{ marginTop: '1.5rem' }}>
              <label className="form-group" style={{ display: 'block', fontSize: '0.85rem', marginBottom: '0.4rem', fontWeight: 600 }}>
                Agent Orchestration Log
              </label>
              <div className="console-log" ref={logContainerRef}>
                {logs.map((log, i) => (
                  <div key={i}>{log}</div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Output Panel */}
        <div className="card" style={{ minHeight: '400px' }}>
          {error && (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#ef4444' }}>
              <h3 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Search Failed</h3>
              <p>{error}</p>
            </div>
          )}

          {!loading && !results && !error && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', padding: '3rem 1rem', textAlign: 'center' }}>
              <div style={{ fontSize: '3rem', marginBottom: '1.5rem' }}>🎫</div>
              <h3 style={{ fontSize: '1.5rem', color: 'var(--text-primary)', marginBottom: '0.5rem' }}>No Query Run</h3>
              <p style={{ color: 'var(--text-secondary)', maxWidth: '400px', lineHeight: 1.5 }}>
                Enter your journey parameters on the left and submit to query seat combinations across different portions of the same train.
              </p>
            </div>
          )}

          {loading && logs.length === 0 && (
            <div className="loading-panel">
              <div className="spinner"></div>
              <p>Spinning up browser subagent and connecting to IRCTC charts...</p>
            </div>
          )}

          {loading && logs.length > 0 && (
            <div className="loading-panel">
              <div className="spinner"></div>
              <p style={{ fontWeight: 500, color: 'var(--primary)' }}>In Transit 🚄 Our agents are curating your journey...</p>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
                Executing visual searches, cookie caching, and table queries.
              </p>
            </div>
          )}

          {results && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--card-border)', paddingBottom: '1.25rem', marginBottom: '1.5rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.3rem', color: 'var(--text-primary)' }}>
                    Query: {results.boarding} → {results.destination}
                  </h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
                    Journey Date: **{results.date}**
                  </p>
                </div>
                <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  Found **{results.recommendations.length}** options
                </div>
              </div>

              {/* Tabs */}
              <div className="tabs-header">
                <button
                  className={`tab-btn ${activeTab === 'recommendations' ? 'active' : ''}`}
                  onClick={() => setActiveTab('recommendations')}
                >
                  Practical Connections ({results.recommendations.length})
                </button>
                <button
                  className={`tab-btn ${activeTab === 'exclusions' ? 'active' : ''}`}
                  onClick={() => setActiveTab('exclusions')}
                >
                  Excluded Trains ({results.exclusions.length})
                </button>
              </div>

              {/* Recommendations Tab */}
              {activeTab === 'recommendations' && (
                <div>
                  {results.recommendations.length === 0 ? (
                    <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      <p>No practical same-train connections found for this journey segment.</p>
                      <p style={{ fontSize: '0.9rem', marginTop: '0.5rem' }}>Try checking other trains or dates.</p>
                    </div>
                  ) : (
                    <div>
                      {/* Sort Selector and Grouped Table */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '1rem' }}>
                        <div style={{ fontSize: '0.95rem', color: 'var(--text-secondary)' }}>
                          Showing **{groupedTrains.length}** trains with seat connections
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <label style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Sort By:</label>
                          <select
                            value={departureSort}
                            onChange={(e) => {
                              setDepartureSort(e.target.value as any);
                              setCurrentPage(1);
                            }}
                            style={{
                              background: 'rgba(31, 41, 55, 0.65)',
                              border: '1px solid var(--card-border)',
                              color: 'var(--text-primary)',
                              borderRadius: '8px',
                              padding: '0.4rem 0.8rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              cursor: 'pointer'
                            }}
                          >
                            <option value="default">Best Match (Default)</option>
                            <option value="dep_asc">Departure Time (Earliest First)</option>
                            <option value="dep_desc">Departure Time (Latest First)</option>
                          </select>
                        </div>
                      </div>

                      <div className="table-wrapper" style={{ marginBottom: 0 }}>
                        <table style={{ borderCollapse: 'separate', borderSpacing: '0 8px' }}>
                          <thead>
                            <tr>
                              <th style={{ background: 'transparent', borderBottom: 'none', width: '60px' }}>#</th>
                              <th style={{ background: 'transparent', borderBottom: 'none' }}>Train Service</th>
                              <th style={{ background: 'transparent', borderBottom: 'none' }}>Departure</th>
                              <th style={{ background: 'transparent', borderBottom: 'none' }}>Highest Feasibility</th>
                              <th style={{ background: 'transparent', borderBottom: 'none' }}>Seat Options</th>
                              <th style={{ background: 'transparent', borderBottom: 'none', textAlign: 'right' }}>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {groupedTrains.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map((group, idx) => {
                              const globalIndex = (currentPage - 1) * itemsPerPage + idx;
                              const isExpanded = expandedTrainNo === group.train_number;
                              return (
                                <React.Fragment key={group.train_number}>
                                  {/* Main Train Row */}
                                  <tr
                                    className={`clickable-row ${isExpanded ? 'selected-row' : ''}`}
                                    onClick={() => setExpandedTrainNo(isExpanded ? null : group.train_number)}
                                    style={{
                                      background: 'var(--card-bg)',
                                      cursor: 'pointer',
                                      transition: 'all 0.2s ease',
                                    }}
                                  >
                                    <td style={{ fontWeight: 600, borderBottom: 'none', borderTopLeftRadius: '12px', borderBottomLeftRadius: '12px' }}>
                                      {globalIndex + 1}
                                    </td>
                                    <td style={{ borderBottom: 'none' }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                        <span style={{ fontSize: '1.2rem' }}>🚄</span>
                                        <div>
                                          <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '1rem' }}>{group.train_number}</div>
                                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{group.train_name}</div>
                                        </div>
                                      </div>
                                    </td>
                                    <td style={{ borderBottom: 'none', fontWeight: 600, color: 'var(--primary)' }}>
                                      🕒 {group.departure_time}
                                    </td>
                                    <td style={{ borderBottom: 'none' }}>
                                      <span className={getBadgeClass(group.best_classification)}>
                                        {group.best_classification}
                                      </span>
                                    </td>
                                    <td style={{ borderBottom: 'none', color: 'var(--text-secondary)' }}>
                                      <strong>{group.options.length}</strong> combinations available
                                    </td>
                                    <td style={{ borderBottom: 'none', textAlign: 'right', borderTopRightRadius: '12px', borderBottomRightRadius: '12px', paddingRight: '1.5rem' }}>
                                      <button
                                        style={{
                                          background: 'transparent',
                                          border: 'none',
                                          color: 'var(--text-secondary)',
                                          fontSize: '1rem',
                                          cursor: 'pointer',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '0.25rem',
                                          fontWeight: 600
                                        }}
                                      >
                                        {isExpanded ? 'Hide Options ▴' : 'Show Options ▾'}
                                      </button>
                                    </td>
                                  </tr>

                                  {/* Expanded Section */}
                                  {isExpanded && (
                                    <tr>
                                      <td colSpan={6} style={{ padding: '0.75rem 1.5rem 1.5rem 1.5rem', background: 'rgba(99, 102, 241, 0.02)', borderBottom: 'none' }}>
                                        <div 
                                          style={{
                                            background: 'rgba(0, 0, 0, 0.2)',
                                            borderRadius: '12px',
                                            padding: '1.25rem',
                                            border: '1px solid rgba(255, 255, 255, 0.05)',
                                            boxShadow: 'inset 0 2px 10px rgba(0, 0, 0, 0.5)'
                                          }}
                                        >
                                          <h5 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', marginBottom: '0.75rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <span>💺</span> Available Seat Combinations for Train {group.train_number}
                                          </h5>
                                          
                                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                            {group.options.map((opt, optIdx) => {
                                              const hasTwoSegments = opt.segment_2 !== null;
                                              return (
                                                <div 
                                                  key={optIdx} 
                                                  style={{ 
                                                    background: 'rgba(17, 24, 39, 0.6)', 
                                                    borderRadius: '8px', 
                                                    padding: '0.9rem 1.2rem', 
                                                    border: '1px solid rgba(255, 255, 255, 0.03)',
                                                    display: 'flex', 
                                                    justifyContent: 'space-between', 
                                                    alignItems: 'center',
                                                    flexWrap: 'wrap',
                                                    gap: '1rem',
                                                    transition: 'border-color 0.2s ease, transform 0.2s ease',
                                                  }}
                                                  className="seat-option-card"
                                                >
                                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', flex: 1, minWidth: '250px' }}>
                                                    {/* Segments Display */}
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                                      <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                                                        {opt.segment_1.from} → {opt.segment_1.to}
                                                      </span>
                                                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                        ({opt.segment_1.class} | Coach {opt.segment_1.coach})
                                                      </span>
                                                      
                                                      {hasTwoSegments && (
                                                        <>
                                                          <span style={{ color: 'var(--primary)' }}>➔</span>
                                                          <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                                                            {opt.segment_2!.from} → {opt.segment_2!.to}
                                                          </span>
                                                          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                            ({opt.segment_2!.class} | Coach {opt.segment_2!.coach})
                                                          </span>
                                                        </>
                                                      )}
                                                    </div>

                                                    {/* Layover and stop details */}
                                                    <div style={{ display: 'flex', gap: '1rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                                      {hasTwoSegments ? (
                                                        <>
                                                          <span>🔄 Switch Seats: <strong>{opt.gap_duration_minutes} min</strong> gap</span>
                                                          <span>•</span>
                                                          <span>🚉 <strong>{opt.intermediate_station_count} stops</strong> between switch</span>
                                                        </>
                                                      ) : (
                                                        <span style={{ color: '#10b981', fontWeight: 550 }}>✓ Direct Transit (No switches needed)</span>
                                                      )}
                                                    </div>
                                                  </div>

                                                  {/* Vacancy and Action */}
                                                  <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
                                                    <div style={{ textAlign: 'right' }}>
                                                      <span className={getBadgeClass(opt.classification)} style={{ marginRight: '0.5rem' }}>
                                                        {opt.classification}
                                                      </span>
                                                      <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                                                        💺 {hasTwoSegments ? `${opt.segment_1.vacancy} + ${opt.segment_2!.vacancy}` : `${opt.segment_1.vacancy}`} Seats
                                                      </span>
                                                    </div>

                                                    <button
                                                      className="btn-primary"
                                                      onClick={() => setSelectedConnection(opt)}
                                                      style={{
                                                        width: 'auto',
                                                        padding: '0.45rem 1rem',
                                                        fontSize: '0.85rem',
                                                        borderRadius: '6px',
                                                        boxShadow: 'none'
                                                      }}
                                                    >
                                                      View Timeline
                                                    </button>
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Pagination Controls */}
                      {groupedTrains.length > 0 && (
                        <div className="pagination">
                          <button 
                            className="pagination-btn"
                            disabled={currentPage === 1} 
                            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                          >
                            &laquo; Previous
                          </button>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <span className="pagination-info">
                              Showing {Math.min((currentPage - 1) * itemsPerPage + 1, groupedTrains.length)} to {Math.min(currentPage * itemsPerPage, groupedTrains.length)} of {groupedTrains.length} trains
                            </span>
                            <select 
                              value={itemsPerPage} 
                              onChange={(e) => { setItemsPerPage(Number(e.target.value)); setCurrentPage(1); }}
                              style={{ background: 'rgba(31, 41, 55, 0.5)', border: '1px solid var(--card-border)', color: 'var(--text-primary)', borderRadius: '4px', padding: '0.3rem 0.6rem' }}
                            >
                              <option value={10}>10 / page</option>
                              <option value={20}>20 / page</option>
                              <option value={50}>50 / page</option>
                            </select>
                          </div>
                          <button 
                            className="pagination-btn"
                            disabled={currentPage === Math.ceil(groupedTrains.length / itemsPerPage) || groupedTrains.length === 0} 
                            onClick={() => setCurrentPage(p => Math.min(Math.ceil(groupedTrains.length / itemsPerPage), p + 1))}
                          >
                            Next &raquo;
                          </button>
                        </div>
                      )}

                      {/* Frosted Glass Overlay Detail Modal Popup */}
                      {selectedConnection !== null && (() => {
                        const rec = selectedConnection;
                        const trainData = results.trains[rec.train_number];
                        const routeStr = trainData?.route.map(s => s.station_code).join(' → ') || '';

                        const s1_from_time = trainData?.route.find(s => s.station_code === rec.segment_1.from)?.departureTime || '--';
                        const s1_to_time = trainData?.route.find(s => s.station_code === rec.segment_1.to)?.arrivalTime || '--';
                        const s2_to_time = rec.segment_2 ? (trainData?.route.find(s => s.station_code === rec.segment_2.to)?.arrivalTime || '--') : '--';

                        return (
                          <div 
                            className="modal-overlay" 
                            onClick={() => setSelectedConnection(null)}
                          >
                            <div 
                              className="modal-card card timeline-card" 
                              onClick={(e) => e.stopPropagation()}
                            >
                              {/* Modal Header */}
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                                <h4 style={{ color: 'var(--text-primary)', fontSize: '1.25rem', fontWeight: 700 }}>
                                  Train {rec.train_number} ({trainData?.train_name || 'SF EXP'})
                                </h4>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                  <span className={getBadgeClass(rec.classification)}>{rec.classification}</span>
                                  <button 
                                    onClick={() => setSelectedConnection(null)}
                                    style={{
                                      background: 'transparent',
                                      border: 'none',
                                      color: 'var(--text-secondary)',
                                      fontSize: '1.75rem',
                                      cursor: 'pointer',
                                      padding: '0 0.5rem',
                                      lineHeight: '1',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      transition: 'color 0.2s ease',
                                    }}
                                    onMouseEnter={(e) => e.currentTarget.style.color = 'var(--text-primary)'}
                                    onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-secondary)'}
                                    title="Close Details (Esc)"
                                  >
                                    &times;
                                  </button>
                                </div>
                              </div>

                              <div className="timeline-route" style={{ marginBottom: '1.5rem', background: 'rgba(0, 0, 0, 0.25)', padding: '0.6rem 0.85rem' }}>
                                <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Route Path:</span> {routeStr}
                              </div>

                              {/* Timeline Visuals */}
                              {rec.segment_2 === null ? (
                                <div className="timeline-flex" style={{ margin: '2.5rem 0' }}>
                                  {/* Station 1 */}
                                  <div className="timeline-node">
                                    <div className="station-code">{rec.segment_1.from}</div>
                                    <div className="time">Dep: {s1_from_time}</div>
                                  </div>
                                  
                                  {/* Arrow */}
                                  <div className="timeline-arrow">
                                    <div className="timeline-arrow-info">
                                      Direct Journey ({rec.segment_1.from} &rarr; {rec.segment_1.to} | {rec.segment_1.class}, Coach {rec.segment_1.coach})
                                    </div>
                                  </div>

                                  {/* Station 2 */}
                                  <div className="timeline-node">
                                    <div className="station-code">{rec.segment_1.to}</div>
                                    <div className="time">Arr: {s1_to_time}</div>
                                  </div>
                                </div>
                              ) : (
                                <div className="timeline-flex" style={{ margin: '2.5rem 0' }}>
                                  {/* Station 1 */}
                                  <div className="timeline-node">
                                    <div className="station-code">{rec.segment_1.from}</div>
                                    <div className="time">Dep: {s1_from_time}</div>
                                  </div>

                                  {/* Arrow 1 */}
                                  <div className="timeline-arrow">
                                    <div className="timeline-arrow-info">
                                      Ticket 1 ({rec.segment_1.from} &rarr; {rec.segment_1.to} | {rec.segment_1.class}, Coach {rec.segment_1.coach})
                                    </div>
                                  </div>

                                  {/* Switch coach node */}
                                  <div className="timeline-switch" style={{ padding: '0.4rem 0.75rem', minWidth: '120px' }}>
                                    <span className="switch-title">Switch Seats</span>
                                    <span className="switch-info" style={{ fontSize: '0.8rem' }}>{rec.gap_duration_minutes}m Gap</span>
                                    <span className="switch-info" style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{rec.intermediate_station_count} stops</span>
                                  </div>

                                  {/* Arrow 2 */}
                                  <div className="timeline-arrow">
                                    <div className="timeline-arrow-info">
                                      Ticket 2 ({rec.segment_2.from} &rarr; {rec.segment_2.to} | {rec.segment_2.class}, Coach {rec.segment_2.coach})
                                    </div>
                                  </div>

                                  {/* Station 3 */}
                                  <div className="timeline-node">
                                    <div className="station-code">{rec.segment_2.to}</div>
                                    <div className="time">Arr: {s2_to_time}</div>
                                  </div>
                                </div>
                              )}

                              <div className="timeline-footer" style={{ marginTop: '2rem', paddingTop: '1.25rem', borderTop: '1px solid rgba(255, 255, 255, 0.05)', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                                <div className="reason" style={{ fontSize: '0.9rem', lineHeight: 1.5 }}>
                                  {rec.segment_2 === null ? (
                                    `💡 Routing Strategy: A direct booking option is available. Secure a ticket from ${rec.segment_1.from} to ${rec.segment_1.to} in Coach ${rec.segment_1.coach} (${rec.segment_1.class}) with ${rec.segment_1.vacancy} open seats.`
                                  ) : (
                                    `💡 Routing Strategy: Combine Ticket 1 (${rec.segment_1.from} → ${rec.segment_1.to} in ${rec.segment_1.class}, Coach ${rec.segment_1.coach}) and Ticket 2 (${rec.segment_2.from} → ${rec.segment_2.to} in ${rec.segment_2.class}, Coach ${rec.segment_2.coach}). Switch seat assignments at ${rec.segment_1.to} station. The layover gap is extremely safe.`
                                  )}
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                  <button
                                    onClick={async () => {
                                      setSelectedConnection(null);
                                      setMainTab('quotaFinder');
                                      setQuotaBoarding(boarding);
                                      setQuotaDestination(destination);
                                      if (trainData) {
                                        const routeJson = JSON.stringify(trainData.route, null, 2);
                                        setQuotaSchedule(routeJson);
                                        
                                        // Trigger API call immediately
                                        setQuotaLoading(true);
                                        setQuotaResults(null);
                                        setQuotaError(null);
                                        setCopied(false);
                                        try {
                                          const apiBaseUrl = import.meta.env.VITE_API_URL || '';
                                          const response = await fetch(`${apiBaseUrl}/api/alternative-stations`, {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({
                                              current_boarding: boarding,
                                              destination: destination,
                                              train_schedule: trainData.route
                                            })
                                          });
                                          const data = await response.json();
                                          if (!response.ok) {
                                            throw new Error(data.detail || 'Failed to retrieve alternative stations.');
                                          }
                                          setQuotaResults(data);
                                        } catch (err: any) {
                                          setQuotaError(err.message || 'An unexpected error occurred.');
                                        } finally {
                                          setQuotaLoading(false);
                                        }
                                      }
                                    }}
                                    className="pagination-btn"
                                    style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                                  >
                                    🔍 Check Alternative Quotas for Train {rec.train_number}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {/* Exclusions Tab */}
              {activeTab === 'exclusions' && (
                <div>
                  <div className="table-wrapper">
                    <table>
                      <thead>
                        <tr>
                          <th>Train</th>
                          <th>Train Name</th>
                          <th>Status / Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {results.exclusions.map((ex, idx) => (
                          <tr key={idx}>
                            <td style={{ fontWeight: 600 }}>{ex.train_number}</td>
                            <td>{ex.train_name}</td>
                            <td>
                              <span className="badge excluded" style={{ display: 'inline', padding: '0.2rem 0.5rem', fontSize: '0.75rem', marginRight: '10px' }}>
                                {ex.reason}
                              </span>
                              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                {formatReason(ex.reason)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        </div>
      )}

      {mainTab === 'quotaFinder' && (
        <div className="dashboard-grid">
          {/* Left Panel */}
          <div className="card">
            <h2 style={{ marginBottom: '1.25rem', fontSize: '1.25rem' }}>Quota Finder Parameters</h2>
            <form onSubmit={handleQuotaSubmit}>
              <div className="form-group">
                <label>Current Boarding Station</label>
                <input
                  type="text"
                  className="form-input"
                  value={quotaBoarding}
                  onChange={(e) => setQuotaBoarding(e.target.value.toUpperCase())}
                  placeholder="e.g. CBE"
                  required
                />
              </div>
              <div className="form-group">
                <label>Destination Station</label>
                <input
                  type="text"
                  className="form-input"
                  value={quotaDestination}
                  onChange={(e) => setQuotaDestination(e.target.value.toUpperCase())}
                  placeholder="e.g. MAS"
                  required
                />
              </div>
              <div className="form-group">
                <label>Operational Date</label>
                <input
                  type="date"
                  className="form-input"
                  value={quotaDate}
                  onChange={(e) => setQuotaDate(e.target.value)}
                  min={getLocalDateStr(-1)}
                  max={getLocalDateStr(1)}
                  required
                />
              </div>
              <div className="form-group">
                <label>Preferred Compartment (Class)</label>
                <select
                  className="form-input"
                  value={quotaClass}
                  onChange={(e) => setQuotaClass(e.target.value)}
                >
                  <option value="">-- All Classes --</option>
                  <option value="3A">AC 3 Tier (3A)</option>
                  <option value="2A">AC 2 Tier (2A)</option>
                  <option value="1A">AC First Class (1A)</option>
                  <option value="CC">AC Chair Car (CC)</option>
                  <option value="SL">Sleeper (SL)</option>
                  <option value="2S">Second Sitting (2S)</option>
                </select>
              </div>
              <button type="submit" className="btn-primary" disabled={quotaLoading}>
                {quotaLoading ? 'Analyzing Routes...' : 'Check Alternative Quota Options'}
              </button>
            </form>
          </div>

          {/* Right Panel */}
          <div className="card" style={{ minHeight: '400px' }}>
            {quotaError && (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#ef4444' }}>
                <h3 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Extraction Failed</h3>
                <p>{quotaError}</p>
              </div>
            )}

            {!quotaLoading && !quotaResults && !quotaError && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', padding: '3rem 1rem', textAlign: 'center' }}>
                <div style={{ fontSize: '3rem', marginBottom: '1.5rem' }}>🔍</div>
                <h3 style={{ fontSize: '1.5rem', color: 'var(--text-primary)', marginBottom: '0.5rem' }}>No Extraction Run</h3>
                <p style={{ color: 'var(--text-secondary)', maxWidth: '400px', lineHeight: 1.5 }}>
                  Input your boarding details and journey date on the left to extract all alternative quota extension or split options.
                </p>
              </div>
            )}

            {quotaLoading && (
              <div className="loading-panel">
                <div className="spinner"></div>
                <p>Analyzing route schedules and calculating travel intervals...</p>
              </div>
            )}

            {quotaResults && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--card-border)', paddingBottom: '1.25rem', marginBottom: '1.5rem' }}>
                  <div>
                    <h3 style={{ fontSize: '1.3rem', color: 'var(--text-primary)' }}>
                      Alternative Quota Options
                    </h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
                      Boarding Point: **{quotaBoarding}** | Destination: **{quotaDestination}** | Date: **{quotaDate}**
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Sort Departure:</label>
                      <select
                        className="form-input"
                        style={{ width: 'auto', padding: '0.25rem 1.75rem 0.25rem 0.5rem', fontSize: '0.85rem', marginBottom: 0, height: '34px' }}
                        value={quotaSort}
                        onChange={(e) => setQuotaSort(e.target.value as any)}
                      >
                        <option value="default">Default</option>
                        <option value="dep_asc">Earliest First</option>
                        <option value="dep_desc">Latest First</option>
                      </select>
                    </div>
                    <button
                      onClick={() => {
                        const getSortedOptions = () => {
                          if (!quotaResults || !quotaResults.options) return [];
                          const opts = [...quotaResults.options];
                          if (quotaSort === 'dep_asc') {
                            return opts.sort((a, b) => a.segment_1.departure_time.localeCompare(b.segment_1.departure_time));
                          } else if (quotaSort === 'dep_desc') {
                            return opts.sort((a, b) => b.segment_1.departure_time.localeCompare(a.segment_1.departure_time));
                          }
                          return opts;
                        };
                        navigator.clipboard.writeText(JSON.stringify(getSortedOptions()));
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                      }}
                      className="pagination-btn"
                      style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem', height: '34px' }}
                    >
                      {copied ? '✅ Copied!' : '📋 Copy JSON'}
                    </button>
                  </div>
                </div>

                {(() => {
                  const getSortedOptions = () => {
                    if (!quotaResults || !quotaResults.options) return [];
                    const opts = [...quotaResults.options];
                    if (quotaSort === 'dep_asc') {
                      return opts.sort((a, b) => a.segment_1.departure_time.localeCompare(b.segment_1.departure_time));
                    } else if (quotaSort === 'dep_desc') {
                      return opts.sort((a, b) => b.segment_1.departure_time.localeCompare(a.segment_1.departure_time));
                    }
                    return opts;
                  };
                  const sortedOptions = getSortedOptions();

                  return sortedOptions.length === 0 ? (
                    <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                      <p>No alternative quota extension or split options found for this journey segment.</p>
                    </div>
                  ) : (
                    <div className="table-wrapper">
                      <table>
                        <thead>
                          <tr>
                            <th>Service & Compartment</th>
                            <th>Ticket 1 (Booking & Boarding)</th>
                            <th>Ticket 2 (Booking & Boarding)</th>
                            <th>Break Station & Halt</th>
                            <th>Schedule</th>
                            <th>Real-Time Vacancy</th>
                            <th>Option Type</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sortedOptions.map((opt: any, idx: number) => {
                            const isSplit = opt.type === 'FORWARD_SPLIT';
                            return (
                              <tr key={idx}>
                                <td>
                                  <div style={{ fontWeight: 600 }}>{opt.train_number}</div>
                                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                    {opt.train_name}
                                  </div>
                                  <div style={{ fontSize: '0.75rem', color: 'var(--primary)', marginTop: '0.2rem', fontWeight: 600 }}>
                                    Preferred Class: {quotaClass || 'Any Class'}
                                  </div>
                                  {opt.classes && opt.classes.length > 0 && (
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.2rem', maxWidth: '160px', whiteSpace: 'normal', lineHeight: 1.3 }}>
                                      Available Classes: <strong style={{ color: 'var(--text-primary)' }}>{opt.classes.join(', ')}</strong>
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <div style={{ fontSize: '0.85rem' }}>
                                    Booking Station: <strong style={{ color: 'var(--text-primary)' }}>{opt.segment_1.from}</strong>
                                  </div>
                                  <div style={{ fontSize: '0.85rem', marginTop: '0.15rem' }}>
                                    Boarding Station: <strong style={{ color: 'var(--good)' }}>{opt.segment_1.boarding || opt.segment_1.from}</strong>
                                  </div>
                                  <div style={{ fontSize: '0.85rem', marginTop: '0.15rem', color: 'var(--text-secondary)' }}>
                                    To Destination: {opt.segment_1.to}
                                  </div>
                                </td>
                                <td>
                                  {isSplit ? (
                                    <div>
                                      <div style={{ fontSize: '0.85rem' }}>
                                        Booking Station: <strong style={{ color: 'var(--text-primary)' }}>{opt.segment_2.from}</strong>
                                      </div>
                                      <div style={{ fontSize: '0.85rem', marginTop: '0.15rem' }}>
                                        Boarding Station: <strong style={{ color: 'var(--good)' }}>{opt.segment_2.from}</strong>
                                      </div>
                                      <div style={{ fontSize: '0.85rem', marginTop: '0.15rem', color: 'var(--text-secondary)' }}>
                                        To Destination: {opt.segment_2.to}
                                      </div>
                                    </div>
                                  ) : (
                                    <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Direct ride (no second ticket)</span>
                                  )}
                                </td>
                                <td>
                                  {isSplit ? (
                                    <div>
                                      <div style={{ fontWeight: 600, color: 'var(--excellent)' }}>{opt.break_station}</div>
                                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                        {opt.break_duration} min halt
                                      </div>
                                    </div>
                                  ) : (
                                    <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>None</span>
                                  )}
                                </td>
                                <td>
                                  <div style={{ fontSize: '0.85rem' }}>
                                    Dep: <strong style={{ color: 'var(--text-primary)' }}>{opt.segment_1.departure_time}</strong>
                                  </div>
                                  <div style={{ fontSize: '0.85rem', marginTop: '0.15rem' }}>
                                    Arr: <strong style={{ color: 'var(--text-primary)' }}>{isSplit ? opt.segment_2.arrival_time : opt.segment_1.arrival_time}</strong>
                                  </div>
                                </td>
                                <td>
                                  {(() => {
                                    const status = opt.vacancy_status || 'UNKNOWN';
                                    const details = opt.vacancy_details || '';
                                    if (status === 'AVAILABLE') {
                                      return (
                                        <div>
                                          <span className="badge excellent" style={{ display: 'inline-block', marginBottom: '0.25rem' }}>
                                            🟢 AVAILABLE
                                          </span>
                                          <div style={{ fontSize: '0.75rem', color: 'var(--excellent)', fontWeight: 600, maxWidth: '150px', whiteSpace: 'normal', lineHeight: 1.3 }}>
                                            {details}
                                          </div>
                                        </div>
                                      );
                                    } else if (status === 'WL/REGRET') {
                                      return (
                                        <div>
                                          <span className="badge excluded" style={{ display: 'inline-block', marginBottom: '0.25rem', color: '#ef4444', borderColor: '#ef4444', background: 'rgba(239, 68, 68, 0.08)' }}>
                                            🔴 REGRET / WL
                                          </span>
                                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', maxWidth: '150px', whiteSpace: 'normal', lineHeight: 1.3 }}>
                                            {details}
                                          </div>
                                        </div>
                                      );
                                    } else {
                                      return (
                                        <div>
                                          <span className="badge warning" style={{ display: 'inline-block', marginBottom: '0.25rem', color: '#f59e0b', borderColor: '#f59e0b', background: 'rgba(245, 158, 11, 0.08)' }}>
                                            🟡 UNKNOWN
                                          </span>
                                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', maxWidth: '150px', whiteSpace: 'normal', lineHeight: 1.3 }}>
                                            {details}
                                          </div>
                                        </div>
                                      );
                                    }
                                  })()}
                                </td>
                                <td>
                                  <span className={`badge ${isSplit ? 'acceptable' : 'excellent'}`}>
                                    {isSplit ? 'FORWARD SPLIT' : 'BACKWARD EXTENSION'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
