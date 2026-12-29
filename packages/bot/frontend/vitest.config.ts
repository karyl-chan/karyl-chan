import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

const isWindows = process.platform === 'win32';

/**
 * Vitest config for the frontend. jsdom is the default so the same
 * test file can exercise pure logic modules and Vue components — the
 * cost of jsdom for purely-Node tests is small enough that the
 * convenience of one config wins. Plain logic modules can override
 * with `// @vitest-environment node` if hot-paths matter.
 *
 * The Vue plugin is needed for any future *.vue test imports;
 * currently no component tests exist but pre-wiring it is cheap.
 */
export default defineConfig({
    plugins: [vue()],
    test: {
        environment: 'jsdom',
        globals: false,
        // localStorage is a JSDOM API, but Pinia's setup-store helpers
        // create stores lazily. Tests instantiate via createPinia() to
        // keep state isolated.
        include: ['src/**/*.test.ts'],
        // Limit by default — tests live alongside source modules.
        css: false,
        // Same worker policy as the backend config (../vitest.config.ts).
        // Unset, vitest forks one jsdom worker per core minus one, all at
        // once; on the Windows ADP runner, already loaded by the backend
        // suite and other jobs, some of those forks then fail to answer
        // vitest's start-up handshake ("Failed to start forks worker ...
        // Timeout waiting for worker to respond") and the run fails even
        // though every test passes. Half the cores on Windows keeps start-up
        // within reach; KARYL_TEST_MAX_WORKERS overrides it, as in the
        // backend. Linux / CI behaviour is unchanged.
        maxWorkers:
            process.env.KARYL_TEST_MAX_WORKERS || (isWindows ? '50%' : undefined)
    }
});
