/** 5254390 -> "5,3 M". Used for follower counts. */
export function formatCompactCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return '0';
  }

  if (value >= 1_000_000) {
    const millions = value / 1_000_000;
    const text =
      millions >= 10
        ? Math.round(millions).toString()
        : millions.toFixed(1).replace('.', ',');

    return `${text} M`;
  }

  if (value >= 1000) {
    return `${Math.round(value / 1000)} mil`;
  }

  return String(value);
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0:00';
  }

  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;

  return `${minutes}:${remaining.toString().padStart(2, '0')}`;
}

export function greeting(date = new Date()): string {
  const hour = date.getHours();

  if (hour < 6) return 'Buenas noches';
  if (hour < 12) return 'Buenos días';
  if (hour < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === 'string' && error.trim()) {
    return error;
  }

  return 'Ha ocurrido un error inesperado';
}

/** Keeps file names safe for expo-file-system. */
export function safeFileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}
