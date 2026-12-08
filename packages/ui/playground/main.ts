import { createApp } from 'vue';
import { createPinia } from 'pinia';
import '../dist/base.css';
import '../dist/ui.css';
import App from './App.vue';

createApp(App).use(createPinia()).mount('#app');
