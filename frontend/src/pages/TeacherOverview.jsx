// First page of the teacher: a dashboard with numbers, charts and lists.

import { Link, useOutletContext } from "react-router-dom";

import { useApiData } from "../api.js";
import CollectionBar from "../components/CollectionBar.jsx";
import { EmptyState, LoadingOrError, StatTile } from "../components/Common.jsx";
import FailedPayments from "../components/FailedPayments.jsx";
import ForecastChart from "../components/ForecastChart.jsx";
import LongPending from "../components/LongPending.jsx";
import PaymentCalendar from "../components/PaymentCalendar.jsx";
import ReceivedChart from "../components/ReceivedChart.jsx";
import { formatMoney, formatMonth } from "../format.js";

function makeStudentNote(data) {
  let note = data.new_students + " joined this month";
  if (data.blocked_students > 0) {
    note = note + ", " + data.blocked_students + " blocked";
  }
  return note;
}

export default function TeacherOverview() {
  const { user } = useOutletContext();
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

  let receivedBefore = 0;
  for (const month of data.history) {
    receivedBefore = receivedBefore + month.received_amount;
  }

  if (data.active_students === 0 && data.blocked_students === 0 && receivedBefore === 0) {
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
      <div className="title-row title-wrap">
        <div>
          <h1>{data.institute_name}</h1>
          <p className="muted">Class code <strong>{data.join_code}</strong></p>
        </div>
        <div className="button-row">
          <Link className="button button-link" to="/teacher/students">Manage students</Link>
          <Link className="button button-light button-link" to="/teacher/pending">Send reminders</Link>
        </div>
      </div>

      <div className="stats">
        <StatTile colour="blue" icon="students" label="Active students" value={data.active_students}
          note={makeStudentNote(data)} />
        <StatTile colour="green" icon="check" label="Received this month"
          value={formatMoney(data.received.received_amount)}
          note={formatMoney(data.received.teacher_amount) + " after commission"} />
        <StatTile colour="orange" icon="clock" label="Total pending" value={formatMoney(data.pending.pending_amount)}
          note={data.pending.pending_count + " unpaid fees"} />
        <StatTile colour="red" icon="alert" label="Overdue" value={formatMoney(data.pending.overdue_amount)}
          note={data.pending.overdue_count + " past the due date"} />
      </div>

      <div className="two-columns">
        <section className="card">
          <h2>Fees of this month</h2>
          <CollectionBar thisMonth={data.this_month} />
        </section>
        <section className="card">
          <h2>Received in the last {data.history.length} months</h2>
          <ReceivedChart months={data.history} />
        </section>
      </div>

      <PaymentCalendar />

      <div className="two-columns">
        <LongPending fees={data.long_pending} days={data.long_pending_days} teacherName={user.full_name} />
        <FailedPayments />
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
