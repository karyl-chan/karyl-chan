<script setup lang="ts">
/*
 * A Master UI kanban whose items Vue renders from its own data: the behavior hands each move to `arrange`
 * instead of moving nodes, and Vue draws the new order. The pattern the usage guide (README) describes.
 */
import { nextTick, ref } from 'vue';
import GripVerticalIcon from '@master/icons-vue/native/16/soft/grip-vertical';
import { kanban, type KanbanValue } from '../src/behaviors';
import { useBehavior } from '../src/index';

interface Task { id: string; title: string }
interface Column { key: string; title: string; tasks: Task[] }

const columns = ref<Column[]>([
    { key: 'todo', title: 'To do', tasks: [{ id: 'brief', title: 'Write the brief' }, { id: 'copy', title: 'Draft the copy' }] },
    { key: 'done', title: 'Done', tasks: [{ id: 'kickoff', title: 'Kick-off' }] }
]);

/** The behavior's arrangement (column values and item values) back into Vue's data. */
async function arrange(next: KanbanValue) {
    const byId = new Map(columns.value.flatMap((column) => column.tasks).map((task) => [task.id, task]));
    columns.value = next.map(({ value, items }) => ({
        ...columns.value.find((column) => column.key === value)!,
        tasks: items.map((id) => byId.get(id)!)
    }));
    await nextTick();
}

const board = ref<HTMLElement | null>(null);
useBehavior(board, (root) => kanban(root, { arrange }));
</script>

<template>
    <div ref="board" class="kanban" role="group" aria-label="Launch">
        <section
            v-for="column in columns"
            :key="column.key"
            class="kanban-column"
            :data-value="column.key"
            :aria-labelledby="`demo-${column.key}`"
        >
            <header class="kanban-header"><h3 :id="`demo-${column.key}`" class="kanban-title">{{ column.title }}</h3></header>
            <ol class="kanban-items">
                <li v-for="task in column.tasks" :key="task.id" class="kanban-item" :data-value="task.id">
                    <div class="card">
                        <div class="card-header">
                            <p class="card-title">{{ task.title }}</p>
                            <span class="card-action kanban-controls">
                                <button type="button" class="kanban-handle" aria-pressed="false" :aria-label="`Drag ${task.title}`">
                                    <GripVerticalIcon class="icon" aria-hidden="true" />
                                </button>
                            </span>
                        </div>
                    </div>
                </li>
            </ol>
            <p class="kanban-empty">Nothing here</p>
        </section>
        <div class="kanban-preview" popover="manual" aria-hidden="true"></div>
        <p class="kanban-status" role="status"></p>
    </div>
    <p class="pg-kanban-data">Data: {{ columns.map((c) => `${c.key}[${c.tasks.map((t) => t.id).join(',')}]`).join(' ') }}</p>
</template>
