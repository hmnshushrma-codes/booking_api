import { MAX_BOOKING_DAYS_AHEAD, generateAllSlots, getServiceById } from "../config";

const VALID_SLOTS = new Set(generateAllSlots());

export function validateServiceId(serviceId: string): string | null {
  if (!getServiceById(serviceId)) return "Invalid service";
  return null;
}

export function validateDate(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Invalid date format";

  const d = new Date(date + "T00:00:00");
  if (isNaN(d.getTime())) return "Invalid date";

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (d < today) return "Cannot book in the past";

  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + MAX_BOOKING_DAYS_AHEAD);
  if (d > maxDate) return `Cannot book more than ${MAX_BOOKING_DAYS_AHEAD} days ahead`;

  return null;
}

export function validateDateForAdmin(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Invalid date format";
  const d = new Date(date + "T00:00:00");
  if (isNaN(d.getTime())) return "Invalid date";
  return null;
}

export function validateTimeSlot(time: string, date: string): string | null {
  if (!VALID_SLOTS.has(time)) return "Invalid time slot";

  const today = new Date();
  const bookingDate = new Date(date + "T00:00:00");
  today.setHours(0, 0, 0, 0);
  bookingDate.setHours(0, 0, 0, 0);

  if (bookingDate.getTime() === today.getTime()) {
    const now = new Date();
    const [h, m] = time.split(":").map(Number);
    const slotMinutes = h * 60 + m;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    if (slotMinutes <= nowMinutes) return "This slot has already passed";
  }

  return null;
}

export function validateName(name: string): string | null {
  if (!name || name.trim().length === 0) return "Name is required";
  if (name.trim().length < 2) return "Name must be at least 2 characters";
  if (/\d/.test(name)) return "Name cannot contain numbers";
  return null;
}

export function validatePhone(phone: string): string | null {
  if (!phone) return "Phone is required";
  if (!/^\d{10}$/.test(phone)) return "Phone must be 10 digits";
  if (!/^[6-9]/.test(phone)) return "Phone must start with 6, 7, 8, or 9";
  return null;
}

export function validateEmail(email: string | undefined): string | null {
  if (!email || email.trim() === "") return null; // optional
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Invalid email format";
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return "Password is required";
  if (password.length < 8) return "Password must be at least 8 characters";
  if (!/[a-z]/.test(password)) return "Password must contain a lowercase letter";
  if (!/[A-Z]/.test(password)) return "Password must contain an uppercase letter";
  if (!/\d/.test(password)) return "Password must contain a number";
  return null;
}
