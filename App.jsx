
import { useEffect, useState, useRef } from "react";
import { motion } from "framer-motion";
import {
  Activity, ShieldCheck, ShieldAlert, Users, FileSearch,
  LayoutDashboard, Bell, Settings, Search, ArrowUpRight,
  Clock3, LockKeyhole, HeartPulse, RefreshCw, CheckCircle,
  ClipboardCheck, Download, Wifi, WifiOff, Play, Zap,
  History, CalendarClock, Save, FileText, X, BarChart3,
  TrendingUp, AlertTriangle, Volume2, VolumeX
} from "lucide-react";

import { exportAlertsToCSV } from "./utils/exportAlerts";
import Analytics from "./Analytics";
import "./index.css";

const API = "http://127.0.0.1:8000";

const navigation = [
  { name: "Overview", icon: LayoutDashboard, group: "WORKSPACE" },
  { name: "Access Analytics", icon: Activity, group: "WORKSPACE" },
  { name: "Security Insights", icon: BarChart3, group: "WORKSPACE" },
  { name: "Security Alerts", icon: ShieldAlert, group: "WORKSPACE" },
  { name: "Users", icon: Users, group: "WORKSPACE" },
  { name: "Audit Logs", icon: FileSearch, group: "WORKSPACE" },
  { name: "Reminders", icon: Bell, group: "SYSTEM" },
  { name: "Detection History", icon: History, group: "SYSTEM" },
  { name: "Notification History", icon: Bell, group: "SYSTEM" },
  { name: "Settings", icon: Settings, group: "SYSTEM" }
];

