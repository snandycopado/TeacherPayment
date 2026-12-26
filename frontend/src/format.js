// Small functions that change values into text for the screen.

export function formatMoney(amount) {
  const number = Number(amount);
  // Show paise only when there are some: ₹1,50,000 but ₹1,750.50
  const decimals = Number.isInteger(number) ? 0 : 2;
  return number.toLocaleString("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

// Short text for small places: 1500 is ₹1.5K and 150000 is ₹1.5L (lakh).
export function formatShortMoney(amount) {
  if (amount >= 100000) {
    return "₹" + Number((amount / 100000).toFixed(1)) + "L";
  }
  if (amount >= 1000) {
    return "₹" + Number((amount / 1000).toFixed(1)) + "K";
  }
  return "₹" + Math.round(amount);
}

function toDate(text) {
  // "2026-12-05" has no time. Adding one stops the browser from moving the
  // date to the day before in some time zones.
  if (text.length === 10) {
    return new Date(text + "T00:00:00");
  }
  return new Date(text);
}

export function formatDate(text) {
  return toDate(text).toLocaleDateString("en-IN", {
    day: "numeric", month: "short", year: "numeric",
  });
}

export function formatDateTime(text) {
  return toDate(text).toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}

export function formatMonth(text) {
  return toDate(text).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function formatShortMonth(text) {
  return toDate(text).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
}

// The link a student opens to register.
export function makeJoinLink(code) {
  const website = import.meta.env.VITE_WEBSITE_URL || window.location.origin;
  return website + "/join?code=" + code;
}

// Opens WhatsApp with a message already typed. The teacher presses send.
export function makeWhatsAppLink(phone, message) {
  let number = phone.replace("+", "");
  if (number.length === 10) {
    number = "91" + number; // add the country code of India
  }
  return "https://wa.me/" + number + "?text=" + encodeURIComponent(message);
}
