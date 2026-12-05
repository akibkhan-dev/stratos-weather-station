/**
 * Stratos Weather Station — Station Reports Client Module
 * Submits and retrieves weather station observation logs via Express `/api/reports`.
 */

export async function fetchStationReports() {
  const response = await fetch('/api/reports');
  const payload = await response.json();

  if (!response.ok || !payload.ok) {
    throw new Error(payload?.error?.message || 'Unable to load submitted weather reports.');
  }

  return Array.isArray(payload.reports) ? payload.reports : [];
}

export async function submitStationReport(formData) {
  const response = await fetch('/api/reports', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(formData),
  });

  const payload = await response.json();

  if (!response.ok || !payload.ok) {
    const err = new Error(payload?.error?.message || 'Report submission failed.');
    err.fieldErrors = payload?.error?.details || {};
    err.status = response.status;
    throw err;
  }

  return payload.report;
}
