<script setup lang="ts">
import { computed, ref } from 'vue';
import {
    AppAttachmentList,
    AppContextMenu,
    AppCopyButton,
    AppDisabledReason,
    AppErrorNotice,
    AppHelpTip,
    AppItemCard,
    AppMenu,
    AppModal,
    AppPendingFiles,
    AppPopover,
    AppSelectField,
    AppTabs,
    AppTextArea,
    AppTextField,
    AppToast,
    Cluster,
    Stack,
    UnreadPill,
    UserAvatar,
    UserCard,
    UserItem,
    createVirtualElementFromEvent,
    useColorScheme,
    useConfirm,
    useToastStore,
    type AttachmentItem,
    type SelectOption,
    type TabDef,
    type VirtualElement
} from '../src/index';
import KanbanDemo from './KanbanDemo.vue';

const { colorScheme, setColorScheme } = useColorScheme();
const toast = useToastStore();

const checksRunning = ref(true);
const mergeBlocker = computed(() => (checksRunning.value ? 'Checks are still running.' : ''));
const { confirm } = useConfirm();

// A 1×1 PNG, as a picked file and as a sent attachment.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pngBytes = Uint8Array.from(atob(PNG.split(',')[1]!), (c) => c.charCodeAt(0));
const pending = ref<File[]>([
    new File([pngBytes], 'screen.png', { type: 'image/png' }),
    new File([new Uint8Array(48213)], 'bundle-with-a-rather-long-name-2026-12-10.zip', { type: 'application/zip' }),
    new File(['TypeError'], 'error.log', { type: 'text/plain' })
]);
const attachments = ref<AttachmentItem[]>([
    { id: 'a1', name: 'screen.png', size: 1200, url: PNG, image: true },
    { id: 'a2', name: 'chart.png', size: 3400, url: PNG, image: true, flag: 'Too large', flagTitle: 'Too large to read' },
    { id: 'a3', name: 'bundle-with-a-rather-long-name-that-keeps-going-2026-12-10.zip', size: 48213, url: '#a3', flag: 'Unreadable' },
    { id: 'a4', name: 'error.log', size: 9, url: '#a4' }
]);
const removingAttachment = ref<string | null>(null);
function removeAttachment(id: string) {
    removingAttachment.value = id;
    setTimeout(() => {
        attachments.value = attachments.value.filter((a) => a.id !== id);
        removingAttachment.value = null;
    }, 600);
}

const name = ref('');
const notes = ref('');
const fruit = ref<string | null>('apple');
const channel = ref<number | null>(null);
const fruits: SelectOption<string>[] = [
    { value: 'apple', label: 'Apple' },
    { value: 'banana', label: 'Banana' },
    { value: 'cherry', label: 'Cherry', disabled: true }
];
const outcome = ref('ready');
const outcomes: SelectOption<string>[] = [
    { value: 'ready', label: 'Mark ready', note: '(suggested)' },
    { value: 'hold', label: 'Put on hold' },
    { value: 'split', label: 'Split the ticket', note: '(needs two repos)' },
    { value: 'drop', label: 'Drop', note: '(owner only)', disabled: true }
];
const pullRequest = ref('');
const channels: SelectOption<number>[] = [
    { value: 1, label: 'general', group: 'Text' },
    { value: 2, label: 'random', group: 'Text' },
    { value: 3, label: 'announcements', group: 'Text' },
    { value: 4, label: 'Lounge', group: 'Voice' },
    { value: 5, label: 'Music', group: 'Voice' }
];

const contextRows = ref<HTMLElement | null>(null);
const contextRow = ref('');
const contextChosen = ref('');

const tab = ref('general');
const sub = ref('profile');
const pillTab = ref('day');
const longTab = ref('integrations');
const tabs: TabDef[] = [
    { key: 'general', label: 'General' },
    { key: 'behaviors', label: 'Behaviors' },
    { key: 'plugins', label: 'Plugins' },
    { key: 'disabled', label: 'Disabled', disabled: true }
];
const subTabs: TabDef[] = [
    { key: 'profile', label: 'Profile' },
    { key: 'security', label: 'Security' },
    { key: 'sessions', label: 'Sessions' }
];
const longTabs: TabDef[] = ['Overview', 'Members', 'Permissions', 'Moderation', 'Integrations', 'Webhooks', 'Audit log', 'Billing']
    .map((label) => ({ key: label.toLowerCase(), label }));
