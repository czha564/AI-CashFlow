/**
 * Parse Action Plan section from AI Insight text
 * Extracts bullet points from the "Action Plan:" section
 */

export function parseActionPlan(insightText: string): string[] {
  if (!insightText) return [];

  // Find the "Action Plan:" section (case insensitive)
  const actionPlanRegex = /Action Plan:?\s*\n?([\s\S]*?)(?=\n\n|\n[A-Z][^:]*:|$)/i;
  const match = insightText.match(actionPlanRegex);

  if (!match || !match[1]) {
    return [];
  }

  const actionPlanSection = match[1].trim();

  // Split by bullet points (various formats: -, •, *, etc.)
  const bulletPoints = actionPlanSection
    .split(/\n/)
    .map(line => line.trim())
    .filter(line => {
      // Match lines that start with bullet points
      return /^[-•*▪▫]\s+/.test(line) || /^\d+[.)]\s+/.test(line);
    })
    .map(line => {
      // Remove bullet point markers
      return line.replace(/^[-•*▪▫]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
    })
    .filter(line => line.length > 0);

  return bulletPoints.length > 0 ? bulletPoints : [];
}