export default function App() {
  const [activePage, setActivePage] = useState("Overview");

  const [isAuthenticated, setIsAuthenticated] = useState(
    () => Boolean(sessionStorage.getItem("sentry_token"))
  );

  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [alerts, setAlerts] = useState([]);
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState({});
  const [detectionHistory, setDetectionHistory] = useState([]);

  const [notificationHistory, setNotificationHistory] = useState(() => {
  try {
    return JSON.parse(
      localStorage.getItem("sentry_notification_history") || "[]"
    );
  } catch {
    return [];
  }
});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [backendOnline, setBackendOnline] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [selectedAlert, setSelectedAlert] = useState(null);
  const [note, setNote] = useState("");
  const [timeline, setTimeline] = useState([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesMessage, setNotesMessage] = useState("");

  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [severityFilter, setSeverityFilter] = useState("All");
  const [recordSearch, setRecordSearch] = useState("");

  const [detectionRunning, setDetectionRunning] = useState(false);
  const [detectionMessage, setDetectionMessage] = useState("");

  // ALERT SOUND SETTINGS
  const [soundEnabled, setSoundEnabled] = useState(
    () => localStorage.getItem("sentry_alert_sound") !== "false"
  );

  // DESKTOP NOTIFICATION SETTINGS
  const [notificationEnabled, setNotificationEnabled] = useState(
    () => "Notification" in window && Notification.permission === "granted"
  );

  const previousNotificationIds = useRef(null);
  const previousAlertIds = useRef(null);
  const audioContextRef = useRef(null);
  const sirenOscillatorRef = useRef(null);
  const sirenGainRef = useRef(null);
  const sirenIntervalRef = useRef(null);
  const sirenTimeoutRef = useRef(null);

  // PLAY SECURITY ALERT SOUND
  async function playAlertSound() {
    try {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      if (!AudioContextClass) {
        console.warn("Audio is not supported by this browser.");
        return;
      }

      let audio = audioContextRef.current;

      if (!audio || audio.state === "closed") {
        audio = new AudioContextClass();
        audioContextRef.current = audio;
      }

      if (audio.state === "suspended") {
        await audio.resume();
      }

      const oscillator = audio.createOscillator();
      const gain = audio.createGain();

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, audio.currentTime);

      gain.gain.setValueAtTime(0.001, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.12,
        audio.currentTime + 0.03
      );
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        audio.currentTime + 0.35
      );

      oscillator.connect(gain);
      gain.connect(audio.destination);

      oscillator.start();
      oscillator.stop(audio.currentTime + 0.4);

    } catch (err) {
      console.warn("Unable to play alert sound:", err);
    }
  }

  // REPEATING EMERGENCY SIREN FOR HIGH-SEVERITY ALERTS
  async function startEmergencySiren() {
    try {
      if (sirenOscillatorRef.current) return;

      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      let audio = audioContextRef.current;
      if (!audio || audio.state === "closed") {
        audio = new AudioContextClass();
        audioContextRef.current = audio;
      }
      if (audio.state === "suspended") await audio.resume();

      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = "sawtooth";
      oscillator.frequency.setValueAtTime(720, audio.currentTime);
      gain.gain.setValueAtTime(0.0001, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.075, audio.currentTime + 0.08);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start();

      sirenOscillatorRef.current = oscillator;
      sirenGainRef.current = gain;

      let highTone = false;
      sirenIntervalRef.current = window.setInterval(() => {
        if (!sirenOscillatorRef.current || audio.state === "closed") return;
        highTone = !highTone;
        oscillator.frequency.setTargetAtTime(
          highTone ? 1080 : 720,
          audio.currentTime,
          0.12
        );
      }, 650);
    } catch (err) {
      console.warn("Unable to start emergency siren:", err);
    }
  }

  function stopEmergencySiren() {
    if (sirenIntervalRef.current) {
      window.clearInterval(sirenIntervalRef.current);
      sirenIntervalRef.current = null;
    }
    if (sirenTimeoutRef.current) {
      window.clearTimeout(sirenTimeoutRef.current);
      sirenTimeoutRef.current = null;
    }

    const oscillator = sirenOscillatorRef.current;
    const gain = sirenGainRef.current;
    const audio = audioContextRef.current;

    sirenOscillatorRef.current = null;
    sirenGainRef.current = null;

    if (oscillator && audio && audio.state !== "closed") {
      try {
        gain.gain.cancelScheduledValues(audio.currentTime);
        gain.gain.setTargetAtTime(0.0001, audio.currentTime, 0.04);
        oscillator.stop(audio.currentTime + 0.2);
      } catch (err) {
        console.warn("Unable to stop emergency siren cleanly:", err);
      }
    }
  }

  function testEmergencySiren() {
    stopEmergencySiren();
    startEmergencySiren();
    sirenTimeoutRef.current = window.setTimeout(() => {
      stopEmergencySiren();
    }, 5000);
  }

  // ENABLE DESKTOP NOTIFICATIONS
  async function enableNotifications() {
    if (!("Notification" in window)) {
      alert("Your browser does not support desktop notifications.");
      return;
    }

    try {
      const permission = await Notification.requestPermission();

      setNotificationEnabled(permission === "granted");

      if (permission === "granted") {
        new Notification("SENTRY Notifications Enabled", {
          body: "You will receive notifications when new pending security alerts are detected.",
          icon: "/favicon.ico"
        });
      } else {
        alert(
          "Notification permission was not granted. Check your browser settings."
        );
      }
    } catch (err) {
      console.error("Unable to enable notifications:", err);
      alert("Unable to enable desktop notifications.");
    }
  }

  // SAVE SOUND PREFERENCE
  useEffect(() => {
    localStorage.setItem(
      "sentry_alert_sound",
      String(soundEnabled)
    );
  }, [soundEnabled]);

  // SAVE NOTIFICATION HISTORY
  useEffect(() => {
    localStorage.setItem(
      "sentry_notification_history",
      JSON.stringify(notificationHistory)
    );
  }, [notificationHistory]);

  // DETECT NEW ALERTS: HIGH-SEVERITY ALERTS USE THE REPEATING SIREN
  useEffect(() => {
    if (!backendOnline || !Array.isArray(alerts)) return;

    const currentIds = new Set(alerts.map((alert) => alert.id));
    if (previousAlertIds.current === null) {
      previousAlertIds.current = currentIds;
      return;
    }

    const newPendingAlerts = alerts.filter(
      (alert) =>
        !previousAlertIds.current.has(alert.id) &&
        alert.status === "Pending"
    );

    if (soundEnabled && newPendingAlerts.some((alert) => alert.severity !== "High")) {
      playAlertSound();
    }
    previousAlertIds.current = currentIds;
  }, [alerts, backendOnline, soundEnabled]);

  // KEEP THE SIREN RUNNING WHILE ANY HIGH-SEVERITY ALERT IS PENDING
  useEffect(() => {
    const hasPendingHighAlert =
      backendOnline && soundEnabled && alerts.some(
        (alert) => alert.severity === "High" && alert.status === "Pending"
      );

    if (hasPendingHighAlert) {
      startEmergencySiren();
    } else {
      stopEmergencySiren();
    }
  }, [alerts, backendOnline, soundEnabled]);

  useEffect(() => () => stopEmergencySiren(), []);

  // DETECT NEW ALERTS AND SHOW DESKTOP NOTIFICATIONS
  useEffect(() => {
    if (!backendOnline || !Array.isArray(alerts)) return;

    const currentIds = new Set(alerts.map((alert) => alert.id));

    if (previousNotificationIds.current === null) {
      previousNotificationIds.current = currentIds;
      return;
    }

    const newPendingAlerts = alerts.filter(
      (alert) =>
        !previousNotificationIds.current.has(alert.id) &&
        alert.status === "Pending"
    );

    if (
      notificationEnabled &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      const newHistoryEntries = [];

      newPendingAlerts.forEach((alert) => {
        try {
          const message =
            `New ${alert.severity} risk alert detected for ${alert.user_id} in ${alert.department}.`;

          new Notification("SENTRY Security Alert", {
            body: message,
            icon: "/favicon.ico",
            tag: `sentry-alert-${alert.id}`
          });

          newHistoryEntries.push({
            id: `${alert.id}-${Date.now()}-${Math.random()}`,
            alertId: alert.id,
            severity: alert.severity || "Unknown",
            userId: alert.user_id || "Unknown",
            department: alert.department || "Unknown",
            message,
            timestamp: new Date().toISOString()
          });
        } catch (err) {
          console.warn("Unable to show desktop notification:", err);
        }
      });

      if (newHistoryEntries.length > 0) {
        setNotificationHistory((previous) =>
          [...newHistoryEntries, ...previous].slice(0, 100)
        );
      }
    }

    previousNotificationIds.current = currentIds;
  }, [alerts, backendOnline, notificationEnabled]);

  function expireSession() {
    sessionStorage.removeItem("sentry_token");
    setIsAuthenticated(false);
    setLoginPassword("");
    setLoginError("Your session has expired. Please sign in again.");
    setActivePage("Overview");
    setSelectedAlert(null);
    setTimeline([]);
  }

  async function apiFetch(path, options = {}) {
    const token = sessionStorage.getItem("sentry_token");

    if (!token) {
      expireSession();
      throw new Error("Authentication required.");
    }

    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.status === 401) {
      expireSession();
      throw new Error("Session expired");
    }

    return response;
  }

  async function handleLogin(event) {
    event.preventDefault();

    if (!loginEmail.trim() || !loginPassword.trim()) {
      setLoginError("Enter both email and password.");
      return;
    }

    try {
      setLoginError("");

      const response = await fetch(`${API}/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: loginEmail,
          password: loginPassword,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setLoginError(data.detail || "Invalid email or password.");
        return;
      }

      sessionStorage.setItem("sentry_token", data.access_token);

      previousAlertIds.current = null;
      previousNotificationIds.current = null;

      setIsAuthenticated(true);
      setLoginPassword("");
      setLoginError("");
      setActivePage("Overview");

    } catch {
      setLoginError(
        "Cannot connect to the backend. Check whether it is running."
      );
    }
  }

  function handleLogout() {
    sessionStorage.removeItem("sentry_token");
    setIsAuthenticated(false);
    setLoginPassword("");
    setLoginError("");
    setActivePage("Overview");
    setSelectedAlert(null);
    setTimeline([]);
    previousAlertIds.current = null;
    previousNotificationIds.current = null;
  }

  async function loadData() {
    if (!sessionStorage.getItem("sentry_token")) {
      expireSession();
      setLoading(false);
      return;
    }

    try {
      const [
        alertRes,
        recordRes,
        statsRes,
        historyRes
      ] = await Promise.all([
        apiFetch("/alerts"),
        apiFetch("/access-records"),
        apiFetch("/reminder-stats"),
        apiFetch("/detection-history")
      ]);

      if (
        !alertRes.ok ||
        !recordRes.ok ||
        !statsRes.ok ||
        !historyRes.ok
      ) {
        throw new Error("Backend response error");
      }

      const [
        alertData,
        recordData,
        statsData,
        historyData
      ] = await Promise.all([
        alertRes.json(),
        recordRes.json(),
        statsRes.json(),
        historyRes.json()
      ]);

      setAlerts(alertData);
      setRecords(recordData);
      setStats(statsData);
      setDetectionHistory(historyData);

      setBackendOnline(true);
      setLastUpdated(new Date());
      setError("");

    } catch (err) {
      if (
        err.message === "Session expired" ||
        err.message === "Authentication required."
      ) {
        return;
      }

      setBackendOnline(false);
      setError(
        "Unable to connect to SENTRY backend. Check whether the backend terminal is running."
      );

    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    loadData();

    const interval = setInterval(loadData, 30000);

    return () => clearInterval(interval);
  }, [isAuthenticated]);

  function navigateTo(page) {
    setActivePage(page);
    setSelectedAlert(null);
    setTimeline([]);
    setNotesMessage("");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function loadTimeline(alertId) {
    setTimelineLoading(true);
    setTimeline([]);
    setNotesMessage("");

    try {
      const response = await apiFetch(`/alerts/${alertId}/timeline`);

      if (!response.ok) {
        throw new Error("Timeline request failed");
      }

      const result = await response.json();
      setTimeline(result.timeline || []);

    } catch (err) {
      if (
        err.message !== "Session expired" &&
        err.message !== "Authentication required."
      ) {
        setError("Unable to load this alert's timeline.");
      }

    } finally {
      setTimelineLoading(false);
    }
  }

  async function openInvestigation(alert) {
    setSelectedAlert(alert);
    setNote(alert.investigation_notes || "");
    setTimeline([]);
    setNotesMessage("");
    setError("");

    await loadTimeline(alert.id);
  }

  async function runDetection() {
    if (detectionRunning) return;

    setDetectionRunning(true);
    setDetectionMessage("");
    setError("");

    try {
      const response = await apiFetch("/run-detection", {
        method: "POST"
      });

      if (!response.ok) {
        throw new Error("Detection request failed");
      }

      const result = await response.json();

      setDetectionMessage(
        `${result.message || "Detection completed"} — ${result.records_analyzed ?? 0} records analyzed and ${result.alerts_created ?? 0} alerts created.`
      );

      await loadData();

    } catch (err) {
      if (
        err.message !== "Session expired" &&
        err.message !== "Authentication required."
      ) {
        setError("Anomaly detection failed. Check the backend terminal.");
      }

    } finally {
      setDetectionRunning(false);
    }
  }

  async function acknowledgeAlert(id) {
    try {
      const response = await apiFetch(`/alerts/${id}/acknowledge`, {
        method: "POST"
      });

      if (!response.ok) throw new Error();

      await loadData();

      const updatedAlert = alerts.find((alert) => alert.id === id);

      if (updatedAlert) {
        setSelectedAlert({
          ...updatedAlert,
          status: "Acknowledged"
        });
      }

      await loadTimeline(id);

    } catch (err) {
      if (
        err.message !== "Session expired" &&
        err.message !== "Authentication required."
      ) {
        setError("Unable to acknowledge this alert.");
      }
    }
  }

  async function saveInvestigationNotes(id) {
    if (!note.trim()) {
      setError("Enter investigation notes before saving.");
      return;
    }

    setSavingNotes(true);
    setNotesMessage("");
    setError("");

    try {
      const response = await apiFetch(`/alerts/${id}/notes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ note })
      });

      if (!response.ok) {
        throw new Error("Unable to save notes");
      }

      const result = await response.json();

      setNotesMessage(result.message || "Notes saved successfully.");

      setAlerts((current) =>
        current.map((alert) =>
          alert.id === id
            ? { ...alert, investigation_notes: note }
            : alert
        )
      );

      setSelectedAlert((current) =>
        current && current.id === id
          ? { ...current, investigation_notes: note }
          : current
      );

    } catch (err) {
      if (
        err.message !== "Session expired" &&
        err.message !== "Authentication required."
      ) {
        setError("Unable to save investigation notes.");
      }

    } finally {
      setSavingNotes(false);
    }
  }

  async function resolveAlert(id) {
    if (!note.trim()) {
      setError("Add investigation notes before resolving.");
      return;
    }

    try {
      const response = await apiFetch(`/alerts/${id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note })
      });

      if (!response.ok) throw new Error();

      setNote("");
      setSelectedAlert(null);
      setTimeline([]);
      await loadData();

    } catch (err) {
      if (
        err.message !== "Session expired" &&
        err.message !== "Authentication required."
      ) {
        setError("Unable to resolve this alert.");
      }
    }
  }

  function formatDate(dateValue) {
    if (!dateValue) return "Not available";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) return "Not available";

    return date.toLocaleString();
  }

  function timelineIcon(event) {
    if (event.includes("Created")) return <FileText size={17} />;
    if (event.includes("Acknowledged")) return <ClipboardCheck size={17} />;
    if (event.includes("Reminder")) return <Bell size={17} />;
    if (event.includes("Resolved")) return <CheckCircle size={17} />;
    return <Clock3 size={17} />;
  }

  const highAlerts = alerts.filter(
    (a) => a.severity === "High"
  ).length;

  const pendingAlerts = alerts.filter(
    (a) => a.status === "Pending"
  ).length;

  const acknowledgedAlerts = alerts.filter(
    (a) => a.status === "Acknowledged"
  ).length;

  const resolvedAlerts = alerts.filter(
    (a) => a.status === "Resolved"
  ).length;

  const totalHistoryRecords = detectionHistory.reduce(
    (total, item) => total + (item.records_analyzed || 0),
    0
  );

  const totalHistoryAlerts = detectionHistory.reduce(
    (total, item) => total + (item.alerts_created || 0),
    0
  );

  const filteredAlerts = alerts.filter((alert) => {
    const searchMatch =
      alert.user_id?.toLowerCase().includes(searchText.toLowerCase()) ||
      alert.department?.toLowerCase().includes(searchText.toLowerCase());

    const statusMatch =
      statusFilter === "All" || alert.status === statusFilter;

    const severityMatch =
      severityFilter === "All" || alert.severity === severityFilter;

    return searchMatch && statusMatch && severityMatch;
  });

  const recentAlerts = filteredAlerts.slice(0, 20);

  const uniqueUsers = Object.values(
    records.reduce((users, record) => {
      const id = record.user_id || "Unknown";

      if (!users[id]) {
        users[id] = {
          user_id: id,
          user_role: record.user_role || "Not specified",
          department: record.department || "Unknown",
          accessCount: 0,
          anomalousCount: 0
        };
      }

      users[id].accessCount += 1;

      if (record.is_anomalous) {
        users[id].anomalousCount += 1;
      }

      return users;
    }, {})
  );

  const filteredRecords = records.filter((record) => {
    const search = recordSearch.toLowerCase();

    return (
      (record.user_id || "").toLowerCase().includes(search) ||
      (record.patient_id || "").toLowerCase().includes(search) ||
      (record.department || "").toLowerCase().includes(search) ||
      (record.access_type || "").toLowerCase().includes(search)
    );
  });

  const pageDescriptions = {
    "Overview": "Your simulated medical security monitoring dashboard.",
    "Access Analytics": "Visual insights from simulated security activity.",
    "Security Insights": "Understand risk patterns and simulated security activity.",
    "Security Alerts": "Review, investigate and manage detected alerts.",
    "Users": "Overview of users in the simulated access records.",
    "Audit Logs": "Review recorded simulated medical data access activity.",
    "Reminders": "Review reminder counters and alert statuses.",
    "Detection History": "Review previous security detection runs.",
    "Notification History": "Review previously triggered desktop security notifications.",
    "Settings": "SENTRY demo system information and configuration."
  };

  function PageHeading() {
    return (
      <section className="welcome-section">
        <div>
          <h2>{activePage}</h2>
          <p>{pageDescriptions[activePage]}</p>
          {lastUpdated && (
            <small className="last-updated">
              Last updated: {lastUpdated.toLocaleTimeString()}
            </small>
          )}
        </div>

        <button className="refresh-button" onClick={loadData}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </section>
    );
  }

  function DetectionPanel() {
    return (
      <>
        <motion.section
          className="detection-panel"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="detection-info">
            <div className="detection-icon">
              <Zap size={23} />
            </div>
            <div>
              <h3>Security Detection Engine</h3>
              <p>
                Scan simulated access records for suspicious activity.
              </p>
            </div>
          </div>

          <button
            className="detection-button"
            onClick={runDetection}
            disabled={detectionRunning || !backendOnline}
          >
            {detectionRunning ? (
              <>
                <RefreshCw className="spin" size={17} />
                Analyzing...
              </>
            ) : (
              <>
                <Play size={17} />
                Run Detection
              </>
            )}
          </button>
        </motion.section>

        {detectionMessage && (
          <div className="detection-success">
            <CheckCircle size={18} />
            <span>{detectionMessage}</span>
          </div>
        )}
      </>
    );
  }

  function StatsCards() {
    return (
      <section className="stats-grid">
        <div className="stat-card">
          <div className="stat-top">
            <span>Total access records</span>
            <div className="stat-icon blue"><Activity size={20} /></div>
          </div>
          <h2>{records.length}</h2>
          <p>Records in database</p>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Pending alerts</span>
            <div className="stat-icon orange"><ShieldAlert size={20} /></div>
          </div>
          <h2>{pendingAlerts}</h2>
          <p>Awaiting investigation</p>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>High risk alerts</span>
            <div className="stat-icon red"><LockKeyhole size={20} /></div>
          </div>
          <h2>{highAlerts}</h2>
          <p>Marked as high severity</p>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Reminders recorded</span>
            <div className="stat-icon purple"><Bell size={20} /></div>
          </div>
          <h2>{stats.total_reminders_recorded ?? 0}</h2>
          <p>Reminder counter</p>
        </div>
      </section>
    );
  }

  function SecurityInsightsPage() {
    const riskCounts = {
      Low: records.filter((r) => r.risk_level === "Low").length,
      Medium: records.filter((r) => r.risk_level === "Medium").length,
      High: records.filter((r) => r.risk_level === "High").length
    };

    const totalRiskRecords = records.length || 1;

    const departmentData = Object.values(
      records.reduce((result, record) => {
        const department = record.department || "Unknown";

        if (!result[department]) {
          result[department] = {
            name: department,
            total: 0,
            anomalous: 0
          };
        }

        result[department].total += 1;

        if (record.is_anomalous) {
          result[department].anomalous += 1;
        }

        return result;
      }, {})
    ).sort((a, b) => b.anomalous - a.anomalous);

    const reasonCounts = {};

    records.forEach((record) => {
      if (!record.is_anomalous) return;

      let reasons = record.detection_reasons || [];

      if (typeof reasons === "string") {
        try {
          reasons = JSON.parse(reasons);
        } catch {
          reasons = [reasons];
        }
      }

      if (!Array.isArray(reasons)) {
        reasons = [String(reasons)];
      }

      reasons.forEach((reason) => {
        const cleanReason = String(reason).trim();

        if (cleanReason) {
          reasonCounts[cleanReason] =
            (reasonCounts[cleanReason] || 0) + 1;
        }
      });
    });

    const topReasons = Object.entries(reasonCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const dailyData = {};

    records.forEach((record) => {
      if (!record.access_time) return;

      const date = new Date(record.access_time);

      if (Number.isNaN(date.getTime())) return;

      const key = date.toLocaleDateString();

      if (!dailyData[key]) {
        dailyData[key] = {
          date: key,
          total: 0,
          anomalous: 0,
          timestamp: date.getTime()
        };
      }

      dailyData[key].total += 1;

      if (record.is_anomalous) {
        dailyData[key].anomalous += 1;
      }
    });

    const activityDays = Object.values(dailyData)
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-7);

    const anomalyCount = records.filter(
      (record) => record.is_anomalous
    ).length;

    const anomalyPercentage = records.length
      ? Math.round((anomalyCount / records.length) * 100)
      : 0;

    const maxDepartmentRisk = Math.max(
      1,
      ...departmentData.map((item) => item.anomalous)
    );

    const maxReasonCount = Math.max(
      1,
      ...topReasons.map((item) => item[1])
    );

    const maxDailyActivity = Math.max(
      1,
      ...activityDays.map((item) => item.total)
    );

    return (
      <>
        <section className="panel" style={{ marginBottom: 22 }}>
          <div className="panel-header">
            <div>
              <h3><BarChart3 size={19} /> Security Insights</h3>
              <p>Risk patterns calculated from simulated access records</p>
            </div>
            <span className="live-badge">DEMO DATA</span>
          </div>

          <div className="history-summary-grid">
            <div className="history-summary-card">
              <span>Total records analyzed</span>
              <strong>{records.length}</strong>
            </div>
            <div className="history-summary-card">
              <span>Anomalous records</span>
              <strong>{anomalyCount}</strong>
            </div>
            <div className="history-summary-card">
              <span>Anomaly percentage</span>
              <strong>{anomalyPercentage}%</strong>
            </div>
          </div>
        </section>

        <section className="panel" style={{ marginBottom: 22 }}>
          <div className="panel-header">
            <div>
              <h3><ShieldAlert size={19} /> Risk Distribution</h3>
              <p>Distribution of risk levels in access records</p>
            </div>
          </div>

          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 18
          }}>
            {[
              { name: "Low Risk", count: riskCounts.Low, color: "#16a36a" },
              { name: "Medium Risk", count: riskCounts.Medium, color: "#d99a24" },
              { name: "High Risk", count: riskCounts.High, color: "#dc5555" }
            ].map((item) => (
              <div key={item.name} className="history-summary-card">
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 12
                }}>
                  <span>{item.name}</span>
                  <strong>{item.count}</strong>
                </div>

                <div style={{
                  height: 10,
                  background: "var(--border-color, #e8edf4)",
                  borderRadius: 20,
                  overflow: "hidden"
                }}>
                  <div style={{
                    width: `${(item.count / totalRiskRecords) * 100}%`,
                    height: "100%",
                    background: item.color,
                    borderRadius: 20
                  }} />
                </div>

                <small style={{ display: "block", marginTop: 8 }}>
                  {Math.round((item.count / totalRiskRecords) * 100)}% of records
                </small>
              </div>
            ))}
          </div>
        </section>

        <section className="overview-grid" style={{ marginBottom: 22 }}>
          <div className="panel">
            <div className="panel-header">
              <div>
                <h3><AlertTriangle size={19} /> Common Anomaly Reasons</h3>
                <p>Most frequently recorded detection reasons</p>
              </div>
            </div>

            {topReasons.length === 0 ? (
              <div className="empty-state">
                No anomaly reasons available.
              </div>
            ) : (
              <div style={{ display: "grid", gap: 18 }}>
                {topReasons.map(([reason, count]) => (
                  <div key={reason}>
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      marginBottom: 7
                    }}>
                      <span>{reason}</span>
                      <strong>{count}</strong>
                    </div>

                    <div style={{
                      height: 9,
                      background: "#edf1f7",
                      borderRadius: 20,
                      overflow: "hidden"
                    }}>
                      <div style={{
                        width: `${(count / maxReasonCount) * 100}%`,
                        height: "100%",
                        background: "#397fd1",
                        borderRadius: 20
                      }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="panel">
            <div className="panel-header">
              <div>
                <h3><Users size={19} /> Department Risk</h3>
                <p>Anomalous records by department</p>
              </div>
            </div>

            {departmentData.length === 0 ? (
              <div className="empty-state">
                No department data available.
              </div>
            ) : (
              <div style={{ display: "grid", gap: 18 }}>
                {departmentData.slice(0, 6).map((department) => (
                  <div key={department.name}>
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 10,
                      marginBottom: 7
                    }}>
                      <span>{department.name}</span>
                      <strong>
                        {department.anomalous}/{department.total}
                      </strong>
                    </div>

                    <div style={{
                      height: 9,
                      background: "#edf1f7",
                      borderRadius: 20,
                      overflow: "hidden"
                    }}>
                      <div style={{
                        width: `${(department.anomalous / maxDepartmentRisk) * 100}%`,
                        height: "100%",
                        background: "#d97757",
                        borderRadius: 20
                      }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="panel" style={{ marginBottom: 22 }}>
          <div className="panel-header">
            <div>
              <h3><TrendingUp size={19} /> Access Activity Trends</h3>
              <p>Daily access volume and anomalous records</p>
            </div>
          </div>

          {activityDays.length === 0 ? (
            <div className="empty-state">
              No access activity data available.
            </div>
          ) : (
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(85px, 1fr))",
              gap: 16,
              alignItems: "end",
              minHeight: 210,
              paddingTop: 20
            }}>
              {activityDays.map((day) => (
                <div key={day.date} style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 8
                }}>
                  <strong>{day.total}</strong>

                  <div style={{
                    width: "100%",
                    height: 125,
                    background: "#edf1f7",
                    borderRadius: 9,
                    display: "flex",
                    alignItems: "end",
                    overflow: "hidden"
                  }}>
                    <div style={{
                      width: "100%",
                      height: `${Math.max(5, (day.total / maxDailyActivity) * 100)}%`,
                      background: "#4387d5",
                      borderRadius: 8,
                      position: "relative"
                    }}>
                      <div style={{
                        position: "absolute",
                        bottom: 0,
                        left: 0,
                        width: "100%",
                        height: `${day.total ? (day.anomalous / day.total) * 100 : 0}%`,
                        background: "#e16b65",
                        borderRadius: 8
                      }} />
                    </div>
                  </div>

                  <small style={{ textAlign: "center" }}>{day.date}</small>
                  <small style={{ color: "#d45b56" }}>
                    {day.anomalous} anomalies
                  </small>
                </div>
              ))}
            </div>
          )}

          <div style={{
            display: "flex",
            gap: 20,
            flexWrap: "wrap",
            marginTop: 22,
            fontSize: 13
          }}>
            <span><span style={{ color: "#4387d5" }}>●</span> Total access activity</span>
            <span><span style={{ color: "#e16b65" }}>●</span> Anomalous activity</span>
          </div>
        </section>

        <div className="empty-state">
          These insights are calculated from synthetic demonstration data.
          They are not a validated clinical or real-world security assessment.
        </div>
      </>
    );
  }

  function DetectionHistoryTable() {
    return (
      <motion.section
        className="panel detection-history-panel"
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="panel-header">
          <div>
            <h3><History size={19} /> Detection History</h3>
            <p>Previous security detection runs</p>
          </div>

          <button className="refresh-button" onClick={loadData}>
            <RefreshCw size={16} />
            Refresh History
          </button>
        </div>

        <div className="history-summary-grid">
          <div className="history-summary-card">
            <span>Total detection runs</span>
            <strong>{detectionHistory.length}</strong>
          </div>
          <div className="history-summary-card">
            <span>Records analyzed across runs</span>
            <strong>{totalHistoryRecords}</strong>
          </div>
          <div className="history-summary-card">
            <span>Alerts generated across runs</span>
            <strong>{totalHistoryAlerts}</strong>
          </div>
        </div>

        {detectionHistory.length === 0 ? (
          <div className="empty-state">
            No detection history available yet. Run the detection engine to create a history entry.
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>RUN ID</th>
                  <th>DATE & TIME</th>
                  <th>RECORDS ANALYZED</th>
                  <th>ALERTS CREATED</th>
                  <th>STATUS</th>
                  <th>SUMMARY</th>
                </tr>
              </thead>

              <tbody>
                {detectionHistory.map((item) => (
                  <tr key={item.id}>
                    <td><strong>#{item.id}</strong></td>
                    <td>
                      <span className="history-date">
                        <CalendarClock size={15} />
                        {formatDate(item.detection_time)}
                      </span>
                    </td>
                    <td>{item.records_analyzed}</td>
                    <td><strong>{item.alerts_created}</strong></td>
                    <td>
                      <span className={`history-status ${item.detection_status === "Completed" ? "history-completed" : "history-failed"}`}>
                        {item.detection_status}
                      </span>
                    </td>
                    <td>{item.summary || "No summary available"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </motion.section>
    );
  }

  function AlertsTable() {
    return (
      <section className="panel table-panel">
        <div className="panel-header">
          <div>
            <h3>Security Alerts</h3>
            <p>Search and filter simulated anomalies</p>
          </div>

          <div className="table-actions">
            <Search size={17} />
            <span>{filteredAlerts.length} matching alerts</span>
            <button
              className="refresh-button"
              onClick={() => exportAlertsToCSV(filteredAlerts)}
            >
              <Download size={16} />
              Export CSV
            </button>
          </div>
        </div>

        <div className="filter-bar">
          <div className="search-field">
            <Search size={17} />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search user or department..."
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="All">All statuses</option>
            <option value="Pending">Pending</option>
            <option value="Acknowledged">Acknowledged</option>
            <option value="Resolved">Resolved</option>
          </select>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
          >
            <option value="All">All severities</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>

        {recentAlerts.length === 0 ? (
          <div className="empty-state">No matching alerts.</div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>USER</th>
                  <th>DEPARTMENT</th>
                  <th>TYPE</th>
                  <th>RISK</th>
                  <th>STATUS</th>
                  <th>REMINDERS</th>
                  <th>ACTION</th>
                </tr>
              </thead>

              <tbody>
                {recentAlerts.map((alert) => (
                  <tr key={alert.id}>
                    <td><strong>{alert.user_id}</strong></td>
                    <td>{alert.department}</td>
                    <td>{alert.alert_type}</td>
                    <td>
                      <span className={`risk-badge ${alert.severity === "High" ? "risk-high" : alert.severity === "Medium" ? "risk-medium" : "risk-low"}`}>
                        {alert.severity}
                      </span>
                    </td>
                    <td>
                      <span className={`status-badge ${alert.status === "Pending" ? "status-pending" : alert.status === "Acknowledged" ? "status-ack" : "status-resolved"}`}>
                        {alert.status}
                      </span>
                    </td>
                    <td>{alert.reminder_count ?? 0}</td>
                    <td>
                      {alert.status !== "Resolved" ? (
                        <button
                          className="table-button"
                          onClick={() => openInvestigation(alert)}
                        >
                          Investigate
                        </button>
                      ) : (
                        <span className="resolved-label">
                          <CheckCircle size={14} /> Closed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  }

  function InvestigationPanel() {
    if (!selectedAlert) return null;

    return (
      <motion.section
        className="panel investigation-panel"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="panel-header">
          <div>
            <h3>Alert investigation</h3>
            <p>Alert #{selectedAlert.id} · {selectedAlert.user_id}</p>
          </div>

          <button
            className="close-button"
            onClick={() => {
              setSelectedAlert(null);
              setTimeline([]);
              setNotesMessage("");
            }}
          >
            <X size={15} /> Close
          </button>
        </div>

        <div className="investigation-info">
          <div><span>Severity</span><strong>{selectedAlert.severity}</strong></div>
          <div><span>Department</span><strong>{selectedAlert.department}</strong></div>
          <div><span>Risk score</span><strong>{selectedAlert.risk_score}</strong></div>
          <div><span>Status</span><strong>{selectedAlert.status}</strong></div>
        </div>

        <div className="investigation-description">
          <strong>Detection reasons</strong>
          <p>{selectedAlert.description}</p>
        </div>

        <div className="alert-timeline-panel">
          <div className="panel-header">
            <div>
              <h3><Clock3 size={18} /> Alert Timeline</h3>
              <p>Recorded events for this alert</p>
            </div>

            <button
              className="refresh-button"
              onClick={() => loadTimeline(selectedAlert.id)}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
          </div>

          {timelineLoading ? (
            <div className="empty-state">
              <RefreshCw className="spin" size={20} />
              <p>Loading alert timeline...</p>
            </div>
          ) : timeline.length === 0 ? (
            <div className="empty-state">
              No timeline events available.
            </div>
          ) : (
            <div className="alert-timeline">
              {timeline.map((event, index) => (
                <div className="timeline-item" key={`${event.event}-${index}`}>
                  <div className="timeline-marker">
                    {timelineIcon(event.event)}
                  </div>

                  <div className="timeline-content">
                    <strong>{event.event}</strong>
                    <span>{formatDate(event.timestamp)}</span>

                    {event.reminder_count !== undefined && (
                      <small>
                        Reminder counter: {event.reminder_count}
                      </small>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {selectedAlert.status === "Pending" && (
          <button
            className="ack-button"
            onClick={() => acknowledgeAlert(selectedAlert.id)}
          >
            <ClipboardCheck size={16} />
            Acknowledge alert
          </button>
        )}

        {selectedAlert.status !== "Resolved" && (
          <>
            <label className="note-label">Investigation notes</label>

            <textarea
              className="investigation-textarea"
              rows={4}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setNotesMessage("");
              }}
              placeholder="Record the investigation outcome..."
            />

            {notesMessage && (
              <div className="detection-success">
                <CheckCircle size={17} />
                <span>{notesMessage}</span>
              </div>
            )}

            <button
              className="ack-button"
              onClick={() => saveInvestigationNotes(selectedAlert.id)}
              disabled={savingNotes}
            >
              {savingNotes ? (
                <RefreshCw className="spin" size={16} />
              ) : (
                <Save size={16} />
              )}
              {savingNotes ? "Saving..." : "Save Notes"}
            </button>

            <button
              className="resolve-button"
              onClick={() => resolveAlert(selectedAlert.id)}
            >
              <CheckCircle size={16} />
              Resolve alert
            </button>
          </>
        )}
      </motion.section>
    );
  }

  function UsersPage() {
    return (
      <section className="panel table-panel">
        <div className="panel-header">
          <div>
            <h3><Users size={19} /> Registered Demo Users</h3>
            <p>Users derived from simulated access records</p>
          </div>
          <strong>{uniqueUsers.length} users</strong>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>USER ID</th>
                <th>ROLE</th>
                <th>DEPARTMENT</th>
                <th>ACCESS RECORDS</th>
                <th>ANOMALOUS RECORDS</th>
              </tr>
            </thead>

            <tbody>
              {uniqueUsers.map((user) => (
                <tr key={user.user_id}>
                  <td><strong>{user.user_id}</strong></td>
                  <td>{user.user_role}</td>
                  <td>{user.department}</td>
                  <td>{user.accessCount}</td>
                  <td>{user.anomalousCount}</td>
                </tr>
              ))}

              {uniqueUsers.length === 0 && (
                <tr>
                  <td colSpan="5">No user records available.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  function AuditLogsPage() {
    return (
      <section className="panel table-panel">
        <div className="panel-header">
          <div>
            <h3><FileSearch size={19} /> Access Audit Logs</h3>
            <p>Simulated access events stored in the database</p>
          </div>
          <strong>{filteredRecords.length} records</strong>
        </div>

        <div className="filter-bar">
          <div className="search-field">
            <Search size={17} />
            <input
              value={recordSearch}
              onChange={(e) => setRecordSearch(e.target.value)}
              placeholder="Search user, patient, department or access type..."
            />
          </div>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>RECORD ID</th>
                <th>USER</th>
                <th>ROLE</th>
                <th>DEPARTMENT</th>
                <th>PATIENT ID</th>
                <th>ACCESS TYPE</th>
                <th>ACCESS TIME</th>
                <th>RISK SCORE</th>
              </tr>
            </thead>

            <tbody>
              {filteredRecords.map((record) => (
                <tr key={record.id}>
                  <td>#{record.id}</td>
                  <td><strong>{record.user_id}</strong></td>
                  <td>{record.user_role}</td>
                  <td>{record.department}</td>
                  <td>{record.patient_id}</td>
                  <td>{record.access_type}</td>
                  <td>{formatDate(record.access_time)}</td>
                  <td>{record.risk_score ?? 0}</td>
                </tr>
              ))}

              {filteredRecords.length === 0 && (
                <tr>
                  <td colSpan="8">No access records found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  function RemindersPage() {
    return (
      <>
        <section className="stats-grid">
          <div className="stat-card">
            <div className="stat-top">
              <span>Total reminders recorded</span>
              <div className="stat-icon purple"><Bell size={20} /></div>
            </div>
            <h2>{stats.total_reminders_recorded ?? 0}</h2>
            <p>Recorded reminder counter</p>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Pending alerts</span>
              <div className="stat-icon orange"><Clock3 size={20} /></div>
            </div>
            <h2>{stats.pending_alerts ?? pendingAlerts}</h2>
            <p>Awaiting investigation</p>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Acknowledged</span>
              <div className="stat-icon blue"><ClipboardCheck size={20} /></div>
            </div>
            <h2>{stats.acknowledged_alerts ?? acknowledgedAlerts}</h2>
            <p>Marked as acknowledged</p>
          </div>

          <div className="stat-card">
            <div className="stat-top">
              <span>Resolved</span>
              <div className="stat-icon blue"><CheckCircle size={20} /></div>
            </div>
            <h2>{stats.resolved_alerts ?? resolvedAlerts}</h2>
            <p>Closed alerts</p>
          </div>
        </section>

        <section className="panel table-panel">
          <div className="panel-header">
            <div>
              <h3>Alert Reminder Records</h3>
              <p>Reminder counts associated with each alert</p>
            </div>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>ALERT ID</th>
                  <th>USER</th>
                  <th>DEPARTMENT</th>
                  <th>STATUS</th>
                  <th>REMINDER COUNT</th>
                  <th>LAST REMINDER</th>
                </tr>
              </thead>

              <tbody>
                {alerts.map((alert) => (
                  <tr key={alert.id}>
                    <td>#{alert.id}</td>
                    <td><strong>{alert.user_id}</strong></td>
                    <td>{alert.department}</td>
                    <td>{alert.status}</td>
                    <td>{alert.reminder_count ?? 0}</td>
                    <td>{formatDate(alert.last_reminder_at)}</td>
                  </tr>
                ))}

                {alerts.length === 0 && (
                  <tr>
                    <td colSpan="6">No alert records available.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <div className="empty-state">
          Reminder counts are recorded by the demo scheduler. They do not represent emails, SMS messages or push notifications.
        </div>
      </>
    );
  }

  function SettingsPage() {
    return (
      <>
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3><Settings size={19} /> System Information</h3>
              <p>Current SENTRY demo configuration</p>
            </div>
          </div>

          <div className="investigation-info">
            <div><span>Application</span><strong>SENTRY</strong></div>
            <div><span>Version</span><strong>1.0</strong></div>
            <div><span>Backend</span><strong>{backendOnline ? "Connected" : "Offline"}</strong></div>
            <div><span>Database</span><strong>SQLite demo</strong></div>
            <div><span>Frontend</span><strong>React + Vite</strong></div>
            <div><span>Backend framework</span><strong>FastAPI</strong></div>
            <div><span>Auto refresh</span><strong>30 seconds</strong></div>
            <div><span>Data type</span><strong>Synthetic demo data</strong></div>
          </div>
        </section>

        {/* SECURITY ALERT SOUND SETTINGS */}
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3>
                {soundEnabled ? <Volume2 size={19} /> : <VolumeX size={19} />}
                {" "}Security Alert Sound
              </h3>
              <p>Short tone for routine alerts and a repeating emergency siren for High-severity alerts</p>
            </div>

            <span className="live-badge">
              {soundEnabled ? "SOUND ON" : "SOUND OFF"}
            </span>
          </div>

          <div style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 20,
            flexWrap: "wrap"
          }}>
            <div>
              <strong>
                {soundEnabled
                  ? "Alert sound notifications are enabled"
                  : "Alert sound notifications are disabled"}
              </strong>

              <p style={{ marginTop: 7 }}>
                {soundEnabled
                  ? "SENTRY plays a short tone for routine alerts. High-severity alerts trigger a repeating siren until acknowledged."
                  : "SENTRY will continue detecting alerts without playing a sound."}
              </p>
            </div>

            <div style={{
              display: "flex",
              gap: 10,
              flexWrap: "wrap"
            }}>
              <button
                type="button"
                className="refresh-button"
                onClick={() => setSoundEnabled((value) => !value)}
              >
                {soundEnabled ? (
                  <>
                    <VolumeX size={16} />
                    Turn Sound OFF
                  </>
                ) : (
                  <>
                    <Volume2 size={16} />
                    Turn Sound ON
                  </>
                )}
              </button>

              <button
                type="button"
                className="refresh-button"
                onClick={playAlertSound}
              >
                <Play size={16} />
                Test Sound
              </button>

              <button
                type="button"
                className="refresh-button"
                onClick={testEmergencySiren}
              >
                <AlertTriangle size={16} />
                Test Emergency Siren
              </button>
            </div>
          </div>

          <div style={{
            marginTop: 18,
            padding: 14,
            borderRadius: 10,
            background: "#f1f6fc",
            color: "#52647a",
            fontSize: 13,
            lineHeight: 1.6
          }}>
            <strong>Note:</strong> Your browser may require you to click
            Test Sound once before it allows automatic audio playback.
            Sound preferences are saved in this browser.
          </div>
        </section>

        {/* DESKTOP NOTIFICATION SETTINGS */}
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3><Bell size={19} /> Desktop Notifications</h3>
              <p>Receive browser notifications for newly detected security alerts</p>
            </div>

            <span className="live-badge">
              {notificationEnabled ? "NOTIFICATIONS ON" : "NOTIFICATIONS OFF"}
            </span>
          </div>

          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 20,
            flexWrap: "wrap"
          }}>
            <div>
              <strong>
                {notificationEnabled
                  ? "Desktop notifications are enabled"
                  : "Desktop notifications are disabled"}
              </strong>

              <p style={{ marginTop: 7 }}>
                {notificationEnabled
                  ? "SENTRY will notify you when a new pending alert is detected."
                  : "Enable browser permission to receive desktop notifications."}
              </p>
            </div>

            <button
              type="button"
              className="refresh-button"
              onClick={enableNotifications}
              disabled={notificationEnabled}
            >
              <Bell size={16} />
              {notificationEnabled
                ? "Notifications Enabled"
                : "Enable Notifications"}
            </button>
          </div>

          <div style={{
            marginTop: 18,
            padding: 14,
            borderRadius: 10,
            background: "#f1f6fc",
            color: "#52647a",
            fontSize: 13,
            lineHeight: 1.6
          }}>
            <strong>Note:</strong> Browser permission is required.
            Notifications are checked when SENTRY refreshes its data
            every 30 seconds. Keep the dashboard running.
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h3><ShieldCheck size={19} /> Demo Safety Information</h3>
              <p>Important information about this project</p>
            </div>
          </div>

          <p>
            SENTRY is an educational demonstration using simulated medical
            access records. Its heuristic detection rules are experimental
            and have not been validated for real-world clinical or security
            decisions.
          </p>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h3><RefreshCw size={19} /> Data Refresh</h3>
              <p>Refresh the dashboard data from the backend</p>
            </div>
          </div>

          <button className="refresh-button" onClick={loadData}>
            <RefreshCw size={16} />
            Refresh Data Now
          </button>
        </section>
      </>
    );
  }

  function NotificationHistoryPage() {
    function clearHistory() {
      if (
        notificationHistory.length > 0 &&
        window.confirm("Clear all notification history?")
      ) {
        setNotificationHistory([]);
      }
    }

    return (
      <section className="panel table-panel">
        <div className="panel-header">
          <div>
            <h3><Bell size={19} /> Notification History</h3>
            <p>Previously triggered desktop security notifications</p>
          </div>

          <div className="table-actions">
            <strong>{notificationHistory.length} notifications</strong>
            <button
              type="button"
              className="refresh-button"
              onClick={clearHistory}
              disabled={notificationHistory.length === 0}
            >
              <X size={16} />
              Clear History
            </button>
          </div>
        </div>

        {notificationHistory.length === 0 ? (
          <div className="empty-state">
            No notification history yet. New desktop notifications will appear here.
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>ALERT ID</th>
                  <th>USER</th>
                  <th>DEPARTMENT</th>
                  <th>SEVERITY</th>
                  <th>MESSAGE</th>
                  <th>DATE &amp; TIME</th>
                </tr>
              </thead>
              <tbody>
                {notificationHistory.map((item) => (
                  <tr key={item.id}>
                    <td>#{item.alertId}</td>
                    <td><strong>{item.userId}</strong></td>
                    <td>{item.department}</td>
                    <td>
                      <span className={`risk-badge ${
                        item.severity === "High"
                          ? "risk-high"
                          : item.severity === "Medium"
                          ? "risk-medium"
                          : "risk-low"
                      }`}>
                        {item.severity}
                      </span>
                    </td>
                    <td>{item.message}</td>
                    <td>{formatDate(item.timestamp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  }

  function OverviewPage() {
    return (
      <>
        <PageHeading />
        <DetectionPanel />
        <StatsCards />

        <section className="overview-grid">
          <div className="panel activity-panel">
            <div className="panel-header">
              <div>
                <h3>Alert status overview</h3>
                <p>Investigation workflow</p>
              </div>
              <div className="panel-icon"><HeartPulse size={20} /></div>
            </div>

            <div className="status-grid">
              <div className="status-box pending">
                <span>Pending</span>
                <strong>{pendingAlerts}</strong>
              </div>
              <div className="status-box acknowledged">
                <span>Acknowledged</span>
                <strong>{acknowledgedAlerts}</strong>
              </div>
              <div className="status-box resolved">
                <span>Resolved</span>
                <strong>{resolvedAlerts}</strong>
              </div>
            </div>

            <div className="activity-footer">
              <div>
                <Clock3 size={16} />
                <span>Auto-refresh every 30 seconds</span>
              </div>
              <span className="live-badge">LIVE</span>
            </div>
          </div>

          <div className="panel reminder-panel">
            <div className="panel-header">
              <div>
                <h3>Reminder activity</h3>
                <p>Pending alert reminder summary</p>
              </div>
              <Bell size={20} />
            </div>

            <div className="reminder-number">
              {stats.total_reminders_recorded ?? 0}
            </div>
            <p className="reminder-caption">
              Reminders recorded across all alerts
            </p>

            <div className="reminder-details">
              <div><span>Pending</span><strong>{stats.pending_alerts ?? 0}</strong></div>
              <div><span>Acknowledged</span><strong>{stats.acknowledged_alerts ?? 0}</strong></div>
              <div><span>Resolved</span><strong>{stats.resolved_alerts ?? 0}</strong></div>
            </div>
          </div>
        </section>

        <section className="panel table-panel">
          <div className="panel-header">
            <div>
              <h3>Recent Security Alerts</h3>
              <p>Latest detected simulated anomalies</p>
            </div>

            <button
              className="refresh-button"
              onClick={() => navigateTo("Security Alerts")}
            >
              View All Alerts <ArrowUpRight size={16} />
            </button>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>USER</th>
                  <th>DEPARTMENT</th>
                  <th>TYPE</th>
                  <th>SEVERITY</th>
                  <th>STATUS</th>
                </tr>
              </thead>

              <tbody>
                {alerts.slice(0, 5).map((alert) => (
                  <tr key={alert.id}>
                    <td><strong>{alert.user_id}</strong></td>
                    <td>{alert.department}</td>
                    <td>{alert.alert_type}</td>
                    <td>{alert.severity}</td>
                    <td>{alert.status}</td>
                  </tr>
                ))}

                {alerts.length === 0 && (
                  <tr>
                    <td colSpan="5">No alerts available.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </>
    );
  }

  // LOGIN SCREEN
  if (!isAuthenticated) {
    return (
      <div style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        background: "radial-gradient(circle at top right, #17345b 0%, #0b1424 42%, #070d18 100%)",
        color: "#eaf1ff",
        fontFamily: "Inter, system-ui, sans-serif"
      }}>
        <form onSubmit={handleLogin} style={{
          width: "100%",
          maxWidth: "420px",
          padding: "36px",
          border: "1px solid rgba(148, 177, 218, .22)",
          borderRadius: "22px",
          background: "rgba(15, 28, 48, .94)",
          boxShadow: "0 24px 80px rgba(0,0,0,.38)",
          boxSizing: "border-box"
        }}>
          <div style={{
            width: "54px",
            height: "54px",
            borderRadius: "16px",
            display: "grid",
            placeItems: "center",
            background: "#173b67",
            color: "#8ec5ff",
            marginBottom: "22px"
          }}>
            <ShieldCheck size={28} />
          </div>

          <p style={{
            color: "#8eb9e8",
            fontSize: "12px",
            fontWeight: 700,
            letterSpacing: "2px",
            margin: "0 0 8px"
          }}>
            MEDICAL SECURITY
          </p>

          <h1 style={{
            fontSize: "30px",
            margin: "0 0 8px",
            color: "#f4f7ff"
          }}>
            Welcome to SENTRY
          </h1>

          <p style={{
            color: "#9aabc4",
            fontSize: "14px",
            lineHeight: 1.6,
            margin: "0 0 28px"
          }}>
            Sign in to open your security monitoring dashboard.
          </p>

          <label htmlFor="sentry-email" style={{
            display: "block",
            fontSize: "13px",
            marginBottom: "8px",
            color: "#d7e3f5"
          }}>
            Email address
          </label>

          <input
            id="sentry-email"
            type="email"
            autoComplete="username"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            placeholder="admin@example.com"
            required
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "13px 14px",
              borderRadius: "10px",
              border: "1px solid #314763",
              background: "#0b1728",
              color: "#fff",
              outline: "none",
              marginBottom: "18px"
            }}
          />

          <label htmlFor="sentry-password" style={{
            display: "block",
            fontSize: "13px",
            marginBottom: "8px",
            color: "#d7e3f5"
          }}>
            Password
          </label>

          <div style={{ position: "relative", marginBottom: "18px" }}>
            <input
              id="sentry-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Enter your password"
              required
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "13px 72px 13px 14px",
                borderRadius: "10px",
                border: "1px solid #314763",
                background: "#0b1728",
                color: "#fff",
                outline: "none"
              }}
            />

            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              style={{
                position: "absolute",
                right: "10px",
                top: "50%",
                transform: "translateY(-50%)",
                border: 0,
                background: "transparent",
                color: "#8ec5ff",
                cursor: "pointer",
                fontSize: "12px"
              }}
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          {loginError && (
            <p role="alert" style={{
              color: "#ff9b9b",
              fontSize: "13px",
              margin: "0 0 14px"
            }}>
              {loginError}
            </p>
          )}

          <button type="submit" style={{
            width: "100%",
            border: 0,
            borderRadius: "10px",
            padding: "14px",
            background: "linear-gradient(90deg, #2474c7, #3b91e8)",
            color: "#fff",
            fontSize: "14px",
            fontWeight: 700,
            cursor: "pointer"
          }}>
            Sign in to SENTRY
          </button>

          <p style={{
            color: "#7f91aa",
            fontSize: "11px",
            lineHeight: 1.5,
            margin: "20px 0 0",
            textAlign: "center"
          }}>
            Sign in using the administrator email and password configured in the backend .env file.
          </p>
        </form>
      </div>
    );
  }

  // MAIN DASHBOARD
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <ShieldCheck size={24} />
          </div>
          <div>
            <h2>SENTRY</h2>
            <p>MEDICAL SECURITY</p>
          </div>
        </div>

        {["WORKSPACE", "SYSTEM"].map((group) => (
          <div key={group}>
            <div className="nav-label">{group}</div>

            {navigation
              .filter((item) => item.group === group)
              .map((item) => {
                const Icon = item.icon;

                return (
                  <button
                    type="button"
                    key={item.name}
                    className={`nav-item ${activePage === item.name ? "active" : ""}`}
                    onClick={() => navigateTo(item.name)}
                  >
                    <Icon size={18} />
                    <span>{item.name}</span>

                    {item.name === "Security Alerts" && (
                      <span className="nav-count">{pendingAlerts}</span>
                    )}
                  </button>
                );
              })}
          </div>
        ))}

        <div className="sidebar-bottom">
          <div className="status-indicator">
            <span className="status-dot" />
            <span>Monitoring active</span>
          </div>
          <p>SENTRY DEMO · v1.0</p>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="breadcrumb">Workspace / {activePage}</p>
            <h1>{activePage === "Overview" ? "Security Overview" : activePage}</h1>
          </div>

          <div className="topbar-actions">
            <div className={`connection-status ${backendOnline ? "connected" : "disconnected"}`}>
              {backendOnline ? <Wifi size={16} /> : <WifiOff size={16} />}
              <span>{backendOnline ? "Backend Connected" : "Backend Offline"}</span>
            </div>

            <button className="icon-button" onClick={loadData} title="Refresh data">
              <RefreshCw size={18} />
            </button>

            <button className="refresh-button" onClick={handleLogout} title="Sign out">
              Sign out
            </button>

            <div className="admin-profile">
              <div className="avatar">SA</div>
              <div>
                <strong>Security Admin</strong>
                <p>System Administrator</p>
              </div>
            </div>
          </div>
        </header>

        {error && <div className="error-banner">{error}</div>}

        {loading ? (
          <div className="loading-screen">
            <RefreshCw className="spin" size={28} />
            <p>Loading security data...</p>
          </div>
        ) : (
          <>
            {activePage === "Overview" && <OverviewPage />}

            {activePage === "Access Analytics" && (
              <>
                <PageHeading />
                <Analytics alerts={alerts} records={records} />
              </>
            )}

            {activePage === "Security Insights" && (
              <>
                <PageHeading />
                <SecurityInsightsPage />
              </>
            )}

            {activePage === "Security Alerts" && (
              <>
                <PageHeading />
                <StatsCards />
                <AlertsTable />
                <InvestigationPanel />
              </>
            )}

            {activePage === "Users" && (
              <>
                <PageHeading />
                <StatsCards />
                <UsersPage />
              </>
            )}

            {activePage === "Audit Logs" && (
              <>
                <PageHeading />
                <AuditLogsPage />
              </>
            )}

            {activePage === "Reminders" && (
              <>
                <PageHeading />
                <RemindersPage />
              </>
            )}

            {activePage === "Detection History" && (
              <>
                <PageHeading />
                <DetectionHistoryTable />
              </>
            )}

            {activePage === "Notification History" && (
              <>
                <PageHeading />
                <NotificationHistoryPage />
              </>
            )}

            {activePage === "Settings" && (
              <>
                <PageHeading />
                <SettingsPage />
              </>
            )}

            <section className="bottom-note">
              <ShieldCheck size={18} />
              <span>
                SENTRY uses synthetic demo records. Heuristic detections
                are experimental and not validated clinical or security decisions.
              </span>
              <ArrowUpRight size={16} />
            </section>
          </>
        )}
      </main>
    </div>
  );
}
