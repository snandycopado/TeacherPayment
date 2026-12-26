// A month calendar. Received payments are on the day they arrived, and
// unpaid fees are on their due date. Click a day to see only that day.

import { useState } from "react";

import { useApiData } from "../api.js";
import { formatDate, formatMoney, formatMonth, formatShortMoney } from "../format.js";
import { Badge, ErrorBox } from "./Common.jsx";
import Icon from "./Icon.jsx";

const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// year 2026, monthNumber 11, day 5 becomes "2026-12-05".
// In JavaScript the months are 0 to 11, so 11 is December.
function makeDateText(year, monthNumber, day) {
  const date = new Date(year, monthNumber, day);
  return (
    date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" +
    String(date.getDate()).padStart(2, "0")
  );
}

function filterByDay(items, day) {
  const result = [];
  for (const item of items) {
    if (day === null || item.day === day) {
      result.push(item);
    }
  }
  return result;
}

function addAmounts(items) {
  let total = 0;
  for (const item of items) {
    total = total + item.amount;
  }
  return total;
}

export default function PaymentCalendar() {
  const now = new Date();
  const [month, setMonth] = useState(makeDateText(now.getFullYear(), now.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(null); // null = the whole month

  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7)) - 1;

  function goToMonth(change) {
    setSelectedDay(null);
    setMonth(makeDateText(year, monthNumber + change, 1));
  }
  function goBack() {
    goToMonth(-1);
  }
  function goForward() {
    goToMonth(1);
  }
  function showWholeMonth() {
    setSelectedDay(null);
  }

  return (
    <section className="card">
      <div className="calendar-header">
        <h2>Payment calendar</h2>
        <div className="calendar-buttons">
          <button type="button" onClick={goBack} aria-label="Month before">‹</button>
          <strong aria-live="polite">{formatMonth(month)}</strong>
          <button type="button" onClick={goForward} aria-label="Next month">›</button>
        </div>
      </div>
      {/* "key" makes a new MonthView for each month, so old data never stays. */}
      <MonthView key={month} month={month} year={year} monthNumber={monthNumber}
        selectedDay={selectedDay} onSelectDay={setSelectedDay} onShowMonth={showWholeMonth} />
    </section>
  );
}

function MonthView({ month, year, monthNumber, selectedDay, onSelectDay, onShowMonth }) {
  const calendar = useApiData("/api/teacher/calendar?month=" + month);
  const isLoading = calendar.data === null;
  const data = calendar.data || { today: "", received: [], pending: [] };

  // Day 0 of the next month is the last day of this month.
  const daysInMonth = new Date(year, monthNumber + 1, 0).getDate();
  // getDay() starts at Sunday = 0. Our first column is Monday.
  const emptyCells = (new Date(year, monthNumber, 1).getDay() + 6) % 7;

  const cells = [];
  for (let number = 0; number < emptyCells; number = number + 1) {
    cells.push(<span key={"empty" + number} />);
  }
  for (let number = 1; number <= daysInMonth; number = number + 1) {
    cells.push(showDay(number));
  }

  function showDay(number) {
    const day = makeDateText(year, monthNumber, number);
    const received = filterByDay(data.received, day);
    const pending = filterByDay(data.pending, day);
    const isOverdue = pending.length > 0 && pending[0].is_overdue;

    let className = "day";
    if (day === data.today) {
      className = className + " day-today";
    }
    if (day === selectedDay) {
      className = className + " day-selected";
    }
    let description = formatDate(day);
    if (received.length > 0) {
      description = description + ", received " + formatMoney(addAmounts(received));
    }
    if (pending.length > 0) {
      description = description + (isOverdue ? ", overdue " : ", pending ") + formatMoney(addAmounts(pending));
    }

    function handleClick() {
      // A second click on the same day shows the whole month again.
      onSelectDay(day === selectedDay ? null : day);
    }

    return (
      <button key={day} type="button" className={className} onClick={handleClick}
        title={description} aria-label={description} aria-pressed={day === selectedDay}>
        <span className="day-number">{number}</span>
        {received.length > 0 && (
          <span className="day-mark badge-good"><Icon name="check" />{formatShortMoney(addAmounts(received))}</span>
        )}
        {pending.length > 0 && (
          <span className={"day-mark " + (isOverdue ? "badge-bad" : "badge-wait")}>
            <Icon name={isOverdue ? "alert" : "clock"} />{formatShortMoney(addAmounts(pending))}
          </span>
        )}
      </button>
    );
  }

  function showWeekDay(name) {
    return <span key={name} className="week-day">{name}</span>;
  }

  function showReceived(payment) {
    return (
      <li key={"paid" + payment.payment_id} className="row">
        <div className="row-main">
          <strong>{payment.student_name}</strong>
          <p>{formatMonth(payment.period_month)}{payment.class_name && ", " + payment.class_name}</p>
          <small>{formatDate(payment.day)}, receipt {payment.receipt_number}</small>
        </div>
        <div className="row-side">
          <strong className="amount">{formatMoney(payment.amount)}</strong>
          <Badge status="ACTIVE" text="Received" />
        </div>
      </li>
    );
  }

  function showPending(fee) {
    return (
      <li key={"fee" + fee.fee_due_id} className="row">
        <div className="row-main">
          <strong>{fee.student_name}</strong>
          <p>{formatMonth(fee.period_month)}{fee.class_name && ", " + fee.class_name}</p>
          <small>Due {formatDate(fee.day)}</small>
        </div>
        <div className="row-side">
          <strong className="amount">{formatMoney(fee.amount)}</strong>
          <Badge status={fee.is_overdue ? "OVERDUE" : "PENDING"} text={fee.is_overdue ? "Overdue" : "Pending"} />
        </div>
      </li>
    );
  }

  const received = filterByDay(data.received, selectedDay);
  const pending = filterByDay(data.pending, selectedDay);

  return (
    <>
      <ErrorBox message={calendar.error} />
      <div className={isLoading ? "calendar calendar-loading" : "calendar"}>
        {WEEK_DAYS.map(showWeekDay)}
        {cells}
      </div>
      <p className="calendar-key">
        <span className="day-mark badge-good"><Icon name="check" />Received</span>
        <span className="day-mark badge-wait"><Icon name="clock" />Pending</span>
        <span className="day-mark badge-bad"><Icon name="alert" />Overdue</span>
      </p>

      <div className="title-row">
        <h3>{selectedDay === null ? "Whole month" : formatDate(selectedDay)}</h3>
        {selectedDay !== null && (
          <button type="button" className="button-plain" onClick={onShowMonth}>Show whole month</button>
        )}
      </div>
      <div className="two-columns">
        <div>
          <p className="total"><span>Received ({received.length})</span><strong>{formatMoney(addAmounts(received))}</strong></p>
          {received.length === 0 && <p className="muted">{isLoading ? "Loading…" : "No payments received."}</p>}
          <ul className="list list-scroll">{received.map(showReceived)}</ul>
        </div>
        <div>
          <p className="total"><span>Pending ({pending.length})</span><strong>{formatMoney(addAmounts(pending))}</strong></p>
          {pending.length === 0 && <p className="muted">{isLoading ? "Loading…" : "Nothing is pending."}</p>}
          <ul className="list list-scroll">{pending.map(showPending)}</ul>
        </div>
      </div>
    </>
  );
}