const pillTabs: TabDef[] = [
    { key: 'day', label: 'Day' },
    { key: 'week', label: 'Week' },
    { key: 'month', label: 'Month' }
];

const expanded = ref(true);
const expanded2 = ref(false);
const modalOpen = ref(false);
const popoverOpen = ref(false);
const pointOpen = ref(false);
const point = ref<VirtualElement | null>(null);

function openAtPoint(event: MouseEvent) {
    event.preventDefault();
    point.value = createVirtualElementFromEvent(event);
    pointOpen.value = true;
}

async function askDelete() {
    const ok = await confirm({
        title: 'Delete behavior?',
        message: 'This removes the behavior and its triggers. It cannot be undone.',
        confirmLabel: 'Delete',
        confirmVariant: 'danger'
    });
    toast.show(ok ? 'Deleted' : 'Cancelled', ok ? 'success' : 'info');
}
</script>

<template>
    <main class="pg">
        <header class="pg-head">
            <h1>@karyl-chan/ui</h1>
            <div class="segmented" role="group" aria-label="Color scheme">
                <button
                    v-for="s in (['light', 'system', 'dark'] as const)"
                    :key="s"
                    type="button"
                    class="segmented-item"
                    :aria-pressed="colorScheme === s"
                    @click="setColorScheme(s)"
                >{{ s }}</button>
            </div>
        </header>

        <section class="pg-section">
            <h2>Master UI classes (no component)</h2>
            <Cluster gap="xs">
                <button type="button" class="btn btn-primary">Primary</button>
                <button type="button" class="btn">Default</button>
                <button type="button" class="btn btn-quiet">Quiet</button>
                <button type="button" class="btn btn-danger">Danger</button>
                <button type="button" class="btn btn-primary" disabled>Disabled</button>
                <button type="button" class="btn btn-primary" aria-busy="true">
                    <span class="spinner spinner-inline" aria-hidden="true"></span>
                    Saving
                </button>
                <button type="button" class="btn" aria-busy="true">
                    <span class="spinner spinner-inline" aria-hidden="true"></span>
                    Loading
                </button>
                <span class="badge">Badge</span>
                <span class="badge badge-success">Success</span>
                <span class="badge badge-warning">Warning</span>
                <span class="badge badge-danger">Danger</span>
                <label class="pg-inline"><input type="checkbox" class="switch" checked> Switch</label>
                <label class="pg-inline"><input type="checkbox" class="checkbox" checked> Checkbox</label>
                <label class="pg-inline"><input type="radio" class="radio" name="pg-radio" checked> Radio</label>
            </Cluster>
            <Cluster gap="md">
                <AppDisabledReason :reason="mergeBlocker" v-slot="{ describedby }">
                    <button type="button" class="btn btn-primary" :disabled="!!mergeBlocker" :aria-describedby="describedby">Merge</button>
                </AppDisabledReason>
                <label class="pg-inline"><input v-model="checksRunning" type="checkbox" class="switch"> Checks running</label>
            </Cluster>
            <progress class="progress" value="40" max="100" aria-label="Progress"></progress>
            <p>Text with a <a class="link" href="#">link</a> and <kbd class="kbd">Ctrl</kbd> + <kbd class="kbd">K</kbd>.</p>
        </section>

        <section class="pg-section">
            <h2>Fields</h2>
            <div class="pg-grid">
                <AppTextField v-model="name" label="Name" placeholder="Karyl" hint="Shown to other members." />
                <AppTextField model-value="bad" label="With error" error="That name is taken." />
                <AppTextArea v-model="notes" label="Notes" placeholder="Grows with its content" :rows="2" :max-rows="6" />
                <AppSelectField v-model="fruit" :options="fruits" label="Native select" hint="Shown on your profile." />
                <AppSelectField v-model="fruit" :options="fruits" label="Select with error" error="Pick another fruit." />
                <AppSelectField v-model="channel" :options="channels" label="Filterable" placeholder="Pick a channel" filter />
                <AppSelectField v-model="channel" :options="channels" label="Native, grouped" placeholder="Pick a channel" />
                <AppSelectField v-model="outcome" :options="outcomes" label="Options with notes" />
                <AppSelectField v-model="outcome" :options="outcomes" label="Notes, filterable" filter />
                <AppTextField v-model="pullRequest" label="With a button" placeholder="#12" hint="A URL or a number in this repository.">
                    <template #append><button type="button" class="btn">Link</button></template>
                </AppTextField>
                <AppTextArea v-model="notes" label="Growing, with a button" :rows="1" :max-rows="6">
                    <template #append><button type="button" class="btn btn-primary">Send</button></template>
                </AppTextArea>
                <AppSelectField v-model="fruit" :options="fruits" label="Select with a button" error="Pick another fruit.">
                    <template #append><button type="button" class="btn">Apply</button></template>
                </AppSelectField>
            </div>
        </section>

        <section class="pg-section">
            <h2>Tabs</h2>
            <AppTabs v-model="tab" v-model:sub-model-value="sub" :tabs="tabs" :sub-tabs="subTabs" label="Settings">
                <p>Panel: {{ tab }} / {{ sub }}</p>
            </AppTabs>
            <AppTabs v-model="tab" v-model:sub-model-value="sub" :tabs="tabs" :sub-tabs="subTabs" sub-layout="sidebar">
                <p>Sidebar panel: {{ sub }}</p>
            </AppTabs>
            <AppTabs v-model="pillTab" :tabs="pillTabs" variant="pill">
                <p>Range: {{ pillTab }}</p>
            </AppTabs>
            <AppTabs v-model="longTab" :tabs="longTabs" label="Server settings">
                <p>More tabs than a phone is wide: {{ longTab }}</p>
            </AppTabs>
        </section>

        <section class="pg-section">
            <h2>Item cards</h2>
            <Stack gap="xs">
                <AppItemCard v-model:expanded="expanded" accent-bar="accent">
                    <template #leading><span class="pg-grip" aria-hidden="true">⋮⋮</span></template>
                    <template #title>Welcome message</template>
                    <template #trailing>
                        <span class="badge badge-success">On</span>
                        <input type="checkbox" class="switch" checked aria-label="Enabled">
                    </template>
                    <p>Sends a greeting when someone joins.</p>
                    <template #footer>
                        <button type="button" class="btn">Edit</button>
                        <button type="button" class="btn btn-danger" @click="askDelete">Delete</button>
                    </template>
                </AppItemCard>
                <AppItemCard accent-bar="neutral">
                    <template #title>Neutral bar</template>
                    <p>Body.</p>
                </AppItemCard>
                <AppItemCard v-model:expanded="expanded2" accent-bar="warn" disabled>
                    <template #title>Disabled behavior with a long title that should end in an ellipsis on narrow screens</template>
                    <p>Hidden body.</p>
                </AppItemCard>
            </Stack>
        </section>

        <section class="pg-section">
            <h2>Copy buttons</h2>
            <Stack gap="xs">
                <Cluster gap="xs"><code>adp/12-schema</code><AppCopyButton value="adp/12-schema" label="branch" /></Cluster>
                <Cluster gap="xs"><code>D:\adp\worktrees\12</code><AppCopyButton value="D:\adp\worktrees\12" label="path" button-label="複製路徑" copied-message="已複製" /></Cluster>
                <Cluster gap="xs"><code>a&#9166;rm -rf /</code><AppCopyButton :value="'a\nrm -rf /'" label="command" /></Cluster>
            </Stack>
        </section>

        <section class="pg-section">
            <h2>Error notices</h2>
            <Stack gap="xs">
                <AppErrorNotice
                    message="Your session has expired. Reload the page to sign in again."
                    detail="401 Unauthorized&#10;code: SESSION_EXPIRED&#10;request: GET /api/guilds/123456789012345678/behaviors"
                >
                    <template #actions>
                        <button type="button" class="btn btn-xs">Reload</button>
                    </template>
                </AppErrorNotice>
                <AppErrorNotice
                    title="Could not load the rules"
                    message="The bot has no permission to read this channel. Grant it in the server settings."
                    detail="DiscordAPIError[50001]: Missing Access"
                    details-label="Technical details"
                >
                    <template #actions>
                        <a href="#" class="btn btn-xs">Open settings</a>
                    </template>
                </AppErrorNotice>
                <AppErrorNotice message="Something went wrong." />
            </Stack>
        </section>

        <section class="pg-section">
            <h2>Overlays <AppHelpTip label="Overlays">Each overlay is anchored to its trigger on a wide screen and becomes a bottom sheet on a phone.</AppHelpTip></h2>
            <Cluster gap="xs">
                <button type="button" class="btn" @click="modalOpen = true">Open modal</button>
                <button type="button" class="btn" @click="askDelete">Confirm</button>
                <AppPopover v-model:open="popoverOpen" drawer-title="Details">
                    <template #trigger><button type="button" class="btn">Popover</button></template>
                    <Stack gap="xs" class="pg-pop">
                        <strong>Popover</strong>
                        <p>Anchored to its trigger; light-dismisses.</p>
                    </Stack>
                </AppPopover>
                <AppMenu>
                    <template #trigger><button type="button" class="btn">Menu</button></template>
                    <button type="button" class="menu-item" role="menuitem">Rename</button>
                    <button type="button" class="menu-item" role="menuitem">Duplicate</button>
                    <hr class="menu-separator">
                    <button type="button" class="menu-item menu-item-danger" role="menuitem">Delete</button>
                </AppMenu>
                <button type="button" class="btn" @click="toast.show('Saved', 'success')">Toast success</button>
                <button type="button" class="btn" @click="toast.show('Something failed', 'error')">Toast error</button>
                <button type="button" class="btn" @click="toast.show('Stays until dismissed', 'warn', { duration: 0 })">Sticky toast</button>
            </Cluster>
            <div class="pg-point" @contextmenu="openAtPoint">Right-click here: a popover at the pointer</div>
            <AppPopover v-model:open="pointOpen" :reference-el="point">
                <p class="pg-pop">At the pointer.</p>
            </AppPopover>
            <ul ref="contextRows" class="list list-interactive pg-context-rows" aria-label="Context menu rows">
                <li v-for="row in ['Alpha', 'Beta', 'Gamma']" :key="row" class="list-row" :data-row="row" tabindex="0">
                    {{ row }}: right-click, long-press, ContextMenu or Shift+F10
                </li>
            </ul>
            <AppContextMenu
                :target="contextRows"
                on="[data-row]"
                aria-label="Row actions"
                drawer-title="Row actions"
                @open="contextRow = $event.dataset.row ?? ''"
            >
                <button type="button" class="menu-item" role="menuitem" @click="contextChosen = `Rename ${contextRow}`">Rename</button>
                <button type="button" class="menu-item" role="menuitem" @click="contextChosen = `Duplicate ${contextRow}`">Duplicate</button>
                <button type="button" class="menu-item" role="menuitem" disabled>Archive</button>
                <hr class="menu-separator">
                <button type="button" class="menu-item menu-item-danger" role="menuitem" @click="contextChosen = `Delete ${contextRow}`">Delete</button>
            </AppContextMenu>
            <p class="pg-context-chosen">{{ contextChosen || 'Nothing chosen yet' }}</p>
        </section>

        <section class="pg-section" data-testid="pg-attachments">
            <h2>Attachments</h2>
            <form class="composer" @submit.prevent>
                <AppPendingFiles class="composer-attachments" :files="pending" @remove="(i) => pending.splice(i, 1)" />
                <textarea class="composer-field" aria-label="Message" placeholder="Write a message"></textarea>
                <div class="composer-toolbar">
                    <div class="composer-end"><button class="btn btn-primary btn-sm">Send</button></div>
                </div>
            </form>
            <AppAttachmentList :items="attachments" removable :busy-id="removingAttachment" @remove="removeAttachment" />
        </section>

        <section class="pg-section">
            <h2>Master UI behavior in Vue</h2>
            <KanbanDemo />
            <p><a class="link" href="./gallery.html">Every Master UI component →</a></p>
        </section>

        <section class="pg-section">
            <h2>Users</h2>
            <div class="pg-users">
                <Stack gap="2xs" class="pg-list">
                    <div class="list list-interactive">
                        <UserItem name="Karyl" subtitle="karyl#0001" is-bot interactive active>
                            <template #trailing><UnreadPill :count="3" /></template>
                        </UserItem>
                        <UserItem name="Pecorine" subtitle="Hungry again" interactive>
                            <template #trailing><UnreadPill :count="150" /></template>
                        </UserItem>
                        <UserItem name="Kokkoro" subtitle="Disabled row" interactive disabled />
                    </div>
                    <UserItem name="Static row" subtitle="Not interactive" />
                    <AppMenu aria-label="Account">
                        <template #trigger>
                            <UserItem as="trigger" name="Pecorine" subtitle="Account menu" aria-label="Account menu" />
                        </template>
                        <button type="button" class="menu-item" role="menuitem">Profile</button>
                        <button type="button" class="menu-item menu-item-danger" role="menuitem">Sign out</button>
                    </AppMenu>
                </Stack>
                <UserCard name="Karyl" nickname="Karyl-chan" username="karyl" is-bot :accent-color="0x5865f2">
                    <template #facts>
                        <dl class="pg-facts"><dt>Joined</dt><dd>2024-01-01</dd></dl>
                    </template>
                    <template #actions>
                        <button type="button" class="btn btn-primary">Send DM</button>
                    </template>
                </UserCard>
                <UserCard name="Pecorine" username="pecorine" error="Profile is out of date." />
                <UserCard name="Loading" loading />
                <Cluster gap="xs" align="center">
                    <UserAvatar name="Ame" :size="24" />
                    <UserAvatar name="Bo" :size="40" />
                    <UserAvatar name="雪" :size="56" alt="雪" />
                    <UserAvatar src="https://example.invalid/broken.png" name="Broken" :size="40" />
                </Cluster>
            </div>
        </section>

        <AppModal
            :visible="modalOpen"
            title="Edit behavior"
            description="Changes apply to every server."
            @close="modalOpen = false"
        >
            <Stack gap="sm">
                <AppTextField v-model="name" label="Name" />
                <AppSelectField v-model="fruit" :options="fruits" label="Fruit" />
            </Stack>
            <template #footer>
                <button type="button" class="btn" @click="modalOpen = false">Cancel</button>
                <button type="button" class="btn btn-primary" @click="modalOpen = false">Save</button>
            </template>
        </AppModal>

        <AppToast />
    </main>
