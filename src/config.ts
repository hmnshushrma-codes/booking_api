import type { Service } from "./types";

export const SERVICES: Service[] = [
  { id: "s1", name: "Haircut + Styling", duration: 60, price: 599 },
  { id: "s2", name: "Beard Trim", duration: 20, price: 199 },
  { id: "s3", name: "Hair Colour", duration: 90, price: 999 },
  { id: "s4", name: "Combo Package", duration: 90, price: 1199 },
];

export const WORKING_HOURS = { start: "10:00", end: "20:00" };
export const SLOT_INTERVAL_MINUTES = 30;
export const MAX_BOOKING_DAYS_AHEAD = 30;

export function getServiceById(id: string): Service | undefined {
  return SERVICES.find((s) => s.id === id);
}

export function generateAllSlots(): string[] {
  const slots: string[] = [];
  const [startH, startM] = WORKING_HOURS.start.split(":").map(Number);
  const [endH, endM] = WORKING_HOURS.end.split(":").map(Number);
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  for (let m = startMinutes; m < endMinutes; m += SLOT_INTERVAL_MINUTES) {
    const h = Math.floor(m / 60);
    const min = m % 60;
    slots.push(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  }
  return slots;
}
