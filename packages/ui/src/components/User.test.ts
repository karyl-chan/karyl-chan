import { describe, it, expect } from 'vitest';
import { nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import UserAvatar from './UserAvatar.vue';
import UserCard from './UserCard.vue';
import UserItem from './UserItem.vue';
import UnreadPill from './UnreadPill.vue';

const ANIMATED = 'https://cdn.discordapp.com/avatars/1/a_abc.webp?size=64';

describe('UserAvatar', () => {
    it('shows the first grapheme as the fallback without a picture', () => {
        const w = mount(UserAvatar, { props: { name: '😀 smile', size: 24 } });
        expect(w.find('.avatar-image').exists()).toBe(false);
        expect(w.find('.avatar-fallback').text()).toBe('😀');
        expect((w.element as HTMLElement).style.getPropertyValue('--avatar-size')).toBe('24px');
    });

    it('swaps to the animated frame on hover only in hover mode', async () => {
        const w = mount(UserAvatar, { props: { src: ANIMATED, name: 'A', animate: 'hover' } });
        const img = () => w.find('img').attributes('src');
        expect(img()).toBe(ANIMATED);
        await w.trigger('mouseenter');
        expect(img()).toContain('animated=true');
        await w.trigger('mouseleave');
        expect(img()).toBe(ANIMATED);
    });

    it('keeps the fallback until the picture loads, and again if it fails', async () => {
        const w = mount(UserAvatar, { props: { src: 'https://example.test/a.png', name: 'Bo' } });
        expect(w.find('.avatar-fallback').exists()).toBe(true);
        await w.find('img').trigger('load');
        expect(w.find('.avatar-fallback').exists()).toBe(false);

        await w.setProps({ src: 'https://example.test/b.png' });
        await w.find('img').trigger('error');
        await nextTick();
        expect(w.find('img').exists()).toBe(false);
        expect(w.find('.avatar-fallback').text()).toBe('B');
    });

    it('is decorative without alt and a named image with it', () => {
        expect(mount(UserAvatar, { props: { name: 'A' } }).attributes('aria-hidden')).toBe('true');
        const named = mount(UserAvatar, { props: { name: 'A', alt: 'Alice' } });
        expect(named.attributes('role')).toBe('img');
        expect(named.attributes('aria-label')).toBe('Alice');
    });
});

describe('UserItem', () => {
    it('is a button row that emits click unless disabled', async () => {
        const w = mount(UserItem, { props: { name: 'Alice', interactive: true, active: true } });
        const row = w.find('.list-row');
        expect(row.element.tagName).toBe('BUTTON');
        expect(row.attributes('aria-current')).toBe('true');
        await row.trigger('click', { ctrlKey: true });
        expect(w.emitted('click')).toHaveLength(1);
        const [event] = w.emitted<[MouseEvent]>('click')![0]!;
        expect(event).toBeInstanceOf(MouseEvent);
        expect(event.ctrlKey).toBe(true);

        await w.setProps({ disabled: true });
        await row.trigger('click');
        expect(w.emitted('click')).toHaveLength(1);
    });

    it('keeps the list around the row, with its attributes on the list, as a row', () => {
        const w = mount(UserItem, { props: { name: 'Alice', interactive: true }, attrs: { 'aria-label': 'Alice' } });
        expect(w.element.tagName).toBe('DIV');
        expect(w.classes()).toEqual(['list', 'list-interactive']);
        expect(w.attributes('aria-label')).toBe('Alice');
        expect(w.find('button.list-row').attributes('aria-label')).toBeUndefined();
    });

    it('is the button itself as a trigger, with its attributes and the row inside it', async () => {
        const w = mount(UserItem, {
            props: { name: 'Alice', subtitle: '@alice', userId: '1', as: 'trigger', active: true },
            attrs: { 'aria-label': 'Account', class: 'mine' }
        });
        const button = w.element as HTMLButtonElement;
        expect(button.tagName).toBe('BUTTON');
        expect(button.type).toBe('button');
        expect(w.classes()).toEqual(['list', 'list-interactive', 'karyl-user-item-trigger', 'mine']);
        expect(w.attributes('aria-label')).toBe('Account');
        expect(w.attributes('data-user-id')).toBe('1');
        const row = w.find('.list-row');
        expect(row.element.tagName).toBe('SPAN');
        expect(row.attributes('aria-current')).toBeUndefined();
        expect(row.find('.list-title').text()).toBe('Alice');
        expect(row.find('.list-description').text()).toBe('@alice');

        await w.trigger('click');
        expect(w.emitted('click')).toHaveLength(1);

        await w.setProps({ disabled: true });
        expect(button.disabled).toBe(true);
        expect(row.attributes('aria-disabled')).toBe('true');
    });

    it('puts the bot badge at the end of the row, before the trailing slot', () => {
        const w = mount(UserItem, { props: { name: 'Karyl', isBot: true }, slots: { trailing: '2m' } });
        expect(w.find('.list-title').text()).toBe('Karyl');
        expect(w.find('.list-end').text()).toBe('BOT2m');
        expect(mount(UserItem, { props: { name: 'A' } }).find('.list-end').exists()).toBe(false);
    });
});

describe('UserCard', () => {
    it('colours the banner only from the person\'s own data', async () => {
        const w = mount(UserCard, { props: { name: 'Alice' } });
        const banner = () => (w.find('.card-media').element as HTMLElement).style;
        expect(banner().cssText).toBe('');
        await w.setProps({ accentColor: 0x00ff00 });
        expect(banner().backgroundColor).toBe('rgb(0, 255, 0)');
        await w.setProps({ bannerUrl: 'https://example.test/b.png' });
        expect(w.find('img.card-media').attributes('src')).toBe('https://example.test/b.png');
        expect(banner().backgroundColor).toBe('');
        await w.setProps({ loading: true });
        expect(w.find('.card-media').classes()).toContain('skeleton');
        expect(banner().cssText).toBe('');
    });

    it('names the person in the title, with the bot badge beside it, and announces an error', () => {
        const w = mount(UserCard, { props: { name: 'Karyl', isBot: true, error: 'No profile' } });
        expect(w.find('h3.card-title').text()).toBe('Karyl');
        expect(w.find('.badge.card-action').text()).toBe('BOT');
        expect(w.find('[role="alert"] .alert-description').text()).toBe('No profile');
    });
});

describe('UnreadPill', () => {
    it('renders nothing at zero and caps at 99+', async () => {
        const w = mount(UnreadPill, { props: { count: 0 } });
        expect(w.find('.badge').exists()).toBe(false);
        await w.setProps({ count: 7 });
        expect(w.find('.badge').text()).toBe('7');
        await w.setProps({ count: 120 });
        expect(w.find('.badge').text()).toBe('99+');
    });
});