</template>

<style>
.pg {
    max-width: 960px;
    margin: 0 auto;
    padding: var(--spacing-xl) var(--spacing-md);
    display: flex;
    flex-direction: column;
    gap: var(--spacing-2xl);
}
.pg-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--spacing-md);
}
.pg h1 { margin: 0; font-size: var(--font-size-display, 1.5rem); color: var(--color-text-strong); }
.pg h2 { margin: 0 0 var(--spacing-sm); font-size: var(--font-size-title); color: var(--color-text-strong); }
.pg-section { display: flex; flex-direction: column; gap: var(--spacing-md); }
.pg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: var(--spacing-md); align-items: start; }
.pg-grip { cursor: grab; letter-spacing: -2px; }
.pg-inline { display: inline-flex; align-items: center; gap: var(--spacing-xs); }
.pg-pop { max-width: 16rem; margin: 0; }
.pg-point {
    padding: var(--spacing-lg);
    border: 1px dashed var(--color-line-strong);
    border-radius: calc(var(--radius-control) * var(--corner-scale));
    corner-shape: var(--corner-shape);
    color: var(--color-text-muted);
    text-align: center;
}
.pg-users { display: flex; flex-wrap: wrap; gap: var(--spacing-lg); align-items: flex-start; }
.pg-list { width: 280px; }
.pg-facts { display: grid; grid-template-columns: auto 1fr; gap: var(--spacing-2xs) var(--spacing-sm); margin: 0; }
.pg-facts dt { color: var(--color-text-muted); }
.pg-facts dd { margin: 0; }
</style>
