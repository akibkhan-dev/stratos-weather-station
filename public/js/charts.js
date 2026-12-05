/**
 * Stratos Weather Station — Chart.js Dynamic Theme Configuration Builders
 * Produces responsive Chart.js dataset and scale configurations synchronized
 * with active CSS custom properties.
 */

export function readChartThemeTokens() {
  if (typeof window === 'undefined') {
    return {
      tempLine: '#d97706',
      tempFill: 'rgba(217, 119, 6, 0.18)',
      feelsLine: '#1d4ed8',
      humidityLine: '#0284c7',
      humidityFill: 'rgba(2, 132, 199, 0.18)',
      windLine: '#0d9488',
      windFill: 'rgba(13, 148, 136, 0.18)',
      grid: 'rgba(15, 23, 42, 0.08)',
      tick: '#475569',
    };
  }

  const styles = getComputedStyle(document.documentElement);
  const read = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;

  return {
    tempLine: read('--chart-line-temp', '#d97706'),
    tempFill: read('--chart-fill-temp', 'rgba(217, 119, 6, 0.18)'),
    feelsLine: read('--chart-line-feels', '#1d4ed8'),
    humidityLine: read('--chart-line-humidity', '#0284c7'),
    humidityFill: read('--chart-fill-humidity', 'rgba(2, 132, 199, 0.18)'),
    windLine: read('--chart-line-wind', '#0d9488'),
    windFill: read('--chart-fill-wind', 'rgba(13, 148, 136, 0.18)'),
    grid: read('--chart-grid', 'rgba(15, 23, 42, 0.08)'),
    tick: read('--chart-tick', '#475569'),
  };
}

export function formatHourLabels(hourlyPoints) {
  return hourlyPoints.map((pt, index) => {
    if (index === 0) return 'Now';
    const timePart = String(pt.time || '').split('T')[1] || '';
    return timePart.slice(0, 5) || `${index}h`;
  });
}

export function buildTemperatureChartConfig(hourlyPoints, unit = 'C') {
  const tokens = readChartThemeTokens();
  const convert = (val) =>
    typeof val === 'number' ? Number((unit === 'F' ? (val * 9) / 5 + 32 : val).toFixed(1)) : null;

  return {
    type: 'line',
    data: {
      labels: formatHourLabels(hourlyPoints),
      datasets: [
        {
          label: `Temperature (°${unit})`,
          data: hourlyPoints.map((pt) => convert(pt.temperature)),
          borderColor: tokens.tempLine,
          backgroundColor: tokens.tempFill,
          fill: true,
          tension: 0.38,
          borderWidth: 2.5,
          pointRadius: 2.5,
          pointHoverRadius: 5,
        },
        {
          label: `Feels Like (°${unit})`,
          data: hourlyPoints.map((pt) => convert(pt.apparentTemperature)),
          borderColor: tokens.feelsLine,
          borderDash: [5, 4],
          fill: false,
          tension: 0.38,
          borderWidth: 1.8,
          pointRadius: 0,
          pointHoverRadius: 4,
        },
      ],
    },
    options: buildBaseChartOptions(tokens, `°${unit}`),
  };
}

export function buildHumidityChartConfig(hourlyPoints) {
  const tokens = readChartThemeTokens();

  return {
    type: 'bar',
    data: {
      labels: formatHourLabels(hourlyPoints),
      datasets: [
        {
          type: 'line',
          label: 'Relative Humidity (%)',
          data: hourlyPoints.map((pt) => pt.humidity),
          borderColor: tokens.humidityLine,
          backgroundColor: tokens.humidityFill,
          fill: true,
          tension: 0.35,
          borderWidth: 2.2,
          pointRadius: 2,
          order: 1,
        },
        {
          type: 'bar',
          label: 'Precip. Probability (%)',
          data: hourlyPoints.map((pt) => pt.precipitationProbability),
          backgroundColor: tokens.feelsLine + '55',
          borderRadius: 4,
          barPercentage: 0.55,
          order: 2,
        },
      ],
    },
    options: buildBaseChartOptions(tokens, '%', { min: 0, max: 100 }),
  };
}

export function buildWindChartConfig(hourlyPoints) {
  const tokens = readChartThemeTokens();

  return {
    type: 'line',
    data: {
      labels: formatHourLabels(hourlyPoints),
      datasets: [
        {
          label: 'Wind Speed (km/h)',
          data: hourlyPoints.map((pt) => pt.windSpeed),
          borderColor: tokens.windLine,
          backgroundColor: tokens.windFill,
          fill: true,
          tension: 0.35,
          borderWidth: 2.4,
          pointRadius: 2.5,
        },
        {
          label: 'Wind Gusts (km/h)',
          data: hourlyPoints.map((pt) => pt.windGusts),
          borderColor: tokens.tempLine,
          borderDash: [4, 4],
          fill: false,
          tension: 0.35,
          borderWidth: 1.7,
          pointRadius: 0,
        },
      ],
    },
    options: buildBaseChartOptions(tokens, ' km/h', { min: 0 }),
  };
}

export function buildPrecipitationChartConfig(hourlyPoints) {
  const tokens = readChartThemeTokens();

  return {
    type: 'bar',
    data: {
      labels: formatHourLabels(hourlyPoints),
      datasets: [
        {
          label: 'Precipitation Probability (%)',
          data: hourlyPoints.map((pt) => pt.precipitationProbability),
          backgroundColor: tokens.humidityLine + '88',
          borderColor: tokens.humidityLine,
          borderWidth: 1.5,
          borderRadius: 6,
          barPercentage: 0.65,
        },
      ],
    },
    options: buildBaseChartOptions(tokens, '%', { min: 0, max: 100 }),
  };
}

function buildBaseChartOptions(tokens, suffix, yBounds = {}) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: {
        position: 'top',
        align: 'end',
        labels: {
          color: tokens.tick,
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          font: {
            family: "'Plus Jakarta Sans', sans-serif",
            size: 11,
            weight: '500',
          },
        },
      },
      tooltip: {
        padding: 10,
        cornerRadius: 8,
        titleFont: { family: "'IBM Plex Mono', monospace", size: 11 },
        bodyFont: { family: "'IBM Plex Mono', monospace", size: 12 },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: {
          color: tokens.tick,
          maxTicksLimit: 8,
          font: { family: "'IBM Plex Mono', monospace", size: 10 },
        },
      },
      y: {
        ...yBounds,
        grid: { color: tokens.grid },
        ticks: {
          color: tokens.tick,
          font: { family: "'IBM Plex Mono', monospace", size: 10 },
          callback: (val) => `${val}${suffix}`,
        },
      },
    },
  };
}
