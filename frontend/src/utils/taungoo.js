export const TAUNGOO_CENTER = [18.9429, 96.4341];

export const TAUNGOO_LANDMARKS = [
  { name: 'Taungoo Clock Tower (Myoma)', lat: 18.9435, lng: 96.4342 },
  { name: 'Computer University (Taungoo)', lat: 18.9692, lng: 96.4176 },
  { name: 'Technological University (Taungoo)', lat: 18.9225, lng: 96.4580 },
  { name: 'Taungoo University', lat: 18.9265, lng: 96.4512 },
  { name: 'Taungoo Railway Station', lat: 18.9395, lng: 96.4302 },
  { name: 'Shwesandaw Pagoda', lat: 18.9482, lng: 96.4388 },
  { name: 'Taungoo General Hospital', lat: 18.9408, lng: 96.4396 },
  { name: 'Kan Daw Gyi Lake', lat: 18.9510, lng: 96.4310 },
  { name: 'Taungoo Highway Bus Terminal', lat: 18.9318, lng: 96.4255 },
  { name: 'Myoma Central Market', lat: 18.9445, lng: 96.4355 },
];

export async function reverseGeocode(lat, lng, fallbackLabel = 'Taungoo') {
  // Check if very close (~250m) to a known Taungoo landmark first for instant accuracy
  for (const lm of TAUNGOO_LANDMARKS) {
    if (Math.abs(lm.lat - lat) < 0.0022 && Math.abs(lm.lng - lng) < 0.0022) {
      return lm.name;
    }
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&zoom=17&addressdetails=1`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return `${fallbackLabel} (${lat}, ${lng})`;
    const data = await res.json();

    const a = data.address || {};
    const primary =
      data.name ||
      a.amenity ||
      a.building ||
      a.university ||
      a.school ||
      a.hospital ||
      a.road ||
      a.neighbourhood ||
      a.suburb;
    const area = a.suburb || a.quarter || a.town || a.city || 'Taungoo';

    if (primary && primary.toLowerCase() !== area.toLowerCase()) {
      return `${primary}, ${area}`;
    }
    if (primary) return primary;
    if (data.display_name) {
      return data.display_name.split(',').slice(0, 2).join(',').trim();
    }
  } catch {
    // Graceful fallback if offline or rate-limited
  }
  return `${fallbackLabel} (${lat}, ${lng})`;
}

export function formatMMK(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return '0 MMK';
  }
  return `${Math.round(Number(amount)).toLocaleString('en-US')} MMK`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const VEHICLE_ICONS = {
  taxi: '🚕',
  motorcycle: '🏍️',
  three_wheeler: '🛺',
};
