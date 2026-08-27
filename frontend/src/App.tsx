import React, { useState, useEffect, useRef } from 'react';

interface Segment {
  class: string;
  coach: string;
  from: string;
  to: string;
  vacancy: number;
}

interface Connection {
  train_number: string;
  segment_1: Segment;
  segment_2: Segment;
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
  const [selectedConnectionIndex, setSelectedConnectionIndex] = useState<number | null>(null);
  
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  // Alternative Quota Finder state
  const [quotaBoarding, setQuotaBoarding] = useState('CBE');
  const [quotaDestination, setQuotaDestination] = useState('MAS');
  const [quotaDate, setQuotaDate] = useState(() => getLocalDateStr(0));
  const [quotaSchedule, setQuotaSchedule] = useState(() => {
    return JSON.stringify([
      {"stationCode": "TVC", "stationName": "TRIVANDRUM CNTL", "arrivalTime": "--", "departureTime": "14:15", "dayCount": 1, "distance": 0},
      {"stationCode": "QLN", "stationName": "KOLLAM JN", "arrivalTime": "15:10", "departureTime": "15:13", "dayCount": 1, "distance": 65},
      {"stationCode": "KYJ", "stationName": "KAYANKULAM JN", "arrivalTime": "15:53", "departureTime": "15:55", "dayCount": 1, "distance": 105},
      {"stationCode": "CNGR", "stationName": "CHENGANNUR", "arrivalTime": "16:13", "departureTime": "16:15", "dayCount": 1, "distance": 126},
      {"stationCode": "TRVL", "stationName": "TIRUVALLA", "arrivalTime": "16:24", "departureTime": "16:25", "dayCount": 1, "distance": 135},
      {"stationCode": "CGY", "stationName": "CHANGANASERI", "arrivalTime": "16:34", "departureTime": "16:35", "dayCount": 1, "distance": 143},
      {"stationCode": "KTYM", "stationName": "KOTTAYAM", "arrivalTime": "17:05", "departureTime": "17:08", "dayCount": 1, "distance": 161},
      {"stationCode": "ERN", "stationName": "ERNAKULAM TOWN", "arrivalTime": "18:30", "departureTime": "18:35", "dayCount": 1, "distance": 221},
      {"stationCode": "AWY", "stationName": "ALUVA", "arrivalTime": "18:55", "departureTime": "18:57", "dayCount": 2, "distance": 238},
      {"stationCode": "TCR", "stationName": "THRISUR", "arrivalTime": "19:47", "departureTime": "19:50", "dayCount": 1, "distance": 292},
      {"stationCode": "PGT", "stationName": "PALAKKAD JN", "arrivalTime": "21:17", "departureTime": "21:20", "dayCount": 1, "distance": 367},
      {"stationCode": "CBE", "stationName": "COIMBATORE JN", "arrivalTime": "22:50", "departureTime": "22:55", "dayCount": 1, "distance": 423},
      {"stationCode": "TUP", "stationName": "TIRUPPUR", "arrivalTime": "23:38", "departureTime": "23:40", "dayCount": 1, "distance": 474},
      {"stationCode": "ED", "stationName": "ERODE JN", "arrivalTime": "00:30", "departureTime": "00:35", "dayCount": 2, "distance": 524},
      {"stationCode": "SA", "stationName": "SALEM JN", "arrivalTime": "01:27", "departureTime": "01:30", "dayCount": 2, "distance": 584},
      {"stationCode": "MAS", "stationName": "CHENNAI CENTRAL", "arrivalTime": "07:15", "departureTime": "--", "dayCount": 2, "distance": 930}
    ], null, 2);
  });
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [quotaResults, setQuotaResults] = useState<any | null>(null);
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
          date: quotaDate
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
        setSelectedConnectionIndex(null);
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
        setSelectedConnectionIndex(null);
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
                      {/* Summary Table */}
                      <div className="table-wrapper" style={{ marginBottom: 0 }}>
                        <table>
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Service</th>
                              <th>Primary Segment</th>
                              <th>Secondary Segment</th>
                              <th>Layover Info</th>
                              <th>Intervals</th>
                              <th>Available Seats</th>
                              <th>Feasibility</th>
                            </tr>
                          </thead>
                          <tbody>
                            {results.recommendations.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map((rec, idx) => {
                              const globalIndex = (currentPage - 1) * itemsPerPage + idx;
                              return (
                                <tr
                                  key={globalIndex}
                                  className={`clickable-row ${selectedConnectionIndex === globalIndex ? 'selected-row' : ''}`}
                                  onClick={() => setSelectedConnectionIndex(globalIndex)}
                                >
                                  <td>{globalIndex + 1}</td>
                                  <td>
                                    <div style={{ fontWeight: 600 }}>{rec.train_number}</div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                      {results.trains[rec.train_number]?.train_name || 'SF EXP'}
                                    </div>
                                  </td>
                                  <td>
                                    {rec.segment_1.from} → {rec.segment_1.to}
                                    <span style={{ fontFamily: 'monospace', fontWeight: 600, fontSize: '0.8rem', color: 'var(--primary)', marginLeft: '0.35rem' }}>
                                      ({rec.segment_1.class})
                                    </span>
                                  </td>
                                  <td>
                                    {rec.segment_2 ? (
                                      <>
                                        {rec.segment_2.from} → {rec.segment_2.to}
                                        <span style={{ fontFamily: 'monospace', fontWeight: 600, fontSize: '0.8rem', color: 'var(--primary)', marginLeft: '0.35rem' }}>
                                          ({rec.segment_2.class})
                                        </span>
                                      </>
                                    ) : (
                                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Direct Transit</span>
                                    )}
                                  </td>
                                  <td>{rec.gap_duration_minutes} min</td>
                                  <td>{rec.intermediate_station_count} stops</td>
                                  <td>{rec.segment_2 ? `${rec.segment_1.vacancy} + ${rec.segment_2.vacancy}` : `${rec.segment_1.vacancy}`}</td>
                                  <td>
                                    <span className={getBadgeClass(rec.classification)}>
                                      {rec.classification}
                                    </span>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Pagination Controls */}
                      {results.recommendations.length > 0 && (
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
                              Showing {Math.min((currentPage - 1) * itemsPerPage + 1, results.recommendations.length)} to {Math.min(currentPage * itemsPerPage, results.recommendations.length)} of {results.recommendations.length} results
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
                            disabled={currentPage === Math.ceil(results.recommendations.length / itemsPerPage) || results.recommendations.length === 0} 
                            onClick={() => setCurrentPage(p => Math.min(Math.ceil(results.recommendations.length / itemsPerPage), p + 1))}
                          >
                            Next &raquo;
                          </button>
                        </div>
                      )}

                      {/* Frosted Glass Overlay Detail Modal Popup */}
                      {selectedConnectionIndex !== null && results.recommendations[selectedConnectionIndex] && (() => {
                        const rec = results.recommendations[selectedConnectionIndex];
                        const trainData = results.trains[rec.train_number];
                        const routeStr = trainData?.route.map(s => s.station_code).join(' → ') || '';

                        const s1_from_time = trainData?.route.find(s => s.station_code === rec.segment_1.from)?.departureTime || '--';
                        const s1_to_time = trainData?.route.find(s => s.station_code === rec.segment_1.to)?.arrivalTime || '--';
                        const s2_to_time = rec.segment_2 ? (trainData?.route.find(s => s.station_code === rec.segment_2.to)?.arrivalTime || '--') : '--';

                        return (
                          <div 
                            className="modal-overlay" 
                            onClick={() => setSelectedConnectionIndex(null)}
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
                                    onClick={() => setSelectedConnectionIndex(null)}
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
                                      setSelectedConnectionIndex(null);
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
                  <div>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(JSON.stringify(quotaResults.options));
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                      }}
                      className="pagination-btn"
                      style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}
                    >
                      {copied ? '✅ Copied!' : '📋 Copy JSON'}
                    </button>
                  </div>
                </div>

                {quotaResults.options.length === 0 ? (
                  <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    <p>No alternative quota extension or split options found for this journey segment.</p>
                  </div>
                ) : (
                  <div className="table-wrapper">
                    <table>
                      <thead>
                        <tr>
                          <th>Service</th>
                          <th>Primary Segment</th>
                          <th>Secondary Segment</th>
                          <th>Break Station & Halt</th>
                          <th>Schedule</th>
                          <th>Option Type</th>
                        </tr>
                      </thead>
                      <tbody>
                        {quotaResults.options.map((opt: any, idx: number) => {
                          const isSplit = opt.type === 'FORWARD_SPLIT';
                          return (
                            <tr key={idx}>
                              <td>
                                <div style={{ fontWeight: 600 }}>{opt.train_number}</div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                  {opt.train_name}
                                </div>
                              </td>
                              <td>
                                {opt.segment_1.from} &rarr; {opt.segment_1.to}
                                {opt.segment_1.boarding && (
                                  <div style={{ fontSize: '0.75rem', color: 'var(--primary)', marginTop: '0.15rem', fontWeight: 600 }}>
                                    (Board at {opt.segment_1.boarding})
                                  </div>
                                )}
                              </td>
                              <td>
                                {isSplit ? (
                                  `${opt.segment_2.from} → ${opt.segment_2.to}`
                                ) : (
                                  <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Direct Ticket</span>
                                )}
                              </td>
                              <td>
                                {isSplit ? (
                                  <div>
                                    <div style={{ fontWeight: 600, color: 'var(--good)' }}>{opt.break_station}</div>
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
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
