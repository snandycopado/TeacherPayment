// First page of the teacher: this month's numbers and the forecast.

import { Link } from "react-router-dom";

import { useApiData } from "../api.js";
import { EmptyState, LoadingOrError, StatTile } from "../components/Common.jsx";
import ForecastChart from "../components/ForecastChart.jsx";
import { formatMoney, formatMonth } from "../format.js";

export default function TeacherOverview() {
  const overview = useApiData("/api/teacher/overview");

  function showForecastRow(month) {
    return (
      <tr key={month.month_start}>
        <td>{formatMonth(month.month_start)}</td>
        <td>{formatMoney(month.expected_amount)}</td>
        <td>{formatMoney(month.expected_commission)}</td>
        <td>{formatMoney(month.teacher_receives)}</td>
      </tr>
    );
  }

  if (overview.data === null) {
    return <LoadingOrError error={overview.error} />;
  }
  const data = overview.data;

  if (data.active_students === 0 && data.received.received_count === 0) {
    return (
      <>
        <h1>{data.institute_name}</h1>
        <EmptyState title="Start with your students">
          Add them yourself on the <Link to="/teacher/students">Students</Link> page, or share your
          class code <strong>{data.join_code}</strong>. Set your usual fee
          in <Link to="/teacher/settings">Settings</Link> first.
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <h1>{data.institute_name}</h1>
      <div className="stats">
        <StatTile label="Received this month" value={formatMoney(data.received.received_amount)}
          note={formatMoney(data.received.teacher_amount) + " after commission"} />
        <StatTile label="Pending" value={formatMoney(data.pending.pending_amount)}
          note={data.pending.pending_count + " unpaid fees"} />
        <StatTile label="Overdue" value={formatMoney(data.pending.overdue_amount)}
          note={data.pending.overdue_count + " past the due date"} />
        <StatTile label="Active students" value={data.active_students} />
      </div>

      <section className="card">
        <h2>Expected fees, this month and next {data.forecast.length - 1}</h2>
        <ForecastChart months={data.forecast} />
        <p className="muted">
          An estimate from the monthly fee of your active students. Commission
          is {Number(data.commission_percent)}%.
        </p>
        <details>
          <summary>Show commission and what you receive</summary>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Month</th><th>Expected</th><th>Commission</th><th>You receive</th></tr></thead>
              <tbody>{data.forecast.map(showForecastRow)}</tbody>
            </table>
          </div>
        </details>
      </section>
    </>
  );
}
