import { useState } from 'react'
import { addDays, endOfWeek, format } from 'date-fns'
import { useData } from '../store'
import { dayKey, todayKey } from '../lib/util'
import { groupTasks } from '../lib/taskGroups'
import { Segmented, ViewHeader, Empty } from '../components/ui'
import { InlineAdd } from '../components/InlineAdd'
import { TaskList, useSettled } from '../components/TaskList'
import type { Task } from '../types'

type Mode = 'open' | 'done'

export function Tasks() {
  const s = useData()
  const [mode, setMode] = useState<Mode>('open')
  const all = s.tasks.filter((t) => !s.showFilter || t.showId === s.showFilter)
  const { isOpen } = useSettled(all)
  const t = todayKey()
  const tomorrow = dayKey(addDays(new Date(), 1))
  const weekEnd = dayKey(endOfWeek(new Date(), { weekStartsOn: 1 }))

  const open = all.filter(isOpen)
  const sortFn = (a: Task, b: Task) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || b.priority - a.priority || (a.time ?? '99').localeCompare(b.time ?? '99')
  const groups = groupTasks(open, { today: t, tomorrow, weekEnd })
  const done = all.filter((x) => !isOpen(x)).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  const showName = s.shows.find((x) => x.id === s.showFilter)?.name

  return (
    <div className="page">
      <ViewHeader title="Tasks" meta={showName ? `Filtered to ${showName}` : `${open.length} open`}>
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ value: 'open', label: 'Open' }, { value: 'done', label: 'Completed' }]} />
      </ViewHeader>
      <InlineAdd placeholder="Add a task: “Cache splash sim tomorrow !2 #tide”" date={null} />

      {mode === 'open' ? (
        open.length === 0 ? (
          <Empty
            title={all.length ? 'No open tasks' : showName ? `No tasks for ${showName} yet` : 'No tasks yet'}
            body={`${all.length ? 'Everything’s checked off. ' : ''}Add a task above, or press Ctrl N to add from anywhere.`}
          />
        ) : (
          groups.filter(([, list]) => list.length).map(([name, list]) => (
            <section key={name} className="task-group">
              <h2 className={`section-title ${name === 'Overdue' ? 'overdue' : ''}`}>
                {name} <span className="count num">{list.length}</span>
              </h2>
              <TaskList tasks={[...list].sort(sortFn)} showDate={name !== 'Today' && name !== 'Tomorrow'} />
            </section>
          ))
        )
      ) : done.length === 0 ? (
        <Empty title="Nothing completed yet" body="Tasks you check off show up here with the day you finished them." />
      ) : (
        <section className="task-group">
          <TaskList tasks={done.slice(0, 200)} />
          {done.length > 200 && <p className="quiet-line">Showing the latest 200 of {done.length}. Finished {format(new Date(done[199].completedAt!), 'd MMM')} and earlier are hidden.</p>}
        </section>
      )}
    </div>
  )
}
