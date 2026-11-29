import { AccuracyStats, JourneyFeedback, JourneyRecord } from '../types';

const FEEDBACK_STORAGE_KEY = 'connectpath_feedback_history_v1';
const JOURNEYS_STORAGE_KEY = 'connectpath_journeys_history_v1';
export const FEEDBACK_UPDATE_EVENT = 'connectpath_feedback_updated';

// No seeded/synthetic feedback. Accuracy is computed only from real recorded user feedback.

export function getStoredFeedback(): JourneyFeedback[] {
  try {
    const raw = localStorage.getItem(FEEDBACK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return [];
}

export function saveFeedback(
  routeId: string,
  routeName: string,
  feedback: 'Exactly as predicted' | 'Better than expected' | 'Worse than expected',
  predictedScore: number,
  notes?: string
): JourneyFeedback {
  const current = getStoredFeedback();
  const newItem: JourneyFeedback = {
    id: `fb-${Date.now()}`,
    routeId,
    routeName,
    feedback,
    predictedScore,
    actualSignalNotes: notes || '',
    createdAt: new Date().toISOString(),
  };

  const updated = [newItem, ...current];
  try {
    localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(FEEDBACK_UPDATE_EVENT, { detail: updated }));
    
    // Attempt backend sync
    fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newItem),
    }).catch(() => {});
  } catch {
    // ignore
  }

  return newItem;
}

export function computeAccuracyStats(): AccuracyStats {
  const feedbackList = getStoredFeedback();
  if (feedbackList.length === 0) {
    return {
      overallAccuracyPercent: 0,
      totalReports: 0,
      routeAccuracies: [],
      recentFeedback: [],
    };
  }

  // Count positive predictions ('Exactly as predicted' or 'Better than expected')
  const accurateCount = feedbackList.filter(
    f => f.feedback === 'Exactly as predicted' || f.feedback === 'Better than expected'
  ).length;

  const overallAccuracyPercent = Math.min(
    99,
    Math.max(0, Math.round((accurateCount / feedbackList.length) * 100))
  );

  // Group by route
  const mapByRoute: Record<string, { total: number; accurate: number; id: string }> = {};
  for (const item of feedbackList) {
    const key = item.routeName || 'General Corridor';
    if (!mapByRoute[key]) {
      mapByRoute[key] = { total: 0, accurate: 0, id: item.routeId };
    }
    mapByRoute[key].total += 1;
    if (item.feedback === 'Exactly as predicted' || item.feedback === 'Better than expected') {
      mapByRoute[key].accurate += 1;
    }
  }

  const routeAccuracies = Object.entries(mapByRoute).map(([name, val]) => ({
    routeName: name,
    routeId: val.id,
    accuracyPercent: Math.round((val.accurate / val.total) * 100),
    reportCount: val.total,
  }));

  return {
    overallAccuracyPercent,
    totalReports: feedbackList.length,
    routeAccuracies,
    recentFeedback: feedbackList.slice(0, 8),
  };
}

/**
 * Returns accuracy statistics for a given route, or overall baseline
 */
export function getRouteAccuracy(routeName?: string): {
  accuracyPercent: number;
  reportCount: number;
  badgeText: string;
} {
  const stats = computeAccuracyStats();
  if (!routeName) {
    return {
      accuracyPercent: stats.overallAccuracyPercent,
      reportCount: stats.totalReports,
      badgeText: `${stats.overallAccuracyPercent}% accurate based on ${stats.totalReports} user reports`
    };
  }

  // Find exact or partial match
  const cleanName = routeName.toLowerCase();
  const matched = stats.routeAccuracies.find(r => 
    cleanName.includes(r.routeName.toLowerCase()) || r.routeName.toLowerCase().includes(cleanName)
  );

  if (matched) {
    return {
      accuracyPercent: matched.accuracyPercent,
      reportCount: matched.reportCount,
      badgeText: `${matched.accuracyPercent}% accurate based on ${matched.reportCount} user reports`
    };
  }

  // No matching feedback for this route: report no data rather than inventing an accuracy number.
  return {
    accuracyPercent: 0,
    reportCount: 0,
    badgeText: 'No prediction accuracy data yet for this route'
  };
}

// Analytics Journeys
export function getStoredJourneys(): JourneyRecord[] {
  try {
    const raw = localStorage.getItem(JOURNEYS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return [];
}

export function logCompletedJourney(
  routeId: string,
  routeName: string,
  distanceKm: number,
  durationMins: number,
  deadZoneMins: number,
  carrier: 'Jio' | 'Airtel' | 'Vi' | 'BSNL',
  avgSignalPercent: number
): void {
  const current = getStoredJourneys();
  const record: JourneyRecord = {
    id: `j-${Date.now()}`,
    routeId,
    routeName,
    distanceKm,
    durationMins,
    deadZoneMins,
    carrier,
    avgSignalPercent,
    date: new Date().toISOString().split('T')[0],
  };

  const updated = [record, ...current];
  try {
    localStorage.setItem(JOURNEYS_STORAGE_KEY, JSON.stringify(updated));
    fetch('/api/journeys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    }).catch(() => {});
  } catch {
    // ignore
  }
}
