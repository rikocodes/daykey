/** Open tasks by when they are due. Days are yyyy-MM-dd, so they compare as text. */
export function groupTasks<T extends { date: string | null }>(open: T[], { today, tomorrow, weekEnd }: { today: string; tomorrow: string; weekEnd: string }): [string, T[]][] {
  return [
    ['Overdue', open.filter((x) => x.date && x.date < today)],
    ['Today', open.filter((x) => x.date === today)],
    ['Tomorrow', open.filter((x) => x.date === tomorrow)],
    ['Later this week', open.filter((x) => x.date && x.date > tomorrow && x.date <= weekEnd)],
    // On a Sunday tomorrow is already past the end of the week, and it has its own group.
    ['Later', open.filter((x) => x.date && x.date > weekEnd && x.date > tomorrow)],
    ['Someday', open.filter((x) => !x.date)],
  ]
}
