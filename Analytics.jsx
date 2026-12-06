
import { motion } from "framer-motion";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid
} from "recharts";

const COLORS = ["#4F83E0", "#F2A65A", "#E56B6B"];

export default function Analytics({ alerts, records }) {
  const riskData = ["High", "Medium", "Low"].map((level) => ({
    name: level,
    value: alerts.filter((a) => a.severity === level).length
  }));

  const departments = {};

  alerts.forEach((alert) => {
    const department = alert.department || "Unknown";
    departments[department] = (departments[department] || 0) + 1;
  });

  const departmentData = Object.entries(departments).map(
    ([name, value]) => ({ name, alerts: value })
  );

  const accessTypeCounts = {};

  records.forEach((record) => {
    const type = record.access_type || "Unknown";
    accessTypeCounts[type] = (accessTypeCounts[type] || 0) + 1;
  });

  const accessData = Object.entries(accessTypeCounts).map(
    ([name, value]) => ({ name, value })
  );

  // Calculate cumulative risk scores by user
  const userRisks = {};

  records.forEach((record) => {
    const user = record.user_id || "Unknown";
    const score = Number(record.risk_score) || 0;

    if (!userRisks[user]) {
      userRisks[user] = {
        user,
        totalRisk: 0,
        accessCount: 0,
        anomalousCount: 0
      };
    }

    userRisks[user].totalRisk += score;
    userRisks[user].accessCount += 1;

    if (record.is_anomalous) {
      userRisks[user].anomalousCount += 1;
    }
  });

  const topRiskyUsers = Object.values(userRisks)
    .sort((a, b) => b.totalRisk - a.totalRisk)
    .slice(0, 5);

  const anomalousRecords = records.filter(
    (record) => record.is_anomalous
  ).length;

  const anomalyPercentage = records.length
    ? ((anomalousRecords / records.length) * 100).toFixed(1)
    : "0.0";

  return (
    <section className="analytics-section">
      <div className="analytics-heading">
        <div>
          <h2>Security Analytics</h2>
          <p>Visual insights from simulated security activity</p>
        </div>
      </div>

      <div className="analytics-summary-grid">
        <div className="analytics-summary-card">
          <span>Total simulated accesses</span>
          <strong>{records.length}</strong>
        </div>

        <div className="analytics-summary-card">
          <span>Anomalous records</span>
          <strong>{anomalousRecords}</strong>
        </div>

        <div className="analytics-summary-card">
          <span>Anomaly percentage</span>
          <strong>{anomalyPercentage}%</strong>
        </div>
      </div>

      <div className="analytics-grid">
        <motion.div
          className="analytics-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="analytics-card-header">
            <div>
              <h3>Risk Distribution</h3>
              <p>Alerts grouped by severity</p>
            </div>
          </div>

          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={riskData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={100}
                  innerRadius={60}
                  paddingAngle={4}
                  animationDuration={1000}
                >
                  {riskData.map((entry, index) => (
                    <Cell
                      key={entry.name}
                      fill={COLORS[index]}
                    />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        <motion.div
          className="analytics-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
        >
          <div className="analytics-card-header">
            <div>
              <h3>Department Analytics</h3>
              <p>Alerts grouped by department</p>
            </div>
          </div>

          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={departmentData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar
                  dataKey="alerts"
                  fill="#5B83D7"
                  radius={[6, 6, 0, 0]}
                  animationDuration={1000}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        <motion.div
          className="analytics-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <div className="analytics-card-header">
            <div>
              <h3>Access Type Analysis</h3>
              <p>Simulated access operation breakdown</p>
            </div>
          </div>

          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={accessData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar
                  dataKey="value"
                  fill="#78B99A"
                  radius={[6, 6, 0, 0]}
                  animationDuration={1000}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        <motion.div
          className="analytics-card"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <div className="analytics-card-header">
            <div>
              <h3>Top Risky Users</h3>
              <p>Highest cumulative record risk scores</p>
            </div>
          </div>

          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topRiskyUsers}
                layout="vertical"
                margin={{ left: 10, right: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" />
                <YAxis
                  type="category"
                  dataKey="user"
                  width={85}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip />
                <Bar
                  dataKey="totalRisk"
                  name="Cumulative risk score"
                  fill="#D97777"
                  radius={[0, 6, 6, 0]}
                  animationDuration={1000}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      </div>

      <div className="panel risky-users-panel">
        <div className="panel-header">
          <div>
            <h3>Risky User Summary</h3>
            <p>Top five accounts based on cumulative risk score</p>
          </div>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>USER ID</th>
                <th>ACCESS RECORDS</th>
                <th>ANOMALOUS RECORDS</th>
                <th>CUMULATIVE RISK</th>
              </tr>
            </thead>

            <tbody>
              {topRiskyUsers.map((user) => (
                <tr key={user.user}>
                  <td><strong>{user.user}</strong></td>
                  <td>{user.accessCount}</td>
                  <td>{user.anomalousCount}</td>
                  <td>
                    <strong>{user.totalRisk}</strong>
                  </td>
                </tr>
              ))}

              {topRiskyUsers.length === 0 && (
                <tr>
                  <td colSpan="4">No access records available.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
